// Base de datos, sesión y WhatsApp simulados para probar referidos.js sin tocar producción.
// Lo usan scripts/test_referidos.js y scripts/demo_referidos.js.
const path = require('path');
const express = require('express');
const { iniciarReferidos, direccionPagina } = require('../referidos.js');

const UNICOS = { referidores: [['telefono'], ['codigo']], referidos_premios: [['proyecto_id']], referidos_premios_mes: [['mes']] };
const VACIAS = { referidos: { estado: 'Registrado' }, referidos_premios: { estado: 'Por aprobar', opcion: null, anulado_auto: false }, referidos_codigos: { intentos: 0 } };

function baseFalsa(db) {
    const tabla = (t) => (db[t] = db[t] || []);
    const choca = (t, f) => (UNICOS[t] || []).some(cs => tabla(t).some(x => cs.every(c => x[c] === f[c])))
        || (t === 'referidos' && f.estado !== 'No cuenta' && tabla(t).some(x => x.telefono === f.telefono && x.estado !== 'No cuenta'));
    return { from(t) {
        const q = { fs: [], op: 'select', max: Infinity, desde: 0 };
        const f = (fn) => { q.fs.push(fn); return api; };
        const correr = async () => {
            await new Promise(r => setImmediate(r));
            const cumple = (x) => q.fs.every(fn => fn(x));
            if (q.op === 'insert' || q.op === 'upsert') {
                for (const fila of [].concat(q.datos)) {
                    const i = q.op === 'upsert' ? tabla(t).findIndex(x => x[q.clave] === fila[q.clave]) : -1;
                    if (i >= 0) Object.assign(tabla(t)[i], fila);
                    else if (choca(t, fila)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
                    else tabla(t).push({ ...VACIAS[t], ...structuredClone(fila) });
                }
                return { data: null, error: null };
            }
            let r = tabla(t).filter(cumple);
            if (q.op === 'update') r.forEach(x => Object.assign(x, q.datos));
            if (q.op === 'delete') db[t] = tabla(t).filter(x => !cumple(x));
            r = structuredClone(r.slice(q.desde, q.desde + q.max));
            if (q.cols) r = r.map(x => Object.fromEntries(q.cols.map(c => [c, x[c] ?? null])));
            return { data: q.uno ? r[0] || null : r, error: null };
        };
        const api = {
            select: (c) => { if (c && !/[*(]/.test(c)) q.cols = c.split(',').map(x => x.trim()); return api; }, order: () => api, insert: (d) => { q.op = 'insert'; q.datos = d; return api; },
            upsert: (d, o) => { q.op = 'upsert'; q.datos = d; q.clave = o.onConflict; return api; },
            update: (d) => { q.op = 'update'; q.datos = d; return api; }, delete: () => { q.op = 'delete'; return api; },
            eq: (c, v) => f(x => x[c] === v), neq: (c, v) => f(x => x[c] !== v), in: (c, v) => f(x => v.includes(x[c])), is: (c) => f(x => x[c] == null),
            limit: (n) => { q.max = n; return api; }, range: (a, b) => { q.desde = a; q.max = b - a + 1; return api; },
            maybeSingle: () => { q.uno = true; return api; }, then: (a, b) => correr().then(a, b),
        };
        return api;
    } };
}

function montar({ db = {}, estatico = false } = {}) {
    Object.assign(db, {
        usuarios: [{ id: 'u1', nombre: 'Luis', apellido: 'Pérez', rol: ['Vendedor'], telefono: '8135550101' }, { id: 'u2', nombre: 'Ana', apellido: 'Admin', rol: ['CEO'], telefono: '8135550102' }, { id: 'u3', nombre: 'Marta', apellido: 'Ríos', rol: ['Vendedor'], telefono: '8135550103' }],
        admin_pipelines: [{ id: 'pw', nombre: 'Renew Water' }, { id: 'ps', nombre: 'Renew Solar' }],
        admin_fases: [{ id: 'f1', nombre: 'Aprobación', orden: 1, pipeline_id: 'pw' }, { id: 'f2', nombre: 'Certificado de Instalación', orden: 5, pipeline_id: 'pw' }, { id: 'f3', nombre: 'Comisión', orden: 6, pipeline_id: 'pw' }],
        clientes_maestro: [], proyectos_dinamicos: [], call_center_prospectos: [], ...db,
    });
    const reloj = { ms: Date.now() }, whatsapp = [];
    const app = express();
    app.use(express.json());
    const esAdmin = (u) => /admin|ceo/i.test(String(u.rol));
    // Pase de mentira para el personal: "Bearer u1"
    const requiereSesion = ({ soloAdmin } = {}) => (req, res, next) => {
        const u = db.usuarios.find(x => 'Bearer ' + x.id === req.headers.authorization);
        if (!u) return res.status(401).json({ error: 'Inicia sesión de nuevo' });
        if (soloAdmin && !esAdmin(u)) return res.status(403).json({ error: 'Solo Admin o CEO' });
        req.usuario = u; next();
    };
    // Misma regla que proyTerminado en server.js
    const terminado = (p, fases) => !!p.fecha_cierre || !p.fase_id || p.fase_id === 'f3' || p.estado === 'Completado';
    const motor = iniciarReferidos({
        app, supabase: baseFalsa(db), cron: null, requiereSesion, esAdmin, nombreUsr: (u) => `${u?.nombre || ''} ${u?.apellido || ''}`.trim(), terminado,
        authSecret: 'secreto-de-prueba', publicBaseUrl: 'http://localhost', grupoAdmin: 'grupo', ahora: () => reloj.ms,
        enviarWhatsApp: async (evento, m) => { m.forEach(x => whatsapp.push({ evento, ...x })); return true; },
    });
    if (estatico) { direccionPagina(app); app.use(express.static(path.join(__dirname, '..'))); }
    return { app, db, reloj, whatsapp, ...motor };
}
module.exports = { montar };
