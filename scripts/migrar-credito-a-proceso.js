/* ============================================================
   RENEW OS – scripts/migrar-credito-a-proceso.js
   Pasa a "En Proceso" (proyecto en la FASE 1) a los clientes que están en
   Prospecto y que tienen una Aplicación de Crédito hecha.

   Uso (en el servidor, dentro de la carpeta del sistema):
     node scripts/migrar-credito-a-proceso.js            → solo muestra la lista (no cambia nada)
     node scripts/migrar-credito-a-proceso.js --aplicar  → hace el cambio

   Criterio:
   - Tiene aplicación de crédito: adjuntos_oficina.app_url, credit_app_url o
     adjuntos_oficina.ultima_credit_fecha.
   - Está en Prospecto: no tiene ningún proyecto y no está Declinado ni Cancelado.
   - Unidad: Renew Home si su departamento es Home; si no, Renew Water.
   - El proyecto queda con la fecha de la aplicación de crédito, para que el
     orden de la lista "Cliente" respete cuándo se hizo.
   ============================================================ */
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://gateway.renewgroup.site';
const SUPABASE_KEY = process.env.SUPABASE_KEY || process.env.SUPABASE_SERVICE_KEY ||
    require('fs').readFileSync(require('path').join(__dirname, '..', 'server.js'), 'utf8').match(/const SUPABASE_KEY = '([^']+)'/)[1];
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });

const APLICAR = process.argv.includes('--aplicar');

async function todos(tabla, columnas) {
    const filas = [];
    for (let desde = 0; ; desde += 1000) {
        const { data, error } = await supabase.from(tabla).select(columnas).range(desde, desde + 999);
        if (error) throw new Error(`${tabla}: ${error.message}`);
        filas.push(...(data || []));
        if (!data || data.length < 1000) break;
    }
    return filas;
}

const adjDe = (c) => (c.adjuntos_oficina && typeof c.adjuntos_oficina === 'object' && !Array.isArray(c.adjuntos_oficina)) ? c.adjuntos_oficina : {};
const tieneCredito = (c) => { const a = adjDe(c); return !!(a.app_url || c.credit_app_url || a.ultima_credit_fecha); };
const esFueraDeJuego = (c) => /declinad|cancelad/i.test(`${c.macro_estado || ''} ${c.estado || ''}`);
const unidadDe = (c) => {
    const t = `${c.departamento || ''} ${(Array.isArray(c.departamentos_activos) ? c.departamentos_activos : []).join(' ')}`.toLowerCase();
    return t.includes('home') && !t.includes('water') ? 'home' : 'water';
};
const fechaAplicacion = (c) => {
    const a = adjDe(c);
    const v = a.ultima_credit_fecha || c.fecha_inicio || (c.fecha ? `${c.fecha}T12:00:00.000Z` : null) || c.created_at || new Date().toISOString();
    const d = new Date(v);
    return isNaN(d) ? new Date().toISOString() : d.toISOString();
};

(async () => {
    const [clientes, proyectos, pipelines, fases, campos] = await Promise.all([
        todos('clientes_maestro', '*'),
        todos('proyectos_dinamicos', 'id, cliente_id'),
        todos('admin_pipelines', 'id, nombre'),
        todos('admin_fases', 'id, nombre, pipeline_id, orden'),
        todos('admin_campos_formulario', 'id, fase_id, tipo')
    ]);

    const conProyecto = new Set(proyectos.map(p => String(p.cliente_id)));
    const pipeDe = (u) => pipelines.find(p => String(p.nombre || '').trim().toLowerCase() === `renew ${u}`) || pipelines.find(p => String(p.nombre || '').toLowerCase().includes(u));
    const fase1De = (pip) => fases.filter(f => f.pipeline_id === pip.id).sort((a, b) => (a.orden || 0) - (b.orden || 0))[0];

    const candidatos = clientes.filter(c => tieneCredito(c) && !conProyecto.has(String(c.id)) && !esFueraDeJuego(c));

    console.log(`Clientes en Prospecto con Aplicación de Crédito: ${candidatos.length}`);
    candidatos
        .sort((a, b) => new Date(fechaAplicacion(b)) - new Date(fechaAplicacion(a)))
        .forEach(c => {
            const pip = pipeDe(unidadDe(c));
            console.log(` - ${c.nombre || '(sin nombre)'} [${c.id}] → ${pip ? pip.nombre : 'SIN PIPELINE'} / ${pip && fase1De(pip) ? fase1De(pip).nombre : 'SIN FASE'} · aplicación: ${fechaAplicacion(c).slice(0, 10)}`);
        });

    if (!APLICAR) {
        console.log('\nNo se cambió nada. Para aplicar el cambio: node scripts/migrar-credito-a-proceso.js --aplicar');
        return;
    }

    let ok = 0, fallos = 0;
    for (const c of candidatos) {
        try {
            const pip = pipeDe(unidadDe(c));
            const fase1 = pip && fase1De(pip);
            if (!pip || !fase1) throw new Error('no se encontró el pipeline o su fase 1');
            const fecha = fechaAplicacion(c);
            const proyectoId = `proy_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
            const proyecto = {
                id: proyectoId,
                cliente_id: c.id,
                pipeline_id: pip.id,
                fase_id: fase1.id,
                responsable_id: c.vendedor_asignado_id || null,
                fecha: fecha.slice(0, 10),
                created_at: fecha,
                estado: 'Activo',
                ultima_actividad: new Date().toISOString(),
                ultima_actividad_label: 'Aplicación de Crédito Recibida',
                colaboradores: [],
                discusion: [{
                    id: `disc_${Date.now()}`,
                    autor: 'Sistema',
                    fecha: new Date().toISOString(),
                    mensaje: `Proyecto iniciado en ${fase1.nombre}: el cliente tenía una Aplicación de Crédito y estaba en Prospecto.`
                }]
            };
            let { error: e1 } = await supabase.from('proyectos_dinamicos').insert([proyecto]);
            // Si la tabla no tiene alguna columna opcional, se reintenta sin ella
            for (const col of ['created_at', 'ultima_actividad_label', 'ultima_actividad', 'estado']) {
                if (!e1 || !String(e1.message || '').includes(col)) continue;
                delete proyecto[col];
                ({ error: e1 } = await supabase.from('proyectos_dinamicos').insert([proyecto]));
            }
            if (e1) throw e1;

            const pdf = adjDe(c).app_url || c.credit_app_url;
            const campo = campos.find(x => x.fase_id === fase1.id && /cr[eé]dito/i.test(x.tipo || ''));
            if (pdf && campo) {
                await supabase.from('respuestas_dinamicas').upsert({
                    id: `resp_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
                    proyecto_id: proyectoId, campo_id: campo.id, valor: pdf
                }, { onConflict: 'id' });
            }

            const { error: e2 } = await supabase.from('clientes_maestro').update({ estado: 'En Proceso', macro_estado: 'En Proceso' }).eq('id', c.id);
            if (e2) throw e2;
            ok++;
            console.log(` ✔ ${c.nombre} → ${pip.nombre} / ${fase1.nombre}`);
            await new Promise(r => setTimeout(r, 5)); // ids distintos
        } catch (err) {
            fallos++;
            console.error(` ✖ ${c.nombre} [${c.id}]: ${err.message || err}`);
        }
    }
    console.log(`\nListo: ${ok} pasados a En Proceso, ${fallos} con error.`);
})().catch(err => { console.error('Error:', err.message || err); process.exit(1); });
