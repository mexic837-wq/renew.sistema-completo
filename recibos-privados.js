// Privacidad de los recibos de pago: Admin, CEO y managers ven todos; el supervisor ("Manager de Venta"),
// los suyos y los de su equipo (equipo_ids); los demás, solo los suyos.
// El dueño de un recibo sale de "recibos_pagos" (trabajador_id) según su archivo. Lo que no es suyo
// no se le envía, y si guarda el cliente o el proyecto se conserva lo que no podía ver.
const PRIVADO = 'Recibo privado'; // lo que recibe en el campo de la fase quien no puede ver ese recibo
const CLAVES = ['recibo_url', 'recibo_vendedor_url', 'recibo_tecnico_url'];

const lista = (v) => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
const sinMarca = (v) => lista(v).filter(s => s !== PRIVADO);
const archivo = (url) => String(url).split('?')[0].split('/').pop();
const esUrl = (v) => /^(https?:|\/api\/|\/uploads\/|data:)/.test(v);
const objeto = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const esCampoRecibo = (c) => /recibo/i.test(c?.etiqueta || '') && !/comprobante/i.test(c?.etiqueta || '');

/** IDs de los trabajadores cuyos recibos puede ver el usuario. null = todos. */
function trabajadoresVisibles(usuario) {
    if (!usuario) return [];
    const roles = (Array.isArray(usuario.rol) ? usuario.rol : String(usuario.rol || '').split(',')).map(r => String(r).toLowerCase().trim());
    const esSupervisor = (r) => /supervis/.test(r) || /^manager de ventas?$/.test(r);
    if (roles.some(r => /\b(admin|administrador|ceo)\b/.test(r) || (/\bmanager\b/.test(r) && !esSupervisor(r)))) return null;
    const equipo = roles.some(esSupervisor) && Array.isArray(usuario.equipo_ids) ? usuario.equipo_ids : [];
    return [...new Set([usuario.id, ...equipo].map(String))];
}

/** Devuelve las funciones para una persona. recibos: filas de recibos_pagos; campos: admin_campos_formulario; ids: trabajadoresVisibles. */
function filtroRecibos(recibos, campos, ids) {
    const visibles = new Set((ids || []).map(String));
    const deVisible = (r) => !!r?.trabajador_id && visibles.has(String(r.trabajador_id));
    const duenos = new Map();
    // Un recibo de la sección "Recibos" manda sobre el registro automático de una subida (rec_up_…)
    const subida = (r) => String(r.id || '').startsWith('rec_up_');
    const originales = new Set((recibos || []).filter(r => !subida(r)).flatMap(r => lista(r.pdf_url)).map(archivo));
    (recibos || []).forEach(r => lista(r.pdf_url).forEach(u => {
        const k = archivo(u);
        if (subida(r) && originales.has(k)) return;
        if (!duenos.has(k)) duenos.set(k, new Set());
        duenos.get(k).add(String(r.trabajador_id || ''));
    }));
    const camposRecibo = new Set((campos || []).filter(esCampoRecibo).map(c => String(c.id)));
    const comprobantes = new Set((campos || []).filter(c => /comprobante/i.test(c?.etiqueta || '')).map(c => String(c.id))); // pago del cliente: lo ven todos
    const mio = (url) => [...(duenos.get(archivo(url)) || [])].some(id => id && visibles.has(id));
    // En un campo de recibo se oculta todo lo ajeno; en otros campos, solo los archivos registrados como recibo
    const oculta = (url, campoId) => esUrl(url) && !mio(url) && !comprobantes.has(String(campoId)) && (camposRecibo.has(String(campoId)) || duenos.has(archivo(url)));
    const tieneRecibo = (r) => typeof r?.valor === 'string' && !r.valor.startsWith('data:') && !r.valor.trim().startsWith('[');

    return {
        mio, deVisible,
        cliente(c) {
            const adj = objeto(c?.adjuntos_oficina);
            if (!adj || !CLAVES.some(k => adj[k])) return c;
            const limpio = { ...adj };
            CLAVES.forEach(k => {
                if (!limpio[k]) return;
                const quedan = lista(limpio[k]).filter(mio);
                if (quedan.length) limpio[k] = quedan.join(','); else delete limpio[k];
            });
            return { ...c, adjuntos_oficina: limpio };
        },
        respuesta(r) {
            if (!tieneRecibo(r)) return r;
            const urls = lista(r.valor), quedan = urls.filter(u => !oculta(u, r.campo_id));
            return quedan.length === urls.length ? r : { ...r, valor: [...quedan, PRIVADO].join(',') };
        },
        /** Al guardar: devuelve el registro con los recibos ajenos que ya estaban (prev). */
        restaurarCliente(rec, prev) {
            if (!objeto(rec?.adjuntos_oficina) && !prev) return rec;
            if (!('adjuntos_oficina' in rec)) return rec;
            const adjPrev = objeto(prev?.adjuntos_oficina) || {};
            const adj = { ...(objeto(rec.adjuntos_oficina) || {}) };
            CLAVES.forEach(k => {
                const ajenos = lista(adjPrev[k]).filter(u => !mio(u));
                if (ajenos.length) adj[k] = [...new Set([...ajenos, ...sinMarca(adj[k])])].join(',');
                else if (adj[k]) adj[k] = sinMarca(adj[k]).join(',');
            });
            return { ...rec, adjuntos_oficina: adj };
        },
        /** Fila de recibos_pagos de otra persona (alguien le sube el recibo): se suma, no se reemplaza. */
        restaurarRecibo(rec, prev) {
            const pdf_url = 'pdf_url' in rec ? { pdf_url: sinMarca(rec.pdf_url).join(',') || null } : {};
            if (!prev || deVisible(prev)) return { ...rec, ...pdf_url };
            const urls = [...new Set([...lista(prev.pdf_url), ...sinMarca(rec.pdf_url)])];
            return { ...rec, trabajador_id: prev.trabajador_id || rec.trabajador_id, pdf_url: urls.join(',') || null, datos_json: { ...(objeto(prev.datos_json) || {}), ...(objeto(rec.datos_json) || {}) } };
        },
        restaurarRespuesta(rec, prev) {
            if (!('valor' in rec)) return rec;
            const nuevas = tieneRecibo(rec) ? lista(rec.valor).filter(v => v !== PRIVADO) : null;
            const ajenos = tieneRecibo(prev) ? lista(prev.valor).filter(u => oculta(u, prev.campo_id)) : [];
            if (!nuevas || (!ajenos.length && nuevas.length === lista(rec.valor).length)) {
                return ajenos.length && !nuevas ? { ...rec, valor: ajenos.join(',') } : rec;
            }
            return { ...rec, valor: [...new Set([...ajenos, ...nuevas.filter(v => esUrl(v) || !ajenos.length)])].join(',') };
        },
    };
}

module.exports = { filtroRecibos, trabajadoresVisibles, PRIVADO, CLAVES_RECIBO: CLAVES };
