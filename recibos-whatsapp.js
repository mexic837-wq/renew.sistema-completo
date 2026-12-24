// Recibos de pago que llegan a los grupos de WhatsApp donde está RenewIA.
// El flujo de n8n (n8n/recibos-whatsapp.json) manda aquí cada PDF o foto de esos grupos. Se lee el recibo, se busca
// al trabajador y al cliente por su nombre y se guarda en Recibos. Solo si no hay duda de qué cliente
// y qué proyecto es, se pone también en el proyecto y en la ficha; con cualquier duda queda solo en Recibos.
const crypto = require('crypto');

const GRUPOS = {
    '120363040004120258@g.us': { nombre: 'PAGOS AGUA ANALISTAS', dpto: 'water', tipo: 'vendedor' },
    '120363403079699517@g.us': { nombre: 'PAGOS INSTALADORES', dpto: null, tipo: 'tecnico' }, // el departamento sale del recibo o del proyecto
    '120363218591509386@g.us': { nombre: 'PAGOS RENEW SOLAR', dpto: 'solar', tipo: 'vendedor' },
    '120363403671780928@g.us': { nombre: 'PAGO HOME IMPROVEMENT', dpto: 'home', tipo: 'vendedor' },
};

// ── Lectura ──
const RE_FECHA = /\b(\d{1,2})\/(\d{1,2})\/(20\d{2}|\d{2})\b/;
/** Fecha del recibo. Unos vienen mes/día y otros día/mes: vale la que queda más cerca de cuando llegó. */
function aFecha(txt, llego = new Date()) {
    const m = String(txt || '').match(RE_FECHA);
    if (!m) return null;
    const ano = m[3].length === 2 ? '20' + m[3] : m[3];
    const ops = [[m[1], m[2]], [m[2], m[1]]].filter(([mes, dia]) => mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31)
        .map(([mes, dia]) => `${ano}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`).filter(f => !isNaN(new Date(f)));
    const lejos = (f) => Math.abs(new Date(f) - llego);
    return ops.sort((x, y) => lejos(x) - lejos(y))[0] || null;
}
const aMonto = (txt) => {
    const m = String(txt || '').match(/-?\d[\d,]*(?:\.\d+)?/);
    const n = m ? Number(m[0].replace(/,/g, '')) : NaN;
    return isNaN(n) ? null : n;
};
const limpio = (v) => String(v || '').replace(/\s+/g, ' ').trim();

/** Datos de un recibo de Renew a partir del texto del PDF. null = no es un recibo. */
function leerRecibo(texto, llego) {
    const lineas = String(texto || '').split('\n').map(l => l.trim()).filter(l => l && !/^-- \d+ of \d+ --$/.test(l));
    const todo = lineas.join('\n');
    if (!/^RECIBO\b/m.test(todo) && !/^RECIPIENT:/m.test(todo)) return null;
    // Valor a la derecha de la etiqueta, en la misma línea
    const campo = (re) => {
        for (const l of lineas) { const m = l.match(re); if (m) return limpio(l.slice(m.index + m[0].length).split('\t').map(limpio).find(Boolean)); }
        return '';
    };
    const servicios = !/^RECIBO\b/m.test(todo); // "RECIPIENT": pago de servicios, sin cliente
    let trabajador = campo(/^(INSTALLER NAME|MANAGER|CONSULTOR|RECIPIENT|ANALISTA)\s*:?/i);
    const iRep = lineas.findIndex(l => /^SALES REPRESENTATIVE/i.test(l));
    if (iRep >= 0) {
        // El nombre va en el renglón de abajo, junto a la fecha de la transferencia
        const sig = lineas[iRep + 1] || '';
        if (!/^CUSTOMER NAME/i.test(sig)) trabajador = limpio(sig.split('\t')[0].replace(RE_FECHA, ''));
        if (!trabajador || /^\d+$/.test(trabajador)) trabajador = limpio(lineas[iRep].replace(/SALES REPRESENTATIVE|CHECK NUMBER:?|TRANSFER:?/gi, '').replace(RE_FECHA, ''));
    }
    const clientes = [];
    if (!servicios) lineas.forEach(l => {
        const m = l.match(/^(CUSTOMER NAME(?:\s*\d)?|PROYECTO NOMBRE|CLIENTE\/VENDEDOR)\s*:?/i);
        const v = m && limpio(l.slice(m[0].length));
        if (v) clientes.push(v);
    });
    const total = () => {
        for (const re of [/^GRAND TOTAL/i, /^TOTAL A RECIBIR/i, /^TOTAL PRICE/i, /^TOTAL:/i]) {
            const i = lineas.findIndex(l => re.test(l));
            if (i < 0) continue;
            const aqui = aMonto(lineas[i].replace(re, ''));
            if (aqui !== null) return aqui;
            const abajo = lineas.slice(i + 1, i + 4).find(l => /^\$?\s*-?[\d,]+(\.\d+)?$/.test(l)); // "TOTAL:" y el valor más abajo
            if (abajo) return aMonto(abajo);
        }
        return null;
    };
    const conFecha = lineas.filter(l => RE_FECHA.test(l));
    const pagos = conFecha.filter(l => /^PAGO M\d/i.test(l) && /pagado/i.test(l));
    const linea = (iRep >= 0 && conFecha.find(l => l === lineas[iRep] || l === lineas[iRep + 1])) || pagos.at(-1) || conFecha.find(l => /^DATE:/i.test(l)) || conFecha[0];
    return {
        trabajador, clientes, monto: total(), fecha: aFecha(linea, llego), servicios,
        direccion: servicios ? '' : campo(/^ADDRESS\s*:/i),
        concepto: servicios ? limpio((lineas[lineas.findIndex(l => /^DESCRIPTION/i.test(l)) + 1] || '').replace(/\$?[\d,]+\.\d\d$/, '')) : '',
        solar: /solar panel|TAMANO SISTEMA/i.test(todo),
        instalador: /INSTALLER NAME/i.test(todo),
    };
}

// ── Nombres ──
const palabras = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\([^)]*\)/g, ' ').replace(/\b(m[12]|partner|de|del|la|las|los|y)\b/g, ' ').split(/[^a-z]+/).filter(p => p.length > 1);
const contiene = (a, b) => b.every(p => a.includes(p));
function distancia(a, b) {
    let f = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const g = [i];
        for (let j = 1; j <= b.length; j++) g[j] = Math.min(f[j] + 1, g[j - 1] + 1, f[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        f = g;
    }
    return f[b.length];
}
const casi = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && distancia(a, b) <= (Math.max(a.length, b.length) >= 7 ? 2 : 1));
const casiContiene = (a, b) => b.every(p => a.some(q => casi(p, q)));

/**
 * Candidatos de una lista con ese nombre: igual → uno contiene al otro → escrito parecido.
 * nivel: 'igual' | 'parte' | 'parecido' | null. Siempre se piden al menos nombre y apellido.
 */
function buscarNombre(nombre, lista, textoDe) {
    const q = palabras(nombre);
    if (q.length < 2) return { nivel: null, hay: [] };
    const con = lista.map(x => [x, palabras(textoDe(x))]).filter(([, p]) => p.length >= 2);
    const pasos = [
        ['igual', (p) => p.length === q.length && contiene(p, q) && contiene(q, p)],
        ['parte', (p) => contiene(p, q) || contiene(q, p)],
        ['parecido', (p) => (p.length <= q.length ? casiContiene(q, p) : casiContiene(p, q))],
    ];
    for (const [nivel, f] of pasos) {
        const hay = con.filter(([, p]) => f(p)).map(([x]) => x);
        if (hay.length) return { nivel, hay };
    }
    return { nivel: null, hay: [] };
}

// ── A quién y a qué proyecto corresponde ──
const nombreUsuario = (u) => `${u.nombre || ''} ${u.apellido || ''}`;
const ids = (v) => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
const numeros = (n) => (String(n || '').replace(/\([^)]*\)/g, ' ').replace(/\bM[12]\b/gi, ' ').match(/\d+/g) || []).join(' ');
const unico = (l, ...filtros) => { // aplica cada filtro solo si deja a alguien
    for (const f of filtros) { if (l.length < 2) break; const q = l.filter(f); if (q.length) l = q; }
    return l.length === 1 ? l[0] : null;
};
const mismaCasa = (a, b) => { // número de la casa + primera palabra de la calle
    const k = (d) => (String(d || '').toLowerCase().match(/^\s*(\d+)\s+([a-z0-9]+)/) || []).slice(1).join(' ');
    return !!k(a) && k(a) === k(b);
};

function buscarTrabajador(nombre, tipo, usuarios, recibos) {
    const { hay } = buscarNombre(nombre, usuarios, nombreUsuario);
    const conRecibos = new Set(recibos.map(r => String(r.trabajador_id)));
    const esTec = (u) => /t[eé]cnico|instalador/i.test(String(u.rol));
    // Hay personas con dos cuentas: la activa, la de su oficio y la que ya tiene recibos
    return unico(hay, u => !u.is_suspended, u => (tipo === 'tecnico') === esTec(u), u => conRecibos.has(String(u.id)));
}

/** { cliente, proyecto, motivo }. Sin cliente o sin proyecto cuando hay cualquier duda. */
function buscarCliente(nombre, { trabajador, dpto, direccion, clientes, proyectos, pipelines }) {
    const { nivel, hay } = buscarNombre(nombre, clientes, c => c.nombre);
    if (!hay.length) return { motivo: `No hay un cliente llamado "${nombre}"` };
    const deCliente = (c) => proyectos.filter(p => String(p.cliente_id) === String(c.id));
    const suyo = (x) => !!trabajador && [x.vendedor_asignado_id, x.responsable_id, x.tecnico_id].some(v => ids(v).includes(String(trabajador.id)));
    const lleva = (c) => suyo(c) || deCliente(c).some(suyo);
    const confirma = (c) => lleva(c) || mismaCasa(c.direccion, direccion);

    // "Marco Muniz 3" no es "Marco Muniz": el número distingue ventas
    let lista = hay.filter(c => numeros(c.nombre) === numeros(nombre));
    if (!lista.length) return { motivo: `"${nombre}" no coincide con el número de "${hay[0].nombre}"` };
    // Nombre incompleto o mal escrito: solo vale si además es cliente de ese trabajador o coincide la dirección
    if (nivel !== 'igual') lista = lista.filter(confirma);
    if (!lista.length) return { motivo: `"${nombre}" se parece a "${hay[0].nombre}", sin nada más que lo confirme` };
    const cliente = lista.length === 1 ? lista[0] : unico(lista, c => mismaCasa(c.direccion, direccion), lleva);
    if (!cliente) return { motivo: `Hay ${lista.length} clientes llamados "${nombre}"` };

    const esDpto = (p) => !dpto || new RegExp(dpto, 'i').test(pipelines.find(x => x.id === p.pipeline_id)?.nombre || p.pipeline_id || '');
    const proys = deCliente(cliente).filter(esDpto);
    if (!proys.length) return { cliente, motivo: 'El cliente no tiene proyecto' };
    const proyecto = proys.length === 1 ? proys[0] : unico(proys, suyo);
    return proyecto ? { cliente, proyecto } : { cliente, motivo: 'El cliente tiene varios proyectos' };
}

// ── Servidor ──
const EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
async function textoPdf(buffer) {
    const { PDFParse } = require('pdf-parse');
    const p = new PDFParse({ data: new Uint8Array(buffer) });
    try { return (await p.getText()).text || ''; } finally { await p.destroy(); }
}

function montarRecibosWhatsapp(app, { supabase, autorizado }) {
    const falla = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
    const todas = async (tabla, columnas) => {
        const out = [];
        for (let i = 0; ; i += 1000) {
            const data = falla(await supabase.from(tabla).select(columnas).order('id').range(i, i + 999)) || [];
            out.push(...data);
            if (data.length < 1000) return out;
        }
    };
    const sumar = (v, url) => (ids(v).includes(url) ? v : [...ids(v), url].join(','));

    /** Pone el recibo en la fase del proyecto (si tiene campo para eso) y en la ficha del cliente. */
    async function vincular({ cliente, proyecto }, url, tipo) {
        let enFase = false;
        if (proyecto) {
            const [fases, campos] = await Promise.all([todas('admin_fases', 'id, pipeline_id'), todas('admin_campos_formulario', 'id, fase_id, etiqueta, tipo')]);
            const suyas = new Set(fases.filter(f => f.pipeline_id === proyecto.pipeline_id).map(f => f.id));
            const campo = campos.find(c => suyas.has(c.fase_id) && /recibo/i.test(c.etiqueta) && !/comprobante/i.test(c.etiqueta)
                && (tipo === 'tecnico' ? /t[eé]cnico|instalador/i : /vendedor|representante/i).test(c.etiqueta));
            if (campo) {
                const [prev] = falla(await supabase.from('respuestas_dinamicas').select('id, valor').eq('proyecto_id', proyecto.id).eq('campo_id', campo.id)) || [];
                if (!prev) falla(await supabase.from('respuestas_dinamicas').insert({ id: `resp_wa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, proyecto_id: proyecto.id, campo_id: campo.id, valor: url }));
                else if (!String(prev.valor || '').startsWith('data:')) falla(await supabase.from('respuestas_dinamicas').update({ valor: sumar(prev.valor, url) }).eq('id', prev.id));
                enFase = true;
            }
        }
        // Se vuelve a leer la ficha justo antes de guardarla, para no pisar otros cambios
        const [c] = falla(await supabase.from('clientes_maestro').select('adjuntos_oficina').eq('id', cliente.id)) || [];
        const adj = c?.adjuntos_oficina && typeof c.adjuntos_oficina === 'object' && !Array.isArray(c.adjuntos_oficina) ? c.adjuntos_oficina : {};
        const clave = tipo === 'tecnico' ? 'recibo_tecnico_url' : 'recibo_vendedor_url';
        const nuevo = { ...adj, [clave]: sumar(adj[clave], url), recibo_url: sumar(adj.recibo_url, url) };
        falla(await supabase.from('clientes_maestro').update({ adjuntos_oficina: nuevo }).eq('id', cliente.id));
        return enFase;
    }

    async function procesar({ mensajeId, grupo, base64, mime, fecha, lectura }) {
        const g = GRUPOS[grupo];
        if (!g) return { estado: 'ignorado', motivo: 'Ese grupo no es de recibos' };
        const ext = EXT[String(mime || '').split(';')[0].trim()];
        if (!ext) return { estado: 'ignorado', motivo: 'No es PDF ni foto' };
        const id = 'wa_' + String(mensajeId || '').replace(/[^\w-]/g, '');
        const buffer = Buffer.from(String(base64 || '').replace(/^data:[^,]*,/, ''), 'base64');
        if (id === 'wa_' || !buffer.length) return { estado: 'ignorado', motivo: 'Mensaje sin archivo' };

        const recibos = await todas('recibos_pagos', 'id, trabajador_id, trabajador_nombre, cliente_nombre, fecha_recibo, pdf_url, datos_json');
        const hash = crypto.createHash('sha256').update(buffer).digest('hex');
        const visto = recibos.find(r => r.id === id || r.datos_json?.hash === hash);
        if (visto) return { estado: 'ya_estaba', recibo: visto.id };

        // 1. Leer: el texto del PDF; si es una foto o un PDF escaneado, lo que leyó la IA en n8n
        const llego = fecha && !isNaN(new Date(fecha)) ? new Date(fecha) : new Date();
        const texto = ext === 'pdf' ? await textoPdf(buffer).catch((e) => { console.error('[RECIBOS WHATSAPP] PDF sin leer:', e.message); return ''; }) : '';
        let l;
        if (texto.replace(/-- \d+ of \d+ --/g, '').trim().length > 30) l = leerRecibo(texto, llego);
        else if (!lectura) return { estado: 'necesita_ia' };
        else if (lectura.es_recibo === true) l = {
            trabajador: limpio(lectura.trabajador), clientes: (Array.isArray(lectura.clientes) ? lectura.clientes : []).map(limpio).filter(Boolean),
            monto: aMonto(lectura.monto), fecha: aFecha(lectura.fecha, llego), direccion: limpio(lectura.direccion), concepto: limpio(lectura.concepto),
            instalador: lectura.instalador === true, solar: false, servicios: !(lectura.clientes || []).length,
        };
        if (!l) return { estado: 'ignorado', motivo: 'No es un recibo de pago' };

        // 2. ¿De quién es y de qué cliente?
        const tipo = l.servicios ? 'vendedor' : g.tipo === 'vendedor' && l.instalador && g.dpto !== 'solar' ? 'tecnico' : g.tipo;
        const dpto = l.servicios ? 'otro' : g.dpto || (l.solar ? 'solar' : null);
        const [usuarios, clientes, proyectos, pipelines] = await Promise.all([
            todas('usuarios', 'id, nombre, apellido, rol, is_suspended'), todas('clientes_maestro', 'id, nombre, vendedor_asignado_id, direccion'),
            todas('proyectos_dinamicos', 'id, cliente_id, pipeline_id, responsable_id, tecnico_id'), todas('admin_pipelines', 'id, nombre')]);
        const trabajador = buscarTrabajador(l.trabajador, tipo, usuarios, recibos);
        // Un instalador puede cobrar varios clientes en el mismo recibo
        const nombres = l.clientes.flatMap(n => n.split(/\s*[,;&+]\s*|\s+-\s+/)).filter(Boolean);
        const hallados = nombres.map(n => ({ nombre: n, ...buscarCliente(n, { trabajador, dpto, direccion: l.direccion, clientes, proyectos, pipelines }) }));

        // 3. ¿Ya lo subieron a mano? Misma persona, monto y cliente en los mismos días
        const nombreCli = l.servicios ? l.concepto || 'Servicios' : nombres.join(', ');
        const dia = l.fecha || llego.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
        const repetido = l.monto && trabajador && recibos.find(r => String(r.trabajador_id) === String(trabajador.id) && Math.abs(Number(r.datos_json?.grand_total) - l.monto) < 1
            && Math.abs(new Date(r.fecha_recibo) - new Date(dia)) <= 4 * 864e5 && r.pdf_url
            && (l.servicios || palabras(nombres[0]).every(p => palabras(r.cliente_nombre).includes(p))));

        // 4. Guardar el archivo, ponerlo donde va y, al final, registrarlo (si algo falla antes, se reintenta entero)
        const url = repetido ? ids(repetido.pdf_url)[0] : `/api/storage-proxy/archivos_renew/hr-recibos/${id}.${ext}`;
        if (!repetido) {
            const { error } = await supabase.storage.from('archivos_renew').upload(`hr-recibos/${id}.${ext}`, buffer, { contentType: mime.split(';')[0], upsert: true });
            if (error) throw new Error('No se pudo guardar el archivo: ' + error.message);
        }
        const seguros = hallados.filter(h => h.cliente);
        for (const h of seguros) h.enFase = await vincular(h, url, tipo);
        const detalle = hallados.map(h => ({ cliente: h.cliente?.nombre || h.nombre, proyecto: h.proyecto?.id || null, en_fase: !!h.enFase, ...(h.motivo && { motivo: h.motivo }) }));
        const conProyecto = seguros.filter(h => h.proyecto);
        const estado = conProyecto.length ? 'en_proyecto' : seguros.length ? 'en_ficha' : 'en_recibos';
        const resumen = { estado, trabajador: trabajador ? nombreUsuario(trabajador).trim() : null, leido: l.trabajador, monto: l.monto, fecha: dia, clientes: detalle };
        if (repetido) return { ...resumen, ya_estaba: true, recibo: repetido.id };

        const dptoDe = (p) => (pipelines.find(x => x.id === p?.pipeline_id)?.nombre || '').match(/solar|home/i)?.[0].toLowerCase() || 'water';
        falla(await supabase.from('recibos_pagos').insert({
            id, tipo,
            proyecto_id: nombres.length === 1 && conProyecto.length ? conProyecto[0].proyecto.id : null,
            trabajador_id: trabajador?.id || null,
            trabajador_nombre: trabajador ? nombreUsuario(trabajador).trim() : l.trabajador || 'Sin identificar',
            cliente_nombre: nombres.length === 1 && seguros.length ? seguros[0].cliente.nombre : nombreCli,
            direccion: (nombres.length === 1 && seguros[0]?.cliente.direccion) || l.direccion || null,
            fecha_recibo: dia, pdf_url: url, created_at: new Date().toISOString(),
            datos_json: {
                grand_total: l.monto, ...(tipo === 'tecnico' && { total_price: l.monto }), subtipo: l.servicios ? 'oficina' : tipo, dpto: dpto || dptoDe(conProyecto[0]?.proyecto),
                source: 'whatsapp', grupo: g.nombre, hash, detalle,
            },
        }));
        return { ...resumen, recibo: id };
    }

    let cola = Promise.resolve(); // uno a la vez: dos recibos del mismo cliente no se pisan
    app.post('/api/recibos/whatsapp', (req, res) => {
        if (!process.env.AGENTE_TOKEN) return res.status(503).json({ error: 'Falta AGENTE_TOKEN en el .env del servidor' });
        if (!autorizado(req)) return res.status(401).json({ error: 'Token incorrecto: debe ser el mismo AGENTE_TOKEN del servidor' });
        cola = cola.then(() => procesar(req.body || {})).then(r => {
            console.log('[RECIBOS WHATSAPP]', req.body?.mensajeId, r.estado, r.motivo || '');
            res.json(r);
        }).catch(e => {
            console.error('[RECIBOS WHATSAPP]', e);
            res.status(500).json({ error: e.message });
        });
    });
}

module.exports = { GRUPOS, leerRecibo, buscarNombre, buscarCliente, buscarTrabajador, montarRecibosWhatsapp };
