// Recordatorios por WhatsApp de fases sin completar.
// Si una fase está en "Pendiente" (le faltan datos, le toque a quien le toque) y el proyecto lleva 2 días sin movimiento, RenewIA se lo
// recuerda al vendedor: máximo 3 veces por fase, una cada 2 días. n8n (n8n/fases-incompletas.json) pide aquí los mensajes,
// los envía y avisa de cuáles salieron. La cuenta está en fases_recordatorios (supabase_fases_recordatorios.sql).
const HORA = 3600e3, DIA = 24 * HORA;
const DIAS_ESPERA = 2;      // días sin movimiento antes del primer aviso, y entre avisos
const MAX_AVISOS = 3;       // por fase
const DIAS_MAXIMO = 30;     // proyectos parados desde hace más tiempo no se avisan
const MAX_POR_VENDEDOR = 5; // mensajes por persona en cada pasada

const bajo = (t) => String(t || '').toLowerCase().trim();
const lista = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map(x => String(x).trim()).filter(Boolean);
const lleno = (v) => !!v && !['', 'no subido', 'no provisto', 'empty'].includes(bajo(v));
const adjuntos = (c) => (c?.adjuntos_oficina && typeof c.adjuntos_oficina === 'object' && !Array.isArray(c.adjuntos_oficina) ? c.adjuntos_oficina : {});
const esDelVendedor = (f) => /encargado del proyecto|vendedor|representante/.test(bajo(f.rol_encargado));

/** Recibo guardado en la ficha del cliente (igual que js/components/borrar-recibo.js) */
function reciboDeFicha(m, etiqueta) {
    if (!m.recibo_vendedor_url && !m.recibo_tecnico_url) return m.recibo_url;
    if (/vendedor|representante/.test(etiqueta)) return m.recibo_vendedor_url;
    if (/t[eé]cnico|instalador/.test(etiqueta)) return m.recibo_tecnico_url;
    return m.recibo_url || m.recibo_vendedor_url || m.recibo_tecnico_url;
}

/** Lo que le falta a una fase. Mismas reglas que la marca "Pending" de js/screens/projectDetail.js */
function faltaEnFase(fase, { campos, respuestas, cliente, esWater, primera, tecnicoId }) {
    const vistos = new Set();
    const deFase = campos.filter(c => c.fase_id === fase.id && !vistos.has(bajo(c.etiqueta)) && vistos.add(bajo(c.etiqueta)));
    const valor = (c) => respuestas.find(r => r.campo_id === c.id)?.valor || '';
    const pago = deFase.find(c => /m[ée]todo de pago/.test(bajo(c.etiqueta)));
    const comoPago = pago ? bajo(valor(pago)) : '';
    const contado = ['cash', 'efectivo (cash)', 'zelle', 'cheque'].includes(comoPago);
    const conComprobante = ['zelle', 'cheque'].includes(comoPago);
    const adj = adjuntos(cliente);
    const esCredito = (c) => c.tipo === 'Aplicación de Crédito' || /aplicaci|credit/.test(bajo(c.etiqueta));

    if (esWater && (primera || /aprobaci/.test(bajo(fase.nombre)))) { // en Aprobación solo cuenta la aplicación de crédito
        return contado || lleno(adj.app_url) || campos.some(c => c.fase_id === fase.id && esCredito(c) && lleno(valor(c))) ? [] : ['Aplicación de crédito'];
    }
    if (/asignaci/.test(bajo(fase.nombre)) && /t[ée]cnic/.test(bajo(fase.nombre))) { // solo cuenta que haya técnico
        return lleno(tecnicoId) || campos.some(c => c.fase_id === fase.id && c.tipo === 'Técnico' && lleno(valor(c)) && !/^(no|n\/a|sin |ningun|pendiente|undefined|null)/i.test(valor(c))) ? [] : ['Escoger técnico'];
    }
    return deFase.filter(c => {
        const e = bajo(c.etiqueta);
        if (/"es_opcional"\s*:\s*true/.test(String(c.opciones || '')) || /pozo|nota|observaci|comentario|^prueba$|^test/.test(e)) return false;
        if (contado && (/aprobaci[oó]n|financiera/.test(e) || c.tipo === 'Aplicación de Crédito')) return false;
        if (e.includes('comprobante') && !conComprobante) return false;
        const v = valor(c);
        if (c.tipo === 'Orden de Trabajo' || e.includes('orden de trabajo')) return !(lleno(adj.orden_trabajo_url) || (/^(http|\/api\/)/.test(v) && !/pozo/i.test(v)));
        if (lleno(v) && bajo(v) !== 'no') return false;
        if (esCredito(c)) return !lleno(adj.app_url);
        if (c.tipo === 'Contrato' || e.includes('contrato')) return !(lleno(adj.contrato_url) || lleno(adj[esWater ? 'contrato_water_url' : 'contrato_solar_url']));
        if (e.includes('recibo') && !e.includes('comprobante')) return !lleno(reciboDeFicha(adj, e));
        return !lleno(v);
    }).map(c => limpiar(c.etiqueta));
}
const limpiar = (e) => { const t = String(e || '').trim(); return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; };

/** Último movimiento: actividad del proyecto o, si no tiene, la fecha en que empezó. */
function ultimoMovimiento(p) {
    const f = [...(Array.isArray(p.actividad) ? p.actividad : []).map(a => a?.timestamp), /^\d{4}-/.test(p.ultima_actividad || '') && p.ultima_actividad, p.fecha]
        .map(x => (x ? Date.parse(x) : NaN)).filter(x => !isNaN(x));
    return f.length ? Math.max(...f) : null;
}

const whatsapp = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length === 10 ? '1' + d : d.length >= 11 && d.length <= 15 ? d : ''; };

/** Quién llena una fase que no es del vendedor, para que sepa a quién pedírselo. */
function aQuien(f, p, usu) {
    if (esDelVendedor(f)) return '';
    const t = /t[ée]cnic/.test(bajo(f.rol_encargado)) && p.tecnico_id ? usu.get(String(p.tecnico_id)) : null;
    if (t) return `${t.nombre || ''} ${t.apellido || ''}`.trim();
    return !f.rol_encargado || /espec[ií]fica/.test(bajo(f.rol_encargado)) ? 'oficina' : f.rol_encargado;
}

/** Mensajes que toca enviar ahora. Función pura: recibe las tablas ya leídas. */
function armarRecordatorios({ proyectos, fases, campos, respuestas, clientes, usuarios, pipelines, enviados }, ahora = Date.now()) {
    const cli = new Map(clientes.map(c => [String(c.id), c])), usu = new Map(usuarios.map(u => [String(u.id), u]));
    const candidatos = [];
    for (const p of proyectos) {
        const cliente = cli.get(String(p.cliente_id)), mov = ultimoMovimiento(p);
        if (!cliente || !mov || /declinad|cancelad/.test(bajo(p.estado)) || /declinad|cancelad/.test(bajo(cliente.macro_estado))) continue;
        if (ahora - mov < DIAS_ESPERA * DIA || ahora - mov > DIAS_MAXIMO * DIA) continue;
        const suyos = enviados.filter(e => e.proyecto_id === p.id);
        if (suyos.some(e => ahora - Date.parse(e.ultimo) < DIAS_ESPERA * DIA - HORA)) continue;
        const pip = pipelines.find(x => x.id === p.pipeline_id);
        const orden = fases.filter(f => f.pipeline_id === p.pipeline_id).sort((a, b) => a.orden - b.orden);
        // Igual que la app: sin fase actual, el proyecto está finalizado y se revisan todas
        const enCurso = bajo(p.estado) === 'completado' ? -1 : orden.findIndex(f => f.id === p.fase_id);
        const actual = enCurso === -1 ? orden.length - 1 : enCurso;
        const resp = respuestas.filter(r => r.proyecto_id === p.id);
        // La fase actual y las anteriores: la app deja avanzar aunque falten datos
        const pendientes = orden.slice(0, actual + 1).map((f, i) => ({ id: f.id, nombre: limpiar(f.nombre.replace(/^\d+\.\s*/, '')), veces: suyos.find(e => e.fase_id === f.id)?.veces || 0,
            leToca: aQuien(f, p, usu),
            falta: faltaEnFase(f, { campos, respuestas: resp, cliente, esWater: /water/i.test(pip?.nombre), primera: i === 0, tecnicoId: p.tecnico_id }) }))
            .filter(f => f.falta.length && f.veces < MAX_AVISOS);
        if (pendientes.length) candidatos.push({ p, cliente, pip, mov, pendientes, finalizado: enCurso === -1 });
    }
    candidatos.sort((a, b) => b.mov - a.mov); // primero los más recientes
    const porPersona = {}, mensajes = [];
    for (const { p, cliente, pip, mov, pendientes, finalizado } of candidatos) for (const id of new Set(lista(p.responsable_id))) {
        const u = usu.get(id), numero = whatsapp(u?.telefono);
        if (!u || u.is_suspended || !numero || (porPersona[id] || 0) >= MAX_POR_VENDEDOR) continue;
        porPersona[id] = (porPersona[id] || 0) + 1;
        const dias = Math.floor((ahora - mov) / DIA), aviso = Math.max(...pendientes.map(f => f.veces)) + 1;
        mensajes.push({
            numero, vendedor: `${u.nombre || ''} ${u.apellido || ''}`.trim(), proyecto_id: p.id, fases: pendientes.map(f => f.id), aviso,
            texto: [
                '*Falta información en las Fases de un cliente*', '',
                `Hola ${String(u.nombre || '').trim().split(' ')[0]}, tu cliente *${String(cliente.nombre || '').trim()}* ${finalizado ? 'aparece como finalizado, pero' : `lleva ${dias} días sin movimiento y`} todavía no se ha completado esta información en la sección de Fases:`, '',
                ...pendientes.flatMap(f => [`*${f.nombre}*${f.leToca ? ` (le toca a: ${f.leToca})` : ''}`, ...f.falta.map(x => `• ${x}`), '']),
                `Complétala aquí para que el proyecto${pip?.nombre ? ` de ${pip.nombre}` : ''} ${finalizado ? 'quede completo' : 'siga avanzando'}:`,
                `https://renewgroup.site/index.html?deepProyecto=${encodeURIComponent(p.id)}&deepCliente=${encodeURIComponent(p.cliente_id)}`, '',
                `_Recordatorio ${aviso} de ${MAX_AVISOS}_`,
            ].join('\n'),
        });
    }
    return mensajes;
}

function montarRecordatoriosFases(app, { supabase, autorizado }) {
    const leer = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data || []; };
    const todas = async (tabla, columnas) => {
        const out = [];
        for (let i = 0; ; i += 1000) { const d = await leer(supabase.from(tabla).select(columnas).order('id').range(i, i + 999)); out.push(...d); if (d.length < 1000) return out; }
    };
    const porIds = async (tabla, columnas, col, ids) => {
        const out = [];
        for (let i = 0; i < ids.length; i += 40) out.push(...await leer(supabase.from(tabla).select(columnas).in(col, ids.slice(i, i + 40))));
        return out;
    };
    const permiso = (req, res, next) => (autorizado(req) ? next() : res.status(401).json({ error: 'Token incorrecto: debe ser el mismo AGENTE_TOKEN del servidor' }));

    // Los mensajes que toca enviar. Pedirlos no cuenta como enviado.
    app.get('/api/fases/recordatorios', permiso, async (req, res) => {
        try {
            const { data: enviados, error } = await supabase.from('fases_recordatorios').select('proyecto_id, fase_id, veces, ultimo');
            // Sin la tabla no se sabría cuántas veces se avisó: mejor no enviar nada
            if (error) return res.status(503).json({ error: 'Falta ejecutar supabase_fases_recordatorios.sql en Supabase (' + error.message + ')' });
            const [todos, fases, campos, usuarios, pipelines] = await Promise.all([
                todas('proyectos_dinamicos', 'id, cliente_id, pipeline_id, fase_id, responsable_id, tecnico_id, estado, fecha, actividad, ultima_actividad'),
                todas('admin_fases', 'id, pipeline_id, nombre, orden, rol_encargado'), todas('admin_campos_formulario', 'id, fase_id, etiqueta, tipo, opciones'),
                todas('usuarios', 'id, nombre, apellido, telefono, is_suspended'), todas('admin_pipelines', 'id, nombre')]);
            const ahora = Date.now();
            const proyectos = todos.filter(p => ahora - (ultimoMovimiento(p) || 0) <= DIAS_MAXIMO * DIA);
            const [respuestas, clientes] = await Promise.all([
                porIds('respuestas_dinamicas', 'proyecto_id, campo_id, valor', 'proyecto_id', proyectos.map(p => p.id)),
                porIds('clientes_maestro', 'id, nombre, macro_estado, adjuntos_oficina', 'id', [...new Set(proyectos.map(p => p.cliente_id).filter(Boolean))])]);
            res.json({ mensajes: armarRecordatorios({ proyectos, fases, campos, respuestas, clientes, usuarios, pipelines, enviados: enviados || [] }, ahora) });
        } catch (e) {
            console.error('[FASES] recordatorios:', e.message);
            res.status(500).json({ error: e.message });
        }
    });

    // n8n confirma que el WhatsApp salió
    app.post('/api/fases/recordatorios/enviado', permiso, async (req, res) => {
        try {
            const proyecto_id = String(req.body?.proyecto_id || ''), fases = lista(req.body?.fases);
            if (!proyecto_id || !fases.length) return res.status(400).json({ error: 'Faltan datos' });
            const antes = await leer(supabase.from('fases_recordatorios').select('proyecto_id, fase_id, veces, ultimo').eq('proyecto_id', proyecto_id));
            // Si el proyecto tiene dos vendedores salen dos mensajes, pero es un solo recordatorio
            const filas = fases.map(fase_id => ({ fase_id, a: antes.find(x => x.fase_id === fase_id) })).filter(({ a }) => !a || Date.now() - Date.parse(a.ultimo) > HORA)
                .map(({ fase_id, a }) => ({ proyecto_id, fase_id, veces: (a?.veces || 0) + 1, ultimo: new Date().toISOString() }));
            if (filas.length) await leer(supabase.from('fases_recordatorios').upsert(filas, { onConflict: 'proyecto_id,fase_id' }).select());
            res.json({ success: true });
        } catch (e) {
            console.error('[FASES] enviado:', e.message);
            res.status(500).json({ error: e.message });
        }
    });
}

module.exports = { armarRecordatorios, faltaEnFase, ultimoMovimiento, montarRecordatoriosFases };
