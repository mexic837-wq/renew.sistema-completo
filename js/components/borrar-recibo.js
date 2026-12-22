// Borrar un recibo de pago: el servidor lo quita de la fase, de la ficha del cliente y de "Recibos".
const lista = (v) => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
const CLAVES = ['recibo_url', 'recibo_vendedor_url', 'recibo_tecnico_url'];

export const esCampoRecibo = (etiqueta) => /recibo|pago|comisi|comprobante/i.test(etiqueta || '');

/** Recibo guardado en la ficha del cliente que corresponde a un campo (cada quien el suyo: vendedor o técnico). */
export function reciboDeFicha(meta, etiqueta) {
    if (!meta) return '';
    if (!meta.recibo_vendedor_url && !meta.recibo_tecnico_url) return meta.recibo_url || ''; // fichas antiguas
    if (/vendedor|representante/i.test(etiqueta || '')) return meta.recibo_vendedor_url || '';
    if (/t[eé]cnico|instalador/i.test(etiqueta || '')) return meta.recibo_tecnico_url || '';
    return meta.recibo_url || meta.recibo_vendedor_url || meta.recibo_tecnico_url;
}

/** Todos los recibos de la ficha, sin repetir. */
export const recibosDeFicha = (meta) => [...new Set(CLAVES.flatMap(k => lista(meta?.[k])))];

/** Borra el recibo en el servidor y refleja el cambio en los datos que la app tiene en memoria. */
export async function borrarRecibo(db, clienteId, url) {
    const r = await fetch('/api/recibos/borrar-archivo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clienteId, url }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error || `Error ${r.status}`);
    window.__rsLastLocalWrite = Date.now(); // que la sincronización de fondo no traiga la versión anterior
    const cli = (db.Clientes_Maestro || []).find(c => String(c.id) === String(clienteId));
    if (cli) cli.adjuntos_oficina = out.adjuntos_oficina;
    (out.respuestas || []).forEach(n => {
        const x = (db.Respuestas_Dinamicas || []).find(v => String(v.id) === String(n.id));
        if (x) x.valor = n.valor;
    });
    (out.recibos || []).forEach(n => {
        const i = (db.Recibos_Pagos || []).findIndex(v => String(v.id) === String(n.id));
        if (i < 0) return;
        if (n.pdf_url) db.Recibos_Pagos[i].pdf_url = n.pdf_url;
        else db.Recibos_Pagos.splice(i, 1);
    });
}
