// Variables locales del servidor (.env, no se sube a git): AGENTE_TOKEN, AGENTE_WEBHOOK_URL
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');
const { google } = require('googleapis');
const { PDFDocument, rgb, StandardFonts } = require('pdf-lib');

// ── CONFIGURACIÓN SUPABASE ───────────────
const SUPABASE_URL = 'https://gateway.renewgroup.site';
// URL pública del servidor (para generar URLs de archivos accesibles desde internet)
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || 'https://renewgroup.site';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIiwiaXNzIjoic3VwYWJhc2UiLCJpYXQiOjE3MTI4ODAwMDAsImV4cCI6MjAyODQxNjAwMH0.JlrSkGO6ZyAaaToY0xTLajbLsNuL8kn2QwCI3jrCeFs'; // secret: RenewJWTSuperSecret2026Key32Chars

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false }
});

// Alias para no romper las funciones que ya actualicé
const supabaseStorage = supabase;

const cron = require('node-cron');
const { syncPreciosFromSheets, ordenExcel } = require('./google-sheets-sync.js');
const { filtroRecibos, trabajadoresVisibles, CLAVES_RECIBO } = require('./recibos-privados.js');
const { montarRecibosWhatsapp } = require('./recibos-whatsapp.js');
const { montarRecordatoriosFases } = require('./fases-recordatorios.js');
const { iniciarCreditos } = require('./creditos-protegidos.js');
const { iniciarReferidos, direccionPagina } = require('./referidos.js');
const { iniciarGuardian } = require('./guardian.js');

// Lista de precios, catálogo e inventario = Excel: se sincroniza al arrancar el servidor y cada hora
cron.schedule('0 * * * *', () => syncPreciosFromSheets(supabase));
setTimeout(() => syncPreciosFromSheets(supabase), 10000);

const app = express();
const port = 3010;

// Prevent process from crashing on unhandled errors
process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});
process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception thrown:', err);
});

app.use(cors());
app.use(express.json({ limit: '500mb' })); 
app.use(express.urlencoded({ limit: '500mb', extended: true }));

// La carpeta del proyecto se sirve completa, así que se bloquea todo lo que no es de la web:
// código del servidor, scripts sueltos con claves, SQL, configuración y documentos internos.
const RUTAS_PRIVADAS = [
    /^\/[^/]+\.(js|mjs|cjs|json|sql|sh|ps1|py|yml|yaml|md|txt|diff|patch|xlsx|csv|env)$/i, // archivos sueltos en la raíz
    /^\/(scratch|scripts|n8n|Agente-Renew-Water|node_modules|reportes|uploads_tmp)(\/|$)/i,
    /^\/(CONTRATO-RENEW-WATER|FORMULARIO-RENEW-WATER-main)\/(server\.js|api\/|package|\.env|vercel\.json|README)/i,
    /\/\./, // archivos ocultos (.env, .git, …)
];
const RUTAS_PUBLICAS_RAIZ = new Set(['/manifest.json']);
app.use((req, res, next) => {
    let ruta = req.path;
    try { ruta = decodeURIComponent(ruta); } catch (e) { return res.status(400).end(); }
    if (!RUTAS_PUBLICAS_RAIZ.has(ruta) && RUTAS_PRIVADAS.some(r => r.test(ruta))) return res.status(404).send('Not found');
    next();
});

// Programa de referidos: referidos.renewgroup.site abre su página en la raíz
direccionPagina(app); // renewgroup.site/referidos, sin .html

// Serve static files — JS and HTML always get no-cache so browsers pick up updates immediately
app.use(express.static(path.join(__dirname), {
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.js') || filePath.endsWith('.html') || filePath.endsWith('.css')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
        }
        // El enlace de firma lleva la clave en la dirección: no se comparte con otros sitios ni se incrusta
        if (filePath.endsWith('firmar.html') || filePath.endsWith('referidos.html')) {
            res.setHeader('Referrer-Policy', 'no-referrer');
            res.setHeader('X-Frame-Options', 'DENY');
        }
    }
}));

// ── SESIÓN: login en el servidor con pase firmado (JWT) ──────────────────────
// La contraseña se revisa aquí y nunca sale hacia el navegador. El pase se guarda en
// localStorage ('rs_token') y las rutas protegidas lo piden en "Authorization: Bearer …".
// Secreto: AUTH_SECRET del .env o, si no existe, uno aleatorio guardado en .auth-secret (fuera de git).
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const AUTH_SECRET = (() => {
    if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
    const archivo = path.join(__dirname, '.auth-secret');
    try { return fs.readFileSync(archivo, 'utf8').trim(); } catch (e) { /* se crea abajo */ }
    const nuevo = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(archivo, nuevo, { mode: 0o600 });
    return nuevo;
})();
const SESION_DURACION = '30d';
const ROLES_ADMIN = /\b(admin|administrador|ceo)\b/;

const rolesTexto = (u) => (Array.isArray(u?.rol) ? u.rol.join(' ') : String(u?.rol || '')).toLowerCase();

// Usuario sin contraseña, con las URLs de archivos corregidas (igual que en /api/db)
function usuarioPublico(u) {
    const { password, pass, ...resto } = u || {};
    return {
        ...resto,
        foto:         fixUrl(u.foto),
        w9_url:       fixUrl(u.w9_url || u.w9Url),
        carnet_url:   fixUrl(u.carnet_url || u.carnetUrl),
        contrato_url: fixUrl(u.contrato_url || u.contratoUrl),
    };
}

// Datos personales y de pago de cada trabajador: solo los ven Admin/CEO/RRHH y la propia persona.
// A los demás les llegan sin esos campos (y del cumpleaños solo el mes y el día).
const CAMPOS_PRIVADOS_USUARIO = ['direccion', 'tel_emergencia', 'contacto_emergencia_nombre', 'zelle_nombre', 'zelle_cuenta', 'zelle_tel',
    'banco_nombre', 'banco_cuenta', 'banco_ruta', 'w9_url', 'w9Url', 'carnet_url', 'carnetUrl', 'contrato_url', 'contratoUrl'];
// Lo que el trabajador llena una sola vez desde el portal (después solo Admin/CEO lo cambian)
const CAMPOS_PAGO_USUARIO = ['direccion', 'tel_emergencia', 'contacto_emergencia_nombre', 'zelle_nombre', 'zelle_cuenta', 'zelle_tel',
    'banco_nombre', 'banco_cuenta', 'banco_ruta', 'w9_url', 'carnet_url', 'contrato_url', 'datos_pago_enviado_at'];
const ROLES_VEN_PRIVADOS = /\b(admin|administrador|ceo|rrhh)\b/;
function veDatosPrivados(sesion, u) {
    return !!sesion && (ROLES_VEN_PRIVADOS.test(rolesTexto(sesion)) || String(sesion.id) === String(u && u.id));
}
function usuarioParaSesion(u, sesion) {
    const pub = usuarioPublico(u);
    if (veDatosPrivados(sesion, u)) return pub;
    CAMPOS_PRIVADOS_USUARIO.forEach(k => { delete pub[k]; });
    if (pub.dob) {
        const d = String(pub.dob);
        const m = d.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/) || d.match(/^()(\d{1,2})\/(\d{1,2})/);
        pub.dob = m ? `${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}` : null;
    }
    return pub;
}

// Al guardar usuarios el navegador ya no conoce las contraseñas: si un registro llega sin
// contraseña se conserva la que ya está en la base (si no, el guardado la borraría).
async function conservarPasswords(registros) {
    const sinPassword = registros.filter(u => u.id && !u.password).map(u => u.id);
    if (!sinPassword.length) return registros;
    const { data, error } = await supabase.from('usuarios').select('id, password').in('id', sinPassword);
    if (error) throw new Error('No se pudieron conservar las contraseñas: ' + error.message);
    const actuales = new Map((data || []).map(u => [String(u.id), u.password]));
    return registros.map(u => (u.password ? u : { ...u, password: actuales.get(String(u.id)) ?? null }));
}

// Freno contra adivinar contraseñas: 10 intentos fallidos por IP+correo cada 15 minutos
const intentosLogin = new Map();
const LOGIN_MAX_FALLOS = 10;
const LOGIN_VENTANA_MS = 15 * 60 * 1000;

app.post('/api/login', async (req, res) => {
    try {
        const email = String(req.body?.email || '').trim();
        const password = String(req.body?.password || '');
        if (!email || !password) return res.status(400).json({ error: 'Escribe tu correo y contraseña' });

        const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
        const clave = `${ip}|${email.toLowerCase()}`;
        const ahora = Date.now();
        const reg = intentosLogin.get(clave);
        if (reg && ahora - reg.desde < LOGIN_VENTANA_MS && reg.fallos >= LOGIN_MAX_FALLOS) {
            return res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.' });
        }

        const { data: candidatos, error } = await supabase.from('usuarios').select('*').ilike('email', email);
        if (error) throw error;
        const u = (candidatos || []).find(x => String(x.email || '').toLowerCase() === email.toLowerCase() && (x.password === password || x.pass === password));
        if (!u) {
            const r = reg && ahora - reg.desde < LOGIN_VENTANA_MS ? reg : { desde: ahora, fallos: 0 };
            r.fallos += 1;
            intentosLogin.set(clave, r);
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }
        intentosLogin.delete(clave);
        if (u.is_suspended) return res.status(403).json({ error: 'Tu cuenta ha sido inhabilitada temporalmente. Por favor, contacta a administración.' });

        const token = jwt.sign({ sub: String(u.id) }, AUTH_SECRET, { expiresIn: SESION_DURACION });
        res.json({ user: usuarioPublico(u), token });
    } catch (e) {
        console.error('[API/LOGIN] error:', e.message);
        res.status(500).json({ error: 'No se pudo iniciar sesión. Intenta de nuevo.' });
    }
});

// Middleware: exige un pase válido y un usuario activo. Con soloAdmin, además Admin/CEO.
// El pase se lee de "Authorization: Bearer" o de ?t= (para <img>/<audio>, que no mandan cabeceras).
// Las respuestas 401 llevan "x-sesion: invalida" para que js/auth-fetch.js cierre la sesión y mande al login.
function requiereSesion({ soloAdmin = false } = {}) {
    return async (req, res, next) => {
        const rechazar = (msg) => res.status(401).set('x-sesion', 'invalida').json({ error: msg });
        try {
            const cab = req.headers.authorization || '';
            const token = cab.startsWith('Bearer ') ? cab.slice(7) : String(req.query.t || '');
            if (!token) return rechazar('Inicia sesión de nuevo');
            let datos;
            try { datos = jwt.verify(token, AUTH_SECRET); } catch (e) { return rechazar('Tu sesión expiró. Inicia sesión de nuevo.'); }
            const { data: u, error } = await supabase.from('usuarios').select('id, nombre, apellido, rol, is_suspended, equipo_ids').eq('id', datos.sub).maybeSingle();
            if (error) throw error; // un fallo de la base no debe cerrarle la sesión a nadie
            if (!u || u.is_suspended) return rechazar('Tu cuenta no está activa');
            if (soloAdmin && !ROLES_ADMIN.test(rolesTexto(u))) return res.status(403).json({ error: 'Solo Admin o CEO' });
            req.usuario = u;
            next();
        } catch (e) {
            console.error('[SESION] error:', e.message);
            res.status(500).json({ error: 'Error verificando la sesión' });
        }
    };
}

const esAdmin = (u) => ROLES_ADMIN.test(rolesTexto(u));

// Latido de sesión: cada pestaña abierta lo consulta cada minuto. Si la cuenta se desactivó,
// requiereSesion responde 401 + "x-sesion: invalida" y js/auth-fetch.js cierra la sesión en ese dispositivo.
app.get('/api/sesion', requiereSesion(), (req, res) => res.json({ ok: true }));

// ── Información de pago del trabajador (la completa él mismo con un enlace) ──
// Solo se le pide lo que le falta; lo que ya tiene no lo puede cambiar (eso lo hace Admin/CEO en Renew OS).
const _lleno = (v) => String(v == null ? '' : v).trim().length > 0;
function faltantesPago(u) {
    const f = [];
    const conZelle = _lleno(u.zelle_nombre) && (_lleno(u.zelle_cuenta) || _lleno(u.zelle_tel));
    const conBanco = _lleno(u.banco_nombre) && _lleno(u.banco_cuenta) && _lleno(u.banco_ruta);
    if (!conZelle && !conBanco) f.push('pago');
    if (!_lleno(u.direccion)) f.push('direccion');
    if (!_lleno(u.contacto_emergencia_nombre) || !_lleno(u.tel_emergencia)) f.push('emergencia');
    if (String(u.w9_url || u.w9Url || '').length <= 5) f.push('w9');
    if (String(u.carnet_url || u.carnetUrl || '').length <= 5) f.push('carnet');
    if (String(u.contrato_url || u.contratoUrl || '').length <= 5) f.push('contrato');
    return f;
}

// GET: qué le falta al trabajador que inició sesión
app.get('/api/mi-perfil/pago', requiereSesion(), async (req, res) => {
    try {
        const { data: u, error } = await supabase.from('usuarios').select('*').eq('id', req.usuario.id).maybeSingle();
        if (error || !u) return res.status(500).json({ error: 'No se pudo leer tu perfil' });
        res.json({ faltan: faltantesPago(u), nombre: u.nombre || '' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// POST: guarda solo lo que faltaba (lo que ya estaba lleno no se toca)
app.post('/api/mi-perfil/pago', requiereSesion(), async (req, res) => {
    try {
        const { data: u, error } = await supabase.from('usuarios').select('*').eq('id', req.usuario.id).maybeSingle();
        if (error || !u) return res.status(500).json({ error: 'No se pudo leer tu perfil' });
        const faltan = faltantesPago(u);
        if (!faltan.length) return res.status(409).json({ error: 'Tu información ya está completa. Para cambiarla contacta a administración.' });

        const b = req.body || {};
        const t = (k, max = 200) => String(b[k] == null ? '' : b[k]).trim().slice(0, max);
        const url = (k) => { const v = t(k, 1000); return /^(https?:\/\/|\/)/.test(v) ? v : ''; };
        const cambios = {};
        const sinLlenar = [];
        if (faltan.includes('pago')) {
            const z = { zelle_nombre: t('zelle_nombre', 120), zelle_cuenta: t('zelle_cuenta', 120), zelle_tel: t('zelle_tel', 40) };
            const k = { banco_nombre: t('banco_nombre', 120), banco_cuenta: t('banco_cuenta', 40), banco_ruta: t('banco_ruta', 40) };
            if (z.zelle_nombre && (z.zelle_cuenta || z.zelle_tel)) Object.assign(cambios, z);
            else if (k.banco_nombre && k.banco_cuenta && k.banco_ruta) Object.assign(cambios, k);
            else sinLlenar.push('Zelle o cuenta bancaria');
        }
        if (faltan.includes('direccion')) { const v = t('direccion', 300); if (v) cambios.direccion = v; else sinLlenar.push('dirección'); }
        if (faltan.includes('emergencia')) {
            const n = t('contacto_emergencia_nombre', 120), tel = t('tel_emergencia', 40);
            if (n && tel) Object.assign(cambios, { contacto_emergencia_nombre: n, tel_emergencia: tel }); else sinLlenar.push('contacto de emergencia');
        }
        if (faltan.includes('w9')) { const v = url('w9_url'); if (v) cambios.w9_url = v; else sinLlenar.push('W-9'); }
        if (faltan.includes('carnet')) { const v = url('carnet_url'); if (v) cambios.carnet_url = v; else sinLlenar.push('carnet / ID'); }
        if (faltan.includes('contrato')) { const v = url('contrato_url'); if (v) cambios.contrato_url = v; else sinLlenar.push('contrato'); }
        if (sinLlenar.length) return res.status(400).json({ error: 'Falta: ' + sinLlenar.join(', ') });

        if ('datos_pago_enviado_at' in u) cambios.datos_pago_enviado_at = new Date().toISOString();
        // Con W-9, carnet y contrato completos pasa a Capacitación (igual que al subirlos en Renew OS)
        const w9 = cambios.w9_url || u.w9_url, carnet = cambios.carnet_url || u.carnet_url;
        if (String(w9 || '').length > 5 && String(carnet || '').length > 5 && String(cambios.contrato_url || u.contrato_url || '').length > 5
            && ['Inscrito', 'Faltan Documentos', ''].includes(u.estatus_rrhh || '')) cambios.estatus_rrhh = 'Capacitacion';

        const { error: uErr } = await supabase.from('usuarios').update(cambios).eq('id', u.id);
        if (uErr) return res.status(500).json({ error: 'No se pudo guardar: ' + uErr.message });
        console.log(`[PERFIL-PAGO] ${u.nombre || ''} ${u.apellido || ''} (${u.id}) completó: ${Object.keys(cambios).join(', ')}`);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Préstamos y adelantos: Admin/CEO ven todos; cada trabajador solo los suyos; sin sesión, ninguno.
function filtrarAdelantos(lista, sesion) {
    if (!sesion) return [];
    if (esAdmin(sesion)) return lista;
    return lista.filter(a => String(a.trabajador_id) === String(sesion.id));
}

// Recibos de pago (js y reglas en recibos-privados.js). null = ve todos.
async function filtroRecibosDe(usuario) {
    const ids = trabajadoresVisibles(usuario);
    if (!ids) return null;
    const [rec, cam] = await Promise.all([
        supabase.from('recibos_pagos').select('id, trabajador_id, pdf_url').limit(20000),
        supabase.from('admin_campos_formulario').select('id, etiqueta'),
    ]);
    if (rec.error || cam.error) throw new Error('No se pudieron revisar los recibos. Intenta de nuevo.');
    return filtroRecibos(rec.data, cam.data, ids);
}

const sinRecibosAjenos = async (cliente, usuario) => {
    const filtro = await filtroRecibosDe(usuario);
    return filtro ? filtro.cliente(cliente) : cliente;
};

// Quien no puede ver todos los recibos no recibe los ajenos: al guardar se conservan los que ya estaban.
async function conservarRecibosAjenos(table, records, usuario) {
    if (!['clientes_maestro', 'respuestas_dinamicas', 'recibos_pagos'].includes(table) || !records.length) return records;
    const filtro = await filtroRecibosDe(usuario);
    if (!filtro) return records;
    const ids = [...new Set(records.map(r => r && r.id).filter(Boolean))], previos = new Map();
    const columnas = { clientes_maestro: 'id, adjuntos_oficina', respuestas_dinamicas: 'id, campo_id, valor', recibos_pagos: 'id, trabajador_id, pdf_url, datos_json' }[table];
    for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await supabase.from(table).select(columnas).in('id', ids.slice(i, i + 200));
        if (error) throw new Error('No se pudo guardar sin perder los recibos. Intenta de nuevo.');
        (data || []).forEach(f => previos.set(f.id, f));
    }
    const restaurar = { clientes_maestro: filtro.restaurarCliente, respuestas_dinamicas: filtro.restaurarRespuesta, recibos_pagos: filtro.restaurarRecibo }[table];
    return records.map(r => restaurar(r, previos.get(r.id)));
}

// Calendario: Admin/CEO ven todos los eventos; cada quien solo aquellos en los que participa; sin sesión, ninguno.
function filtrarEventos(lista, sesion) {
    if (!sesion) return [];
    if (esAdmin(sesion)) return lista;
    const idDe = (p) => {
        for (let i = 0; i < 2 && typeof p === 'string'; i++) { try { p = JSON.parse(p); } catch (e) { return ''; } }
        return String(p?.id ?? '');
    };
    return lista.filter(ev => [ev.colaboradores, ev.attendees].some(g => Array.isArray(g) && g.some(p => idDe(p) === String(sesion.id))));
}

// Reglas al guardar usuarios desde una sesión que no es Admin/CEO:
// - Nadie se cambia (ni le cambia a otro) el rol, la suspensión o los permisos.
// - Su propio perfil sí lo puede editar, incluida su contraseña.
// - De otros usuarios solo puede cambiar el rango (lo hace el ascenso automático al avanzar un proyecto).
// - No puede crear usuarios con rol Admin/CEO.
const CAMPOS_PROTEGIDOS = ['rol', 'is_suspended', 'unidades', 'equipo_ids', 'pipeline_ids', 'estatus_rrhh', 'ver_catalogo', 'ver_partners', 'ver_lista_precios'];
async function limitarCambiosUsuarios(registros, sesion) {
    if (esAdmin(sesion)) return registros;
    const ids = registros.map(u => u.id).filter(Boolean);
    const { data, error } = await supabase.from('usuarios').select('*').in('id', ids.length ? ids : ['__ninguno__']);
    if (error) throw new Error('No se pudieron validar los usuarios: ' + error.message);
    const actuales = new Map((data || []).map(u => [String(u.id), u]));
    const permitidos = [];
    for (const u of registros) {
        const actual = actuales.get(String(u.id));
        if (!actual) {
            if (ROLES_ADMIN.test(rolesTexto(u))) { console.warn(`[SEGURIDAD] ${sesion.id} intentó crear un usuario Admin/CEO`); continue; }
            permitidos.push(u);
            continue;
        }
        const resultado = {};
        for (const k of Object.keys(u)) resultado[k] = k in actual ? actual[k] : u[k];
        if (String(u.id) === String(sesion.id)) {
            for (const k of Object.keys(u)) if (!CAMPOS_PROTEGIDOS.includes(k) && !CAMPOS_PAGO_USUARIO.includes(k)) resultado[k] = u[k];
        } else if ('rango' in u) {
            resultado.rango = u.rango;
        }
        permitidos.push(resultado);
    }
    return permitidos;
}

// Tablas que la app nunca toca directamente, y borrado de usuarios solo para Admin/CEO
const TABLAS_SOLO_SERVIDOR = ['creditos_accesos', 'fases_recordatorios', 'agente_auditoria', 'solicitudes_firma', 'servicios_mantenimiento', 'tareas',
    'referidores', 'referidos', 'referidos_premios', 'referidos_config', 'referidos_codigos', 'referidos_premios_mes'];
function tablaProhibida(table, sesion) {
    if (TABLAS_SOLO_SERVIDOR.includes(table)) return 'Esta tabla no se puede modificar desde la app';
    if (table === 'usuarios' && !esAdmin(sesion)) return 'Solo Admin o CEO pueden borrar usuarios';
    if (table === 'rrhh_adelantos' && !esAdmin(sesion)) return 'Solo Admin o CEO pueden gestionar adelantos';
    return null;
}

// Servir archivos subidos localmente (fotos de clientes, anuncios, etc.)
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
    maxAge: '30d' // uploads are content-addressed, safe to cache
}));

// Chunked Upload State
const os = require('os');
const CHUNK_DIR = path.join(os.tmpdir(), 'renew-uploads');
if (!fs.existsSync(CHUNK_DIR)) fs.mkdirSync(CHUNK_DIR, { recursive: true });

// Static files are served above via express.static(__dirname)
// Explicit routes ensure SPAs load correctly for any non-API route
app.get('/admin', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(path.join(__dirname, 'admin.html'));
});
app.get('/app', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(path.join(__dirname, 'index.html'));
});

// ── 1. DATABASE ENDPOINTS (100% SUPABASE) ──

// GET: Reconstruye el objeto DB completo desde Supabase
// Helper: Supabase query with timeout to avoid hanging indefinitely
const fetchWithTimeout = (table, timeoutMs = 30000) => {
    return new Promise(async (resolve) => {
        const timer = setTimeout(() => {
            console.warn(`[SUPABASE TIMEOUT] Table '${table}' did not respond within ${timeoutMs}ms — returning empty.`);
            resolve({ data: [] });
        }, timeoutMs);
        try {
            const { data, error } = await supabase.from(table).select('*');
            clearTimeout(timer);
            if (error) {
                console.error(`[SUPABASE ERROR] table ${table}:`, error);
                resolve({ data: [] });
            } else {
                resolve({ data });
            }
        } catch (e) {
            clearTimeout(timer);
            console.error(`[NETWORK ERROR] table ${table}:`, e);
            resolve({ data: [] });
        }
    });
};

const fixUrl = (url) => {
    if (typeof url !== 'string' || !url) return url;
    // Si ya tiene el proxy o es una URL local, no tocar
    if (url.startsWith('/api/storage-proxy/') || url.startsWith('blob:') || url.startsWith('data:')) return url;
    
    // Forzar el uso del proxy para cualquier URL que contenga la IP de Supabase o el path de storage
    if (url.includes('31.97.') || url.includes('gateway.renewgroup.site') || url.includes('supabase.renewgroup.site') || url.includes('/storage/v1/object/public/')) {
        const parts = url.split('/storage/v1/object/public/');
        const filePath = parts[parts.length - 1];
        return `/api/storage-proxy/${filePath.replace(/^\//, '')}`;
    }
    
    // Convertir localhost a URL pública si existe
    if (url.includes('http://localhost:3010')) {
        return url.replace('http://localhost:3010', PUBLIC_BASE_URL);
    }

    return url;
};

app.get('/api/db', requiereSesion(), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    try {
        const tables = [
            'admin_pipelines', 'admin_fases', 'admin_campos_formulario', 'clientes_maestro', 
            'proyectos_dinamicos', 'respuestas_dinamicas', 'usuarios', 'academia_content', 
            'inventario_global', 'historial_inventario', 'anuncios_corporativos', 'partners_directorio', 'calendario_eventos',
            'recibos_pagos', 'water_productos', 'admin_catalogos', 'admin_meetings', 'admin_meetings_reads', 'mensajes_internos',
            'rrhh_adelantos', 'admin_roles'
        ];
        
        const sesion = req.usuario;
        const results = await Promise.all(tables.map(t => fetchWithTimeout(t)));
        
        // Recibos: Admin/CEO y managers ven todos; supervisores, los de su equipo; los demás, solo los suyos
        const idsRecibos = trabajadoresVisibles(sesion);
        if (idsRecibos) {
            const filtro = filtroRecibos(results[13].data, results[2].data, idsRecibos);
            results[3].data = (results[3].data || []).map(filtro.cliente);
            results[5].data = (results[5].data || []).map(filtro.respuesta);
            results[13].data = (results[13].data || []).filter(filtro.deVisible);
        }

        const maxId = (arr, prefix) => {
            if (!arr || !arr.length) return `${prefix}1`;
            const nums = arr.map(i => {
                if (!i.id || !i.id.startsWith(prefix)) return 0;
                return parseInt(i.id.replace(prefix, ''), 10) || 0;
            });
            return `${prefix}${Math.max(0, ...nums) + 1}`;
        };

        // Mapeo selectivo para reconstruir la estructura rs_admin_db
        const db = {
            Admin_Pipelines:         results[0].data || [],
            Admin_Fases:             results[1].data || [],
            Admin_Campos_Formulario: results[2].data || [],
            Clientes_Maestro:        (results[3].data || []).map(c => {
                let adjOficina = c.adjuntos_oficina || null;
                if (adjOficina && typeof adjOficina === 'object') {
                    Object.keys(adjOficina).forEach(k => {
                        if (typeof adjOficina[k] === 'string') adjOficina[k] = fixUrl(adjOficina[k]);
                    });
                }
                return {
                    ...c,
                    foto: fixUrl(c.foto),
                    id_photo: fixUrl(c.id_photo || c.foto_id),
                    origen_tipo: c.origen_tipo || null,
                    origen_nombre: c.origen_nombre || null,
                    origen_id: c.origen_id || null,
                    vendedor_asignado_id: c.vendedor_asignado_id || null,
                    vendedor_asignado_nombre: c.vendedor_asignado_nombre || null,
                    // ── NUEVAS COLUMNAS (Módulo Clientes v2) ──
                    departamento:       c.departamento       || null,
                    adjunto_id_url:     fixUrl(c.adjunto_id_url),
                    adjunto_bill_url:   fixUrl(c.adjunto_bill_url),
                    adjunto_seguro_url: fixUrl(c.adjunto_seguro_url),
                    adjuntos_oficina:   adjOficina,
                    contrato_water_url: fixUrl(c.contrato_water_url),
                    macro_estado:       c.macro_estado       || null,
                    departamentos_activos: c.departamentos_activos || [],
                    fecha_inicio:       c.fecha_inicio       || null,
                    notas:              c.notas              || null,
                    creador_id:         c.origen_id          || null,
                    responsable_id:     c.vendedor_asignado_id || null,
                };
            }),
            Proyectos_Dinamicos:     results[4].data || [],
            Respuestas_Dinamicas:    results[5].data || [],
            Usuarios:                (results[6].data || []).map(u => usuarioParaSesion(u, sesion)),
            academiaContent:         (results[7].data || []).map(item => ({
                id:             item.id,
                titulo:         item.titulo         || null,
                tipo:           item.tipo           || null,
                enlace:         item.enlace         || null,
                miniaturaUrl:   fixUrl(item.miniatura_url  || item.miniaturaUrl),
                permisos:       item.permisos       || [],
                fecha_creacion: item.fecha_creacion || null,
                parent_id:      item.parent_id      || null,
                is_folder:      !!item.is_folder,
                notas:          item.notas          || null
            })),
            inventarioGlobal:        (results[8].data || []).map(item => ({
                id:          item.id,
                nombreItem:  item.nombre_item  || item.nombreItem  || null,
                ecosistema:  item.ecosistema   || null,
                category:    item.category     || null,
                locacion:    item.locacion     || null,
                storage:     item.storage      || null,
                medida:      item.medida       || null,
                boton:       item.boton        || null,
                color:       item.color        || null,
                stockActual: item.stock_actual || item.stockActual || 0
            })),
            historialInventario:     results[9].data || [],
            anuncios_corporativos:   (results[10].data || []).map(an => ({
                ...an,
                foto_url: fixUrl(an.foto_url)
            })),
            Admin_Proveedores:       (results[11].data || []).map(p => ({
                id:          p.id,
                empresa:     p.empresa_nombre || null,
                contacto:    p.contacto_principal || null,
                servicio:    p.categoria_servicio || null,
                telefono:    p.telefono || null,
                area:        p.area_cobertura || null,
                email:       p.email || null,
                w9Url:       p.w9_url || null,
                seguroUrl:   p.seguro_url || null,
                created_at:  p.fecha_registro || null
            })),
            calendario_eventos:      filtrarEventos(results[12].data || [], sesion).map(ev => {
                let parsedColab = [];
                if (Array.isArray(ev.colaboradores)) {
                    parsedColab = ev.colaboradores.map(c => {
                        try {
                            let parsed = typeof c === 'string' ? JSON.parse(c) : c;
                            if (typeof parsed === 'string') parsed = JSON.parse(parsed); // Double unwrap just in case
                            return parsed;
                        } catch(e) {
                            return c;
                        }
                    });
                }
                return { ...ev, colaboradores: parsedColab, adjunto_url: fixUrl(ev.adjunto_url) };
            }),
            Recibos_Pagos:           (results[13].data || []).map(r => ({
                id:               r.id,
                proyecto_id:      r.proyecto_id   || null,
                tipo:             r.tipo          || null,
                trabajador_id:    r.trabajador_id || null,
                trabajador_nombre:r.trabajador_nombre || null,
                cliente_nombre:   r.cliente_nombre || null,
                direccion:        r.direccion     || null,
                fecha_recibo:     r.fecha_recibo  || null,
                datos_json:       r.datos_json    || {},
                pdf_url:          fixUrl(r.pdf_url),
                created_at:       r.created_at    || null
            })),
            Water_Productos:         (results[14].data || []).map(p => ({
                id:              p.id,
                nombre:          p.nombre         || null,
                codigo:          p.codigo         || null,
                descripcion:     p.descripcion    || null,
                categoria:       p.categoria      || null,
                foto_url:        fixUrl(p.foto_url),
                sede:            p.sede           || 'todas',
                medida:          p.medida         || null,
                boton:           p.boton          || null,
                color:           p.color          || null,
                precio_iniciante: p.precio_iniciante ?? null,
                precio_junior:   p.precio_junior   ?? null,
                precio_subvende: p.precio_subvende  ?? null,
                precio_vendedor: p.precio_vendedor  ?? null,
                precio_analista: p.precio_analista  ?? null,
                precio_oficina:  p.precio_oficina   ?? null,
                precio_dealer:   p.precio_dealer    ?? p.solo_equipo_grande ?? null,
                precio_full:     p.precio_full      ?? null,
                solo_equipo_grande: p.solo_equipo_grande ?? null,
                precio_minimo:   p.precio_minimo    ?? null,
                precio_maximo:   p.precio_maximo    ?? null,
                unidad:          p.unidad         || null,
                garantia:        p.garantia       || null,
                es_activo:       p.es_activo !== false,
                orden:           ordenExcel(p.codigo) || p.orden || 0,
                notas:           p.notas          || null,
                pdf_url:         fixUrl(p.pdf_url),
                created_at:      p.created_at     || null,
                updated_at:      p.updated_at     || null
            })),
            Admin_Catalogos:         results[15].data || [],
            admin_meetings:          results[16].data || [],
            admin_meetings_reads:    results[17].data || [],
            mensajes_internos:       (results[18].data || []).map(m => ({
                ...m,
                image_url: fixUrl(m.image_url)
            })),
            rrhh_adelantos:          filtrarAdelantos(results[19].data || [], sesion),
            Admin_Roles:             results[20].data || [],
            // Compute counters dynamically from real data — avoids collision bugs
            Counters: {
                cli:   maxId(results[3].data,  'cli_'),
                proy:  maxId(results[4].data,  'proy_'),
                resp:  maxId(results[5].data,  'resp_'),
                pip:   maxId(results[0].data,  'pip_'),
                fase:  maxId(results[1].data,  'fase_'),
                campo: maxId(results[2].data,  'campo_'),
                proveedores: maxId(results[11].data, 'prv_'),
                calendario: maxId(results[12].data, 'ev_'),
            }
        };

        // Debug log for Chat messages count
        console.log(`[API/DB] Syncing ${db.mensajes_internos.length} internal messages.`);
        
        // Final Global Fix: Stringify everything and replace internal URLs globally
        const jsonString = JSON.stringify(db);
        const fixedJson = jsonString
            .replace(/https?:\/\/31\.97\.\d+\.\d+:\d+\/storage\/v1\/object\/public\//g, '/api/storage-proxy/')
            .replace(/https?:\/\/31\.97\.\d+\.\d+:\d+\//g, '/api/storage-proxy/')
            .replace(/https?:\/\/(gateway|supabase)\.renewgroup\.site\/storage\/v1\/object\/public\//g, '/api/storage-proxy/')
            .replace(/https?:\/\/(api-renew|files-renew)\.0f2zfh\.easypanel\.host(\/storage\/v1)?(\/object\/public)?\//g, '/api/storage-proxy/')
            .replace(/http:\/\/localhost:3010/g, PUBLIC_BASE_URL);
        
        res.setHeader('Content-Type', 'application/json');
        res.send(fixedJson);
    } catch (error) {
        console.error('[SUPABASE ERROR] getDB:', error.message);
        res.status(500).json({ error: 'Fallo al recuperar datos de Supabase', details: error.message });
    }
});

// GET: Mensajes Internos (endpoint dedicado para el chat — evita depender del /api/db completo)
app.get('/api/messages', requiereSesion(), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
        const { data, error } = await supabase
            .from('mensajes_internos')
            .select('*')
            .order('created_at', { ascending: true });

        if (error) {
            console.error('[API/MESSAGES] Supabase error:', error.message);
            return res.status(500).json({ error: error.message });
        }

        // Apply URL normalization same as /api/db
        const messages = (data || []).map(m => ({
            ...m,
            image_url: fixUrl(m.image_url)
        }));

        // Global string replace for any remaining internal URLs
        const jsonString = JSON.stringify(messages);
        const fixedJson = jsonString
            .replace(/https?:\/\/31\.97\.\d+\.\d+:\d+\/storage\/v1\/object\/public\//g, '/api/storage-proxy/')
            .replace(/https?:\/\/(gateway|supabase)\.renewgroup\.site\/storage\/v1\/object\/public\//g, '/api/storage-proxy/')
            .replace(/http:\/\/localhost:3010/g, PUBLIC_BASE_URL);

        console.log(`[API/MESSAGES] Returning ${messages.length} messages.`);
        res.setHeader('Content-Type', 'application/json');
        res.send(JSON.stringify({ messages: JSON.parse(fixedJson) }));
    } catch (error) {
        console.error('[API/MESSAGES] Critical error:', error.message);
        res.status(500).json({ error: 'Fallo al recuperar mensajes', details: error.message });
    }
});

// GET: Obtener info de un proyecto y su cliente asociado para auto-relleno
app.get('/api/project-info', requiereSesion(), async (req, res) => {
    try {
        const { id } = req.query;
        if (!id) return res.status(400).json({ error: 'ID de proyecto requerido' });

        console.log(`[API] Fetching project info for: ${id}`);
        
        // 1. Obtener el proyecto
        const { data: proyecto, error: pErr } = await supabase
            .from('proyectos_dinamicos')
            .select('*')
            .eq('id', id)
            .single();
            
        if (pErr || !proyecto) return res.status(404).json({ error: 'Proyecto no encontrado' });

        // 2. Obtener el cliente asociado
        const { data: cliente, error: cErr } = await supabase
            .from('clientes_maestro')
            .select('*')
            .eq('id', proyecto.cliente_id)
            .single();

        // 3. Limpiar URLs si existen
        if (cliente) {
            // Los recibos de pago no se entregan por esta ruta (no pide sesión)
            const adj = cliente.adjuntos_oficina;
            if (adj && typeof adj === 'object') CLAVES_RECIBO.forEach(k => delete adj[k]);
        }

        res.json({ proyecto, cliente });
    } catch (error) {
        console.error('[API ERROR] project-info:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// GET: Buscar clientes para autocompletar en formularios
app.get('/api/search-clients', requiereSesion(), async (req, res) => {
    try {
        const { q } = req.query;
        if (!q || q.length < 2) return res.json([]);

        console.log(`[API] Searching clients for: ${q}`);
        
        const { data: clients, error } = await supabase
            .from('clientes_maestro')
            .select('id, nombre, telefono, email, direccion')
            .or(`nombre.ilike.%${q}%,telefono.ilike.%${q}%`)
            .limit(10);

        if (error) {
            console.error('[API ERROR] search-clients:', error);
            return res.status(500).json({ error: 'Error buscando clientes' });
        }

        // Also look up each client's most recent project so we can link directly
        const enriched = await Promise.all((clients || []).map(async (cli) => {
            try {
                const { data: proyectos } = await supabase
                    .from('proyectos_dinamicos')
                    .select('id')
                    .eq('cliente_id', cli.id)
                    .order('created_at', { ascending: false })
                    .limit(1);
                return { ...cli, proyectoId: proyectos?.[0]?.id || null };
            } catch (_) {
                return { ...cli, proyectoId: null };
            }
        }));

        res.json(enriched);
    } catch (error) {
        console.error('[API ERROR] search-clients:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// POST: Guardar documentos de la aplicación de crédito en el perfil del cliente
app.post('/api/save-credit-docs', async (req, res) => {
    try {
        const { clienteId, fotoIdAplicante, fotoIdCoAplicante, pdfBase64, evidenciaUrl } = req.body;
        
        if (!clienteId) {
            return res.status(400).json({ error: 'ID de cliente requerido' });
        }

        console.log(`[API] Saving credit docs for client: ${clienteId}`);

        // Helper para decodificar base64
        const decodeBase64 = (dataString) => {
            const matches = dataString.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
            if (!matches || matches.length !== 3) return null;
            return { type: matches[1], data: Buffer.from(matches[2], 'base64') };
        };

        const urls = {};
        const updatePayload = {};

        // 1. Obtener cliente actual para actualizar adjuntos_oficina
        const { data: cliente, error: getErr } = await supabase
            .from('clientes_maestro')
            .select('adjuntos_oficina')
            .eq('id', clienteId)
            .single();

        if (getErr) {
            console.error('[API] Error getting client:', getErr);
            return res.status(404).json({ error: 'Cliente no encontrado' });
        }

        let adjuntos = cliente.adjuntos_oficina || {};
        // La foto de evidencia ya la subió /api/generar-pdf: aquí solo se liga (y solo si es de esa carpeta)
        const baseEvidencia = supabase.storage.from('archivos_renew').getPublicUrl('evidencias/evidencia_credito_').data.publicUrl;
        if (typeof evidenciaUrl === 'string' && evidenciaUrl.startsWith(baseEvidencia)) adjuntos.evidencia_credito_url = evidenciaUrl;

        // 2. Subir Foto ID Aplicante
        if (fotoIdAplicante && fotoIdAplicante.startsWith('data:image')) {
            const decoded = decodeBase64(fotoIdAplicante);
            if (decoded) {
                const fileName = `id_aplicante_${Date.now()}.jpg`;
                const { data: sData, error: sErr } = await supabase.storage
                    .from('archivos_renew')
                    .upload(`clientes/${clienteId}/${fileName}`, decoded.data, { contentType: decoded.type, upsert: true });

                if (!sErr) {
                    const { data: { publicUrl } } = supabase.storage.from('archivos_renew').getPublicUrl(`clientes/${clienteId}/${fileName}`);
                    urls.aplicante = publicUrl;
                    updatePayload.adjunto_id_url = publicUrl;
                    updatePayload.id_photo = publicUrl; // También para mantener compatibilidad
                } else {
                    console.error('[API] Error uploading ID Aplicante:', sErr);
                }
            }
        }

        // 3. Subir Foto ID Co-Aplicante
        if (fotoIdCoAplicante && fotoIdCoAplicante.startsWith('data:image')) {
            const decoded = decodeBase64(fotoIdCoAplicante);
            if (decoded) {
                const fileName = `id_coaplicante_${Date.now()}.jpg`;
                const { data: sData, error: sErr } = await supabase.storage
                    .from('archivos_renew')
                    .upload(`clientes/${clienteId}/${fileName}`, decoded.data, { contentType: decoded.type, upsert: true });

                if (!sErr) {
                    const { data: { publicUrl } } = supabase.storage.from('archivos_renew').getPublicUrl(`clientes/${clienteId}/${fileName}`);
                    urls.coaplicante = publicUrl;
                    adjuntos.co_applicant_id_url = publicUrl;
                } else {
                    console.error('[API] Error uploading ID Co-Aplicante:', sErr);
                }
            }
        }

        // 4. Subir PDF
        if (pdfBase64) {
            const decoded = decodeBase64(pdfBase64);
            if (decoded) {
                const fileName = `credit_app_${Date.now()}.pdf`;
                const { error: sErr, publicUrl } = await creditos.subir(`clientes/${clienteId}/${fileName}`, decoded.data);

                if (!sErr) {
                    urls.pdf = publicUrl;
                    adjuntos.app_url = publicUrl;
                    updatePayload.credit_app_url = publicUrl; // Legacy
                } else {
                    console.error('[API] Error uploading PDF:', sErr);
                }
            }
        }

        updatePayload.adjuntos_oficina = adjuntos;

        // 5. Actualizar registro en DB
        if (Object.keys(updatePayload).length > 0) {
            const { error: updErr } = await supabase
                .from('clientes_maestro')
                .update(updatePayload)
                .eq('id', clienteId);

            if (updErr) {
                console.error('[API] Error updating client docs:', updErr);
            }
        }

        res.json({ success: true, urls });

    } catch (error) {
        console.error('[API ERROR] save-credit-docs:', error);
        res.status(500).json({ error: 'Error interno al guardar documentos' });
    }
});

// POST: Generar PDF del recibo y subir a Supabase Storage
app.post('/api/generate-receipt-pdf', async (req, res) => {
    try {
        const { reciboId } = req.body;
        if (!reciboId) return res.status(400).json({ error: 'ID de recibo requerido' });

        console.log(`[PDF] Generating PDF for receipt: ${reciboId}`);

        // 1. Obtener datos del recibo
        const { data: recibo, error: rErr } = await supabase
            .from('recibos_pagos')
            .select('*')
            .eq('id', reciboId)
            .single();

        if (rErr || !recibo) {
            console.error('[PDF] Receipt not found:', rErr);
            return res.status(404).json({ error: 'Recibo no encontrado' });
        }

        const isVendedor = recibo.tipo === 'vendedor';
        const templatePath = path.join(__dirname, isVendedor ? 'RECIBO_PAGO_ANALISTA.pdf' : 'RECIBO_INSTALACION.pdf');

        if (!fs.existsSync(templatePath)) {
            console.error('[PDF] Template missing:', templatePath);
            return res.status(500).json({ error: 'Plantilla PDF no encontrada en el servidor' });
        }

        // 2. Cargar el PDF y configurar fuentes
        const existingPdfBytes = fs.readFileSync(templatePath);
        const pdfDoc = await PDFDocument.load(existingPdfBytes);
        const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
        const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const pages = pdfDoc.getPages();
        const firstPage = pages[0];
        const { width, height } = firstPage.getSize();
        console.log(`[PDF-DIM] Template Size: ${width}x${height}`);

        const drawText = (text, x, y, size = 10, isBold = true) => {
            if (text === undefined || text === null || text === '') return;
            console.log(`[PDF-DRAW] "${text}" at (x: ${x}, y_calc: ${height - y})`);
            firstPage.drawText(String(text), {
                x,
                y: height - y,
                size,
                font: isBold ? font : fontRegular,
                color: rgb(0, 0, 0),
            });
        };

        const d = recibo.datos_json || {};

        if (isVendedor) {
            // --- RECIBO PAGO ANALISTA (Landscape 842x595) ---
            // y=0 es arriba, y=595 es abajo.
            drawText(d.sales_representative, 375, 205);
            drawText(d.check_number, 550, 185, 9);
            drawText(d.transfer_date, 660, 205, 9);
            const customerName = d.customer_name || recibo.cliente_nombre || 'N/A';
            drawText(customerName, 375, 230);
            drawText(d.finance_company, 375, 255);

            // Montos
            drawText(`$${Number(d.sales_amount || 0).toLocaleString('en-US',{minimumFractionDigits:2})}`, 450, 285);
            drawText(`${d.aprobacion_pct}%`, 530, 310);
            drawText(`$${Number(d.monto_aprobacion || 0).toLocaleString('en-US',{minimumFractionDigits:2})}`, 450, 335);

            // Costos (Columna derecha)
            drawText(`$${Number(d.cost || 0).toLocaleString('en-US',{minimumFractionDigits:2})}`, 680, 285);
            drawText(`${d.costo_plan_pct}%`, 680, 310);
            drawText(`$${Number(d.total_costo || 0).toLocaleString('en-US',{minimumFractionDigits:2})}`, 680, 335);
            drawText(`$${Number(d.total_analista || 0).toLocaleString('en-US',{minimumFractionDigits:2})}`, 680, 420);
            
            drawText(d.linea_pozo, 375, 395, 8, false);

            // Extra Charges
            let ey = 460; 
            (d.extra_charges || []).forEach((ex, idx) => {
                if (idx > 2) return; 
                drawText(ex.concepto, 375, ey, 8, false);
                drawText(`$${Number(ex.monto).toLocaleString('en-US',{minimumFractionDigits:2})}`, 680, ey, 8, false);
                ey += 18;
            });

            drawText(d.instalador, 375, 535);
            drawText(`$${Number(d.grand_total || 0).toLocaleString('en-US',{minimumFractionDigits:2})}`, 680, 565, 14);

        } else {
            // --- RECIBO INSTALACIÓN (Landscape 842x595) ---
            // Bajamos todo unos 40-50 px más para que entre en los cuadros
            drawText(d.installer_name || recibo.trabajador_nombre, 375, 245);
            drawText(d.customer_name || recibo.cliente_nombre, 375, 275);
            drawText(d.address || recibo.direccion, 375, 305, 9, false);
            drawText(d.date, 175, 350); // Movido a la derecha para no tapar "DATE:"

            let iy = 415; // Los productos empiezan más abajo de la franja verde
            (d.items || []).forEach((item, idx) => {
                if (idx > 5) return;
                drawText(item.description, 375, iy, 9, false);
                drawText(item.qty, 680, iy, 9, false);
                drawText(item.model, 740, iy, 9, false);
                iy += 22;
            });
            drawText(`${d.discount_pct || 0}%`, 720, 530);
            drawText(`$${Number(d.total_price || 0).toLocaleString('en-US',{minimumFractionDigits:2})}`, 720, 555, 12);
        }

        // 3. Generar y subir
        const pdfBytes = await pdfDoc.save();
        const fileName = `recibo_${reciboId}.pdf`;
        const { data: sData, error: sErr } = await supabase.storage
            .from('archivos_renew')
            .upload(`recibos/${fileName}`, pdfBytes, { contentType: 'application/pdf', upsert: true });

        if (sErr) throw sErr;

        // 4. URL y Update
        const { data: { publicUrl } } = supabase.storage
            .from('archivos_renew')
            .getPublicUrl(`recibos/${fileName}`);

        const cleanUrl = publicUrl;

        await supabase
            .from('recibos_pagos')
            .update({ pdf_url: cleanUrl })
            .eq('id', reciboId);

        // ── SINCRONIZACIÓN CON EL PROYECTO Y CLIENTE ──
        if (recibo.proyecto_id && d.campo_id) {
            console.log(`[PDF-SYNC] Vinculando PDF de recibo al campo ${d.campo_id} del proyecto ${recibo.proyecto_id}`);
            
            // 1. Actualizar respuesta dinámica para que aparezca el botón "Ver PDF" en el Kanban
            const { data: respExist } = await supabase.from('respuestas_dinamicas')
                .select('id')
                .eq('proyecto_id', recibo.proyecto_id)
                .eq('campo_id', d.campo_id)
                .single();

            if (respExist) {
                await supabase.from('respuestas_dinamicas')
                    .update({ valor: cleanUrl })
                    .eq('id', respExist.id);
            } else {
                await supabase.from('respuestas_dinamicas')
                    .insert({ 
                        id: `resp_rec_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                        proyecto_id: recibo.proyecto_id, 
                        campo_id: d.campo_id, 
                        valor: cleanUrl 
                    });
            }
            
            // 2. Actualizar metadatos del cliente para que aparezca en el perfil (Adjuntos Oficina)
            const { data: proy } = await supabase.from('proyectos_dinamicos')
                .select('cliente_id')
                .eq('id', recibo.proyecto_id)
                .single();
                
            if (proy && proy.cliente_id) {
                const { data: cli } = await supabase.from('clientes_maestro')
                    .select('adjuntos_oficina')
                    .eq('id', proy.cliente_id)
                    .single();
                
                let adjuntos = cli?.adjuntos_oficina;
                if (!adjuntos || Array.isArray(adjuntos)) adjuntos = {};
                
                // Guardar en múltiples llaves para asegurar compatibilidad con la UI
                adjuntos.recibo_url = cleanUrl; 
                if (isVendedor) {
                    adjuntos.recibo_vendedor_url = cleanUrl;
                    adjuntos.ultima_comision_fecha = new Date().toISOString();
                } else {
                    adjuntos.recibo_tecnico_url = cleanUrl;
                    adjuntos.ultima_instalacion_fecha = new Date().toISOString();
                }
                
                await supabase.from('clientes_maestro')
                    .update({ adjuntos_oficina: adjuntos })
                    .eq('id', proy.cliente_id);
                
                console.log(`[PDF-SYNC] <i class="fa-solid fa-check text-green-500"></i> Perfil del cliente ${proy.cliente_id} actualizado con recibo_url y detalles.`);
            }
        }

        console.log(`[PDF] <i class="fa-solid fa-check text-green-500"></i> Generación exitosa: ${cleanUrl}`);
        res.json({ success: true, url: cleanUrl });

    } catch (error) {
        console.error('[PDF ERROR]:', error);
        res.status(500).json({ error: 'Fallo al generar el PDF', details: error.message });
    }
});

// POST: Sincronización masiva (Upsert) a Supabase
// ── GOOGLE CALENDAR SYNC (SERVICE ACCOUNT) ──
app.post('/api/calendar/sync', requiereSesion(), async (req, res) => {
    try {
        const { eventData, calendarId } = req.body;
        const KEY_PATH = path.join(__dirname, 'credenciales-calendario.json');
        
        if (!fs.existsSync(KEY_PATH)) {
            console.error('[CALENDAR] Missing credentials-calendario.json');
            return res.status(500).json({ error: 'Credenciales de Google no encontradas en el servidor.' });
        }

        const auth = new google.auth.GoogleAuth({
            keyFile: KEY_PATH,
            scopes: ['https://www.googleapis.com/auth/calendar.events'],
        });

        const calendar = google.calendar({ version: 'v3', auth });

        const response = await calendar.events.insert({
            calendarId: calendarId,
            requestBody: eventData,
        });

        console.log('[CALENDAR] Event synced successfully:', response.data.id);
        res.json({ success: true, eventId: response.data.id });
    } catch (error) {
        console.error('[CALENDAR] Sync Error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ══════════════════════════════════════════════════════════════════════════════
// SERVICIOS (mantenimientos) — tabla servicios_mantenimiento
// Permisos:
//   - Admin/CEO: ven y gestionan todos.
//   - Vendedor: ve los servicios de SUS clientes; al crear/editar solo elige cliente
//     (de los suyos o uno nuevo a mano), tipo y fecha. No asigna técnicos, no pone
//     notas ni monto y no marca como realizado.
//   - Técnico: ve los servicios que tiene asignados, los marca como realizados y
//     puede cambiar el monto a cobrar.
// Al crear/editar/borrar se sincroniza el evento en Google Calendar (mismo calendario
// de la empresa) invitando a los técnicos, y se les avisa por WhatsApp.
// ══════════════════════════════════════════════════════════════════════════════
const SERV_CALENDAR_ID = process.env.SERVICIOS_CALENDAR_ID || 'c_0300a26935f9ffbe1772a440f9070fa95f02f551157e69bd0d71092777559943@group.calendar.google.com';
const SERV_N8N_CALENDARIO = process.env.N8N_SERVICIOS_CALENDARIO || 'https://n8n.renewgroup.site/webhook/servicios-calendario';
const SERV_N8N_NOTIF = 'https://n8n.renewgroup.site/webhook/notifiaciones-generales';
const SERV_LINK = 'https://renewgroup.site/index.html?deepScreen=servicios';
const SERV_UNIDADES = ['Renew Water', 'Renew Solar'];
const SERV_ZONA = 'America/New_York';
const SERV_CAMPOS_CLIENTE = 'id, nombre, telefono, email, direccion, vendedor_asignado_id, vendedor_asignado_nombre, departamento, macro_estado';

const esTecnicoUsr = (u) => /t[eé]cnico|instalador/.test(rolesTexto(u));
const idsVendedor = (cli) => String(cli?.vendedor_asignado_id || '').split(',').map(s => s.trim()).filter(Boolean);
const servGestiona = (sesion, cli) => esAdmin(sesion) || idsVendedor(cli).includes(String(sesion.id));
const servTecnicos = (s) => (Array.isArray(s?.tecnico_ids) ? s.tecnico_ids : []).map(String);
const servVe = (sesion, s, cli) => servGestiona(sesion, cli) || servTecnicos(s).includes(String(sesion.id));
const servEsTecnicoDe = (sesion, s) => servTecnicos(s).includes(String(sesion.id));
// Campos que un vendedor puede mandar al crear / editar (el resto lo pone administración)
const SERV_CAMPOS_VENDEDOR = ['unidad', 'tipo', 'fecha_programada'];
const servSoloCampos = (body, campos) => Object.fromEntries(Object.entries(body || {}).filter(([k]) => campos.includes(k)));
function servMonto(v) {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const n = Number(String(v).replace(/[$,\s]/g, ''));
    if (!isFinite(n) || n < 0 || n > 1000000) throw new Error('El monto a cobrar no es válido');
    return Math.round(n * 100) / 100;
}
const nombreUsr = (u) => `${u?.nombre || ''} ${u?.apellido || ''}`.trim();

function servFechaLegible(iso) {
    try {
        return new Date(iso).toLocaleString('es-US', { timeZone: SERV_ZONA, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
    } catch (e) { return String(iso || ''); }
}

async function servUsuarios(ids) {
    const lista = [...new Set((ids || []).map(String))];
    if (!lista.length) return [];
    const { data } = await supabase.from('usuarios').select('id, nombre, apellido, telefono, email, rol').in('id', lista);
    return data || [];
}

async function servCliente(id) {
    const { data } = await supabase.from('clientes_maestro').select(SERV_CAMPOS_CLIENTE).eq('id', id).maybeSingle();
    return data || null;
}

// Evento de Google Calendar para un servicio
function servEvento(s, cli, tecnicos) {
    const inicio = new Date(s.fecha_programada);
    const fin = new Date(inicio.getTime() + (Number(s.duracion_min) || 60) * 60000);
    const hecho = s.estado === 'Realizado';
    const lineas = [
        `Servicio: ${s.tipo || 'Mantenimiento'} (${s.unidad})`,
        `Estado: ${s.estado}`,
        `Cliente: ${cli?.nombre || ''}`,
        cli?.telefono ? `Teléfono: ${cli.telefono}` : '',
        cli?.direccion ? `Dirección: ${cli.direccion}` : '',
        tecnicos.length ? `Técnicos: ${tecnicos.map(nombreUsr).join(', ')}` : '',
        s.monto_cobrar != null ? `Monto a cobrar: $${Number(s.monto_cobrar).toFixed(2)}` : '',
        s.descripcion ? `\nNotas del técnico: ${s.descripcion}` : '',
        hecho && s.trabajo_realizado ? `\nTrabajo realizado: ${s.trabajo_realizado}` : '',
        `\nVer en Renew OS: ${SERV_LINK}`,
    ].filter(Boolean);
    return {
        summary: `${hecho ? '✅' : '🔧'} ${s.tipo || 'Mantenimiento'} ${s.unidad.replace('Renew ', '')} — ${cli?.nombre || 'Cliente'}`,
        description: lineas.join('\n'),
        location: cli?.direccion || '',
        start: { dateTime: inicio.toISOString(), timeZone: SERV_ZONA },
        end: { dateTime: fin.toISOString(), timeZone: SERV_ZONA },
        colorId: hecho ? '10' : (s.unidad === 'Renew Solar' ? '5' : '7'),
        attendees: tecnicos.filter(t => t.email).map(t => ({ email: t.email, displayName: nombreUsr(t) })),
    };
}

// 1º intenta con el flujo de n8n (cuenta de Google con OAuth: sí puede enviar invitaciones).
// Si n8n no responde, usa la cuenta de servicio (sin invitaciones si Google no lo permite).
// Devuelve { eventId, invitaciones } o lanza error.
async function servCalendario(accion, s, cli, tecnicos) {
    if (accion === 'actualizar' && !s.google_event_id) accion = 'crear';
    const evento = accion === 'eliminar' ? null : (s.evento || servEvento(s, cli, tecnicos));
    try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 15000);
        const r = await fetch(SERV_N8N_CALENDARIO, {
            method: 'POST', signal: ctrl.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                accion, calendarId: SERV_CALENDAR_ID, eventId: s.google_event_id || null, servicioId: s.id,
                evento: evento && { ...evento, attendeeEmails: evento.attendees.map(a => a.email).join(',') },
            }),
        });
        clearTimeout(t);
        if (r.ok) {
            const j = await r.json().catch(() => ({}));
            const d = Array.isArray(j) ? j[0] : j;
            const eventId = d?.eventId || d?.id || s.google_event_id || null;
            if (accion === 'eliminar' || eventId) return { eventId, invitaciones: true, via: 'n8n' };
        }
        console.warn(`[SERVICIOS] n8n calendario respondió ${r.status}; uso la cuenta de servicio`);
    } catch (e) {
        console.warn('[SERVICIOS] n8n calendario no disponible:', e.message);
    }

    const KEY_PATH = path.join(__dirname, 'credenciales-calendario.json');
    if (!fs.existsSync(KEY_PATH)) throw new Error('Credenciales de Google no encontradas en el servidor');
    const auth = new google.auth.GoogleAuth({ keyFile: KEY_PATH, scopes: ['https://www.googleapis.com/auth/calendar.events'] });
    const calendar = google.calendar({ version: 'v3', auth });

    if (accion === 'eliminar') {
        if (s.google_event_id) {
            await calendar.events.delete({ calendarId: SERV_CALENDAR_ID, eventId: s.google_event_id, sendUpdates: 'all' })
                .catch(e => { if (e.code !== 404 && e.code !== 410) throw e; });
        }
        return { eventId: null, invitaciones: true, via: 'cuenta_servicio' };
    }
    const enviar = async (requestBody) => {
        if (s.google_event_id) {
            const r = await calendar.events.patch({ calendarId: SERV_CALENDAR_ID, eventId: s.google_event_id, sendUpdates: 'all', requestBody });
            return r.data.id;
        }
        const r = await calendar.events.insert({ calendarId: SERV_CALENDAR_ID, sendUpdates: 'all', requestBody });
        return r.data.id;
    };
    try {
        return { eventId: await enviar(evento), invitaciones: true, via: 'cuenta_servicio' };
    } catch (e) {
        // Las cuentas de servicio no pueden invitar sin delegación de dominio: se crea sin invitados
        if (!evento.attendees.length) throw e;
        console.warn('[SERVICIOS] Google no permitió invitar con la cuenta de servicio:', e.message);
        const { attendees, ...sinInvitados } = evento;
        return { eventId: await enviar(sinInvitados), invitaciones: false, via: 'cuenta_servicio' };
    }
}

// Sincroniza en segundo plano y guarda el id del evento
function servSincronizar(accion, s, cli, tecnicos) {
    servCalendario(accion, s, cli, tecnicos)
        .then(async ({ eventId, invitaciones, via }) => {
            console.log(`[SERVICIOS] Calendario ${accion} ${s.id} vía ${via}${invitaciones ? '' : ' (sin invitaciones)'}`);
            if (accion !== 'eliminar' && eventId && eventId !== s.google_event_id) {
                await supabase.from('servicios_mantenimiento').update({ google_event_id: eventId }).eq('id', s.id);
            }
        })
        .catch(e => console.error(`[SERVICIOS] Error de calendario (${accion} ${s.id}):`, e.message));
}

// ── Respuesta "Sí / No" de cada persona asignada (Servicios y Tareas) ──
// Se guarda en la columna respuestas (supabase_respuestas.sql): { idUsuario: { pedida, por, acepta, motivo, fecha } }.
// Quien no está en el objeto no tiene nada que responder (asignaciones anteriores o las que uno se hace a sí mismo).
function respArmar(previas, ids, preguntar, actor) {
    const out = {};
    for (const id of ids) {
        if (preguntar.includes(id)) { if (id !== String(actor.id)) out[id] = { pedida: new Date().toISOString(), por: nombreUsr(actor) }; }
        else if (previas?.[id]) out[id] = previas[id];
    }
    return out;
}
const respDe = (fila, id) => {
    const r = fila?.respuestas?.[String(id)];
    return r ? { acepta: r.acepta ?? null, motivo: r.motivo || '', fecha: r.fecha || r.pedida, por: r.por || '' } : null;
};
const respPendiente = (fila, id) => fila?.estado === 'Pendiente' && respDe(fila, id)?.acepta === null;
const respTexto = (fila, id) => (respPendiente(fila, id) ? '\n\n¿Aceptas? Entra aquí y marca *Sí* o *No*:' : '');
// Mientras no se haya creado la columna, se guarda sin ella y no se pregunta
async function respGuardar(valores, guardar) {
    const r = await guardar(valores);
    if (!r.error || !/respuestas/.test(r.error.message || '')) return r;
    console.warn('[RESPUESTAS] Falta la columna respuestas en Supabase (supabase_respuestas.sql)');
    const { respuestas, ...resto } = valores;
    return guardar(resto);
}
// Guarda la respuesta de la sesión. Devuelve { fila, acepta, motivo } o { status, error }
async function respResponder(tabla, id, usuario, body) {
    const acepta = body?.acepta;
    const motivo = String(body?.motivo || '').trim().slice(0, 500);
    if (typeof acepta !== 'boolean') return { status: 400, error: 'Marca Sí o No' };
    if (!acepta && motivo.length < 3) return { status: 400, error: 'Escribe por qué no aceptas' };
    const yo = String(usuario.id);
    for (let intento = 0; intento < 4; intento++) {
        const { data: f, error } = await supabase.from(tabla).select('*').eq('id', id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!f) return { status: 404, error: 'Ya no existe' };
        const mia = f.respuestas?.[yo];
        if (!mia) return { status: 403, error: 'Esto ya no está asignado a ti' };
        if (typeof mia.acepta === 'boolean') return { status: 409, error: 'Ya respondiste esta asignación' };
        if (f.estado !== 'Pendiente') return { status: 409, error: 'Ya no está pendiente' };
        const ahora = new Date().toISOString();
        // Solo si nadie cambió la fila mientras tanto (dos personas pueden responder a la vez)
        const { data, error: eU } = await supabase.from(tabla)
            .update({ respuestas: { ...f.respuestas, [yo]: { ...mia, acepta, ...(acepta ? {} : { motivo }), fecha: ahora } }, updated_at: ahora })
            .eq('id', f.id).eq('updated_at', f.updated_at).select();
        if (eU) throw new Error(eU.message);
        if (data?.length) return { fila: data[0], acepta, motivo };
    }
    return { status: 409, error: 'Se acaba de modificar. Intenta de nuevo.' };
}

// WhatsApp a los técnicos (mismo flujo de n8n de notificaciones generales).
// s: servicio que abre el enlace; si el técnico tiene que responder, el mensaje se lo pregunta
const servLink = (s) => (s ? `${SERV_LINK}&abrir=${encodeURIComponent(s.id)}` : SERV_LINK);
function servAvisarTecnicos(tecnicos, texto, s = null) {
    for (const t of tecnicos) {
        const nombre = nombreUsr(t);
        const mensaje = texto + (s ? respTexto(s, t.id) : '');
        fetch(SERV_N8N_NOTIF, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                event: 'notificacion_general',
                destinatario_nombre: nombre || 'Técnico',
                destinatario_telefono: t.telefono || '',
                mensaje_directo: mensaje,
                mensaje_admin: `[Notificación para ${nombre}] ${mensaje}`,
                link: servLink(s),
                timestamp: new Date().toISOString(),
                is_admin_only: false,
            }),
        }).catch(e => console.warn('[SERVICIOS] WhatsApp no enviado a', nombre, e.message));
    }
}

function servMensajeNuevo(s, cli, cambio = false) {
    return [
        cambio ? '*Servicio de mantenimiento actualizado*\n' : '*Nuevo servicio de mantenimiento asignado*\n',
        `*Cliente:* ${cli?.nombre || ''}`,
        `*Unidad:* ${s.unidad}`,
        `*Tipo:* ${s.tipo || 'Mantenimiento'}`,
        `*Fecha:* ${servFechaLegible(s.fecha_programada)}`,
        cli?.direccion ? `*Dirección:* ${cli.direccion}` : '',
        cli?.telefono ? `*Teléfono del cliente:* ${cli.telefono}` : '',
        s.monto_cobrar != null ? `*Monto a cobrar:* $${Number(s.monto_cobrar).toFixed(2)}` : '',
        s.descripcion ? `*Notas para el técnico:* ${s.descripcion}` : '',
    ].filter(Boolean).join('\n');
}

// Partes de fecha/hora en la zona de Florida
function servPartes(d) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: SERV_ZONA, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
        .formatToParts(d).filter(x => x.type !== 'literal').map(x => [x.type, Number(x.value)]));
    return { y: p.year, m: p.month - 1, d: p.day, h: p.hour, min: p.minute };
}
// Suma meses al día de "base" conservando la hora de Florida de "horaDe" (respeta cambios de horario)
function servSumarMeses(base, meses, horaDe) {
    const b = servPartes(base), h = servPartes(horaDe);
    const ultimo = new Date(Date.UTC(b.y, b.m + meses + 1, 0)).getUTCDate();
    const reloj = Date.UTC(b.y, b.m + meses, Math.min(b.d, ultimo), h.h, h.min);
    const q = servPartes(new Date(reloj));
    const desfase = Date.UTC(q.y, q.m, q.d, q.h, q.min) - reloj; // diferencia de Florida con UTC
    return new Date(reloj - desfase);
}

// Valida y normaliza los datos editables de un servicio
async function servDatos(body, parcial = false) {
    const out = {};
    const b = body || {};
    if (!parcial || 'unidad' in b) {
        if (!SERV_UNIDADES.includes(b.unidad)) throw new Error('La unidad debe ser Renew Water o Renew Solar');
        out.unidad = b.unidad;
    }
    if (!parcial || 'fecha_programada' in b) {
        const f = new Date(b.fecha_programada);
        if (!b.fecha_programada || isNaN(f)) throw new Error('Falta la fecha del servicio');
        out.fecha_programada = f.toISOString();
    }
    if (!parcial || 'duracion_min' in b) {
        const d = parseInt(b.duracion_min, 10);
        out.duracion_min = d >= 15 && d <= 720 ? d : 60;
    }
    if (!parcial || 'tipo' in b) out.tipo = String(b.tipo || 'Mantenimiento').trim().slice(0, 500) || 'Mantenimiento';
    if (!parcial || 'descripcion' in b) out.descripcion = String(b.descripcion || '').trim().slice(0, 2000);
    if (!parcial || 'tecnico_ids' in b) {
        const ids = Array.isArray(b.tecnico_ids) ? [...new Set(b.tecnico_ids.map(String).filter(Boolean))] : [];
        const existen = await servUsuarios(ids);
        out.tecnico_ids = existen.map(u => String(u.id));
    }
    // Solo se guarda si viene (columna monto_cobrar)
    if ('monto_cobrar' in b) out.monto_cobrar = servMonto(b.monto_cobrar);
    return out;
}

// GET: lista de servicios que la sesión puede ver, con datos del cliente y técnicos
// Fecha de instalación de la orden de trabajo ("MM/DD/YYYY" o "YYYY-MM-DD") → "YYYY-MM-DD"
function servFechaOrden(v) {
    const t = String(v || '').trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/.exec(t);
    if (!m) return null;
    const anio = m[3].length === 2 ? '20' + m[3] : m[3];
    const mes = Number(m[1]), dia = Number(m[2]);
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
    return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

// Instalaciones según la orden de trabajo de cada cliente (para el calendario de Servicios).
// Las ve Admin/CEO, el representante del cliente y los técnicos.
async function servInstalaciones(sesion) {
    const filas = [];
    let conFiltro = true;
    for (let off = 0; off < 20000; off += 1000) {
        let q = supabase.from('clientes_maestro')
            .select(`${SERV_CAMPOS_CLIENTE}, ot:adjuntos_oficina->orden_trabajo_datos, ot_url:adjuntos_oficina->>orden_trabajo_url, prog:adjuntos_oficina->instalacion_programada`);
        if (conFiltro) q = q.not('adjuntos_oficina->orden_trabajo_datos', 'is', null);
        const { data, error } = await q.range(off, off + 999);
        if (error && conFiltro && off === 0) { conFiltro = false; off -= 1000; continue; } // sin filtro JSON: se filtra aquí
        if (error) { console.warn('[SERVICIOS] instalaciones:', error.message); break; }
        filas.push(...(data || []));
        if (!data || data.length < 1000) break;
    }
    const tecnico = esTecnicoUsr(sesion);
    return filas
        .filter(c => tecnico || servGestiona(sesion, c))
        .map(c => {
            const inst = (c.ot && c.ot.instalacion) || {};
            // La fecha asignada al técnico manda sobre la estimada en la orden de trabajo
            const fecha = servFechaOrden(c.prog?.fecha) || servFechaOrden(inst.fechaEstimada);
            if (!fecha) return null;
            return {
                id: 'inst_' + c.id,
                fecha,
                horario: String((c.prog?.fecha && c.prog.horario) || inst.horario || ''),
                instrucciones: String(inst.instruccionesEspeciales || ''),
                unidad: /solar/i.test(c.departamento || '') ? 'Renew Solar' : 'Renew Water',
                orden_url: c.ot_url || '',
                representante: (c.ot && c.ot.representante) || c.vendedor_asignado_nombre || '',
                cliente: { id: c.id, nombre: c.nombre, telefono: c.telefono, email: c.email, direccion: c.direccion },
            };
        })
        .filter(Boolean);
}

app.get('/api/servicios', requiereSesion(), async (req, res) => {
    try {
        const { data: servicios, error } = await supabase.from('servicios_mantenimiento').select('*').order('fecha_programada', { ascending: true });
        if (error) return res.status(500).json({ error: error.message });
        const cliIds = [...new Set((servicios || []).map(s => s.cliente_id))];
        const { data: clientes } = cliIds.length
            ? await supabase.from('clientes_maestro').select(SERV_CAMPOS_CLIENTE).in('id', cliIds)
            : { data: [] };
        const mapaCli = new Map((clientes || []).map(c => [String(c.id), c]));
        const visibles = (servicios || []).filter(s => servVe(req.usuario, s, mapaCli.get(String(s.cliente_id))));
        const usuarios = await servUsuarios(visibles.flatMap(s => [...servTecnicos(s), s.realizado_por, s.creado_por].filter(Boolean)));
        const mapaUsr = new Map(usuarios.map(u => [String(u.id), u]));
        const resumenUsr = (id) => { const u = mapaUsr.get(String(id)); return u ? { id: u.id, nombre: nombreUsr(u), telefono: u.telefono || '' } : null; };

        const instalaciones = await servInstalaciones(req.usuario).catch(e => { console.warn('[SERVICIOS] instalaciones:', e.message); return []; });

        res.json({
            instalaciones,
            puedeCrear: esAdmin(req.usuario) || !esTecnicoUsr(req.usuario),
            esAdmin: esAdmin(req.usuario),
            servicios: visibles.map(s => {
                const cli = mapaCli.get(String(s.cliente_id)) || null;
                return {
                    ...s,
                    cliente: cli && { id: cli.id, nombre: cli.nombre, telefono: cli.telefono, email: cli.email, direccion: cli.direccion, vendedor: cli.vendedor_asignado_nombre || '' },
                    respuestas: undefined,
                    tecnicos: servTecnicos(s).map(id => { const u = resumenUsr(id); return u && { ...u, respuesta: respDe(s, id) }; }).filter(Boolean),
                    por_responder: respPendiente(s, req.usuario.id) ? respDe(s, req.usuario.id) : null,
                    realizado_por_nombre: resumenUsr(s.realizado_por)?.nombre || '',
                    creado_por_nombre: resumenUsr(s.creado_por)?.nombre || '',
                    puede_gestionar: servGestiona(req.usuario, cli),
                    puede_realizar: esAdmin(req.usuario) || servEsTecnicoDe(req.usuario, s),
                    puede_monto: esAdmin(req.usuario) || servEsTecnicoDe(req.usuario, s),
                };
            }),
        });
    } catch (e) {
        console.error('[SERVICIOS] GET:', e);
        res.status(500).json({ error: e.message });
    }
});

// GET: clientes que la sesión puede usar al crear un servicio + lista de técnicos
app.get('/api/servicios/opciones', requiereSesion(), async (req, res) => {
    try {
        let q = supabase.from('clientes_maestro').select(SERV_CAMPOS_CLIENTE);
        if (!esAdmin(req.usuario)) q = q.ilike('vendedor_asignado_id', `%${req.usuario.id}%`);
        const { data: clientes, error } = await q;
        if (error) return res.status(500).json({ error: error.message });
        const { data: usuarios } = await supabase.from('usuarios').select('id, nombre, apellido, telefono, email, rol, is_suspended');
        const activos = (usuarios || []).filter(u => !u.is_suspended);
        const tecnicos = activos.filter(esTecnicoUsr);
        res.json({
            esAdmin: esAdmin(req.usuario),
            clientes: (clientes || [])
                .filter(c => servGestiona(req.usuario, c))
                .map(c => ({ id: c.id, nombre: c.nombre, telefono: c.telefono, direccion: c.direccion, departamento: c.departamento, estado: c.macro_estado }))
                .sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''))),
            tecnicos: (tecnicos.length ? tecnicos : activos)
                .map(u => ({ id: u.id, nombre: nombreUsr(u), telefono: u.telefono || '', email: u.email || '' }))
                .sort((a, b) => a.nombre.localeCompare(b.nombre)),
        });
    } catch (e) {
        console.error('[SERVICIOS] opciones:', e);
        res.status(500).json({ error: e.message });
    }
});

// POST: crear servicio
app.post('/api/servicios', requiereSesion(), async (req, res) => {
    try {
        const admin = esAdmin(req.usuario);
        if (!admin && esTecnicoUsr(req.usuario)) return res.status(403).json({ error: 'Los técnicos no crean servicios' });
        const cuerpo = admin ? (req.body || {}) : servSoloCampos(req.body, SERV_CAMPOS_VENDEDOR);
        let datos;
        try { datos = await servDatos(cuerpo); } catch (e) { return res.status(400).json({ error: e.message }); }

        let cli;
        const nuevoCli = req.body?.cliente_nuevo;
        if (nuevoCli && typeof nuevoCli === 'object') {
            // Cliente agregado a mano desde el formulario: solo nombre, teléfono y dirección
            const nombre = String(nuevoCli.nombre || '').trim().slice(0, 120);
            const telefono = String(nuevoCli.telefono || '').trim().slice(0, 30);
            const direccion = String(nuevoCli.direccion || '').trim().slice(0, 300);
            if (!nombre) return res.status(400).json({ error: 'Falta el nombre del cliente' });
            // El teléfono es opcional; si se escribe, debe tener al menos 7 dígitos
            if (telefono && telefono.replace(/\D/g, '').length < 7) return res.status(400).json({ error: 'El teléfono del cliente no es válido' });
            if (!direccion) return res.status(400).json({ error: 'Falta la dirección del cliente' });
            const ahoraCli = new Date().toISOString();
            const nuevo = {
                id: `cli_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                nombre, telefono, direccion, email: '', empresa: '',
                estado: 'Cliente', macro_estado: 'Clientes',
                zip: zipDeCliente({ direccion }) || null,
                fecha: ahoraCli.slice(0, 10), fecha_inicio: ahoraCli,
                departamento: datos.unidad, departamentos_activos: [datos.unidad],
                origen_tipo: 'servicio_manual', origen_id: String(req.usuario.id), origen_nombre: nombreUsr(req.usuario),
                vendedor_asignado_id: String(req.usuario.id), vendedor_asignado_nombre: nombreUsr(req.usuario),
            };
            const { error: eCli } = await supabase.from('clientes_maestro').insert([nuevo]);
            if (eCli) return res.status(500).json({ error: 'No se pudo crear el cliente: ' + eCli.message });
            cli = await servCliente(nuevo.id);
        } else {
            cli = await servCliente(String(req.body?.cliente_id || ''));
            if (!cli) return res.status(404).json({ error: 'Cliente no encontrado' });
            if (!servGestiona(req.usuario, cli)) return res.status(403).json({ error: 'Solo puedes crear servicios para tus clientes' });
        }

        const ahora = new Date().toISOString();
        const nuevo = {
            id: `srv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            cliente_id: cli.id,
            proyecto_id: req.body?.proyecto_id ? String(req.body.proyecto_id) : null,
            ...datos,
            respuestas: respArmar({}, servTecnicos(datos), servTecnicos(datos), req.usuario),
            estado: 'Pendiente',
            creado_por: String(req.usuario.id),
            created_at: ahora, updated_at: ahora,
        };
        const { data, error } = await respGuardar(nuevo, v => supabase.from('servicios_mantenimiento').insert(v).select().single());
        if (error) return res.status(500).json({ error: error.message });

        const tecnicos = await servUsuarios(servTecnicos(data));
        servSincronizar('crear', data, cli, tecnicos);
        servAvisarTecnicos(tecnicos, servMensajeNuevo(data, cli), data);
        res.json({ success: true, servicio: data });
    } catch (e) {
        console.error('[SERVICIOS] POST:', e);
        res.status(500).json({ error: e.message });
    }
});

// Carga el servicio + cliente y comprueba un permiso
async function servCargar(req, res, permiso) {
    const { data: s } = await supabase.from('servicios_mantenimiento').select('*').eq('id', req.params.id).maybeSingle();
    if (!s) { res.status(404).json({ error: 'Servicio no encontrado' }); return null; }
    const cli = await servCliente(s.cliente_id);
    const ok = permiso === 'realizar'
        ? (servGestiona(req.usuario, cli) || servTecnicos(s).includes(String(req.usuario.id)))
        : servGestiona(req.usuario, cli);
    if (!ok) { res.status(403).json({ error: 'No tienes permiso sobre este servicio' }); return null; }
    return { s, cli };
}

// PUT: editar servicio (fecha, técnicos, tipo, descripción, unidad, duración)
app.put('/api/servicios/:id', requiereSesion(), async (req, res) => {
    try {
        const c = await servCargar(req, res, 'gestionar'); if (!c) return;
        const cuerpo = esAdmin(req.usuario) ? (req.body || {}) : servSoloCampos(req.body, ['tipo', 'fecha_programada']);
        let datos;
        try { datos = await servDatos(cuerpo, true); } catch (e) { return res.status(400).json({ error: e.message }); }
        // Se pregunta a los técnicos nuevos, o a todos si cambió la fecha
        const antes = servTecnicos(c.s), ahoraTec = servTecnicos({ ...c.s, ...datos });
        const cambioFecha = !!datos.fecha_programada && new Date(c.s.fecha_programada).getTime() !== new Date(datos.fecha_programada).getTime();
        const preguntar = c.s.estado === 'Pendiente' ? ahoraTec.filter(id => cambioFecha || !antes.includes(id)) : [];
        const { data, error } = await respGuardar(
            { ...datos, respuestas: respArmar(c.s.respuestas, ahoraTec, preguntar, req.usuario), updated_at: new Date().toISOString() },
            v => supabase.from('servicios_mantenimiento').update(v).eq('id', c.s.id).select().single());
        if (error) return res.status(500).json({ error: error.message });

        const tecnicos = await servUsuarios(servTecnicos(data));
        servSincronizar('actualizar', data, c.cli, tecnicos);
        // Aviso a técnicos nuevos, o a todos si cambió la fecha
        const avisar = tecnicos.filter(t => cambioFecha || !antes.includes(String(t.id)));
        if (avisar.length && data.estado === 'Pendiente') {
            const nuevos = avisar.filter(t => !antes.includes(String(t.id)));
            const viejos = avisar.filter(t => antes.includes(String(t.id)));
            servAvisarTecnicos(nuevos, servMensajeNuevo(data, c.cli), data);
            servAvisarTecnicos(viejos, servMensajeNuevo(data, c.cli, true), data);
        }
        res.json({ success: true, servicio: data });
    } catch (e) {
        console.error('[SERVICIOS] PUT:', e);
        res.status(500).json({ error: e.message });
    }
});

// PUT: cambiar el monto a cobrar (administración o técnico asignado)
app.put('/api/servicios/:id/monto', requiereSesion(), async (req, res) => {
    try {
        const c = await servCargar(req, res, 'realizar'); if (!c) return;
        if (!esAdmin(req.usuario) && !servEsTecnicoDe(req.usuario, c.s)) return res.status(403).json({ error: 'Solo el técnico o administración cambian el monto' });
        let monto;
        try { monto = servMonto(req.body?.monto_cobrar); } catch (e) { return res.status(400).json({ error: e.message }); }
        const { data, error } = await supabase.from('servicios_mantenimiento')
            .update({ monto_cobrar: monto, updated_at: new Date().toISOString() }).eq('id', c.s.id).select().single();
        if (error) return res.status(500).json({ error: error.message });
        res.json({ success: true, servicio: data });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// POST: el técnico responde si acepta el servicio. Si dice que no, da el motivo y se avisa al grupo de
// administración; sigue asignado hasta que administración ponga a otra persona.
app.post('/api/servicios/:id/responder', requiereSesion(), async (req, res) => {
    try {
        const r = await respResponder('servicios_mantenimiento', req.params.id, req.usuario, req.body);
        if (r.error) return res.status(r.status).json({ error: r.error });
        let aviso = null;
        if (!r.acepta) {
            const cli = await servCliente(r.fila.cliente_id);
            aviso = { enviado: await servAvisarAdmin([
                '*Un técnico no aceptó el servicio*',
                '',
                `*Técnico:* ${nombreUsr(req.usuario)}`,
                `*Motivo:* ${r.motivo}`,
                '',
                `*Cliente:* ${cli?.nombre || ''}`,
                `*Servicio:* ${r.fila.tipo || 'Mantenimiento'} (${r.fila.unidad})`,
                `*Fecha:* ${servFechaLegible(r.fila.fecha_programada)}`,
                cli?.direccion ? `*Dirección:* ${cli.direccion}` : null,
                '',
                'Entra aquí para asignarlo a otra persona:',
            ].filter(l => l !== null).join('\n'), r.fila) };
        }
        res.json({ success: true, aviso });
    } catch (e) {
        console.error('[SERVICIOS] responder:', e.message);
        res.status(500).json({ error: 'No se pudo guardar tu respuesta. Intenta de nuevo.' });
    }
});

// POST: marcar como realizado (administración o técnico asignado)
app.post('/api/servicios/:id/realizar', requiereSesion(), async (req, res) => {
    try {
        const c = await servCargar(req, res, 'realizar'); if (!c) return;
        if (!esAdmin(req.usuario) && !servEsTecnicoDe(req.usuario, c.s)) return res.status(403).json({ error: 'Solo el técnico asignado o administración marcan el servicio como realizado' });
        const b = req.body || {};
        const trabajo = String(b.trabajo_realizado || '').trim().slice(0, 4000);
        if (!trabajo) return res.status(400).json({ error: 'Describe el trabajo realizado' });
        const fotos = (Array.isArray(b.fotos) ? b.fotos : []).map(String).filter(u => /^(https?:\/\/|\/(?!\/))/.test(u)).slice(0, 20);
        const firma = String(b.firma_url || '');
        const cambios = {
            estado: 'Realizado',
            trabajo_realizado: trabajo,
            notas_realizado: String(b.notas_realizado || '').trim().slice(0, 4000),
            fotos,
            firma_url: /^(https?:\/\/|\/(?!\/))/.test(firma) ? firma : null,
            fecha_realizado: new Date().toISOString(),
            realizado_por: String(req.usuario.id),
            updated_at: new Date().toISOString(),
        };
        const { data, error } = await supabase.from('servicios_mantenimiento').update(cambios).eq('id', c.s.id).select().single();
        if (error) return res.status(500).json({ error: error.message });
        const tecnicos = await servUsuarios(servTecnicos(data));
        servSincronizar('actualizar', data, c.cli, tecnicos);

        // Aviso al vendedor del cliente (si no fue él quien lo marcó)
        const vendedores = (await servUsuarios(idsVendedor(c.cli))).filter(v => String(v.id) !== String(req.usuario.id));
        servAvisarTecnicos(vendedores, [
            '*Servicio realizado a tu cliente*\n',
            `*Cliente:* ${c.cli?.nombre || ''}`,
            `*Servicio:* ${data.tipo} (${data.unidad})`,
            `*Realizado por:* ${nombreUsr(req.usuario)}`,
            `*Trabajo:* ${trabajo.slice(0, 300)}`,
        ].join('\n'));

        // Próximo mantenimiento: se programa solo, a los meses elegidos, a la misma hora
        let proximo = null;
        const meses = parseInt(b.proximo_meses, 10);
        if ([1, 2, 3, 4, 6, 12].includes(meses)) {
            const f = new Date(data.fecha_programada);
            const base = f < new Date(Date.now() - 30 * 86400000) ? new Date() : f; // si estaba muy atrasado, se cuenta desde hoy
            const sig = servSumarMeses(base, meses, f);
            const ahora = new Date().toISOString();
            const nuevo = {
                id: `srv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                cliente_id: data.cliente_id, proyecto_id: data.proyecto_id || null,
                unidad: data.unidad, tipo: data.tipo, descripcion: data.descripcion || '',
                fecha_programada: sig.toISOString(), duracion_min: data.duracion_min,
                tecnico_ids: data.tecnico_ids || [], estado: 'Pendiente',
                ...(data.monto_cobrar != null ? { monto_cobrar: data.monto_cobrar } : {}),
                respuestas: respArmar({}, servTecnicos(data), servTecnicos(data), req.usuario),
                creado_por: String(req.usuario.id), created_at: ahora, updated_at: ahora,
            };
            const { data: creado, error: e2 } = await respGuardar(nuevo, v => supabase.from('servicios_mantenimiento').insert(v).select().single());
            if (e2) console.error('[SERVICIOS] No se pudo programar el próximo:', e2.message);
            else {
                proximo = creado;
                servSincronizar('crear', creado, c.cli, tecnicos);
                servAvisarTecnicos(tecnicos, `*Próximo mantenimiento programado*\n\n*Cliente:* ${c.cli?.nombre || ''}\n*Fecha:* ${servFechaLegible(creado.fecha_programada)}`, creado);
            }
        }
        res.json({ success: true, servicio: data, proximo });
    } catch (e) {
        console.error('[SERVICIOS] realizar:', e);
        res.status(500).json({ error: e.message });
    }
});

// POST: completar lo que quedó vacío en un servicio ya realizado (administración o técnico asignado).
// Solo llena huecos: lo que ya está guardado no se cambia desde aquí.
app.post('/api/servicios/:id/completar', requiereSesion(), async (req, res) => {
    try {
        const c = await servCargar(req, res, 'realizar'); if (!c) return;
        if (!esAdmin(req.usuario) && !servEsTecnicoDe(req.usuario, c.s)) return res.status(403).json({ error: 'Solo el técnico asignado o administración completan los datos del servicio' });
        if (c.s.estado !== 'Realizado') return res.status(400).json({ error: 'Este servicio todavía no está marcado como realizado' });
        const b = req.body || {}, cambios = {}, esUrl = (u) => /^(https?:\/\/|\/(?!\/))/.test(u);
        const fotos = (Array.isArray(b.fotos) ? b.fotos : []).map(String).filter(esUrl).slice(0, 20);
        if (fotos.length && !(c.s.fotos || []).length) cambios.fotos = fotos;
        if (b.firma_url && esUrl(String(b.firma_url)) && !c.s.firma_url) cambios.firma_url = String(b.firma_url);
        const notas = String(b.notas_realizado || '').trim().slice(0, 4000);
        if (notas && !String(c.s.notas_realizado || '').trim()) cambios.notas_realizado = notas;
        if (c.s.monto_cobrar == null) {
            let monto;
            try { monto = servMonto(b.monto_cobrar); } catch (e) { return res.status(400).json({ error: e.message }); }
            if (monto !== null) cambios.monto_cobrar = monto;
        }
        if (!Object.keys(cambios).length) return res.status(400).json({ error: 'No hay nada nuevo que guardar' });
        const { data, error } = await supabase.from('servicios_mantenimiento').update({ ...cambios, updated_at: new Date().toISOString() }).eq('id', c.s.id).select().single();
        if (error) return res.status(500).json({ error: error.message });
        res.json({ success: true, servicio: data });
    } catch (e) {
        console.error('[SERVICIOS] completar:', e);
        res.status(500).json({ error: e.message });
    }
});

// ── Automatizaciones diarias de Servicios (hora de Florida) ──
// 7:00 AM: cada técnico recibe por WhatsApp sus servicios del día.
// 8:00 AM: administración recibe la lista de servicios atrasados.
// Se apagan con SERVICIOS_AUTOMATIZACIONES=off en el .env
function servAvisarAdmin(mensaje, s = null) {
    return fetch(SERV_N8N_NOTIF, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            event: 'notificacion_general', destinatario_nombre: 'Administración', destinatario_telefono: '',
            mensaje_directo: mensaje, mensaje_admin: mensaje, link: servLink(s),
            timestamp: new Date().toISOString(), is_admin_only: true,
        }),
        signal: AbortSignal.timeout(20000),
    }).then(r => r.ok).catch(e => { console.warn('[SERVICIOS] Aviso a administración no enviado:', e.message); return false; });
}

const diaFlorida = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: SERV_ZONA }); // AAAA-MM-DD
const horaFlorida = (d) => new Date(d).toLocaleTimeString('es-US', { timeZone: SERV_ZONA, hour: 'numeric', minute: '2-digit' });

async function servPendientesConClientes() {
    const { data: servicios, error } = await supabase.from('servicios_mantenimiento').select('*').eq('estado', 'Pendiente').order('fecha_programada', { ascending: true });
    if (error) throw new Error(error.message);
    const ids = [...new Set((servicios || []).map(s => s.cliente_id))];
    const { data: clientes } = ids.length ? await supabase.from('clientes_maestro').select(SERV_CAMPOS_CLIENTE).in('id', ids) : { data: [] };
    const mapa = new Map((clientes || []).map(c => [String(c.id), c]));
    return (servicios || []).map(s => ({ s, cli: mapa.get(String(s.cliente_id)) || null }));
}

async function servResumenTecnicos() {
    const hoy = diaFlorida(new Date());
    const deHoy = (await servPendientesConClientes()).filter(({ s }) => diaFlorida(s.fecha_programada) === hoy);
    const porTecnico = new Map();
    for (const item of deHoy) for (const id of servTecnicos(item.s)) {
        if (!porTecnico.has(id)) porTecnico.set(id, []);
        porTecnico.get(id).push(item);
    }
    const tecnicos = await servUsuarios([...porTecnico.keys()]);
    for (const t of tecnicos) {
        const lista = porTecnico.get(String(t.id)) || [];
        const lineas = lista.map(({ s, cli }, i) => `${i + 1}. ${horaFlorida(s.fecha_programada)} · ${cli?.nombre || 'Cliente'} (${s.unidad.replace('Renew ', '')})${cli?.direccion ? `\n   ${cli.direccion}` : ''}`);
        servAvisarTecnicos([t], `*Tus servicios de hoy* (${lista.length})\n\n${lineas.join('\n')}`);
    }
    console.log(`[SERVICIOS] Resumen del día enviado a ${tecnicos.length} técnico(s)`);
}

async function servAvisoAtrasados() {
    const hoy = diaFlorida(new Date());
    const atrasados = (await servPendientesConClientes()).filter(({ s }) => diaFlorida(s.fecha_programada) < hoy);
    if (!atrasados.length) return;
    const nombres = new Map((await servUsuarios(atrasados.flatMap(({ s }) => servTecnicos(s)))).map(u => [String(u.id), nombreUsr(u)]));
    const lineas = atrasados.slice(0, 25).map(({ s, cli }) => {
        const tecs = servTecnicos(s).map(id => nombres.get(id)).filter(Boolean).join(', ') || 'sin técnico';
        return `• ${new Date(s.fecha_programada).toLocaleDateString('es-US', { timeZone: SERV_ZONA, day: 'numeric', month: 'short' })} · ${cli?.nombre || 'Cliente'} (${s.unidad.replace('Renew ', '')}) · ${tecs}`;
    });
    if (atrasados.length > 25) lineas.push(`… y ${atrasados.length - 25} más`);
    servAvisarAdmin(`*Servicios atrasados* (${atrasados.length})\n\n${lineas.join('\n')}`);
    console.log(`[SERVICIOS] Aviso de ${atrasados.length} atrasado(s) enviado a administración`);
}

if (String(process.env.SERVICIOS_AUTOMATIZACIONES || '').toLowerCase() !== 'off') {
    cron.schedule('0 7 * * *', () => servResumenTecnicos().catch(e => console.error('[SERVICIOS] Resumen técnicos:', e.message)), { timezone: SERV_ZONA });
    cron.schedule('0 8 * * *', () => servAvisoAtrasados().catch(e => console.error('[SERVICIOS] Aviso atrasados:', e.message)), { timezone: SERV_ZONA });
}

// POST: volver a Pendiente (solo gestores)
app.post('/api/servicios/:id/reabrir', requiereSesion(), async (req, res) => {
    try {
        const c = await servCargar(req, res, 'gestionar'); if (!c) return;
        const { data, error } = await supabase.from('servicios_mantenimiento')
            .update({ estado: 'Pendiente', fecha_realizado: null, realizado_por: null, updated_at: new Date().toISOString() })
            .eq('id', c.s.id).select().single();
        if (error) return res.status(500).json({ error: error.message });
        servSincronizar('actualizar', data, c.cli, await servUsuarios(servTecnicos(data)));
        res.json({ success: true, servicio: data });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// DELETE: borrar servicio (solo gestores); se quita del calendario y se avisa a los técnicos
app.delete('/api/servicios/:id', requiereSesion(), async (req, res) => {
    try {
        const c = await servCargar(req, res, 'gestionar'); if (!c) return;
        const { error } = await supabase.from('servicios_mantenimiento').delete().eq('id', c.s.id);
        if (error) return res.status(500).json({ error: error.message });
        const tecnicos = await servUsuarios(servTecnicos(c.s));
        if (c.s.google_event_id) servSincronizar('eliminar', c.s, c.cli, tecnicos);
        if (c.s.estado === 'Pendiente') {
            servAvisarTecnicos(tecnicos, `*Servicio cancelado*\n\n*Cliente:* ${c.cli?.nombre || ''}\n*Fecha:* ${servFechaLegible(c.s.fecha_programada)}`);
        }
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ══════════════════════════════════════════════════════════════════════════════
// DECLINAR APLICACIÓN (proyecto en su primera fase, "Aprobación")
// La aplicación de crédito crea el proyecto directo en Aplicado; aquí se puede declinar
// mientras siga en la primera fase. Lo pueden hacer administración/CEO o el representante.
// El proyecto NO se borra: queda con estado 'Declinado' (sale del Kanban) y el cliente
// pasa a Declinado con el motivo. "Reactivar" lo devuelve a Aplicado en la misma fase.
// ══════════════════════════════════════════════════════════════════════════════
async function cargarAplicacion(req, res) {
    const { data: p } = await supabase.from('proyectos_dinamicos').select('*').eq('id', String(req.params.id)).maybeSingle();
    if (!p) { res.status(404).json({ error: 'Proyecto no encontrado' }); return null; }
    const { data: cli } = await supabase.from('clientes_maestro').select('*').eq('id', String(p.cliente_id)).maybeSingle();
    if (!cli) { res.status(404).json({ error: 'Cliente no encontrado' }); return null; }
    const uid = String(req.usuario.id);
    const esRep = idsVendedor(cli).includes(uid) || [p.responsable_id, p.asignado_a, p.vendedor_id].map(x => String(x || '')).includes(uid);
    if (!esAdmin(req.usuario) && !esRep) { res.status(403).json({ error: 'Solo administración o el representante del cliente pueden hacer esto' }); return null; }
    const { data: fases } = await supabase.from('admin_fases').select('id, orden').eq('pipeline_id', p.pipeline_id);
    const primera = (fases || []).sort((a, b) => (a.orden || 0) - (b.orden || 0))[0];
    return { p, cli, enPrimeraFase: !!primera && String(primera.id) === String(p.fase_id) };
}

app.post('/api/proyectos/:id/declinar', requiereSesion(), async (req, res) => {
    try {
        const c = await cargarAplicacion(req, res); if (!c) return;
        if (c.p.estado === 'Declinado') return res.status(400).json({ error: 'Esta aplicación ya está declinada' });
        if (!c.enPrimeraFase) return res.status(400).json({ error: 'Solo se puede declinar mientras el proyecto está en la primera fase (Aprobación)' });
        const motivo = String(req.body?.motivo || '').trim().slice(0, 1000);
        if (!motivo) return res.status(400).json({ error: 'Escribe el motivo' });
        const ahora = new Date().toISOString();
        const adj = (c.cli.adjuntos_oficina && typeof c.cli.adjuntos_oficina === 'object' && !Array.isArray(c.cli.adjuntos_oficina)) ? c.cli.adjuntos_oficina : {};
        const { error: e1 } = await supabase.from('proyectos_dinamicos').update({ estado: 'Declinado' }).eq('id', c.p.id);
        if (e1) return res.status(500).json({ error: e1.message });
        const cambiosCli = {
            macro_estado: 'Declinado',
            motivo_declinado: motivo,
            adjuntos_oficina: { ...adj, fecha_declinado: ahora, aplicacion_declinada: c.p.id, declinado_por: nombreUsr(req.usuario) },
        };
        const { error: e2 } = await supabase.from('clientes_maestro').update(cambiosCli).eq('id', c.cli.id);
        if (e2) {
            await supabase.from('proyectos_dinamicos').update({ estado: c.p.estado || 'Activo' }).eq('id', c.p.id);
            return res.status(500).json({ error: e2.message });
        }
        console.log(`[APLICACION] Declinada ${c.p.id} (cliente ${c.cli.id}) por ${req.usuario.id}`);
        res.json({ success: true, proyecto: { id: c.p.id, estado: 'Declinado' }, cliente: await sinRecibosAjenos({ id: c.cli.id, ...cambiosCli }, req.usuario) });
    } catch (e) {
        console.error('[APLICACION] declinar:', e);
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/proyectos/:id/reactivar', requiereSesion(), async (req, res) => {
    try {
        const c = await cargarAplicacion(req, res); if (!c) return;
        if (c.p.estado !== 'Declinado') return res.status(400).json({ error: 'Esta aplicación no está declinada' });
        const adj = (c.cli.adjuntos_oficina && typeof c.cli.adjuntos_oficina === 'object' && !Array.isArray(c.cli.adjuntos_oficina)) ? { ...c.cli.adjuntos_oficina } : {};
        delete adj.fecha_declinado; delete adj.aplicacion_declinada; delete adj.declinado_por;
        const { error: e1 } = await supabase.from('proyectos_dinamicos').update({ estado: 'Activo' }).eq('id', c.p.id);
        if (e1) return res.status(500).json({ error: e1.message });
        const cambiosCli = { macro_estado: 'En Proceso', estado: 'En Proceso', motivo_declinado: null, adjuntos_oficina: adj };
        const { error: e2 } = await supabase.from('clientes_maestro').update(cambiosCli).eq('id', c.cli.id);
        if (e2) return res.status(500).json({ error: e2.message });
        res.json({ success: true, proyecto: { id: c.p.id, estado: 'Activo' }, cliente: await sinRecibosAjenos({ id: c.cli.id, ...cambiosCli }, req.usuario) });
    } catch (e) {
        console.error('[APLICACION] reactivar:', e);
        res.status(500).json({ error: e.message });
    }
});

// ── Representante del cliente: asignar o reasignar (solo Admin/CEO) ──
// Cada cambio queda en adjuntos_oficina.historial_asignaciones; solo el servidor escribe esa lista.
const _objAdj = (a) => (a && typeof a === 'object' && !Array.isArray(a) ? a : {});
// extra.pide: a esa persona se le pregunta si lo acepta (Sí / No)
function conAsignacion(cli, nuevo, usuario, extra = {}) {
    const previo = _objAdj(cli.adjuntos_oficina);
    const historial = Array.isArray(previo.historial_asignaciones) ? previo.historial_asignaciones : [];
    return { ...previo, historial_asignaciones: [...historial, {
        fecha: new Date().toISOString(),
        a_id: String(nuevo.id), a: nuevo.nombre,
        antes: cli.vendedor_asignado_id ? (cli.vendedor_asignado_nombre || '') : '',
        ...(cli.vendedor_asignado_id ? { antes_id: String(cli.vendedor_asignado_id) } : {}), // hay clientes sin el nombre guardado
        por_id: String(usuario.id), por: nombreUsr(usuario), ...extra,
    }] };
}

// Aviso por el flujo n8n de notificaciones generales: a la persona, con copia al grupo de
// administración. Sin persona (o sin teléfono válido) va solo al grupo.
async function avisarPorCliente(cli, rep, mensaje, link = `${PUBLIC_BASE_URL}/index.html?deepCliente=${encodeURIComponent(cli.id)}`) {
    const telefono = _whatsappNumero(rep?.telefono), directo = telefono.length >= 11;
    try {
        const r = await fetch(SERV_N8N_NOTIF, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                event: 'notificacion_general', destinatario_nombre: rep ? nombreUsr(rep) : 'Administración',
                destinatario_telefono: directo ? telefono : '', mensaje_directo: mensaje,
                mensaje_admin: directo ? `[Notificación para ${nombreUsr(rep)}] ${mensaje}` : mensaje,
                link,
                timestamp: new Date().toISOString(), is_admin_only: !directo,
            }),
            signal: AbortSignal.timeout(20000),
        });
        if (!r.ok) throw new Error(`n8n respondió ${r.status}`);
        return { enviado: true };
    } catch (e) {
        console.error('[AVISO CLIENTE] no enviado:', e.message);
        return { enviado: false, motivo: 'el servicio de WhatsApp no respondió' };
    }
}

// ¿Todos sus proyectos vigentes están terminados? Cerrados, o con la venta hecha (pasada la fase
// "Certificado de Instalación" o en Comisión), igual que la pestaña "Cliente" de la app
const proyCerrado = (p) => !!p.fecha_cierre || !p.fase_id || /^(completado|finalizado|finished|cerrado|closed|venta|liquidado)$/i.test(p.estado || '');
async function proyectosFinalizados(proyectos) {
    const vigentes = (proyectos || []).filter(p => p.estado !== 'Declinado');
    if (!vigentes.length) return false;
    if (vigentes.every(proyCerrado)) return true;
    const { data: fases } = await supabase.from('admin_fases').select('id, nombre, orden, pipeline_id').in('pipeline_id', [...new Set(vigentes.map(p => p.pipeline_id).filter(Boolean))]);
    return vigentes.every(p => proyTerminado(p, fases));
}
function proyTerminado(p, fases) {
    if (proyCerrado(p)) return true;
    const fase = (fases || []).find(f => String(f.id) === String(p.fase_id));
    if (!fase) return false;
    const cert = fases.find(f => f.pipeline_id === fase.pipeline_id && /certificad/i.test(f.nombre || ''));
    return /comisi[oó]n|completado/i.test(fase.nombre || '') || (!!cert && Number(fase.orden) > Number(cert.orden));
}

async function avisarAsignacion(cli, rep, usuario, finalizado = false) {
    if (_whatsappNumero(rep.telefono).length < 11) return { enviado: false, motivo: 'no tiene un teléfono válido en su perfil' };
    const declinado = cli.macro_estado === 'Declinado';
    const mensaje = [
        declinado ? '*Te asignaron un cliente declinado*'
            : finalizado ? `*Te ${cli.vendedor_asignado_id ? 'reasignaron' : 'asignaron'} un proyecto finalizado*`
                : '*Te asignaron un nuevo cliente*',
        '',
        `*Cliente:* ${cli.nombre || 'Sin nombre'}`,
        cli.telefono ? `*Teléfono:* ${cli.telefono}` : null,
        cli.direccion ? `*Dirección:* ${cli.direccion}` : null,
        cli.departamento ? `*Unidad:* ${cli.departamento}` : null,
        declinado && cli.motivo_declinado ? `*Motivo por el que declinó:* ${cli.motivo_declinado}` : null,
        `*Asignado por:* ${nombreUsr(usuario)}`,
        '',
        '¿Lo aceptas? Entra aquí y marca *Sí* o *No*:',
    ].filter(l => l !== null).join('\n');
    return avisarPorCliente(cli, rep, mensaje);
}

// El representante responde si acepta el cliente. Si dice que no, da el motivo y se avisa al grupo
// de administración; el cliente sigue a su nombre hasta que administración lo reasigne.
app.post('/api/clientes/:id/responder-asignacion', requiereSesion(), async (req, res) => {
    try {
        const acepta = req.body?.acepta;
        const motivo = String(req.body?.motivo || '').trim().slice(0, 500);
        if (typeof acepta !== 'boolean') return res.status(400).json({ error: 'Marca Sí o No' });
        if (!acepta && motivo.length < 3) return res.status(400).json({ error: 'Escribe por qué no lo aceptas' });
        const { data: cli, error } = await supabase.from('clientes_maestro').select(`${SERV_CAMPOS_CLIENTE}, adjuntos_oficina`).eq('id', req.params.id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!cli) return res.status(404).json({ error: 'Cliente no encontrado' });
        const adj = _objAdj(cli.adjuntos_oficina);
        const historial = Array.isArray(adj.historial_asignaciones) ? [...adj.historial_asignaciones] : [];
        const ultima = historial[historial.length - 1];
        if (!ultima?.pide || String(ultima.a_id) !== String(req.usuario.id)) return res.status(403).json({ error: 'Este cliente ya no está asignado a ti' });
        if (ultima.respuesta) return res.status(409).json({ error: 'Ya respondiste esta asignación' });

        historial[historial.length - 1] = { ...ultima, respuesta: { acepta, ...(acepta ? {} : { motivo }), fecha: new Date().toISOString() } };
        const { error: eU } = await supabase.from('clientes_maestro').update({ adjuntos_oficina: { ...adj, historial_asignaciones: historial } }).eq('id', cli.id);
        if (eU) throw new Error(eU.message);

        let aviso = null;
        if (!acepta) aviso = await avisarPorCliente(cli, null, [
            '*Un representante no aceptó el cliente*',
            '',
            `*Representante:* ${nombreUsr(req.usuario)}`,
            `*Motivo:* ${motivo}`,
            '',
            `*Cliente:* ${cli.nombre || 'Sin nombre'}`,
            cli.telefono ? `*Teléfono:* ${cli.telefono}` : null,
            cli.direccion ? `*Dirección:* ${cli.direccion}` : null,
            `*Se lo había asignado:* ${ultima.por}`,
            '',
            'Entra aquí para reasignarlo:',
        ].filter(l => l !== null).join('\n'));
        res.json({ success: true, historial, aviso });
    } catch (e) {
        console.error('[RESPONDER ASIGNACION]', e.message);
        res.status(500).json({ error: 'No se pudo guardar tu respuesta. Intenta de nuevo.' });
    }
});

// Un cliente declinado vuelve a Prospecto: se avisa a su representante y al grupo de administración
app.post('/api/clientes/:id/revertir-prospecto', requiereSesion(), async (req, res) => {
    try {
        const { data: cli, error } = await supabase.from('clientes_maestro').select(`${SERV_CAMPOS_CLIENTE}, motivo_declinado`).eq('id', req.params.id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!cli) return res.status(404).json({ error: 'Cliente no encontrado' });
        // Solo el primero que lo cambia manda el aviso (doble clic, dos personas a la vez)
        const { data: hecho, error: eU } = await supabase.from('clientes_maestro').update({ macro_estado: 'Prospecto', motivo_declinado: null })
            .eq('id', cli.id).eq('macro_estado', 'Declinado').select('id');
        if (eU) throw new Error(eU.message);
        if (!hecho?.length) return res.status(409).json({ error: 'Este cliente ya no está declinado' });

        const ids = idsVendedor(cli);
        const reps = ids.length ? ((await supabase.from('usuarios').select('id, nombre, apellido, telefono, is_suspended').in('id', ids)).data || []).filter(u => !u.is_suspended) : [];
        const mensaje = [
            '*Un cliente declinado volvió a Prospecto*',
            '',
            `*Cliente:* ${cli.nombre || 'Sin nombre'}`,
            cli.telefono ? `*Teléfono:* ${cli.telefono}` : null,
            cli.direccion ? `*Dirección:* ${cli.direccion}` : null,
            cli.departamento ? `*Unidad:* ${cli.departamento}` : null,
            cli.motivo_declinado ? `*Había declinado por:* ${cli.motivo_declinado}` : null,
            `*Representante:* ${reps.map(nombreUsr).join(', ') || cli.vendedor_asignado_nombre || 'Sin asignar'}`,
            `*Lo pasó a Prospecto:* ${nombreUsr(req.usuario)}`,
            '',
            'Abre su ficha aquí:',
        ].filter(l => l !== null).join('\n');
        const conTelefono = reps.filter(r => _whatsappNumero(r.telefono).length >= 11);
        const avisos = await Promise.all((conTelefono.length ? conTelefono : [null]).map(r => avisarPorCliente(cli, r, mensaje)));
        res.json({ success: true, aviso: { enviado: avisos.every(a => a.enviado), representante: conTelefono.length > 0 } });
    } catch (e) {
        console.error('[REVERTIR PROSPECTO]', e.message);
        res.status(500).json({ error: 'No se pudo pasar a Prospecto. Intenta de nuevo.' });
    }
});

app.post('/api/clientes/:id/asignar', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const [{ data: cli, error: e1 }, { data: rep, error: e2 }] = await Promise.all([
            supabase.from('clientes_maestro').select(`${SERV_CAMPOS_CLIENTE}, motivo_declinado, adjuntos_oficina`).eq('id', req.params.id).maybeSingle(),
            supabase.from('usuarios').select('id, nombre, apellido, telefono, is_suspended').eq('id', String(req.body?.usuarioId || '')).maybeSingle(),
        ]);
        if (e1 || e2) throw new Error((e1 || e2).message);
        if (!cli) return res.status(404).json({ error: 'Cliente no encontrado' });
        if (!rep || rep.is_suspended) return res.status(400).json({ error: 'Ese representante no está activo' });
        const anteriores = idsVendedor(cli);
        if (anteriores.length === 1 && anteriores[0] === String(rep.id)) return res.status(400).json({ error: `${nombreUsr(rep)} ya es su representante` });

        const cambios = {
            vendedor_asignado_id: String(rep.id), vendedor_asignado_nombre: nombreUsr(rep),
            adjuntos_oficina: conAsignacion(cli, { id: rep.id, nombre: nombreUsr(rep) }, req.usuario, { pide: true }),
        };
        const { error } = await supabase.from('clientes_maestro').update(cambios).eq('id', cli.id);
        if (error) throw new Error(error.message);

        // Sus proyectos abiertos (y las aplicaciones declinadas) pasan al nuevo, para que pueda seguirlos.
        // Los ya cerrados se quedan con quien los trabajó, que así conserva su historial.
        const proyectos = [];
        const { data: suyos, error: eP } = await supabase.from('proyectos_dinamicos').select('*').eq('cliente_id', cli.id);
        if (eP) console.error('[ASIGNACION] proyectos:', eP.message);
        for (const p of suyos || []) {
            if (proyCerrado(p) && p.estado !== 'Declinado') continue;
            const resp = String(p.responsable_id || '').split(',').map(x => x.trim()).filter(Boolean);
            // Si hay varios responsables, solo se cambia al representante anterior
            if (resp.length && !resp.some(x => anteriores.includes(x)) && anteriores.length) continue;
            const responsable_id = [...new Set([String(rep.id), ...resp.filter(x => !anteriores.includes(x) && anteriores.length)])].join(',');
            const { error: eR } = await supabase.from('proyectos_dinamicos').update({ responsable_id }).eq('id', p.id);
            if (eR) console.error('[ASIGNACION] proyecto', p.id, eR.message);
            else proyectos.push({ id: p.id, responsable_id });
        }
        const aviso = await avisarAsignacion(cli, rep, req.usuario, await proyectosFinalizados(suyos));
        res.json({ success: true, cliente: await sinRecibosAjenos({ id: cli.id, ...cambios }, req.usuario), proyectos, aviso });
    } catch (e) {
        console.error('[ASIGNACION]', e.message);
        res.status(500).json({ error: 'No se pudo asignar. Intenta de nuevo.' });
    }
});

// "Requiere atención": marca el proyecto, deja la nota en su chat y avisa por WhatsApp al representante
app.post('/api/proyectos/:id/atencion', requiereSesion(), async (req, res) => {
    try {
        const nota = String(req.body?.nota || '').trim().slice(0, 1000);
        if (!nota) return res.status(400).json({ error: 'Escribe qué necesita atención' });
        const { data: proy, error } = await supabase.from('proyectos_dinamicos').select('*').eq('id', req.params.id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!proy) return res.status(404).json({ error: 'Proyecto no encontrado' });
        const { data: cli, error: e2 } = await supabase.from('clientes_maestro').select(SERV_CAMPOS_CLIENTE).eq('id', proy.cliente_id).maybeSingle();
        if (e2) throw new Error(e2.message);
        if (!cli) return res.status(404).json({ error: 'Este proyecto no tiene cliente' });

        let discusion = proy.discusion;
        if (typeof discusion === 'string') { try { discusion = JSON.parse(discusion); } catch (e) { discusion = []; } }
        discusion = [...(Array.isArray(discusion) ? discusion : []), {
            type: 'user', user_id: req.usuario.id, user: req.usuario.nombre || 'Usuario', text: `Requiere atención: ${nota}`,
            mentions: [], date: new Date().toISOString(),
        }];
        const { error: e3 } = await supabase.from('proyectos_dinamicos').update({ tiene_problema: true, discusion }).eq('id', proy.id);
        if (e3) throw new Error(e3.message);

        // Representante del cliente; si no tiene, quien lleva el proyecto
        const ids = idsVendedor(cli).length ? idsVendedor(cli) : String(proy.responsable_id || '').split(',').map(x => x.trim()).filter(Boolean);
        const { data: usuarios } = ids.length ? await supabase.from('usuarios').select('id, nombre, apellido, telefono, is_suspended').in('id', ids) : { data: [] };
        const reps = (usuarios || []).filter(u => !u.is_suspended);
        const mensaje = [
            '*Un proyecto requiere tu atención*', '',
            `*Cliente:* ${cli.nombre || 'Sin nombre'}`,
            cli.telefono ? `*Teléfono:* ${cli.telefono}` : null,
            `*Nota:* ${nota}`,
            `*Avisa:* ${nombreUsr(req.usuario)}`, '',
            'Abre el proyecto aquí:',
        ].filter(l => l !== null).join('\n');
        const link = `${PUBLIC_BASE_URL}/index.html?deepProyecto=${encodeURIComponent(proy.id)}&deepCliente=${encodeURIComponent(cli.id)}`;
        // Sin representante (o sin teléfono válido) el aviso llega solo al grupo de administración
        const avisos = await Promise.all((reps.length ? reps : [null]).map(async (rep) => {
            const r = await avisarPorCliente(cli, rep, mensaje, link);
            const directo = !!rep && _whatsappNumero(rep.telefono).length >= 11;
            return { nombre: rep ? nombreUsr(rep) : '', enviado: r.enviado, directo };
        }));
        res.json({ success: true, discusion, avisos });
    } catch (e) {
        console.error('[ATENCION]', e.message);
        res.status(500).json({ error: 'No se pudo guardar. Intenta de nuevo.' });
    }
});

// Edición rápida de los datos de una fase (técnico, fechas, opciones, textos): solo Admin/CEO.
// Corrige el dato y nada más: no avanza la fase, no avisa al técnico ni cambia el calendario.
app.put('/api/proyectos/:id/fase-datos', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const b = req.body?.respuestas;
        const ids = b && typeof b === 'object' && !Array.isArray(b) ? Object.keys(b) : [];
        if (!ids.length || ids.length > 60 || ids.some(id => typeof b[id] !== 'string')) return res.status(400).json({ error: 'No hay cambios para guardar' });
        const { data: proy, error } = await supabase.from('proyectos_dinamicos').select('id, pipeline_id, tecnico_id').eq('id', req.params.id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!proy) return res.status(404).json({ error: 'Proyecto no encontrado' });
        const [cam, fas, pre] = await Promise.all([
            supabase.from('admin_campos_formulario').select('id, fase_id, tipo').in('id', ids),
            supabase.from('admin_fases').select('id').eq('pipeline_id', proy.pipeline_id),
            supabase.from('respuestas_dinamicas').select('*').eq('proyecto_id', proy.id).in('campo_id', ids),
        ]);
        for (const r of [cam, fas, pre]) if (r.error) throw new Error(r.error.message);
        const fases = new Set((fas.data || []).map(f => String(f.id)));
        const campos = (cam.data || []).filter(c => fases.has(String(c.fase_id)));
        if (campos.length !== ids.length) return res.status(400).json({ error: 'Uno de los campos ya no existe. Recarga la página.' });
        if (campos.some(c => /^(Archivo|Contrato|Aplicación de Crédito|Orden de Trabajo|Recibo )/.test(c.tipo || ''))) return res.status(400).json({ error: 'Los archivos no se guardan aquí' });

        const extra = {};
        const campoTec = campos.find(c => c.tipo === 'Técnico');
        if (campoTec) {
            const tec = b[campoTec.id].trim();
            if (tec) {
                const { data: u, error: eU } = await supabase.from('usuarios').select('id').eq('id', tec).maybeSingle();
                if (eU) throw new Error(eU.message);
                if (!u) return res.status(400).json({ error: 'Ese técnico ya no existe' });
            }
            extra.tecnico_id = tec || null;
        }
        const filas = campos.map(c => {
            const antes = (pre.data || []).find(r => String(r.campo_id) === String(c.id));
            return { ...(antes || { id: `resp_ef_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`, proyecto_id: proy.id, campo_id: c.id }), valor: b[c.id].trim().slice(0, 5000) };
        });
        const { error: e2 } = await supabase.from('respuestas_dinamicas').upsert(filas, { onConflict: 'id' });
        if (e2) throw new Error(e2.message);
        if (campoTec) {
            const { error: e3 } = await supabase.from('proyectos_dinamicos').update(extra).eq('id', proy.id);
            if (e3) throw new Error(e3.message);
        }
        res.json({ success: true, filas, ...extra });
    } catch (e) {
        console.error('[FASE-DATOS]', e.message);
        res.status(500).json({ error: 'No se pudo guardar. Intenta de nuevo.' });
    }
});

// Editar una nota de las fases (tarjeta "Notas"): solo Admin/CEO. Vacía = se quita
app.put('/api/proyectos/:id/notas/:nota', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        if (typeof req.body?.texto !== 'string') return res.status(400).json({ error: 'Falta el texto de la nota' });
        const { data: resp, error } = await supabase.from('respuestas_dinamicas').select('*').eq('id', req.params.nota).maybeSingle();
        if (error) throw new Error(error.message);
        if (!resp || String(resp.proyecto_id) !== String(req.params.id)) return res.status(404).json({ error: 'Esa nota ya no existe' });
        const { data: campo, error: e2 } = await supabase.from('admin_campos_formulario').select('*').eq('id', resp.campo_id).maybeSingle();
        if (e2) throw new Error(e2.message);
        if (!/nota|observaci|comentario/i.test(campo?.etiqueta || '')) return res.status(400).json({ error: 'Eso no es una nota' });
        const valor = req.body.texto.trim().slice(0, 5000);
        const { error: e3 } = await supabase.from('respuestas_dinamicas').update({ valor }).eq('id', resp.id);
        if (e3) throw new Error(e3.message);
        res.json({ success: true, id: resp.id, valor });
    } catch (e) {
        console.error('[NOTAS]', e.message);
        res.status(500).json({ error: 'No se pudo guardar. Intenta de nuevo.' });
    }
});

// Datos de la tarjeta "Resumen" de un proyecto (contacto del cliente y descripción): solo Admin/CEO
app.put('/api/proyectos/:id/resumen', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const { data: proy, error: e1 } = await supabase.from('proyectos_dinamicos').select('*').eq('id', req.params.id).maybeSingle();
        if (e1) throw new Error(e1.message);
        if (!proy) return res.status(404).json({ error: 'Proyecto no encontrado' });
        const { data: cli, error: e2 } = await supabase.from('clientes_maestro').select('*').eq('id', proy.cliente_id).maybeSingle();
        if (e2) throw new Error(e2.message);
        if (!cli) return res.status(404).json({ error: 'Este proyecto no tiene cliente' });
        const b = req.body || {};
        // Solo lo que llegó y existe como columna
        const tomar = (fila, campos) => Object.fromEntries(Object.entries(campos).filter(([k]) => typeof b[k] === 'string' && k in fila).map(([k, max]) => [k, b[k].trim().slice(0, max)]));
        const cliente = tomar(cli, { email: 160, telefono: 30, direccion: 300, licencia: 60 });
        const proyecto = tomar(proy, { descripcion: 2000 });
        // Fecha de creación: YYYY-MM-DD. Si se guarda con hora, a mediodía para que no cambie de día según la zona
        if (b.fecha && b.fecha !== String(proy.fecha || '').slice(0, 10)) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha) || isNaN(new Date(b.fecha + 'T12:00:00Z')) || new Date(b.fecha + 'T12:00:00Z').toISOString().slice(0, 10) !== b.fecha) return res.status(400).json({ error: 'La fecha de creación no es válida' });
            proyecto.fecha = String(proy.fecha || '').length > 10 ? `${b.fecha}T12:00:00.000Z` : b.fecha;
        }
        // Cambiar de proyecto (Water, Solar...): empieza en la primera fase del nuevo, porque las fases son otras
        if (b.pipeline_id && String(b.pipeline_id) !== String(proy.pipeline_id)) {
            if (proyCerrado(proy)) return res.status(400).json({ error: 'Este proyecto ya está cerrado: no se puede cambiar de tipo' });
            const [{ data: pip, error: e3 }, { data: fases, error: e4 }, { data: otros, error: e5 }] = await Promise.all([
                supabase.from('admin_pipelines').select('*').eq('id', String(b.pipeline_id)).maybeSingle(),
                supabase.from('admin_fases').select('*').eq('pipeline_id', String(b.pipeline_id)),
                supabase.from('proyectos_dinamicos').select('*').eq('cliente_id', cli.id),
            ]);
            if (e3 || e4 || e5) throw new Error((e3 || e4 || e5).message);
            const primera = (fases || []).sort((x, y) => Number(x.orden) - Number(y.orden))[0];
            if (!pip || !primera) return res.status(400).json({ error: 'Ese proyecto no existe o no tiene fases' });
            if ((otros || []).some(p => p.id !== proy.id && String(p.pipeline_id) === String(pip.id))) return res.status(409).json({ error: `Este cliente ya tiene un proyecto ${pip.nombre}` });
            Object.assign(proyecto, { pipeline_id: pip.id, fase_id: primera.id });
            // El cliente deja la unidad anterior (si no le queda otro proyecto ahí) y queda activo en la nueva
            const unidad = (n) => ['Solar', 'Water', 'Home'].find(d => String(n || '').toLowerCase().includes(d.toLowerCase()));
            const nueva = unidad(pip.nombre);
            if (nueva) {
                const { data: viejo } = await supabase.from('admin_pipelines').select('*').eq('id', String(proy.pipeline_id)).maybeSingle();
                const antes = unidad(viejo?.nombre);
                const sigue = (otros || []).some(p => p.id !== proy.id && String(p.pipeline_id) === String(proy.pipeline_id));
                const deptos = (Array.isArray(cli.departamentos_activos) ? cli.departamentos_activos : []).filter(d => unidad(d) !== nueva && (sigue || !antes || unidad(d) !== antes));
                cliente.departamentos_activos = [...deptos, nueva];
                if (!sigue && 'departamento' in cli) cliente.departamento = /renew/i.test(cli.departamento || '') ? `Renew ${nueva}` : nueva;
            }
        }
        if (b.quitarColaborador) {
            const id = String(b.quitarColaborador), lista = Array.isArray(proy.colaboradores) ? proy.colaboradores : [];
            const quitado = lista.find(c => String(c?.id) === id);
            proyecto.colaboradores = lista.filter(c => String(c?.id) !== id);
            if (quitado && Array.isArray(proy.discusion)) proyecto.discusion = [...proy.discusion, { type: 'system', text: `${nombreUsr(req.usuario)} quitó a ${quitado.nombre || 'alguien'} de los colaboradores.`, date: new Date().toISOString() }];
        }
        if (cliente.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cliente.email)) return res.status(400).json({ error: 'El email no es válido' });
        if (cliente.telefono && cliente.telefono.replace(/\D/g, '').length < 7) return res.status(400).json({ error: 'El teléfono no es válido' });
        if ('direccion' in cliente && cliente.direccion !== (cli.direccion || '')) {
            const zip = zipDeCliente({ direccion: cliente.direccion });
            if (zip) cliente.zip = zip;
        }
        if (Object.keys(cliente).length) {
            const { error } = await supabase.from('clientes_maestro').update(cliente).eq('id', cli.id);
            if (error) throw new Error(error.message);
        }
        if (Object.keys(proyecto).length) {
            const { error } = await supabase.from('proyectos_dinamicos').update(proyecto).eq('id', proy.id);
            if (error) throw new Error(error.message);
        }
        res.json({ success: true, cliente, proyecto });
    } catch (e) {
        console.error('[RESUMEN]', e.message);
        res.status(500).json({ error: 'No se pudo guardar. Intenta de nuevo.' });
    }
});

// Borrar un recibo de pago subido. Tiene que hacerse aquí: /api/upsert conserva a propósito los
// documentos de la ficha (preservarDocsServidor), así que la app no puede quitarlos guardando el cliente.
app.post('/api/recibos/borrar-archivo', requiereSesion(), async (req, res) => {
    try {
        const clienteId = String(req.body?.clienteId || ''), url = String(req.body?.url || '').trim();
        if (!clienteId || !url) return res.status(400).json({ error: 'Faltan datos del recibo' });
        const filtro = await filtroRecibosDe(req.usuario);
        if (filtro && !filtro.mio(url)) return res.status(403).json({ error: 'No puedes eliminar el recibo de otra persona' });
        const falla = (error) => { if (error) throw new Error(textoErrorSupabase(error)); };
        // El mismo archivo puede estar guardado con la dirección completa del almacén o con la del proxy
        const ruta = (u) => String(u).trim().replace(/^https?:\/\/[^/]+(\/storage\/v1)?(\/object\/public)?\//, '/api/storage-proxy/');
        const esEse = (u) => ruta(u) === ruta(url);
        const sinUrl = (v) => String(v || '').split(',').map(s => s.trim()).filter(s => s && !esEse(s)).join(',');
        const contiene = (v) => String(v || '').split(',').some(s => s.trim() && esEse(s));

        const { data: cli, error: eC } = await supabase.from('clientes_maestro').select('adjuntos_oficina').eq('id', clienteId).maybeSingle();
        falla(eC);
        if (!cli) return res.status(404).json({ error: 'Cliente no encontrado' });
        const { data: proys, error: eP } = await supabase.from('proyectos_dinamicos').select('id').eq('cliente_id', clienteId);
        falla(eP);
        const ids = (proys || []).map(p => p.id);

        // 1. Campos de las fases
        const respuestas = [];
        if (ids.length) {
            const { data, error } = await supabase.from('respuestas_dinamicas').select('id, valor').in('proyecto_id', ids);
            falla(error);
            for (const r of (data || []).filter(x => contiene(x.valor))) {
                const valor = sinUrl(r.valor);
                falla((await supabase.from('respuestas_dinamicas').update({ valor }).eq('id', r.id)).error);
                respuestas.push({ id: r.id, valor });
            }
        }
        // 2. Sección "Recibos": solo los que se crearon al subir el archivo (los generados con el formulario se quedan)
        const recibos = [];
        if (ids.length) {
            const { data, error } = await supabase.from('recibos_pagos').select('id, pdf_url').in('id', ids.flatMap(i => [`rec_up_${i}_v`, `rec_up_${i}_t`]));
            falla(error);
            for (const r of (data || []).filter(x => contiene(x.pdf_url))) {
                const pdf_url = sinUrl(r.pdf_url);
                const q = supabase.from('recibos_pagos');
                falla((await (pdf_url ? q.update({ pdf_url }) : q.delete()).eq('id', r.id)).error);
                recibos.push({ id: r.id, pdf_url });
            }
        }
        // 3. Ficha del cliente
        const adj = (cli.adjuntos_oficina && typeof cli.adjuntos_oficina === 'object' && !Array.isArray(cli.adjuntos_oficina)) ? { ...cli.adjuntos_oficina } : {};
        ['recibo_vendedor_url', 'recibo_tecnico_url', 'recibo_url'].forEach(k => {
            if (!contiene(adj[k])) return;
            const queda = sinUrl(adj[k]) || (k === 'recibo_url' ? adj.recibo_vendedor_url || adj.recibo_tecnico_url : '');
            if (queda) adj[k] = queda; else delete adj[k];
        });
        falla((await supabase.from('clientes_maestro').update({ adjuntos_oficina: adj }).eq('id', clienteId)).error);

        console.log(`[RECIBO] Archivo borrado del cliente ${clienteId} por ${req.usuario.id}`);
        res.json({ success: true, adjuntos_oficina: filtro ? filtro.cliente({ adjuntos_oficina: adj }).adjuntos_oficina : adj, respuestas, recibos });
    } catch (e) {
        console.error('[RECIBO] borrar:', e);
        res.status(500).json({ error: 'No se pudo borrar el recibo: ' + e.message });
    }
});

// POST: Sincronización manual de la Lista de Precios desde Google Sheets
app.post('/api/sync-google-sheets', requiereSesion(), async (req, res) => {
    try {
        console.log('[API/SYNC] Petición manual de sincronización recibida.');
        const result = await syncPreciosFromSheets(supabase);
        if (result.success) {
            res.json({ success: true, count: result.count, ocultos: result.ocultos || [], manuales: result.manuales || [], renombrados: result.renombrados || [], repetidos: result.repetidos || [], sinCodigo: result.sinCodigo || [], message: result.message || 'Sincronizado' });
        } else {
            res.status(500).json({ success: false, error: result.error });
        }
    } catch (e) {
        console.error('[API/SYNC] Error:', e);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/db', requiereSesion(), async (req, res) => {
    try {
        const db = req.body;
        console.log('[SUPABASE] Syncing local changes to cloud...');

        // Ejecutar upserts en paralelo para cada tabla
        const syncTasks = [];

        if (db.Usuarios?.length) {
            console.log('[SUPABASE] Preparing Usuarios for upsert:', db.Usuarios.length, 'records');
            // Map ONLY the columns that exist in Supabase's 'usuarios' table
            const usrs = db.Usuarios.map(u => {
                const mapped = {
                    id:         u.id         || null,
                    nombre:     u.nombre     || null,
                    apellido:   u.apellido   || null,
                    email:      u.email      || null,
                    password:   u.password   || null,
                    rol:        u.rol        || null,
                    rango:      u.rango      || null,
                    rango_solar: u.rango_solar || null,
                    department: u.department || null,
                    dob:        u.dob        || null,
                    foto:       u.foto       || null,
                    telefono:   u.telefono   || null,
                    w9_url:     u.w9_url     || u.w9Url || null,
                    carnet_url: u.carnet_url || u.carnetUrl || null,
                    contrato_url: u.contrato_url || u.contratoUrl || null,
                    estatus_rrhh: u.estatus_rrhh || null,
                    is_suspended: u.is_suspended || false,
                    sede:         u.sede         || null,
                    unidades:   Array.isArray(u.unidades) ? u.unidades : [],
                    // --- NEW FIELDS ---
                    tel_emergencia: u.tel_emergencia || null,
                    contacto_emergencia_nombre: u.contacto_emergencia_nombre || null,
                    direccion:      u.direccion      || null,
                    zelle_nombre:   u.zelle_nombre   || null,
                    zelle_cuenta:   u.zelle_cuenta   || null,
                    zelle_tel:      u.zelle_tel      || null,
                    banco_nombre:   u.banco_nombre   || null,
                    banco_cuenta:   u.banco_cuenta   || null,
                    banco_ruta:     u.banco_ruta     || null,
                    zadarma_sip_id: u.zadarma_sip_id || null,
                    ver_catalogo:   !!u.ver_catalogo,
                    ver_partners:   !!u.ver_partners,
                    ...('ver_lista_precios' in u ? { ver_lista_precios: !!u.ver_lista_precios } : {})
                };
                if (mapped.id === 'u1') console.log('[DEBUG-U1] Mapped Carlos:', JSON.stringify(mapped));
                return mapped;
            });
            syncTasks.push(
                limitarCambiosUsuarios(usrs, req.usuario).then(conservarPasswords).then(conPassword => supabase.from('usuarios').upsert(conPassword, { onConflict: 'id' })).then(({ error }) => {
                    if (error) {
                        console.error('[DIAGNOSTIC SUPABASE] Error guardando usuarios:', error);
                        throw error;
                    } else {
                        console.log('[DIAGNOSTIC SUPABASE] Usuarios guardados correctamente.');
                    }
                })
            );
        }
        if (db.Clientes_Maestro?.length) {
            // Pre-fetch existing clients to merge server-side background data safely (like grabacion_url)
            const clientIds = db.Clientes_Maestro.map(c => c.id);
            const { data: existingClients } = await supabase.from('clientes_maestro').select('id, historial_llamadas').in('id', clientIds);
            const existingMap = {};
            if (existingClients) {
                existingClients.forEach(c => existingMap[c.id] = c);
            }
            
            // Pre-fetch origin Leads for new clients to guarantee we don't lose webhooks that hit the lead before conversion
            const newClientsFromLeads = db.Clientes_Maestro.filter(c => !existingMap[c.id] && c.origen_tipo === 'call_center' && c.origen_id);
            const leadIds = newClientsFromLeads.map(c => c.origen_id);
            const leadMap = {};
            if (leadIds.length > 0) {
                const { data: leadsData } = await supabase.from('call_center_prospectos').select('id, historial_llamadas').in('id', leadIds);
                if (leadsData) {
                    leadsData.forEach(l => leadMap[l.id] = l);
                }
            }

            // Mapeo para asegurar nombres de columnas correctos
            const cli = db.Clientes_Maestro.map(item => {
                const mapped = {
                    id: item.id, 
                    nombre: item.nombre || null, 
                    email: item.email || null, 
                    telefono: item.telefono || null,
                    direccion: item.direccion || null, 
                    zip: zipDeCliente(item) || item.zip || null, 
                    state_id: item.state_id || null, 
                    dob: item.dob || null,
                    empresa: item.empresa || null, 
                    estado: item.estado || null, 
                    foto: item.foto || null, 
                    licencia: item.licencia || null,
                    notas: item.notas || null, 
                    fecha: item.fecha || null, 
                    archivos_adjuntos: item.archivos_adjuntos || null,
                    // ── ORIGEN (Call Center / Vendedor) ──
                    origen_tipo:              item.origen_tipo              || null,
                    origen_nombre:            item.origen_nombre            || null,
                    origen_id:                item.origen_id                || item.creador_id || null,
                    vendedor_asignado_id:     item.vendedor_asignado_id     || item.responsable_id || null,
                    vendedor_asignado_nombre: item.vendedor_asignado_nombre || null,
                    // ── NUEVAS COLUMNAS (Módulo Clientes v2) ──
                    departamento:       item.departamento       || null,
                    adjunto_id_url:     item.adjunto_id_url     || null,
                    adjunto_bill_url:   item.adjunto_bill_url   || null,
                    adjunto_seguro_url: item.adjunto_seguro_url || null,
                    macro_estado:       item.macro_estado       || null,
                    departamentos_activos: item.departamentos_activos || [],
                    fecha_inicio:       item.fecha_inicio       || null,
                    google_place_id:    item.google_place_id    || null,
                };
                // CRITICAL: Only include adjuntos_oficina and contrato_water_url if they
                // have a real value in the LOCAL cache.
                if (item.adjuntos_oficina && !Array.isArray(item.adjuntos_oficina) && Object.keys(item.adjuntos_oficina).length > 0) {
                    mapped.adjuntos_oficina = item.adjuntos_oficina;
                }
                if (item.contrato_water_url) {
                    mapped.contrato_water_url = item.contrato_water_url;
                } else if (item.adjuntos_oficina?.contrato_url) {
                    mapped.contrato_water_url = item.adjuntos_oficina.contrato_url;
                }
                if (item.credit_app_url) {
                    mapped.credit_app_url = item.credit_app_url;
                }
                
                // MERGE historial_llamadas
                if (item.historial_llamadas) {
                    const existing = existingMap[item.id] || (item.origen_tipo === 'call_center' && leadMap[item.origen_id] ? leadMap[item.origen_id] : null);
                    if (existing && existing.historial_llamadas) {
                        const callMap = {};
                        // 1. Load server calls (source of truth for recordings and new calls)
                        existing.historial_llamadas.forEach(c => {
                            if (c.call_id) callMap[c.call_id] = { ...c };
                        });
                        // 2. Overlay client calls (source of truth for proyecto_id modifications)
                        item.historial_llamadas.forEach(c => {
                            if (c.call_id) {
                                if (callMap[c.call_id]) {
                                    callMap[c.call_id].proyecto_id = c.proyecto_id || callMap[c.call_id].proyecto_id;
                                    if (!callMap[c.call_id].grabacion_url && c.grabacion_url) {
                                        callMap[c.call_id].grabacion_url = c.grabacion_url;
                                    }
                                } else {
                                    callMap[c.call_id] = { ...c };
                                }
                            }
                        });
                        mapped.historial_llamadas = Object.values(callMap).sort((a,b) => new Date(a.fecha) - new Date(b.fecha));
                    } else {
                        mapped.historial_llamadas = item.historial_llamadas;
                    }
                }
                return mapped;
            });
            syncTasks.push(conservarRecibosAjenos('clientes_maestro', cli, req.usuario).then(rows => preservarDocsServidor('clientes_maestro', rows, req.usuario)).then(rows => supabase.from('clientes_maestro').upsert(rows, { onConflict: 'id' })));
        }

        if (db.Proyectos_Dinamicos?.length) {
            // Strip fields that don't exist in the Supabase table (e.g. 'estado', 'asignado_a')
            // Sanitize fase_id so 'Completado' becomes null (to avoid invalid UUID error in Supabase)
            const proy = db.Proyectos_Dinamicos.map(({ asignado_a, direccion, nombre_cliente, telefono_cliente, email_cliente, email, telefono, etapa, fase_orden, total_fases, zip, licencia, id_photo, ...rest }) => ({
                ...rest,
                fase_id: rest.fase_id === 'Completado' ? null : rest.fase_id
            }));
            console.log("PROYECTOS TO UPSERT:", JSON.stringify(proy).substring(0, 500));
            syncTasks.push(preservarDocsServidor('proyectos_dinamicos', proy).then(rows => supabase.from('proyectos_dinamicos').upsert(rows, { onConflict: 'id' })));
        }
        if (db.Respuestas_Dinamicas?.length) {
            // Filtrar respuestas con IDs inválidos o nulos que causan errores de FK
            const cleanResps = db.Respuestas_Dinamicas.filter(r => 
                r.id && r.proyecto_id && r.campo_id && 
                r.campo_id !== 'null' && r.proyecto_id !== 'null'
            );
            if (cleanResps.length > 0) {
                syncTasks.push(conservarRecibosAjenos('respuestas_dinamicas', cleanResps, req.usuario).then(rows => supabase.from('respuestas_dinamicas').upsert(rows, { onConflict: 'id' })));
            }
        }
        if (db.Admin_Pipelines?.length) {
            syncTasks.push(supabase.from('admin_pipelines').upsert(db.Admin_Pipelines, { onConflict: 'id' }));
        }
        if (db.Admin_Fases?.length) {
            syncTasks.push(supabase.from('admin_fases').upsert(db.Admin_Fases, { onConflict: 'id' }));
        }
        if (db.Admin_Catalogos?.length) {
            syncTasks.push(supabase.from('admin_catalogos').upsert(db.Admin_Catalogos, { onConflict: 'id' }));
        }
        if (db.Admin_Campos_Formulario?.length) {
            syncTasks.push(supabase.from('admin_campos_formulario').upsert(db.Admin_Campos_Formulario, { onConflict: 'id' }));
        }
        if (db.academiaContent?.length) {
            const mappedAca = db.academiaContent.map(item => ({
                id:             item.id,
                titulo:         item.titulo         || null,
                tipo:           item.tipo           || null,
                enlace:         item.enlace         || null,
                miniaturaUrl:   item.miniaturaUrl   || null,
                permisos:       item.permisos       || [],
                fecha_creacion: item.fecha_creacion || null,
                parent_id:      item.parent_id      || null,
                is_folder:      !!item.is_folder,
                notas:          item.notas          || null
            }));
            syncTasks.push(supabase.from('academia_content').upsert(mappedAca, { onConflict: 'id' }));
        }
        if (db.anuncios_corporativos?.length) {
            const mappedAnu = db.anuncios_corporativos.map(item => ({
                id:              item.id,
                titulo:          item.titulo          || null,
                mensaje:         item.mensaje         || null,
                audiencia:       item.audiencia       || null,
                foto_url:        item.foto_url        || null,
                fecha:           item.fecha           || null,
                estado_lecturas: item.estado_lecturas || []
            }));
            syncTasks.push(supabase.from('anuncios_corporativos').upsert(mappedAnu, { onConflict: 'id' }));
        }
        if (db.inventarioGlobal?.length) {
            const mappedInv = db.inventarioGlobal.map(item => ({
                id:           item.id,
                nombre_item:  item.nombreItem   || null,
                ecosistema:   item.ecosistema   || null,
                category:     item.category     || null,
                locacion:     item.locacion     || null,
                storage:      item.storage      || null,
                stock_actual: item.stockActual  || 0,
                medida:       item.medida       || null,
                boton:        item.boton        || null,
                color:        item.color        || null
            }));
            syncTasks.push(supabase.from('inventario_global').upsert(mappedInv, { onConflict: 'id' }));
        }
        if (db.historialInventario?.length) {
            const mappedHist = db.historialInventario.map(h => ({
                fecha:             h.fecha             || new Date().toISOString(),
                tecnico_nombre:    h.tecnico_nombre    || null,
                item_nombre:       h.item_nombre       || null,
                item_id:           h.item_id           || null,
                cantidad_retirada: h.cantidad_retirada || 0,
                sede:              h.sede              || 'orlando',
                ecosistema:        h.ecosistema        || 'solar',
                proyecto_id:       h.proyecto_id       || null,
                cliente_nombre:    h.cliente_nombre    || null,
                tipo_movimiento:   h.tipo_movimiento   || null
            }));
            console.log(`[SUPABASE] Upserting ${mappedHist.length} history records...`);
            const histTask = supabase.from('historial_inventario').upsert(mappedHist, { onConflict: 'fecha' }).then(({data, error}) => {
                if (error) {
                    console.error('[SUPABASE ERROR] table historial_inventario:', error.message, error.details);
                    return { error };
                }
                return { data };
            });
            syncTasks.push(histTask);
        }

        if (db.Admin_Proveedores?.length) {
            const mappedPrv = db.Admin_Proveedores.map(item => ({
                id:                 item.id,
                empresa_nombre:     item.empresa || null,
                contacto_principal: item.contacto || null,
                categoria_servicio: item.servicio || null,
                telefono:           item.telefono || null,
                area_cobertura:     item.area || null,
                email:              item.email || null,
                w9_url:             item.w9Url || null,
                seguro_url:         item.seguroUrl || null,
                fecha_registro:     item.created_at || new Date().toISOString()
            }));
            syncTasks.push(supabase.from('partners_directorio').upsert(mappedPrv, { onConflict: 'id' }));
        }

        // Adelantos: solo Admin/CEO pueden escribirlos
        if (db.rrhh_adelantos?.length && esAdmin(req.usuario)) {
            const cleanAdelantos = db.rrhh_adelantos.map(a => ({
                id: a.id,
                trabajador_id: a.trabajador_id || null,
                trabajador_nombre: a.trabajador_nombre || null,
                monto: a.monto || 0,
                fecha: a.fecha || null,
                motivo: a.motivo || null,
                document_url: a.document_url || null,
                created_at: a.created_at || new Date().toISOString()
            }));
            syncTasks.push(supabase.from('rrhh_adelantos').upsert(cleanAdelantos, { onConflict: 'id' }));
        }

        if (db.Admin_Roles?.length) {
            const cleanRoles = db.Admin_Roles.map(r => ({
                id: r.id,
                nombre: r.nombre || null,
                permisos: r.permisos || {},
                is_base: !!r.is_base,
                created_at: r.created_at || new Date().toISOString()
            }));
            syncTasks.push(supabase.from('admin_roles').upsert(cleanRoles, { onConflict: 'id' }));
        }

        if (db.calendario_eventos?.length) {
            const mappedEv = db.calendario_eventos.map(ev => ({
                id:            ev.id,
                nombre:        ev.nombre || null,
                fecha_inicio:  ev.fecha_inicio || null,
                fecha_fin:     ev.fecha_fin || null,
                direccion:     ev.direccion || null,
                descripcion:   ev.descripcion || null,
                color:         ev.color || null,
                colaboradores: Array.isArray(ev.colaboradores) ? ev.colaboradores.map(c => typeof c === 'string' ? c : JSON.stringify(c)) : [],
                departamentos: ev.departamentos || [],
                attendees:     ev.attendees || [],
                adjunto_url:   ev.adjunto_url || null,
                created_at:    ev.created_at || ev.fecha_creacion || new Date().toISOString()
            }));
            
            console.log('[DEBUG SUPABASE] Upserting calendario_eventos:', JSON.stringify(mappedEv[0]).substring(0, 200));
            
            const req = supabase.from('calendario_eventos').upsert(mappedEv, { onConflict: 'id' }).then(({data, error}) => {
                if (error) {
                    console.error('[CRITICAL] calendario_eventos Upsert Failed!', error);
                    throw error;
                }
                return data;
            });
            syncTasks.push(req);
        }

        if (db.admin_meetings?.length) {
            const cleanMeetings = db.admin_meetings.map(m => ({
                id: m.id,
                titulo: m.titulo || null,
                texto: m.texto || null,
                enlace: m.enlace || null,
                imagen_url: m.imagen_url || null,
                audiencia: m.audiencia || null,
                audiencia_tags: Array.isArray(m.audiencia_tags) ? m.audiencia_tags : [],
                created_at: m.created_at || new Date().toISOString()
            }));
            syncTasks.push(supabase.from('admin_meetings').upsert(cleanMeetings, { onConflict: 'id' }));
        }

        if (db.admin_meetings_reads?.length) {
            const cleanReads = db.admin_meetings_reads.map(r => ({
                id: r.id,
                meeting_id: r.meeting_id || null,
                user_id: r.user_id || null,
                read_at: r.read_at || new Date().toISOString()
            }));
            syncTasks.push(supabase.from('admin_meetings_reads').upsert(cleanReads, { onConflict: 'id' }));
        }

        if (db.Recibos_Pagos?.length) {
            const mappedRec = db.Recibos_Pagos.map(r => ({
                id:               r.id,
                proyecto_id:      r.proyecto_id      || null,
                tipo:             r.tipo             || null,
                trabajador_id:    r.trabajador_id    || null,
                trabajador_nombre:r.trabajador_nombre|| null,
                cliente_nombre:   r.cliente_nombre   || null,
                direccion:        r.direccion        || null,
                fecha_recibo:     r.fecha_recibo     || null,
                datos_json:       r.datos_json       || {},
                pdf_url:          r.pdf_url          || null
            }));
            syncTasks.push(conservarRecibosAjenos('recibos_pagos', mappedRec, req.usuario).then(rows => supabase.from('recibos_pagos').upsert(rows, { onConflict: 'id' })));
        }
        if (db.mensajes_internos?.length) {
            syncTasks.push(supabase.from('mensajes_internos').upsert(db.mensajes_internos, { onConflict: 'id' }));
        }
        // Counters are computed dynamically from real data — no table needed

        // Ejecutar upserts con manejo de errores individual para no tumbar el servidor
        const results = await Promise.allSettled(syncTasks);
        
        const errors = [];
        results.forEach((res, i) => {
            if (res.status === 'rejected') {
                console.error(`[CRITICAL SYNC REJECTION] Task ${i} failed:`, res.reason);
                errors.push(res.reason);
            } else if (res.value && res.value.error) {
                console.warn(`[SUPABASE SYNC WARNING] Table sync had issues:`, res.value.error.message);
                // No lo tratamos como error fatal para no bloquear el flujo del usuario
            }
        });

        if (errors.length > 0) {
            console.error('[SUPABASE SYNC ERROR SUMMARY]', errors);
            // Solo devolvemos 500 si el error es realmente crítico (opcional)
        }

        res.json({ success: true, warning: errors.length > 0 });
    } catch (error) {
        console.error('[CRITICAL ERROR] api/db post:', error);
        res.status(500).json({ error: 'Fallo crítico al sincronizar con Supabase' });
    }
});

// ── FAST GRANULAR UPSERT API ──
// Recibe { table: 'nombre_tabla', records: [ { id: '...', ... } ] }
// ── PRESERVAR DOCUMENTOS GENERADOS EN EL SERVIDOR ──
// Endpoints como /api/generar-orden escriben la URL del PDF directo en Supabase.
// Si luego el navegador guarda el cliente/proyecto con su copia en caché (vieja),
// pisaría adjuntos_oficina y los *_url con vacío y el documento "desaparece".
// Aquí se fusiona: lo que trae el navegador gana solo si tiene valor.
const _vacio = (v) => v === null || v === undefined || v === '';
// Al pasar un cliente a "Declinado" se guarda el día en adjuntos_oficina.fecha_declinado
// (Rendimiento Global y la lista de Declinados lo usan para ubicarlo en el mes correcto).
function marcarFechaDeclinado(table, rec, prev) {
    if (table !== 'clientes_maestro' || !rec || rec.macro_estado !== 'Declinado') return rec;
    const adjPrev = (prev && prev.adjuntos_oficina && typeof prev.adjuntos_oficina === 'object' && !Array.isArray(prev.adjuntos_oficina)) ? prev.adjuntos_oficina : {};
    const adjIn = (rec.adjuntos_oficina && typeof rec.adjuntos_oficina === 'object' && !Array.isArray(rec.adjuntos_oficina)) ? rec.adjuntos_oficina : {};
    // Solo cuando cambia a Declinado (los que ya estaban declinados conservan lo que tengan)
    if (prev && prev.macro_estado === 'Declinado') return rec;
    return { ...rec, adjuntos_oficina: { ...adjPrev, ...adjIn, fecha_declinado: new Date().toISOString() } };
}

// ── ZIP automático: de la dirección; si no lo trae, el ya guardado o el de la Orden de Trabajo ──
function zipDeCliente(c) {
    const cinco = (v) => (String(v || '').match(/^\s*(\d{5})(-\d{4})?\s*$/) || [])[1];
    // Solo el número de 5 cifras al final de la dirección (nunca el número de la casa)
    const enDireccion = (String(c?.direccion || '').trim().match(/(?<=\s|,)(\d{5})(?:-\d{4})?(?=[\s,.]*(?:USA|US|United States|FL|Florida)?[\s,.]*$)/i) || [])[1];
    return enDireccion || cinco(c?.zip) || cinco(c?.adjuntos_oficina?.orden_trabajo_datos?.comprador?.zipCode) || '';
}

async function preservarDocsServidor(table, records, usuario) {
    if (!['clientes_maestro', 'proyectos_dinamicos'].includes(table) || !Array.isArray(records) || !records.length) return records;
    const ids = [...new Set(records.map(r => r && r.id).filter(Boolean))];
    if (!ids.length) return records;
    const existentes = {};
    try {
        for (let i = 0; i < ids.length; i += 200) {
            const { data, error } = await supabase.from(table).select('*').in('id', ids.slice(i, i + 200));
            if (error) { console.warn('[PRESERVAR-DOCS]', table, error.message); return records; }
            (data || []).forEach(row => { existentes[row.id] = row; });
        }
    } catch (e) {
        console.warn('[PRESERVAR-DOCS] fallo leyendo existentes:', e.message);
        return records;
    }
    return records.map(rec => marcarFechaDeclinado(table, rec, existentes[rec && rec.id])).map(rec => {
        const prev = rec && existentes[rec.id];
        // Cliente nuevo que alguien crea ya a nombre de otra persona: también es una asignación
        if (!prev && table === 'clientes_maestro' && usuario && rec?.vendedor_asignado_id && !idsVendedor(rec).includes(String(usuario.id)))
            return { ...rec, adjuntos_oficina: conAsignacion({ adjuntos_oficina: { ..._objAdj(rec.adjuntos_oficina), historial_asignaciones: [] } }, { id: rec.vendedor_asignado_id, nombre: rec.vendedor_asignado_nombre || '' }, usuario) };
        if (!prev) return rec;
        const out = { ...rec };
        // La app arma el proyecto con datos del cliente (co_id_photo, contratos...): lo que no es columna no se guarda
        if (table === 'proyectos_dinamicos') Object.keys(out).forEach(k => { if (!(k in prev)) delete out[k]; });
        // Columnas de documentos (*_url): no borrar una URL existente con vacío
        Object.keys(out).forEach(k => {
            if (k.endsWith('_url') && _vacio(out[k]) && !_vacio(prev[k])) out[k] = prev[k];
        });
        // adjuntos_oficina: fusionar llave por llave
        const prevAdj = (prev.adjuntos_oficina && typeof prev.adjuntos_oficina === 'object' && !Array.isArray(prev.adjuntos_oficina)) ? prev.adjuntos_oficina : null;
        if (prevAdj && 'adjuntos_oficina' in out) {
            const inAdj = (out.adjuntos_oficina && typeof out.adjuntos_oficina === 'object' && !Array.isArray(out.adjuntos_oficina)) ? out.adjuntos_oficina : {};
            const merged = { ...prevAdj };
            Object.keys(inAdj).forEach(k => { if (!_vacio(inAdj[k]) || !(k in merged)) merged[k] = inAdj[k]; });
            out.adjuntos_oficina = merged;
        }
        // Historial de representantes: manda el del servidor, y un cambio hecho desde otra pantalla también se anota
        if (table === 'clientes_maestro') {
            const historial = prevAdj?.historial_asignaciones;
            if (historial && out.adjuntos_oficina) out.adjuntos_oficina = { ...out.adjuntos_oficina, historial_asignaciones: historial };
            if (usuario && out.vendedor_asignado_id && String(out.vendedor_asignado_id) !== String(prev.vendedor_asignado_id || '')) {
                const base = _objAdj(out.adjuntos_oficina || prevAdj);
                out.adjuntos_oficina = conAsignacion({ ...prev, adjuntos_oficina: { ...base, historial_asignaciones: historial } },
                    { id: out.vendedor_asignado_id, nombre: out.vendedor_asignado_nombre || '' }, usuario);
            }
        }
        return out;
    });
}

app.post('/api/upsert', requiereSesion(), async (req, res) => {
    try {
        const { table, records } = req.body;
        if (!table || !records || !Array.isArray(records)) {
            return res.status(400).json({ error: 'Formato incorrecto. Se requiere "table" y un array "records".' });
        }
        if (TABLAS_SOLO_SERVIDOR.includes(table)) return res.status(403).json({ error: 'Esta tabla no se puede modificar desde la app' });
        if (table === 'rrhh_adelantos' && !esAdmin(req.usuario)) return res.status(403).json({ error: 'Solo Admin o CEO pueden gestionar adelantos' });
        
        console.log(`[SUPABASE GRANULAR] Upserting ${records.length} records into ${table}...`);
        
        // ── STRIP VIRTUAL FIELDS ──
        // Some tables have computed/virtual fields that only exist in memory, not in Supabase.
        let sanitizedRecords = records;
        if (table === 'admin_campos_formulario') {
            sanitizedRecords = records.map(c => ({
                id: c.id,
                fase_id: c.fase_id,
                etiqueta: c.etiqueta,
                tipo: c.tipo,
                opciones: c.opciones || ''
            }));
        } else if (table === 'proyectos_dinamicos') {
            sanitizedRecords = records.map(({ 
                asignado_a,
                direccion, nombre_cliente, telefono_cliente, email_cliente, email, telefono, etapa, fase_orden, total_fases, zip, licencia, id_photo, ...rest 
            }) => ({
                ...rest,
                // Sanitize fase_id: 'Completado' is not a valid UUID
                fase_id: rest.fase_id === 'Completado' ? null : rest.fase_id
            }));
        } else if (table === 'clientes_maestro') {
            // Strip fields that don't exist in Supabase schema
            sanitizedRecords = records.map(({ 
                creador_id, responsable_id, id_photo, is_locked, 
                foto_id, lat, lng, motivo_declinacion, ...rest 
            }) => (motivo_declinacion && !rest.motivo_declinado ? { ...rest, motivo_declinado: motivo_declinacion } : rest))
              .map((r) => {
                  // Solo si el registro ya trae la columna (o va solo), para no vaciar el zip de otros en el mismo lote
                  const zip = ('zip' in r || records.length === 1) && zipDeCliente(r);
                  return zip ? { ...r, zip } : r;
              });
        } else if (table === 'usuarios') {
            // Map ONLY the columns that exist in Supabase's 'usuarios' table
            sanitizedRecords = records.map(u => ({
                id:                         u.id                         || null,
                nombre:                     u.nombre                     || null,
                apellido:                   u.apellido                   || null,
                email:                      u.email                      || null,
                password:                   u.password                   || null,
                rol:                        u.rol                        || null,
                rango:                      u.rango                      || null,
                rango_solar:                u.rango_solar                || null,
                department:                 u.department                 || null,
                dob:                        u.dob                        || null,
                foto:                       u.foto                       || null,
                telefono:                   u.telefono                   || null,
                w9_url:                     u.w9_url                     || u.w9Url || null,
                carnet_url:                 u.carnet_url                 || u.carnetUrl || null,
                contrato_url:               u.contrato_url               || u.contratoUrl || null,
                estatus_rrhh:               u.estatus_rrhh               || null,
                is_suspended:               u.is_suspended               || false,
                sede:                       u.sede                       || null,
                unidades:                   Array.isArray(u.unidades) ? u.unidades : [],
                equipo_ids:                 Array.isArray(u.equipo_ids) ? u.equipo_ids : [],
                pipeline_ids:               Array.isArray(u.pipeline_ids) ? u.pipeline_ids : [],
                tel_emergencia:             u.tel_emergencia             || null,
                contacto_emergencia_nombre: u.contacto_emergencia_nombre || null,
                direccion:                  u.direccion                  || null,
                zelle_nombre:               u.zelle_nombre               || null,
                zelle_cuenta:               u.zelle_cuenta               || null,
                zelle_tel:                  u.zelle_tel                  || null,
                banco_nombre:               u.banco_nombre               || null,
                banco_cuenta:               u.banco_cuenta               || null,
                banco_ruta:                 u.banco_ruta                 || null,
                zadarma_sip_id:             u.zadarma_sip_id             || null,
                ver_catalogo:               !!u.ver_catalogo,
                ver_partners:               !!u.ver_partners,
                ...('ver_lista_precios' in u ? { ver_lista_precios: !!u.ver_lista_precios } : {})
            }));
            sanitizedRecords = await conservarPasswords(await limitarCambiosUsuarios(sanitizedRecords, req.usuario));
        } else if (table === 'calendario_eventos') {
            sanitizedRecords = records.map(ev => ({
                ...ev,
                colaboradores: Array.isArray(ev.colaboradores) ? ev.colaboradores.map(c => typeof c === 'string' ? c : JSON.stringify(c)) : [],
                attendees: ev.attendees || []
            }));
        } else if (table === 'historial_inventario') {
            // Strip the client-side 'id' string because Supabase uses a serial/integer ID
            sanitizedRecords = records.map(({ id, ...rest }) => rest);
        } else if (table === 'water_productos') {
            sanitizedRecords = records.map(r => ({
                ...r,
                solo_equipo_grande: r.precio_dealer ?? r.solo_equipo_grande ?? 0
            }));
        }
        
        // El id es el identificador por defecto para el conflicto en la mayoría de tablas
        let conflictObj = { onConflict: 'id' };
        if (table === 'historial_inventario') conflictObj.onConflict = 'fecha';
        
        sanitizedRecords = await conservarRecibosAjenos(table, sanitizedRecords, req.usuario);
        sanitizedRecords = await preservarDocsServidor(table, sanitizedRecords, req.usuario);

        let { error, data } = await supabase.from(table).upsert(sanitizedRecords, conflictObj).select();
        
        if (error && table === 'water_productos' && error.message && error.message.includes('precio_dealer')) {
            const fallbackRecords = sanitizedRecords.map(({ precio_dealer, ...rest }) => rest);
            const retryRes = await supabase.from(table).upsert(fallbackRecords, conflictObj).select();
            error = retryRes.error;
            data = retryRes.data;
        }
        
        if (error) {
            console.error(`[SUPABASE UPSERT ERROR] table ${table}:`, error.message);
            return res.status(500).json({ error: error.message, details: error });
        }
        
        // La respuesta tampoco lleva recibos ajenos
        if (Array.isArray(data) && ['clientes_maestro', 'respuestas_dinamicas', 'recibos_pagos'].includes(table)) {
            const filtro = await filtroRecibosDe(req.usuario);
            if (filtro) data = table === 'clientes_maestro' ? data.map(filtro.cliente)
                : table === 'respuestas_dinamicas' ? data.map(filtro.respuesta)
                : data.filter(filtro.deVisible);
        }
        res.json({ success: true, count: records.length, data: table === 'usuarios' && Array.isArray(data) ? data.map(u => usuarioParaSesion(u, req.usuario)) : data });
    } catch (error) {
        console.error('[CRITICAL ERROR] api/upsert:', error);
        res.status(500).json({ error: 'Fallo crítico en upsert granular' });
    }
});

// ── PDF GENERATION HELPER ──
// ── ORDEN DE TRABAJO: payload del formulario → campos de molde_orden_v5.pdf ──
const MOLDE_ORDEN = 'molde_orden_v5.pdf';
function buildWorkOrderPdfData(raw, dealerName) {
  const c = raw.comprador || {};
  const e = raw.equipos || {};
  const i = raw.instalacion || {};
  const f = raw.finanzas || {};
  const s = raw.firmas || {};
  const X = (v) => (v ? 'X' : '');
  const num = (v) => parseFloat(String(v || '').replace(/[^0-9.]/g, '')) || 0;
  const todayStr = new Date().toLocaleDateString('en-US', { timeZone: SERV_ZONA, month: '2-digit', day: '2-digit', year: 'numeric' });

  // Payloads antiguos (agente n8n) no traen formaPago: se deduce de los montos
  const formas = Array.isArray(f.formaPago) ? f.formaPago : [];
  const legacy = !formas.length && f.cuotaInicialMarcada === undefined && !f.otroMetodo;
  const financiado = formas.includes('Financed') || (legacy && (num(f.cantidad_financiar) > 0 || num(f.saldo_financiado) > 0));
  const tarjeta = formas.includes('Credit Card') || (legacy && num(f.tarjetaMonto) > 0);
  const efectivo = formas.includes('Cash') || (legacy && !financiado && !tarjeta && num(f.precioContado) > 0);
  const inicial = f.cuotaInicialMarcada !== undefined ? !!f.cuotaInicialMarcada : num(f.cuotaInicial) > 0;

  return {
    fecha_orden: raw.fecha || todayStr,
    comprador_1: [c.nombre || c.nombreCompleto, c.segundoNombre].filter(Boolean).join(' / '),
    telefono: c.telefono || '',
    email: c.email || '',
    direccion: c.direccion || '',
    ciudad: c.ciudad || '',
    estado: c.estado || '',
    zip: c.zipCode || c.zip || '',

    equipo_softener: X(e.suavizadorCasa_entera || e.suavizadorCasa),
    equipo_ro: X(e.osmosisReversa || e.osmosisReverso),
    agua_ciudad: X(e.aguaCiudad),
    equipo_well: X(e.aguaPozo),
    equipo_otro: X(e.otro || e.otros || e.otro_texto),
    equipo_otro_texto: e.otros || e.otro_texto || '',

    fecha_inst: i.fechaEstimada || '',
    hora_9_2: X(i.horario === '9:00am-2:00pm'),
    hora_2_6: X(i.horario === '2:00pm-6:00pm'),
    instrucciones: i.instruccionesEspeciales || '',

    pago_efectivo: X(efectivo),
    pago_financiado: X(financiado),
    pago_tarjeta: X(tarjeta),
    pago_inicial: X(inicial),
    cuota_inicial: inicial ? String(f.cuotaInicial || '').replace(/^\s*\$\s*/, '') : '',
    pago_otro: X(f.otroMetodo || f.otroMetodoTexto),
    pago_otro_texto: f.otroMetodoTexto || '',

    firma_comp1: s.comprador_1 || s.comprador || '',
    firma_comp2: s.comprador_2 || '',
    nombre_rep: dealerName || '',
    firma_rep: s.representante || '',
    fecha_c1: todayStr,
    fecha_c2: (s.comprador_2 || c.segundoNombre) ? todayStr : '',
    fecha_rep: raw.fecha_rep || todayStr,
  };
}

// opciones.fitImages: las firmas conservan su proporción dentro del campo (alineadas a la izquierda)
async function generarPDF(moldePath, datos, opciones = {}) {
  const pdfBuffer  = fs.readFileSync(moldePath);
  const pdfDoc     = await PDFDocument.load(pdfBuffer);
  const form       = pdfDoc.getForm();

  // Helper to get value from nested or flat object
  const getValue = (key) => {
    if (datos[key] !== undefined) return datos[key];
    // Check nested cliente or firmas
    if (key.includes('fullname') || key.includes('nombre')) return datos.cliente?.nombre || datos.nombre;
    if (key.includes('address') || key.includes('direccion')) return datos.cliente?.direccion || datos.direccion;
    if (key.includes('date') || key.includes('fecha')) return datos.cliente?.fecha || datos.fecha;
    if (key.includes('rep_name')) return datos.firmas?.nombreRepresentante || datos.nombreRepresentante;
    if (key.includes('firma_cliente')) return datos.firmas?.cliente || datos.signature;
    if (key.includes('firma_rep')) return datos.firmas?.representante;
    return '';
  };

  const fields = form.getFields();
  for (const field of fields) {
    try {
      const type = field.constructor.name;
      const name = field.getName();
      const value = getValue(name);

      if (!value) {
        // console.log(`[PDF] Campo vacío o no mapeado: ${name}`);
        continue;
      }

      if (type === 'PDFTextField' || type === 'n') {
        try {
          const textField = form.getTextField(name);
          console.log(`[PDF] Rellenando campo: ${name} | Valor: ${String(value).substring(0, 20)}...`);
          
          if (typeof value === 'string' && value.startsWith('data:image/png;base64,')) {
            console.log(`[PDF] Insertando imagen en: ${name}`);
            const base64Data = value.split(',')[1];
            const imageBytes = Buffer.from(base64Data, 'base64');
            const pngImage   = await pdfDoc.embedPng(imageBytes);

            const widgets = textField.acroField.getWidgets();
            if (widgets && widgets.length > 0) {
              const widget  = widgets[0];
              const rect    = widget.getRectangle();
              const pages   = pdfDoc.getPages();
              let pageOfField = pages[0];
              for (const p of pages) {
                try { if (p.ref === widget.P()) { pageOfField = p; break; } } catch(_) {}
              }
              let box = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
              if (opciones.fitImages) {
                const dims = pngImage.scaleToFit(rect.width, rect.height);
                box = { x: rect.x, y: rect.y + (rect.height - dims.height) / 2, width: dims.width, height: dims.height };
              }
              // ── FIX: Draw white background first so transparent PNG areas ──
              // don't render as dark/black in PDF viewers
              pageOfField.drawRectangle({
                ...box,
                color: rgb(1, 1, 1),
                borderWidth: 0,
              });
              pageOfField.drawImage(pngImage, box);
              textField.setText('');
            }
          } else {
            textField.setText(String(value));
            // FIX: If a field is multiline (or explicitly forced to be), setting an explicit font size prevents pdf-lib from vertically centering the text
            try {
              if (name === 'nota' || name.toLowerCase().includes('nota') || name.toLowerCase().includes('note')) {
                textField.enableMultiline();
                textField.setFontSize(10);
              } else if (textField.isMultiline()) {
                textField.setFontSize(10);
              }
            } catch (e) {}
          }
        } catch (innerErr) {
          console.warn(`[PDF] Error al escribir en campo ${name}:`, innerErr.message);
        }
      } else if (type === 'PDFCheckBox') {
        try {
          const checkBox = form.getCheckBox(name);
          console.log(`[PDF] Rellenando checkbox: ${name} | Valor: ${value}`);
          if (value === true || value === 'true' || value === 'on' || value === 'si' || value === 'X' || value === 'x') {
            checkBox.check();
          } else {
            checkBox.uncheck();
          }
        } catch (innerErr) {
          console.warn(`[PDF] Error al escribir en checkbox ${name}:`, innerErr.message);
        }
      }
    } catch (err) {
      console.error(`[PDF] Error crítico en bucle de campos para ${field.getName()}:`, err.message);
    }
  }

  console.log(`[PDF] Todos los campos procesados (${fields.length}). Preparando guardado final...`);
  
  // ── FLATTEN FORM ──
  // Without flattening, PDF viewers show form fields as empty even when values
  // are set in the AcroForm metadata. We flatten to bake values into the page.
  // Wrapped in try-catch to prevent crashes on complex templates.
  try {
    form.flatten();
    console.log('[PDF] form.flatten() completado correctamente.');
  } catch (flatErr) {
    console.warn('[PDF] form.flatten() falló, intentando updateFieldAppearances():', flatErr.message);
    try {
      form.updateFieldAppearances();
    } catch (appErr) {
      console.warn('[PDF] updateFieldAppearances() también falló. El PDF puede mostrar campos vacíos.', appErr.message);
    }
  }
  
  try {
    const savedBytes = await pdfDoc.save();
    console.log(`[PDF] Guardado de bytes completado. Tamaño: ${savedBytes.length} bytes.`);
    return savedBytes;
  } catch (saveErr) {
    console.error(`[PDF CRITICAL] Error al ejecutar pdfDoc.save():`, saveErr);
    throw saveErr;
  }
}

// ── CONFIRMACION DE INSTALACION WATER PDF ENDPOINT ──
// Guarda en la ficha del cliente: solo el equipo, o el propio servidor cuando el cliente firma
const CLAVE_INTERNA = crypto.randomBytes(32).toString('hex');
const sesionOInterno = (req, res, next) => req.headers['x-interno'] === CLAVE_INTERNA ? next() : requiereSesion()(req, res, next);
app.post('/api/generar-confirmacion-instalacion', sesionOInterno, async (req, res) => {
    console.log('[/api/generar-confirmacion-instalacion] Petición recibida.');
    try {
        let d = req.body.datos || req.body;
        const moldePath = path.join(__dirname, 'confirmacion_instalacion_water_molde_v2.pdf');

        if (!fs.existsSync(moldePath)) {
            return res.status(404).json({ error: 'No se encontró el PDF de confirmación molde' });
        }
        const evidencia = await tomarEvidencia(req, d, 'confirmacion');

        // Mapeo de datos (radio buttons y booleanos -> 'X' o vacío porque son TextFields en el PDF)
        // Las 3 observaciones van en una sola confirmación Sí/No + iniciales
        d.obs_yes = d.confirmacion_cliente === 'si' ? 'X' : '';
        d.obs_no  = d.confirmacion_cliente === 'no' ? 'X' : '';
        d.obs_iniciales = d.iniciales || '';

        d.chk_water_treatment = d.water_treatment ? 'X' : '';
        d.chk_reverse_osmosis = d.reverse_osmosis ? 'X' : '';
        d.chk_well_water = d.well_water ? 'X' : '';

        console.log('[PDF] Generando confirmación con molde:', moldePath);
        let pdfBytes = await generarPDF(moldePath, d, { fitImages: true });

        // Extras de Instalación (los llena el técnico después de la firma): van como
        // página(s) adicional(es) dentro del mismo PDF de la confirmación.
        const ex = d.extras;
        const conExtras = !!(ex && ex.hubo === 'si');
        const pdfSinExtras = pdfBytes;
        if (conExtras) {
            const moldeExtras = path.join(__dirname, 'extras_instalacion_molde.pdf');
            if (!fs.existsSync(moldeExtras)) throw new Error('No se encontró el PDF molde de Extras de Instalación');
            const { extras, firma_comprador, ...base } = d;
            const extrasBytes = await generarPDF(moldeExtras, {
                ...base,
                extras_millas: ex.millas || '',
                extras_trabajo: ex.trabajo || '',
                extras_dias_monto: ex.dias_monto || '',
                extras_total: ex.total || '',
            });
            const final = await PDFDocument.load(pdfBytes);
            const extrasDoc = await PDFDocument.load(extrasBytes);
            const paginas = await final.copyPages(extrasDoc, extrasDoc.getPageIndices());
            paginas.forEach((p) => final.addPage(p));
            pdfBytes = await final.save();
        }

        // Subir a Supabase
        const esBorrador = !!d._borrador;
        const finalUrl = await guardarPdfSeguro(esBorrador ? 'confirmaciones/borradores' : 'confirmaciones', 'confirmacion_instalacion', pdfBytes);
        if (!finalUrl) throw new Error('No se pudo guardar el PDF');
        let targetClienteId = d.clienteId || null;
        {
            // Guardar en clientes_maestro si hay proyectoId o clienteId
            if (!targetClienteId && d.proyectoId) {
                const { data: proy } = await supabase.from('proyectos_dinamicos')
                    .select('cliente_id').eq('id', d.proyectoId).single();
                if (proy?.cliente_id) targetClienteId = proy.cliente_id;
            }

            if (targetClienteId && !esBorrador) {
                const { data: cli } = await supabase.from('clientes_maestro')
                    .select('adjuntos_oficina').eq('id', targetClienteId).single();
                if (!cli) throw new Error('No se pudo leer la ficha del cliente'); // sin leerla se borrarían sus otros adjuntos
                let adj = (!cli?.adjuntos_oficina || Array.isArray(cli.adjuntos_oficina)) ? {} : cli.adjuntos_oficina;
                adj.confirmacion_instalacion_url = finalUrl;
                if (conExtras) adj.extras_instalacion_url = finalUrl;
                if (evidencia.url) adj.evidencia_confirmacion_url = evidencia.url;
                // Solo adjuntos_oficina: la columna confirmacion_instalacion_url no existe en la tabla
                // y hacía fallar todo el update (la confirmación nunca quedaba en el cliente).
                adj.ultima_confirmacion_fecha = new Date().toISOString();
                const { error: ciErr } = await supabase.from('clientes_maestro')
                    .update({ adjuntos_oficina: adj })
                    .eq('id', targetClienteId);
                if (ciErr) console.error(`[CONFIRMACION] No se pudo ligar al cliente ${targetClienteId}:`, ciErr.message);
                else console.log(`[CONFIRMACION] Cliente ${targetClienteId} actualizado.`);
            }
        }

        // Firmada en persona: su copia sale de aquí (la firmada por enlace la manda /api/firmas/:token)
        if (!esBorrador && d.firma_comprador && req.headers['x-interno'] !== CLAVE_INTERNA) (async () => enviarConfirmacionCliente({
            nombre: d.comprador, telefono: d.telefono, clienteId: targetClienteId, evidencia: evidencia.url,
            pdfUrl: conExtras ? await guardarPdfSeguro('confirmaciones/copias', 'confirmacion_instalacion', pdfSinExtras) : finalUrl,
        }))().catch(e => console.error('[EVIDENCIA] Copia de la confirmación:', e.message));

        res.json({ success: true, url: finalUrl, evidencia_url: evidencia.url, evidencia: evidencia.estado });
    } catch (err) {
        console.error('[/api/generar-confirmacion-instalacion] Error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ── EXTRAS DE INSTALACION WATER PDF ENDPOINT ──
// Millas, trabajo extra, días y monto y total. El PDF se guarda en el cliente (la pantalla lo liga a la fase).
app.post('/api/generar-extras-instalacion', requiereSesion(), async (req, res) => {
    try {
        const d = req.body.datos || req.body;
        const moldePath = path.join(__dirname, 'extras_instalacion_molde.pdf');
        if (!fs.existsSync(moldePath)) {
            return res.status(404).json({ error: 'No se encontró el PDF molde de Extras de Instalación' });
        }

        const pdfBytes = await generarPDF(moldePath, d);
        const fileName = `extras_instalacion/extras_instalacion_${Date.now()}.pdf`;
        const { error: uploadError } = await supabase.storage
            .from('archivos_renew')
            .upload(fileName, pdfBytes, { contentType: 'application/pdf', upsert: true });
        if (uploadError) throw new Error('No se pudo guardar el PDF: ' + uploadError.message);
        const { data: { publicUrl: finalUrl } } = supabase.storage.from('archivos_renew').getPublicUrl(fileName);

        let targetClienteId = d.clienteId || null;
        if (!targetClienteId && d.proyectoId) {
            const { data: proy } = await supabase.from('proyectos_dinamicos')
                .select('cliente_id').eq('id', d.proyectoId).single();
            if (proy?.cliente_id) targetClienteId = proy.cliente_id;
        }
        if (targetClienteId) {
            const { data: cli } = await supabase.from('clientes_maestro')
                .select('adjuntos_oficina').eq('id', targetClienteId).single();
            const adj = (!cli?.adjuntos_oficina || Array.isArray(cli.adjuntos_oficina)) ? {} : cli.adjuntos_oficina;
            adj.extras_instalacion_url = finalUrl;
            await supabase.from('clientes_maestro').update({ adjuntos_oficina: adj }).eq('id', targetClienteId);
        }

        res.json({ success: true, url: finalUrl, pdfBase64: Buffer.from(pdfBytes).toString('base64') });
    } catch (err) {
        console.error('[/api/generar-extras-instalacion] Error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ── FIRMA VIRTUAL DEL CLIENTE (enlace único por WhatsApp) ──
// El agente Renew Water crea una solicitud con los datos de la plantilla y un borrador en PDF.
// El cliente abre /firmar.html?t=TOKEN, revisa el borrador y firma; aquí se genera el PDF oficial
// con su firma y se avisa al agente (n8n) para que siga con el pipeline.
// Requiere en el .env del servidor: AGENTE_TOKEN (mismo valor que WEBHOOK_TOKEN del workflow)
// y opcionalmente AGENTE_WEBHOOK_URL (por defecto el webhook del agente en n8n).
const FIRMA_TIPOS = {
    orden_trabajo: { titulo: 'Orden de Trabajo', endpoint: '/api/generar-orden' },
    confirmacion_instalacion: { titulo: 'Confirmación de Instalación', endpoint: '/api/generar-confirmacion-instalacion' },
};
const FIRMA_DIAS_VIGENCIA = 7; // documentos que manda el agente de WhatsApp
const FIRMA_HORAS_ENLACE = 2; // confirmación enviada desde la app, y copia firmada de cualquiera
const firmaVence = () => new Date(Date.now() + FIRMA_HORAS_ENLACE * 36e5).toISOString();

function agenteAutorizado(req) {
    const token = process.env.AGENTE_TOKEN;
    return !!token && req.headers['x-agente-token'] === token;
}

// Recibos de pago que llegan a los grupos de WhatsApp (flujo n8n/recibos-whatsapp.json)
montarRecibosWhatsapp(app, { supabase, autorizado: agenteAutorizado });
// Recordatorios de fases sin completar (flujo n8n/fases-incompletas.json)
montarRecordatoriosFases(app, { supabase, autorizado: agenteAutorizado });

// Genera el PDF llamando al endpoint propio (así se reutiliza exactamente la misma lógica)
async function generarPdfInterno(tipo, datos) {
    const conf = FIRMA_TIPOS[tipo];
    const r = await fetch(`http://127.0.0.1:${port}${conf.endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-interno': CLAVE_INTERNA },
        body: JSON.stringify({ datos }),
    });
    if (!r.ok) throw new Error(`No se pudo generar ${conf.titulo} (${r.status})`);
    if (tipo === 'orden_trabajo') return r.headers.get('x-document-url');
    const j = await r.json();
    if (!j.url) throw new Error(`No se pudo guardar ${conf.titulo}`);
    return j.url;
}

// 1) El agente crea la solicitud (genera también el borrador para que el cliente lo revise)
app.post('/api/firmas/solicitud', async (req, res) => {
    try {
        if (!agenteAutorizado(req)) return res.status(401).json({ error: 'No autorizado' });
        const { tipo, proyecto_id, cliente_id, cliente_nombre, datos, creado_por } = req.body || {};
        if (!FIRMA_TIPOS[tipo]) return res.status(400).json({ error: 'Tipo de documento no válido' });
        if (!datos || typeof datos !== 'object') return res.status(400).json({ error: 'Faltan los datos del documento' });

        const preview_url = await generarPdfInterno(tipo, { ...datos, _borrador: true });
        const token = require('crypto').randomBytes(24).toString('hex');
        const expira_en = new Date(Date.now() + FIRMA_DIAS_VIGENCIA * 864e5).toISOString();
        const { error } = await supabase.from('solicitudes_firma').insert({
            token, tipo, proyecto_id: proyecto_id || null, cliente_id: cliente_id || null,
            cliente_nombre: cliente_nombre || null, datos, preview_url, estado: 'pendiente',
            creado_por: creado_por || null, expira_en,
        });
        if (error) throw new Error(error.message);
        res.json({ success: true, token, url: `${PUBLIC_BASE_URL}/firmar.html?t=${token}`, preview_url, expira_en });
    } catch (err) {
        console.error('[/api/firmas/solicitud] Error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ── Confirmación de Instalación enviada desde la app ──
// El equipo la manda al WhatsApp del cliente (flujo n8n "firma-cliente"); al firmar se guarda en la
// ficha y en la fase "Certificado de Instalación", y se avisa al grupo de administración.
const FIRMA_N8N = process.env.FIRMA_CLIENTE_WEBHOOK_URL || 'https://n8n.renewgroup.site/webhook/firma-cliente';
async function firmaN8n(payload, destino = FIRMA_N8N) {
    try {
        const r = await fetch(destino, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload), signal: AbortSignal.timeout(30000),
        });
        if (!r.ok) console.error(`[FIRMA] n8n respondió ${r.status} (${payload.evento})`);
        return r.ok;
    } catch (e) {
        console.error(`[FIRMA] n8n no disponible (${payload.evento}):`, e.message);
        return false;
    }
}
// La Orden de Trabajo tiene su propio flujo (n8n/firma-orden-trabajo.json): avisa al equipo y al representante
const FIRMA_ORDEN_N8N = process.env.FIRMA_ORDEN_WEBHOOK_URL || 'https://n8n.renewgroup.site/webhook/firma-orden-trabajo';
const firmaTelefono = (s) => _txt(s.tipo === 'orden_trabajo' ? s.datos.comprador?.telefono : s.datos.telefono);
const firmaUrl = (token) => `${PUBLIC_BASE_URL}/firmar.html?t=${token}`;
const firmaEnviarCliente = (s) => firmaN8n({
    evento: 'enviar_cliente', documento: FIRMA_TIPOS[s.tipo].titulo, url: firmaUrl(s.token), 
    vigencia: `${FIRMA_HORAS_ENLACE} horas`, dias_vigencia: 'menos de 1',
    cliente: { nombre: s.cliente_nombre || '', whatsapp: _whatsappNumero(firmaTelefono(s)) },
}, s.tipo === 'orden_trabajo' ? FIRMA_ORDEN_N8N : FIRMA_N8N);

// Los enlaces sin firmar de ese documento dejan de servir
async function anularEnlacesFirma(proyectoId, tipo) {
    await supabase.from('solicitudes_firma').update({ expira_en: new Date().toISOString() })
        .eq('proyecto_id', proyectoId).eq('tipo', tipo).eq('estado', 'pendiente');
}

// ¿El proyecto ya tiene una confirmación firmada? (por enlace, o en persona con el formulario)
async function confirmacionYaFirmada(proyectoId, clienteId) {
    let q = supabase.from('solicitudes_firma').select('token').eq('tipo', 'confirmacion_instalacion').in('estado', ['firmado', 'procesando']);
    q = proyectoId ? q.eq('proyecto_id', proyectoId) : q.eq('cliente_id', clienteId);
    const { data, error } = await q.limit(1);
    if (error) throw new Error(/solicitudes_firma/.test(error.message) ? 'Falta crear la tabla solicitudes_firma en Supabase' : error.message);
    if (data?.length) return true;
    if (!proyectoId) return false;
    const { data: resp, error: rErr } = await supabase.from('respuestas_dinamicas').select('valor').eq('proyecto_id', proyectoId);
    if (rErr) throw new Error(rErr.message);
    return (resp || []).some(r => /\/confirmaciones\/confirmacion_instalacion_/.test(_txt(r.valor)));
}

app.post('/api/firmas-cliente', requiereSesion(), async (req, res) => {
    try {
        const datos = { ...(req.body?.datos || {}) };
        if (_whatsappNumero(datos.telefono).length < 11) return res.status(400).json({ error: 'El teléfono del cliente no es válido' });
        if (!_txt(datos.comprador)) return res.status(400).json({ error: 'Falta el nombre del cliente' });
        let clienteId = datos.clienteId || null;
        if (datos.proyectoId) {
            const { data: proy } = await supabase.from('proyectos_dinamicos').select('id, cliente_id').eq('id', datos.proyectoId).maybeSingle();
            if (!proy) return res.status(404).json({ error: 'No se encontró el proyecto' });
            clienteId = proy.cliente_id || clienteId;
        }
        if (!clienteId) return res.status(400).json({ error: 'Elige al cliente de la lista para poder guardar su firma' });
        if (!esAdmin(req.usuario) && await confirmacionYaFirmada(datos.proyectoId, clienteId)) {
            return res.status(403).json({ error: 'Esta confirmación ya está firmada. Solo administración puede enviar otra.' });
        }
        Object.assign(datos, { clienteId, firma_comprador: '', confirmacion_cliente: '', iniciales: '', _origen: 'app' });
        delete datos.foto_evidencia; // la toma el cliente al firmar

        // El cliente no ve los extras: son internos (técnico y administración)
        const preview_url = await generarPdfInterno('confirmacion_instalacion', { ...datos, extras: null, _borrador: true });
        // Un solo enlace vigente por proyecto: los anteriores sin firmar dejan de servir
        if (datos.proyectoId) await anularEnlacesFirma(datos.proyectoId, 'confirmacion_instalacion');
        const s = {
            token: crypto.randomBytes(24).toString('hex'), tipo: 'confirmacion_instalacion',
            proyecto_id: datos.proyectoId || null, cliente_id: clienteId, cliente_nombre: _txt(datos.comprador),
            datos, preview_url, estado: 'pendiente', creado_por: String(req.usuario.id),
            expira_en: firmaVence(),
        };
        const { error } = await supabase.from('solicitudes_firma').insert(s);
        if (error) throw new Error(/solicitudes_firma/.test(error.message) ? 'Falta crear la tabla solicitudes_firma en Supabase' : error.message);
        res.json({ success: true, token: s.token, url: firmaUrl(s.token), enviado: await firmaEnviarCliente(s) });
    } catch (err) {
        console.error('[/api/firmas-cliente] Error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ── Orden de Trabajo enviada al cliente para firmar ──
// El representante la llena y firma; el cliente la firma desde su teléfono y ahí se genera la oficial.
app.post('/api/firmas-cliente/orden', requiereSesion(), async (req, res) => {
    try {
        const datos = { ...(req.body?.datos || {}) };
        const nombre = [datos.comprador?.nombre, datos.comprador?.segundoNombre].map(_txt).filter(Boolean).join(' / ');
        if (!_txt(datos.comprador?.nombre)) return res.status(400).json({ error: 'Falta el nombre del cliente' });
        if (_whatsappNumero(datos.comprador?.telefono).length < 11) return res.status(400).json({ error: 'El teléfono del cliente no es válido' });
        if (!/^data:image\/png;base64,/.test(datos.firmas?.representante || '')) return res.status(400).json({ error: 'Falta la firma del representante' });

        // El formulario manda el id del cliente en lugar del proyecto cuando el cliente aún no tiene uno
        let proyecto = null, clienteId = _txt(datos.clienteId) || null;
        if (datos.proyectoId) {
            const { data } = await supabase.from('proyectos_dinamicos').select('id, cliente_id').eq('id', datos.proyectoId).maybeSingle();
            proyecto = data || null;
            if (!proyecto && String(datos.proyectoId) !== clienteId) return res.status(404).json({ error: 'No se encontró el proyecto' });
        }
        clienteId = proyecto?.cliente_id || clienteId;
        const { data: cli } = clienteId ? await supabase.from('clientes_maestro').select('id').eq('id', clienteId).maybeSingle() : { data: null };
        if (!cli) return res.status(400).json({ error: 'Elige al cliente de la lista para poder guardar su firma' });

        Object.assign(datos, {
            proyectoId: proyecto?.id || null, clienteId, _origen: 'app',
            firmas: { representante: datos.firmas.representante, comprador_1: '', comprador_2: '' },
            fecha_rep: new Date().toLocaleDateString('en-US', { timeZone: SERV_ZONA, month: '2-digit', day: '2-digit', year: 'numeric' }),
        });
        delete datos.foto_evidencia; // la toma el cliente al firmar
        const preview_url = await generarPdfInterno('orden_trabajo', { ...datos, _borrador: true });
        if (!preview_url) throw new Error('No se pudo guardar la vista previa');
        if (proyecto) await anularEnlacesFirma(proyecto.id, 'orden_trabajo');
        const s = {
            token: crypto.randomBytes(24).toString('hex'), tipo: 'orden_trabajo',
            proyecto_id: proyecto?.id || null, cliente_id: clienteId, cliente_nombre: nombre,
            datos, preview_url, estado: 'pendiente', creado_por: String(req.usuario.id), expira_en: firmaVence(),
        };
        const { error } = await supabase.from('solicitudes_firma').insert(s);
        if (error) throw new Error(error.message);
        if (proyecto) await marcarEsperandoFirma(proyecto.id).catch(e => console.error('[FIRMA] Fase en espera:', e.message));
        res.json({ success: true, proyectoId: s.proyecto_id, url: firmaUrl(s.token), enviado: await firmaEnviarCliente(s) });
    } catch (err) {
        console.error('[/api/firmas-cliente/orden] Error:', err);
        res.status(500).json({ error: err.message });
    }
});

async function guardarOrdenEnCliente(clienteId, datos, url, idFoto, evidencia) {
    const { data: cli } = await supabase.from('clientes_maestro').select('adjuntos_oficina').eq('id', clienteId).maybeSingle();
    if (!cli) return console.error('[FIRMA] Orden firmada sin cliente:', clienteId);
    const adj = cli.adjuntos_oficina && !Array.isArray(cli.adjuntos_oficina) ? cli.adjuntos_oficina : {};
    Object.assign(adj, {
        orden_trabajo_url: url, ultima_orden_fecha: new Date().toISOString(), ...(idFoto && { id_photo_url: idFoto }), ...(evidencia && { evidencia_orden_url: evidencia }),
        orden_trabajo_datos: {
            comprador: { ciudad: datos.comprador?.ciudad || '', estado: datos.comprador?.estado || '', zipCode: datos.comprador?.zipCode || '' },
            equipos: datos.equipos || {}, instalacion: datos.instalacion || {}, representante: datos.nombre_dealer || '',
        },
    });
    const { error } = await supabase.from('clientes_maestro').update({ adjuntos_oficina: adj, ...(idFoto && { adjunto_id_url: idFoto }) }).eq('id', clienteId);
    if (error) console.error('[FIRMA] No se pudo guardar la orden en el cliente:', error.message);
}

// Mientras el cliente no firma, la fase "Orden de Trabajo" queda como ESPERANDO_FIRMA: deja avanzar, pero sigue pendiente.
// Si ya hay una orden guardada no se toca. Devuelve la respuesta para que la pantalla la muestre.
async function marcarEsperandoFirma(proyectoId) {
    const { data: proy } = await supabase.from('proyectos_dinamicos').select('id, pipeline_id').eq('id', proyectoId).maybeSingle();
    if (!proy) return [];
    const { data: fases } = await supabase.from('admin_fases').select('id').eq('pipeline_id', proy.pipeline_id);
    const { data: campos } = await supabase.from('admin_campos_formulario').select('id, fase_id, tipo').in('fase_id', (fases || []).map(f => f.id));
    const campo = (campos || []).find(c => c.tipo === 'Orden de Trabajo');
    if (!campo) return [];
    const { data: previas, error } = await supabase.from('respuestas_dinamicas').select('id, valor').eq('proyecto_id', proy.id).eq('campo_id', campo.id);
    if (error) throw new Error(error.message);
    const previa = previas?.[0], valor = 'ESPERANDO_FIRMA';
    if (/^(https?:|\/api\/)/.test(_txt(previa?.valor))) return [];
    const fila = { id: previa?.id || `resp_resp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, proyecto_id: proy.id, campo_id: campo.id, valor };
    if (previa?.valor === valor) return [fila];
    const { error: e2 } = previa
        ? await supabase.from('respuestas_dinamicas').update({ valor }).eq('id', previa.id).eq('valor', previa.valor)
        : await supabase.from('respuestas_dinamicas').insert(fila);
    if (e2) throw new Error(e2.message);
    return [fila];
}

// Pone la orden firmada en la fase "Orden de Trabajo". No avanza la fase: eso lo hace el equipo.
async function registrarOrdenFirmada(proyectoId, pdfUrl, firmadoEn) {
    const { data: proy } = await supabase.from('proyectos_dinamicos').select('id, pipeline_id, actividad').eq('id', proyectoId).maybeSingle();
    if (!proy) throw new Error('proyecto no encontrado');
    const { data: fases } = await supabase.from('admin_fases').select('id').eq('pipeline_id', proy.pipeline_id);
    const { data: campos } = await supabase.from('admin_campos_formulario').select('id, fase_id, tipo').in('fase_id', (fases || []).map(f => f.id));
    const campo = (campos || []).find(c => c.tipo === 'Orden de Trabajo');
    let filas = [];
    if (campo) {
        const { data: previas } = await supabase.from('respuestas_dinamicas').select('id').eq('proyecto_id', proy.id).eq('campo_id', campo.id);
        filas = [{ id: previas?.[0]?.id || `resp_resp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, proyecto_id: proy.id, campo_id: campo.id, valor: pdfUrl }];
        const { error } = await supabase.from('respuestas_dinamicas').upsert(filas, { onConflict: 'id' });
        if (error) throw new Error(error.message);
    }
    const label = 'Orden de Trabajo firmada por el cliente';
    await supabase.from('proyectos_dinamicos').update({
        actividad: [{ tipo: 'FORMULARIO_COMPLETADO', campo: 'Orden de Trabajo', label, archivo: pdfUrl, timestamp: firmadoEn, responsable_id: 'cliente' }, ...(Array.isArray(proy.actividad) ? proy.actividad : [])],
        ultima_actividad: firmadoEn, ultima_actividad_label: label,
    }).eq('id', proy.id);
    return filas;
}

// Representantes a los que se avisa: los responsables del proyecto; si no hay, quien mandó la orden
async function representantesFirma(s) {
    const { data: proy } = s.proyecto_id ? await supabase.from('proyectos_dinamicos').select('responsable_id').eq('id', s.proyecto_id).maybeSingle() : { data: null };
    let ids = _txt(proy?.responsable_id).split(',').map(x => x.trim()).filter(Boolean);
    const buscar = async (l) => l.length ? ((await supabase.from('usuarios').select('id, nombre, apellido, telefono, is_suspended').in('id', l)).data || []) : [];
    const validos = (l) => l.filter(u => !u.is_suspended && _whatsappNumero(u.telefono).length >= 11);
    let us = validos(await buscar(ids));
    if (!us.length) us = validos(await buscar([_txt(s.creado_por)].filter(Boolean)));
    return us.map(u => ({ nombre: _nombreUsuario(u), whatsapp: _whatsappNumero(u.telefono) }));
}

async function avisarOrdenFirmada(s, datos, pdfUrl, firmadoEn, firmante) {
    const c = datos.comprador || {}, f = datos.finanzas || {};
    const pago = [...(Array.isArray(f.formaPago) ? f.formaPago : []).map(x => ({ Cash: 'Efectivo', Financed: 'Financiado', 'Credit Card': 'Tarjeta de crédito' }[x] || x)),
        f.cuotaInicialMarcada && `Cuota inicial $${_txt(f.cuotaInicial).replace(/^\$\s*/, '')}`, f.otroMetodo && _txt(f.otroMetodoTexto)].filter(Boolean).join(', ');
    const eq = _equipoDesdeOrden(datos);
    const representantes = await representantesFirma(s).catch(e => { console.error('[FIRMA] Representante:', e.message); return []; });
    return firmaN8n({
        evento: 'firmada', documento: FIRMA_TIPOS.orden_trabajo.titulo, pdf_url: pdfUrl, evidencia_url: datos.foto_evidencia_url, firmado_en: servFechaLegible(firmadoEn), firmante: _txt(firmante),
        cliente: { nombre: s.cliente_nombre || _txt(c.nombre), telefono: _txt(c.telefono), direccion: [c.direccion, c.ciudad, c.estado, c.zipCode].map(_txt).filter(Boolean).join(', ') },
        instalacion: {
            fecha: _fechaLegible(datos.instalacion?.fechaEstimada), horario: _txt(datos.instalacion?.horario),
            equipos: [eq.ciudad && 'Agua de ciudad', eq.pozo && 'Agua de pozo', ...eq.detalle.split('\n')].filter(Boolean).join(', '),
        },
        pago, representante: _txt(datos.nombre_dealer) || representantes.map(r => r.nombre).join(', '), representantes,
        proyecto_url: s.proyecto_id ? `${PUBLIC_BASE_URL}/index.html#detail/${s.proyecto_id}` : '',
    }, FIRMA_ORDEN_N8N);
}

app.post('/api/firmas-cliente/:token/reenviar', requiereSesion(), async (req, res) => {
    const s = await leerSolicitud(req.params.token);
    if (!s || s.datos?._origen !== 'app') return res.status(404).json({ error: 'No se encontró la solicitud' });
    if (s.estado !== 'pendiente') return res.status(409).json({ error: 'Este documento ya fue firmado' });
    // Reenviar da otras 2 horas, también si ya venció. Un enlace reemplazado por otro más nuevo no se revive.
    if (s.proyecto_id) {
        const { data: ult, error: uErr } = await supabase.from('solicitudes_firma').select('token').eq('proyecto_id', s.proyecto_id)
            .eq('tipo', s.tipo).order('created_at', { ascending: false }).limit(1);
        if (uErr) return res.status(500).json({ error: 'No se pudo reenviar. Intenta de nuevo.' });
        if (ult?.[0] && ult[0].token !== s.token) return res.status(410).json({ error: 'Ya hay un enlace más nuevo. Recarga la página.' });
    }
    const { data: renovada, error } = await supabase.from('solicitudes_firma').update({ expira_en: firmaVence() })
        .eq('token', s.token).eq('estado', 'pendiente').select('token');
    if (error || !renovada?.length) return res.status(409).json({ error: 'No se pudo reenviar. Recarga la página.' });
    res.json({ success: true, url: firmaUrl(s.token), enviado: await firmaEnviarCliente(s) });
});

// Estado de la última solicitud del proyecto (para mostrarlo en la fase)
app.get('/api/firmas-cliente/proyecto/:id', requiereSesion(), async (req, res) => {
    try {
        const esOrden = req.query.tipo === 'orden_trabajo';
        const { data, error } = await supabase.from('solicitudes_firma').select('token, tipo, estado, cliente_id, created_at, expira_en, firmado_en, pdf_url, datos')
            .eq('proyecto_id', req.params.id).eq('tipo', esOrden ? 'orden_trabajo' : 'confirmacion_instalacion').order('created_at', { ascending: false }).limit(1);
        if (error) throw new Error(error.message);
        // Una orden de trabajo sí se puede rehacer (cambios de equipo o de precio)
        const ya_firmada = esOrden ? false : await confirmacionYaFirmada(req.params.id);
        const puede_enviar = !ya_firmada || esAdmin(req.usuario);
        const s = (data || [])[0];
        if (!s || s.datos?._origen !== 'app') return res.json({ solicitud: null, ya_firmada, puede_enviar });
        const vencida = s.estado === 'pendiente' && s.expira_en && new Date(s.expira_en) < new Date();
        const firmado = s.estado === 'firmado';
        const enEspera = esOrden && s.estado === 'pendiente'
            ? await marcarEsperandoFirma(req.params.id).catch(e => { console.error('[FIRMA] Fase en espera:', e.message); return []; }) : [];
        let adjuntos;
        if (firmado) {
            const { data: cli } = await supabase.from('clientes_maestro').select('adjuntos_oficina').eq('id', s.cliente_id).maybeSingle();
            const { orden_trabajo_url, ultima_orden_fecha, orden_trabajo_datos, evidencia_orden_url, evidencia_confirmacion_url } = cli?.adjuntos_oficina || {};
            adjuntos = esOrden ? { orden_trabajo_url, ultima_orden_fecha, orden_trabajo_datos, evidencia_orden_url } : { evidencia_confirmacion_url };
        }
        res.json({ ya_firmada, puede_enviar, solicitud: {
            token: s.token, estado: vencida ? 'vencida' : s.estado, enviado_en: s.created_at, firmado_en: s.firmado_en,
            telefono: firmaTelefono(s), adjuntos, url: firmaUrl(s.token), pdf_url: firmado ? (s.datos._pdf_oficial || s.pdf_url) : null,
            respuestas: firmado ? (s.datos._respuestas || []) : enEspera,
        } });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Pone el PDF firmado en la fase "Certificado de Instalación" (y los extras en su fase).
// Devuelve las respuestas guardadas. No avanza la fase: eso lo hace el equipo.
async function registrarConfirmacionFirmada(proyectoId, pdfUrl, extras, firmadoEn) {
    const { data: proy } = await supabase.from('proyectos_dinamicos').select('id, pipeline_id, actividad').eq('id', proyectoId).maybeSingle();
    if (!proy) throw new Error('proyecto no encontrado');
    const { data: fases } = await supabase.from('admin_fases').select('id, nombre').eq('pipeline_id', proy.pipeline_id);
    const ids = (fases || []).map(f => f.id);
    const { data: campos } = await supabase.from('admin_campos_formulario').select('id, fase_id, tipo').in('fase_id', ids);
    const { data: previas } = await supabase.from('respuestas_dinamicas').select('id, campo_id, valor').eq('proyecto_id', proy.id);
    const fase = (fases || []).find(f => /certificado de instalaci/i.test(f.nombre || ''));
    const campoCert = fase && (campos || []).find(c => c.fase_id === fase.id && c.tipo === 'Archivo');
    const previa = (id) => (previas || []).find(r => r.campo_id === id);
    const valores = {};
    if (campoCert) {
        const lista = _txt(previa(campoCert.id)?.valor).split(',').map(x => x.trim()).filter(x => /^(https?:|\/api\/|\/uploads\/)/.test(x));
        valores[campoCert.id] = [...new Set([...lista, pdfUrl])].join(',');
    }
    const existe = (id) => (campos || []).some(c => c.id === id);
    if (extras?.hubo && existe('campo_extras_hubo')) valores.campo_extras_hubo = extras.hubo === 'si' ? 'Si' : 'No';
    if (extras?.hubo === 'si' && existe('campo_extras_pdf')) valores.campo_extras_pdf = pdfUrl;
    const filas = Object.entries(valores).map(([campo_id, valor]) => ({
        id: previa(campo_id)?.id || `resp_resp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, proyecto_id: proy.id, campo_id, valor,
    }));
    if (filas.length) {
        const { error } = await supabase.from('respuestas_dinamicas').upsert(filas, { onConflict: 'id' });
        if (error) throw new Error(error.message);
    }
    const label = 'Confirmación de Instalación firmada por el cliente';
    await supabase.from('proyectos_dinamicos').update({
        actividad: [...(Array.isArray(proy.actividad) ? proy.actividad : []), { tipo: 'FORMULARIO_COMPLETADO', campo: 'Confirmación de Instalación', label, archivo: pdfUrl, timestamp: firmadoEn, responsable_id: 'cliente' }],
        ultima_actividad: label,
    }).eq('id', proy.id);
    return filas;
}

async function leerSolicitud(token) {
    if (!/^[a-f0-9]{48}$/.test(String(token || ''))) return null;
    const { data } = await supabase.from('solicitudes_firma').select('*').eq('token', token).maybeSingle();
    return data || null;
}

// 2) La página pública consulta la solicitud (solo lo necesario para mostrarla)
app.get('/api/firmas/:token', async (req, res) => {
    const s = await leerSolicitud(req.params.token);
    if (!s) return res.status(404).json({ error: 'Enlace no válido' });
    const vencida = s.estado === 'pendiente' && s.expira_en && new Date(s.expira_en) < new Date();
    const estado = vencida ? 'vencida' : s.estado;
    const doc = documentoFirma(s) ? `/api/firmas/${s.token}/documento` : null;
    res.set('Cache-Control', 'no-store').json({
        tipo: s.tipo, titulo: FIRMA_TIPOS[s.tipo]?.titulo || 'Documento', estado,
        cliente_nombre: estado === 'pendiente' ? (s.datos?._origen === 'app' && s.tipo === 'orden_trabajo' ? _txt(s.datos.comprador?.nombre) : s.cliente_nombre) : null,
        segundo_nombre: estado === 'pendiente' && s.datos?._origen === 'app' && s.tipo === 'orden_trabajo' ? _txt(s.datos.comprador?.segundoNombre) : '',
        preview_url: estado === 'pendiente' ? doc : null, pdf_url: estado === 'firmado' ? doc : null,
    });
});

// Archivo que puede ver el cliente con su enlace: el borrador mientras está vigente, o su copia
// firmada durante 2 horas. La dirección real del archivo nunca se le entrega.
function documentoFirma(s) {
    const ahora = Date.now();
    if (s.estado === 'pendiente') return s.expira_en && new Date(s.expira_en) < ahora ? null : s.preview_url;
    if (s.estado === 'firmado') return ahora - new Date(s.firmado_en) > FIRMA_HORAS_ENLACE * 36e5 ? null : s.pdf_url;
    return null;
}
app.get('/api/firmas/:token/documento', async (req, res) => {
    try {
        const s = await leerSolicitud(req.params.token);
        const url = s && documentoFirma(s);
        if (!url) return res.status(404).send('Documento no disponible. Pide uno nuevo a tu representante de Renew.');
        const r = await fetch(url.startsWith('/') ? `http://127.0.0.1:${port}${url}` : url, { signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(`archivo ${r.status}`);
        res.set({
            'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="documento-renew.pdf"',
            'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex',
        }).send(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
        console.error('[FIRMA] No se pudo entregar el documento:', e.message);
        res.status(502).send('No se pudo cargar el documento. Intenta de nuevo.');
    }
});

// 3) El cliente firma: se genera el PDF oficial con su firma y se avisa al agente
app.post('/api/firmas/:token', async (req, res) => {
    try {
        const s = await leerSolicitud(req.params.token);
        if (!s) return res.status(404).json({ error: 'Enlace no válido' });
        if (s.estado !== 'pendiente') return res.status(409).json({ error: 'Este documento ya fue firmado' });
        if (s.expira_en && new Date(s.expira_en) < new Date()) return res.status(410).json({ error: 'El enlace venció. Pide uno nuevo a tu representante.' });

        const { firma, firma_2, firmante_nombre, confirmacion_cliente, iniciales, foto_evidencia } = req.body || {};
        const firmaValida = (f) => typeof f === 'string' && f.startsWith('data:image/png;base64,') && f.length <= 1.5e6;
        if (!firmaValida(firma) || (firma_2 && !firmaValida(firma_2))) {
            return res.status(400).json({ error: 'Firma no válida' });
        }
        if (!fotoEvidenciaValida(foto_evidencia)) {
            return res.status(400).json({ error: 'Falta la foto de evidencia. Recarga la página, tómate la foto y vuelve a firmar.' });
        }

        // Marca la solicitud como en proceso para evitar dobles firmas
        const { data: tomada } = await supabase.from('solicitudes_firma')
            .update({ estado: 'procesando' }).eq('token', s.token).eq('estado', 'pendiente').select('token');
        if (!tomada || !tomada.length) return res.status(409).json({ error: 'Este documento ya está siendo firmado' });

        const datos = { ...s.datos, _borrador: false };
        if (s.tipo === 'orden_trabajo') {
            datos.firmas = { ...(datos.firmas || {}), comprador_1: firma, ...(firma_2 && s.datos?._origen === 'app' ? { comprador_2: firma_2 } : {}) };
        } else {
            datos.firma_comprador = firma;
            if (confirmacion_cliente === 'si' || confirmacion_cliente === 'no') datos.confirmacion_cliente = confirmacion_cliente;
            if (iniciales) datos.iniciales = String(iniciales).slice(0, 8);
        }

        const deApp = s.datos?._origen === 'app';
        if (deApp) datos.fecha_firma = new Date().toLocaleDateString('en-US', { timeZone: SERV_ZONA, month: '2-digit', day: '2-digit', year: 'numeric' });

        let pdf_url, pdfOficial;
        try {
            datos.foto_evidencia_url = await subirEvidencia(foto_evidencia, s.tipo === 'orden_trabajo' ? 'orden' : 'confirmacion');
            if (!datos.foto_evidencia_url) throw new Error('no se pudo guardar la foto de evidencia');
            // La copia del cliente va sin los extras; la oficial (ficha y administración) sí los lleva
            const conExtras = deApp && datos.extras?.hubo === 'si';
            if (conExtras) pdf_url = await generarPdfInterno(s.tipo, { ...datos, extras: null, _borrador: true });
            pdfOficial = await generarPdfInterno(s.tipo, datos);
            if (!conExtras) pdf_url = pdfOficial;
        } catch (e) {
            await supabase.from('solicitudes_firma').update({ estado: 'pendiente' }).eq('token', s.token);
            throw e;
        }

        const firmado_en = new Date().toISOString();
        let respuestas = [];
        if (deApp && s.proyecto_id) {
            respuestas = await (s.tipo === 'orden_trabajo' ? registrarOrdenFirmada(s.proyecto_id, pdfOficial, firmado_en) : registrarConfirmacionFirmada(s.proyecto_id, pdfOficial, datos.extras, firmado_en))
                .catch(e => { console.error('[FIRMA] No se pudo poner en la fase:', e.message); return []; });
        }
        await supabase.from('solicitudes_firma').update({
            estado: 'firmado', firmado_en, pdf_url,
            // La foto del ID ya quedó en la ficha: no se guarda otra copia aquí
            ...(deApp ? { datos: { ...s.datos, ...(s.tipo === 'orden_trabajo' ? { comprador: { ...s.datos.comprador, fotoId: '' } } : {}), _pdf_oficial: pdfOficial, _evidencia_url: datos.foto_evidencia_url, _respuestas: respuestas } } : {}),
            firmante_nombre: firmante_nombre ? String(firmante_nombre).slice(0, 120) : null,
            firma_ip: String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim(),
        }).eq('token', s.token);

        // Aviso al grupo de administración con el PDF firmado
        if (s.tipo === 'confirmacion_instalacion') {
            const equipos = [['water_treatment', 'Sistema para toda la casa'], ['reverse_osmosis', 'Ósmosis inversa'], ['well_water', 'Sistema de pozo']]
                .filter(([k]) => datos[k]).map(([, n]) => n).join(', ');
            firmaN8n({
                evento: 'firmada', documento: FIRMA_TIPOS[s.tipo].titulo, pdf_url: pdfOficial, evidencia_url: datos.foto_evidencia_url, firmado_en: servFechaLegible(firmado_en),
                firmante: _txt(firmante_nombre), conforme: datos.confirmacion_cliente === 'si' ? 'Sí' : 'No',
                cliente: { nombre: s.cliente_nombre || _txt(datos.comprador), telefono: _txt(datos.telefono), direccion: _txt(datos.direccion) },
                instalacion: { fecha: _txt(datos.fecha_instalacion), instalador: _txt(datos.instalador), equipos },
                representante: _txt(datos.representante_ventas),
                extras: datos.extras?.hubo === 'si' ? `$${_txt(datos.extras.total)}` : '',
                proyecto_url: s.proyecto_id ? `${PUBLIC_BASE_URL}/index.html#detail/${s.proyecto_id}` : '',
            });
            enviarConfirmacionCliente({ nombre: s.cliente_nombre || datos.comprador, telefono: datos.telefono, clienteId: s.cliente_id, pdfUrl: pdf_url, evidencia: datos.foto_evidencia_url })
                .catch(e => console.error('[EVIDENCIA] Copia de la confirmación:', e.message));
        }

        if (deApp && s.tipo === 'orden_trabajo') avisarOrdenFirmada(s, datos, pdfOficial, firmado_en, firmante_nombre).catch(e => console.error('[FIRMA] Aviso de la orden:', e.message));

        // Avisar al agente para que continúe (no bloquea la respuesta al cliente).
        // Las enviadas desde la app ya quedaron guardadas arriba.
        if (process.env.AGENTE_TOKEN && !deApp) {
            fetch(process.env.AGENTE_WEBHOOK_URL || 'https://n8n.renewgroup.site/webhook/agente-renew-sistema', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-agente-token': process.env.AGENTE_TOKEN },
                body: JSON.stringify({ event: 'firma.completada', token: s.token, tipo: s.tipo, proyecto_id: s.proyecto_id, cliente_id: s.cliente_id, pdf_url, firmado_en }),
            }).catch(err => console.error('[FIRMA] No se pudo avisar al agente:', err.message));
        }

        res.json({ success: true, pdf_url: `/api/firmas/${s.token}/documento` });
    } catch (err) {
        console.error('[/api/firmas/:token] Error:', err);
        res.status(500).json({ error: 'No se pudo firmar. Intenta de nuevo en un momento.' });
    }
});

// ── PLANTILLA POZO PDF ENDPOINT ──
// ── ORDEN DE INSTALACION (fase Asignación de Técnicos) ──
// Se genera sola al finalizar la fase: toma cliente, técnico, fecha/hora, representante y el
// equipo (de la Orden de Trabajo / Plantilla de Pozo guardadas en adjuntos_oficina), guarda el PDF
// en el cliente y avisa a n8n para que llegue por WhatsApp al técnico.
const _txt = (v) => (v === null || v === undefined) ? '' : String(v).trim();
const _nombreUsuario = (u) => u ? `${u.nombre || ''} ${u.apellido || ''}`.trim() : '';
function _whatsappNumero(tel) {
    let d = _txt(tel).replace(/\D/g, '');
    if (d.length === 10) d = '1' + d; // números de EE. UU. sin código de país
    return d;
}
function _fechaLegible(f) {
    const s = _txt(f);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[2]}/${m[3]}/${m[1]}` : s;
}
function _equipoDesdeOrden(ot) {
    const e = (ot && ot.equipos) || {};
    const lista = [];
    if (e.suavizadorCasa || e.suavizadorCasa_entera) lista.push('Suavizador casa entera (Whole house softener)');
    if (e.osmosisReversa || e.osmosisReverso) lista.push('Ósmosis inversa (Reverse osmosis)');
    if (e.aguaAlcalina) lista.push('Agua alcalina (Alkaline)');
    if (e.otro || e.otro_texto || e.otros) lista.push(`Otro: ${e.otro_texto || e.otros || ''}`.trim());
    if (e.tipoLinea) lista.push(`Tipo de línea: ${e.tipoLinea}`);
    if (e.productoEspecifico) lista.push(`Producto: ${e.productoEspecifico}`);
    return { ciudad: !!e.aguaCiudad, pozo: !!e.aguaPozo, detalle: lista.join('\n') };
}
function _pozoDetalle(p) {
    if (!p) return '';
    const par = (k, v) => (_txt(v) ? `${k}: ${_txt(v)}` : null);
    return [
        [par('Tanques', p.tanques), par('Medidas', p.medidas), par('Material', p.material)].filter(Boolean).join('  ·  '),
        [par('TDS', p.tds), par('Dureza', p.dureza), par('PH', p.ph), par('Hierro', p.hierro)].filter(Boolean).join('  ·  '),
        [par('Color', p.color), par('Olor', p.olor), par('Sulfuro', p.sulfuro), par('Tanil', p.tanil)].filter(Boolean).join('  ·  '),
        par('Nota', p.nota),
    ].filter(Boolean).join('\n');
}

// ── Instalación en los calendarios (plataforma y Google) ──
// "YYYY-MM-DD" + "HH:MM" en hora de Florida → Date (respeta el horario de verano)
function _fechaFlorida(fecha, hm) {
    const utc = new Date(`${fecha}T${hm}:00Z`);
    const local = new Date(utc.toLocaleString('en-US', { timeZone: SERV_ZONA }) + ' UTC');
    return new Date(utc.getTime() + (utc.getTime() - local.getTime()));
}
// "9:00am-2:00pm" o "2:30 PM" → { inicio: '09:00', fin: '14:00' }. Sin hora: todo el horario laboral
function _rangoHoras(hora) {
    const hs = [...String(hora || '').matchAll(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/gi)]
        .map(m => (Number(m[1]) % 12 + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + Number(m[2] || 0));
    const hm = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    if (!hs.length) return { inicio: '09:00', fin: '18:00' };
    const fin = hs[1] > hs[0] ? hs[1] : Math.min(hs[0] + 120, 23 * 60 + 59);
    return { inicio: hm(hs[0]), fin: hm(fin) };
}

// Un evento por proyecto: si se reasigna el técnico o la fecha se actualiza, no se duplica
async function agendarInstalacion({ proy, cli, tec, vendedorUsr, fechaIso, hora, equipo, instrucciones, pdfUrl, googleEventId }) {
    const { inicio, fin } = _rangoHoras(hora);
    const desde = _fechaFlorida(fechaIso, inicio), hasta = _fechaFlorida(fechaIso, fin);
    const nombre = `🔧 Instalación — ${_txt(cli.nombre) || 'Cliente'}`;
    const descripcion = [
        `Cliente: ${_txt(cli.nombre)}`, cli.telefono && `Teléfono: ${_txt(cli.telefono)}`, cli.direccion && `Dirección: ${_txt(cli.direccion)}`,
        `Horario: ${hora || 'por confirmar'}`, `Técnico: ${_nombreUsuario(tec)}`,
        vendedorUsr && `Representante: ${_nombreUsuario(vendedorUsr)}`,
        `\nTipo de equipo: ${equipo.tipo}`, equipo.detalle, equipo.pozo && `\nEspecificaciones de pozo:\n${equipo.pozo}`,
        equipo.pozo_pdf_url && `PDF de pozo: ${equipo.pozo_pdf_url}`,
        instrucciones && `\nInstrucciones: ${instrucciones}`, `\nOrden de Instalación (PDF): ${pdfUrl}`,
    ].filter(Boolean).join('\n');
    const persona = (u) => ({ id: u.id, nombre: _nombreUsuario(u), email: _txt(u.email) });

    const plataforma = (async () => {
        const ev = {
            id: `ev_inst_${proy.id}`, nombre, fecha_inicio: desde.toISOString(), fecha_fin: hasta.toISOString(),
            direccion: _txt(cli.direccion), descripcion, color: 'Verde', departamentos: ['Water'],
            colaboradores: vendedorUsr ? [persona(vendedorUsr)] : [], attendees: tec ? [persona(tec)] : [],
            created_at: new Date().toISOString(),
        };
        const { error } = await supabase.from('calendario_eventos')
            .upsert({ ...ev, colaboradores: ev.colaboradores.map(c => JSON.stringify(c)) }, { onConflict: 'id' });
        if (error) throw new Error(error.message);
        return ev;
    })().catch(e => { console.error('[ORDEN INSTALACION] Calendario de la plataforma:', e.message); return null; });

    const google = (async () => {
        const evento = {
            summary: nombre, description: descripcion, location: _txt(cli.direccion), colorId: '3',
            start: { dateTime: desde.toISOString(), timeZone: SERV_ZONA }, end: { dateTime: hasta.toISOString(), timeZone: SERV_ZONA },
            attendees: _txt(tec?.email) ? [{ email: _txt(tec.email), displayName: _nombreUsuario(tec) }] : [],
        };
        const enviar = (id) => servCalendario('actualizar', { id: `inst_${proy.id}`, google_event_id: id, evento }, cli, []);
        try { return await enviar(googleEventId || null); } catch (e) {
            // El evento guardado se borró en Google: se crea de nuevo
            if (!googleEventId || ![404, 410].includes(Number(e.code))) throw e;
            return enviar(null);
        }
    })().catch(e => { console.error('[ORDEN INSTALACION] Google Calendar:', e.message); return null; });

    const [evPlataforma, g] = await Promise.all([plataforma, google]);
    return { evento: evPlataforma, googleEventId: g?.eventId || null, invitado: !!(g?.eventId && g.invitaciones && _txt(tec?.email)) };
}

app.post('/api/generar-orden-instalacion', requiereSesion(), async (req, res) => {
    try {
        const b = req.body || {};
        const proyectoId = _txt(b.proyectoId);
        const tecnicoId = _txt(b.tecnicoId);
        if (!proyectoId || !tecnicoId) return res.status(400).json({ error: 'Faltan el proyecto o el técnico' });

        const moldePath = path.join(__dirname, 'orden_instalacion_molde.pdf');
        if (!fs.existsSync(moldePath)) return res.status(404).json({ error: 'No se encontró el molde de la Orden de Instalación' });

        const { data: proy } = await supabase.from('proyectos_dinamicos').select('*').eq('id', proyectoId).single();
        if (!proy) return res.status(404).json({ error: 'Proyecto no encontrado' });
        const { data: cli } = await supabase.from('clientes_maestro').select('*').eq('id', proy.cliente_id).single();
        if (!cli) return res.status(404).json({ error: 'Cliente no encontrado' });

        const { data: tec } = await supabase.from('usuarios').select('id, nombre, apellido, telefono, email').eq('id', tecnicoId).single();
        const vendedorId = _txt(cli.vendedor_asignado_id || proy.responsable_id).split(',')[0].trim();
        let vendedor = _txt(cli.vendedor_asignado_nombre);
        let vendedorUsr = null;
        if (vendedorId) {
            const { data: v } = await supabase.from('usuarios').select('id, nombre, apellido, email').eq('id', vendedorId).single();
            vendedorUsr = v || null;
            if (v) vendedor = _nombreUsuario(v) || vendedor;
        }

        const adj = (cli.adjuntos_oficina && typeof cli.adjuntos_oficina === 'object' && !Array.isArray(cli.adjuntos_oficina)) ? cli.adjuntos_oficina : {};
        let ot = adj.orden_trabajo_datos || null;
        if (!ot) { // la orden se envió y el cliente aún no la firma: el técnico necesita igual los equipos
            const { data: sol } = await supabase.from('solicitudes_firma').select('datos').eq('proyecto_id', proy.id).eq('tipo', 'orden_trabajo').order('created_at', { ascending: false }).limit(1);
            ot = sol?.[0]?.datos || null;
        }
        const pozoDatos = adj.pozo_datos || null;
        const eq = _equipoDesdeOrden(ot);
        // Sin datos de la orden: si hay plantilla de pozo se asume equipo de pozo
        const esPozo = eq.pozo || (!eq.ciudad && !!(adj.plantilla_pozo_url || cli.plantilla_pozo_url));
        const esCiudad = eq.ciudad;
        const tipoEquipo = esPozo && esCiudad ? 'Ciudad y Pozo' : esPozo ? 'Pozo' : esCiudad ? 'Ciudad' : 'Sin especificar';

        let detalleEquipo = eq.detalle;
        if (!detalleEquipo && adj.orden_trabajo_url) detalleEquipo = 'Ver la Orden de Trabajo del cliente.';
        let detallePozo = esPozo ? _pozoDetalle(pozoDatos) : '';
        const pozoUrl = esPozo ? _txt(adj.plantilla_pozo_url || cli.plantilla_pozo_url) : '';
        const pozoPdfUrl = pozoUrl.startsWith('/') ? PUBLIC_BASE_URL + pozoUrl : pozoUrl;
        if (esPozo && !detallePozo) detallePozo = pozoUrl ? 'Ver la Especificación de Pozo del cliente.' : 'Pendiente: falta llenar la plantilla de Especificaciones de Pozo.';

        // Fecha y hora: lo elegido en la fase manda; si no hay hora se usa el horario de la Orden de Trabajo
        let fecha = _txt(b.fecha) || _txt(ot?.instalacion?.fechaEstimada);
        let hora = _txt(b.hora);
        const mT = fecha.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
        if (mT) { fecha = mT[1]; if (!hora) hora = mT[2]; }
        // "YYYY-MM-DD 9:00am-2:00pm": fecha con horario por rango
        const mR = fecha.match(/^(\d{4}-\d{2}-\d{2}) (\d[\d:apm]*-\d[\d:apm]*)$/);
        if (mR) { fecha = mR[1]; hora = mR[2]; }
        const h24 = hora.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
        if (h24) hora = `${Number(h24[1]) % 12 || 12}:${h24[2]} ${Number(h24[1]) < 12 ? 'AM' : 'PM'}`;
        if (!hora) hora = _txt(ot?.instalacion?.horario);

        const datos = {
            fecha: new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric', timeZone: 'America/New_York' }),
            comprador: _txt(cli.nombre), telefono: _txt(cli.telefono), email: _txt(cli.email),
            direccion: _txt(cli.direccion), ciudad: _txt(ot?.comprador?.ciudad), estado: _txt(ot?.comprador?.estado),
            zip: _txt(ot?.comprador?.zipCode || ot?.comprador?.zip),
            inst_fecha: _fechaLegible(fecha), inst_hora: hora,
            tecnico: _nombreUsuario(tec), tecnico_tel: _txt(tec?.telefono),
            representante: vendedor,
            chk_ciudad: esCiudad ? 'X' : '', chk_pozo: esPozo ? 'X' : '',
            equipo_detalle: detalleEquipo, pozo_detalle: detallePozo,
            instrucciones: _txt(ot?.instalacion?.instruccionesEspeciales),
            cliente_nombre: _txt(cli.nombre),
        };

        const pdfBytes = await generarPDF(moldePath, datos);
        const finalUrl = await guardarPdfSeguro('ordenes_instalacion', 'orden_instalacion', pdfBytes);
        if (!finalUrl) throw new Error('No se pudo guardar el PDF');

        // Guardar en el perfil del cliente (se relee justo antes para no pisar nada)
        const { data: cliNow } = await supabase.from('clientes_maestro').select('adjuntos_oficina').eq('id', cli.id).single();
        const adjNow = (cliNow?.adjuntos_oficina && typeof cliNow.adjuntos_oficina === 'object' && !Array.isArray(cliNow.adjuntos_oficina)) ? cliNow.adjuntos_oficina : { ...adj };
        adjNow.orden_instalacion_url = finalUrl;
        adjNow.ultima_orden_instalacion_fecha = new Date().toISOString();
        const fechaIso = servFechaOrden(fecha);
        if (fechaIso) adjNow.instalacion_programada = { fecha: fechaIso, horario: hora, tecnico_id: tec?.id || tecnicoId, proyecto_id: proy.id };
        const { error: cErr } = await supabase.from('clientes_maestro').update({ adjuntos_oficina: adjNow }).eq('id', cli.id);
        if (cErr) console.error('[ORDEN INSTALACION] No se pudo ligar al cliente:', cErr.message);

        const payload = {
            evento: 'orden_instalacion_generada',
            pdf_url: finalUrl,
            fecha_generada: new Date().toISOString(),
            tecnico: { id: tec?.id || tecnicoId, nombre: _nombreUsuario(tec), telefono: _txt(tec?.telefono), whatsapp: _whatsappNumero(tec?.telefono) },
            cliente: { id: cli.id, nombre: datos.cliente_nombre, telefono: datos.telefono, direccion: datos.direccion, email: datos.email },
            instalacion: { fecha: datos.inst_fecha, hora: datos.inst_hora },
            equipo: { tipo: tipoEquipo, detalle: detalleEquipo || '', pozo: detallePozo || '', pozo_pdf_url: pozoPdfUrl },
            instrucciones: datos.instrucciones,
            vendedor: vendedor || '',
            proyecto: { id: proy.id },
            creado_por: _nombreUsuario(req.usuario) || null,
        };
        const claveGoogle = `google_evento_inst_${proy.id}`;
        const agendado = !fechaIso ? { evento: null, invitado: false } : await agendarInstalacion({
            proy, cli, tec, vendedorUsr, fechaIso, hora, equipo: payload.equipo, instrucciones: datos.instrucciones,
            pdfUrl: finalUrl, googleEventId: adjNow[claveGoogle],
        });
        if (agendado.googleEventId && agendado.googleEventId !== adjNow[claveGoogle]) {
            const { data: c2 } = await supabase.from('clientes_maestro').select('adjuntos_oficina').eq('id', cli.id).single();
            if (c2) await supabase.from('clientes_maestro').update({ adjuntos_oficina: { ...(c2.adjuntos_oficina || {}), [claveGoogle]: agendado.googleEventId } }).eq('id', cli.id);
        }
        payload.calendario = { plataforma: !!agendado.evento, google: !!agendado.googleEventId, invitado: agendado.invitado };

        let avisado = false;
        if (payload.tecnico.whatsapp) {
            try {
                const r = await fetch(process.env.ORDEN_INSTALACION_WEBHOOK_URL || 'https://n8n.renewgroup.site/webhook/orden-instalacion', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
                    ...(typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(10000) } : {}),
                });
                avisado = r.ok;
                if (!r.ok) console.error('[ORDEN INSTALACION] n8n respondió', r.status);
            } catch (e) { console.error('[ORDEN INSTALACION] Error al avisar a n8n:', e.message); }
        }

        res.json({ success: true, url: finalUrl, tecnico_avisado: avisado, tecnico_sin_telefono: !payload.tecnico.whatsapp, ligado_cliente: !cErr,
            evento: agendado.evento, google_calendar: !!agendado.googleEventId, tecnico_invitado: agendado.invitado, tecnico_sin_email: !_txt(tec?.email) });
    } catch (err) {
        console.error('[/api/generar-orden-instalacion] Error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ── Plantilla de Pozo: letra grande y en negrita ──
// Se dibuja directo sobre el molde. Cada dato empieza a 15 pt; si no cabe en su espacio se
// reduce o pasa a dos líneas, y la nota se acomoda en los 4 renglones del recuadro.
const POZO_LETRA = 15;
const POZO_HASTA_X = { medidas: 556, olor: 556, ph: 556, sulfuro: 219 }; // espacio libre a la derecha de la línea
const POZO_RENGLONES_NOTA = [225.5, 203, 180.5, 157.5]; // altura de cada renglón del recuadro de Nota
async function generarPozoPDF(moldePath, datos) {
    const pdfDoc = await PDFDocument.load(fs.readFileSync(moldePath));
    const form = pdfDoc.getForm();
    const page = pdfDoc.getPages()[0];
    const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const color = rgb(0.05, 0.05, 0.05);
    const permitidos = new Set(font.getCharacterSet());
    const limpiar = (v) => [...String(v ?? '').normalize('NFC')].map(c => /\s/.test(c) ? (c === '\n' ? c : ' ') : (permitidos.has(c.codePointAt(0)) ? c : '')).join('').trim();
    const ancho = (t, size) => font.widthOfTextAtSize(t, size);
    const partir = (texto, size, max) => {
        const lineas = [];
        for (const parrafo of texto.split('\n')) {
            let act = '';
            for (let palabra of parrafo.split(/ +/).filter(Boolean)) {
                const junto = act ? `${act} ${palabra}` : palabra;
                if (ancho(junto, size) <= max) { act = junto; continue; }
                if (act) lineas.push(act);
                while (ancho(palabra, size) > max && palabra.length > 1) { // palabra más larga que el espacio
                    let n = palabra.length - 1;
                    while (n > 1 && ancho(palabra.slice(0, n), size) > max) n--;
                    lineas.push(palabra.slice(0, n));
                    palabra = palabra.slice(n);
                }
                act = palabra;
            }
            if (act) lineas.push(act);
        }
        return lineas;
    };

    const campos = form.getFields().map(f => ({ name: f.getName(), r: f.acroField.getWidgets()[0].getRectangle() }));
    form.flatten(); // los campos vacíos se quitan; el texto se dibuja abajo
    for (const { name, r } of campos) {
        const texto = limpiar(datos[name]);
        if (!texto) continue;
        if (name === 'nota') {
            const x = r.x + 5, max = r.width - 10;
            let size = 14, lineas = partir(texto, size, max);
            while (lineas.length > POZO_RENGLONES_NOTA.length && size > 10) lineas = partir(texto, size -= 0.5, max);
            if (lineas.length <= POZO_RENGLONES_NOTA.length) {
                lineas.forEach((l, i) => page.drawText(l, { x, y: POZO_RENGLONES_NOTA[i], size, font, color }));
            } else { // nota muy larga: ocupa todo el recuadro sin seguir los renglones
                while (lineas.length * size * 1.15 > r.height - 4 && size > 5) lineas = partir(texto, size -= 0.25, max);
                lineas.forEach((l, i) => page.drawText(l, { x, y: r.y + r.height - 2 - size - i * size * 1.15, size, font, color }));
            }
            continue;
        }
        const x = r.x + 2, y = r.y + 3.5;
        const max = (POZO_HASTA_X[name] || r.x + r.width) - x;
        const linea = texto.replace(/\n+/g, ' ');
        let size = POZO_LETRA, lineas = [linea];
        while (ancho(linea, size) > max && size > 10) size -= 0.5;
        if (ancho(linea, size) > max) {
            size = 10.5;
            lineas = partir(linea, size, max);
            // Se reduce sin cortar palabras, hasta 6 pt
            const cabe = () => lineas.length <= 2 && linea.split(/ +/).every(p => ancho(p, size) <= max);
            while (!cabe() && size > 6) lineas = partir(linea, size -= 0.25, max);
        }
        lineas.forEach((l, i) => page.drawText(l, { x, y: y + (lineas.length - 1 - i) * size * 1.05, size, font, color }));
    }
    return pdfDoc.save();
}

// ══════════════════════════════════════════════════════════════════════════════
// TAREAS — tabla tareas (supabase_tareas.sql)
//   - Crear, editar y eliminar: Admin/CEO. Completar o reabrir: quien la recibe, quien la asignó o Admin/CEO.
//   - Ver: participantes (asigna, recibe, colaboradores) y Admin/CEO.
//   - WhatsApp a los participantes, con una copia al grupo de administración (flujo n8n "tareas") e invitación de Google Calendar.
//   - Recordatorio por WhatsApp un día antes. La fecha y hora siempre son de Florida.
// ══════════════════════════════════════════════════════════════════════════════
const TAR_N8N = process.env.TAREAS_WEBHOOK_URL || 'https://n8n.renewgroup.site/webhook/tareas';
const TAR_LINK = `${PUBLIC_BASE_URL}/index.html?deepScreen=tareas`;
const TAR_GRUPO_ADMIN = process.env.TAREAS_GRUPO_ADMIN || '120363426665195754@g.us';
const TAR_DIA_MS = 24 * 3600 * 1000;

const tarColabs = (t) => (Array.isArray(t?.colaborador_ids) ? t.colaborador_ids : []).map(String);
const tarParticipantes = (t) => [...new Set([String(t.asignada_a), String(t.asignada_por), ...tarColabs(t)])];
// Responden Sí o No quien la recibe y los colaboradores (no quien la asignó)
const tarResponden = (t) => [...new Set([String(t.asignada_a), ...tarColabs(t)])].filter(id => id !== String(t.asignada_por));
const tarPuedeCompletar = (sesion, t) => esAdmin(sesion) || [String(t.asignada_a), String(t.asignada_por)].includes(String(sesion.id));
// Mientras no se ejecute supabase_tareas_cliente.sql las tareas se guardan sin el vínculo
const tarFaltaCliente = (e) => /cliente_(id|nombre)/.test(e?.message || '');
const tarError = (e) => (/tareas/.test(e.message || '') && /(does not exist|schema cache|find the table)/i.test(e.message)
    ? 'Falta crear la tabla de tareas en Supabase (supabase_tareas.sql)' : (e.message || 'Error'));
// Con menos de un día de anticipación no hay recordatorio del día anterior: se marca como resuelto
const tarRecordatorioInicial = (fechaIso) => (new Date(fechaIso).getTime() - Date.now() <= TAR_DIA_MS ? new Date().toISOString() : null);

// Manda mensajes [{ usuario, texto }] a los que tienen teléfono y una sola copia (textoGrupo)
// al grupo de administración. true si n8n los recibió
async function tarWhatsApp(evento, mensajes, textoGrupo, t = null) {
    const link = t ? `${TAR_LINK}&abrir=${encodeURIComponent(t.id)}` : TAR_LINK; // con t, el enlace abre esa tarea
    const lista = mensajes.map(m => ({ nombre: nombreUsr(m.usuario), whatsapp: _whatsappNumero(m.usuario.telefono), texto: `${m.texto}\n\n${link}` }))
        .filter(m => m.whatsapp.length >= 11);
    lista.push({ nombre: 'Administración', whatsapp: TAR_GRUPO_ADMIN, texto: `${textoGrupo}\n\n${link}` });
    try {
        const r = await fetch(TAR_N8N, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ evento, mensajes: lista }), signal: AbortSignal.timeout(20000),
        });
        if (!r.ok) console.error(`[TAREAS] n8n respondió ${r.status} (${evento})`);
        return r.ok;
    } catch (e) {
        console.error(`[TAREAS] n8n no disponible (${evento}):`, e.message);
        return false;
    }
}

function tarDetalle(t, mapa) {
    const n = (id) => nombreUsr(mapa.get(String(id))) || 'Sin nombre';
    const colabs = tarColabs(t).map(n);
    return [
        t.cliente_nombre ? `*Cliente:* ${t.cliente_nombre}` : '',
        `*Nota:* ${t.nota}`,
        `*Fecha:* ${servFechaLegible(t.fecha)} (hora de Florida)`,
        `*Asignada por:* ${n(t.asignada_por)}`,
        `*La recibe:* ${n(t.asignada_a)}`,
        colabs.length ? `*Colaboradores:* ${colabs.join(', ')}` : '',
    ].filter(Boolean).join('\n');
}
// Título según el papel de cada quien al avisar de una tarea nueva
function tarTituloNueva(t, id) {
    if (String(t.asignada_a) === id) return '*Tienes una nueva tarea*';
    if (String(t.asignada_por) === id) return '*Tarea asignada correctamente*';
    return '*Te agregaron como colaborador en una tarea*';
}
async function tarMapa(ids) {
    return new Map((await servUsuarios(ids.filter(Boolean))).map(u => [String(u.id), u]));
}

// Google Calendar: en cola por tarea, para que dos cambios seguidos no creen dos eventos
const tarCola = new Map();
function tarEnCola(id, fn) {
    const p = (tarCola.get(id) || Promise.resolve()).then(fn).catch(e => console.error(`[TAREAS] Google Calendar (${id}):`, e.message));
    tarCola.set(id, p);
    p.finally(() => { if (tarCola.get(id) === p) tarCola.delete(id); });
    return p;
}
const tarSincronizar = (id) => tarEnCola(id, async () => {
    const { data: t } = await supabase.from('tareas').select('*').eq('id', id).maybeSingle();
    if (!t) return;
    const mapa = await tarMapa(tarParticipantes(t));
    const inicio = new Date(t.fecha);
    const hecha = t.estado === 'Completada';
    const corta = t.nota.split('\n')[0].slice(0, 80);
    const evento = {
        summary: `${hecha ? '✅' : '📋'} Tarea: ${corta}${t.cliente_nombre ? ` (${t.cliente_nombre})` : ''}`,
        description: `${tarDetalle(t, mapa).replace(/\*/g, '')}\nEstado: ${t.estado}\n\nVer en Renew OS: ${TAR_LINK}`,
        location: '',
        start: { dateTime: inicio.toISOString(), timeZone: SERV_ZONA },
        end: { dateTime: new Date(inicio.getTime() + 30 * 60000).toISOString(), timeZone: SERV_ZONA },
        colorId: hecha ? '10' : '9',
        attendees: tarParticipantes(t).map(x => mapa.get(x)).filter(u => _txt(u?.email)).map(u => ({ email: _txt(u.email), displayName: nombreUsr(u) })),
    };
    const enviar = (eventId) => servCalendario('actualizar', { id: t.id, google_event_id: eventId, evento }, null, []);
    let r;
    try { r = await enviar(t.google_event_id || null); } catch (e) {
        if (!t.google_event_id || ![404, 410].includes(Number(e.code))) throw e;
        r = await enviar(null); // lo borraron en Google: se crea de nuevo
    }
    if (r.eventId && r.eventId !== t.google_event_id) await supabase.from('tareas').update({ google_event_id: r.eventId }).eq('id', t.id);
});

// Valida lo que llega del formulario
async function tarDatos(b, creador) {
    const nota = _txt(b.nota).slice(0, 2000);
    if (!nota) throw new Error('Escribe la nota de la tarea');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.hora || '')) throw new Error('Falta la fecha o la hora');
    const fecha = _fechaFlorida(b.fecha, b.hora);
    if (isNaN(fecha)) throw new Error('La fecha no es válida');
    const asignada_a = _txt(b.asignada_a);
    if (!asignada_a) throw new Error('Elige quién recibe la tarea');
    const colabs = [...new Set((Array.isArray(b.colaborador_ids) ? b.colaborador_ids : []).map(String))].filter(id => id && id !== asignada_a && id !== String(creador));
    const mapa = await tarMapa([asignada_a, ...colabs]);
    if (!mapa.has(asignada_a)) throw new Error('No se encontró a la persona que recibe la tarea');
    return { nota, fecha: fecha.toISOString(), asignada_a, colaborador_ids: colabs.filter(id => mapa.has(id)) };
}

function tarSalida(t, mapa, sesion) {
    const p = (id) => { const u = mapa.get(String(id)); return { id: String(id), nombre: nombreUsr(u) || 'Usuario eliminado' }; };
    const { fecha: iso } = t;
    const hm = servPartes(new Date(iso));
    const dos = (n) => String(n).padStart(2, '0');
    return {
        id: t.id, nota: t.nota, fecha: iso, estado: t.estado, fecha_completada: t.fecha_completada,
        cliente: t.cliente_id ? { id: String(t.cliente_id), nombre: t.cliente_nombre || 'Cliente' } : null,
        dia: `${hm.y}-${dos(hm.m + 1)}-${dos(hm.d)}`, hora: `${dos(hm.h)}:${dos(hm.min)}`, // en Florida
        por: p(t.asignada_por), para: { ...p(t.asignada_a), respuesta: respDe(t, t.asignada_a) },
        colaboradores: tarColabs(t).map(id => ({ ...p(id), respuesta: respDe(t, id) })),
        por_responder: respPendiente(t, sesion.id) ? respDe(t, sesion.id) : null,
        completada_por: t.completada_por ? p(t.completada_por).nombre : '',
        puede_gestionar: esAdmin(sesion), puede_completar: tarPuedeCompletar(sesion, t),
    };
}
// Avisos que la pantalla muestra: a quién no le puede llegar WhatsApp o la invitación
const tarFaltantes = (t, mapa) => {
    const us = tarParticipantes(t).map(id => mapa.get(id)).filter(Boolean);
    return { sin_telefono: us.filter(u => _whatsappNumero(u.telefono).length < 11).map(nombreUsr), sin_correo: us.filter(u => !_txt(u.email)).map(nombreUsr) };
};

// ?cliente=ID: solo las de ese cliente (para su ficha)
app.get('/api/tareas', requiereSesion(), async (req, res) => {
    try {
        let consulta = supabase.from('tareas').select('*');
        if (req.query.cliente) consulta = consulta.eq('cliente_id', String(req.query.cliente));
        let { data, error } = await consulta.order('fecha', { ascending: true });
        if (error && req.query.cliente && tarFaltaCliente(error)) ({ data, error } = { data: [], error: null });
        if (error) throw error;
        const yo = String(req.usuario.id);
        const visibles = (data || []).filter(t => esAdmin(req.usuario) || tarParticipantes(t).includes(yo));
        const mapa = await tarMapa(visibles.flatMap(t => [...tarParticipantes(t), t.completada_por]));
        res.json({ yo, puedeCrear: esAdmin(req.usuario), tareas: visibles.map(t => tarSalida(t, mapa, req.usuario)) });
    } catch (e) { console.error('[TAREAS] GET:', e.message); res.status(500).json({ error: tarError(e) }); }
});

app.get('/api/tareas/personas', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const { data, error } = await supabase.from('usuarios').select('id, nombre, apellido, rol, telefono, email, is_suspended');
        if (error) throw error;
        res.json({ yo: String(req.usuario.id), personas: (data || []).filter(u => !u.is_suspended && nombreUsr(u))
            .map(u => ({ id: String(u.id), nombre: nombreUsr(u), rol: Array.isArray(u.rol) ? u.rol.join(', ') : _txt(u.rol), tel: !!_txt(u.telefono), email: !!_txt(u.email) }))
            .sort((a, b) => a.nombre.localeCompare(b.nombre)) });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/tareas', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        let datos;
        try {
            datos = await tarDatos(req.body || {}, req.usuario.id);
            if (new Date(datos.fecha) < new Date()) throw new Error('Esa fecha y hora ya pasaron (hora de Florida)');
        } catch (e) { return res.status(400).json({ error: e.message }); }
        // Creada desde la ficha de un cliente: queda vinculada a él
        if (_txt(req.body?.cliente_id)) {
            const { data: cli, error: eC } = await supabase.from('clientes_maestro').select('id, nombre').eq('id', _txt(req.body.cliente_id)).maybeSingle();
            if (eC) throw new Error(eC.message);
            if (!cli) return res.status(404).json({ error: 'Este cliente ya no existe' });
            Object.assign(datos, { cliente_id: String(cli.id), cliente_nombre: _txt(cli.nombre) || 'Sin nombre' });
        }
        let sin_vinculo = false;
        const insertar = async (v) => {
            const r = await supabase.from('tareas').insert(v).select().single();
            if (!r.error || !datos.cliente_id || !tarFaltaCliente(r.error)) return r;
            console.warn('[TAREAS] Faltan las columnas de cliente en Supabase (supabase_tareas_cliente.sql)');
            sin_vinculo = true;
            const { cliente_id, cliente_nombre, ...resto } = v;
            return supabase.from('tareas').insert(resto).select().single();
        };
        const ahora = new Date().toISOString();
        const responden = tarResponden({ ...datos, asignada_por: req.usuario.id });
        const { data: t, error } = await respGuardar({
            id: `tar_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`, ...datos, asignada_por: String(req.usuario.id),
            respuestas: respArmar({}, responden, responden, req.usuario),
            estado: 'Pendiente', recordatorio_en: tarRecordatorioInicial(datos.fecha), created_at: ahora, updated_at: ahora,
        }, insertar);
        if (error) throw error;
        const mapa = await tarMapa(tarParticipantes(t));
        tarSincronizar(t.id);
        const whatsapp = await tarWhatsApp('nueva', [...mapa].map(([id, usuario]) => ({ usuario, texto: `${tarTituloNueva(t, id)}\n\n${tarDetalle(t, mapa)}${respTexto(t, id)}` })),
            `*Nueva tarea asignada*\n\n${tarDetalle(t, mapa)}`, t);
        res.json({ success: true, tarea: tarSalida(t, mapa, req.usuario), whatsapp, sin_vinculo, ...tarFaltantes(t, mapa) });
    } catch (e) { console.error('[TAREAS] POST:', e.message); res.status(500).json({ error: tarError(e) }); }
});

async function tarCargar(req, res) {
    const { data: t, error } = await supabase.from('tareas').select('*').eq('id', req.params.id).maybeSingle();
    if (error) { res.status(500).json({ error: tarError(error) }); return null; }
    if (!t) { res.status(404).json({ error: 'Esta tarea ya no existe' }); return null; }
    return t;
}

app.put('/api/tareas/:id', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const antes = await tarCargar(req, res); if (!antes) return;
        if (antes.estado !== 'Pendiente') return res.status(409).json({ error: 'La tarea ya está completada. Reábrela para poder cambiarla.' });
        let datos;
        const cambioFecha = (d) => new Date(d.fecha).getTime() !== new Date(antes.fecha).getTime();
        try {
            datos = await tarDatos(req.body || {}, antes.asignada_por);
            if (cambioFecha(datos) && new Date(datos.fecha) < new Date()) throw new Error('Esa fecha y hora ya pasaron (hora de Florida)');
        } catch (e) { return res.status(400).json({ error: e.message }); }
        const viejos = tarParticipantes(antes);
        // Estrena: entra a la tarea o pasa a ser quien la recibe. Se le pregunta (y a todos si cambió la fecha)
        const estrena = (id) => !viejos.includes(id) || (datos.asignada_a === id && String(antes.asignada_a) !== id);
        const responden = tarResponden({ ...datos, asignada_por: antes.asignada_por });
        const { data: t, error } = await respGuardar({
            ...datos, ...(cambioFecha(datos) ? { recordatorio_en: tarRecordatorioInicial(datos.fecha) } : {}),
            respuestas: respArmar(antes.respuestas, responden, responden.filter(id => cambioFecha(datos) || estrena(id)), req.usuario),
            updated_at: new Date().toISOString(),
        }, v => supabase.from('tareas').update(v).eq('id', antes.id).select().single());
        if (error) throw error;
        const nuevos = tarParticipantes(t);
        const mapa = await tarMapa([...viejos, ...nuevos]);
        const igual = !cambioFecha(datos) && antes.nota === t.nota && String(antes.asignada_a) === String(t.asignada_a)
            && [...tarColabs(antes)].sort().join() === [...tarColabs(t)].sort().join();
        let whatsapp = true;
        if (!igual) {
            tarSincronizar(t.id);
            const detalle = tarDetalle(t, mapa);
            whatsapp = await tarWhatsApp('actualizada', [...mapa].map(([id, usuario]) => {
                if (!nuevos.includes(id)) return { usuario, texto: `*Ya no participas en esta tarea*\n\n*Nota:* ${antes.nota}` };
                return { usuario, texto: `${estrena(id) ? tarTituloNueva(t, id) : '*Tarea actualizada*'}\n\n${detalle}${respTexto(t, id)}` };
            }), `*Tarea actualizada*\n\n${detalle}`, t);
        }
        res.json({ success: true, tarea: tarSalida(t, mapa, req.usuario), whatsapp, ...tarFaltantes(t, mapa) });
    } catch (e) { console.error('[TAREAS] PUT:', e.message); res.status(500).json({ error: tarError(e) }); }
});

// Quien la recibe o colabora responde si la acepta. Si dice que no, da el motivo y se avisa al grupo de administración
app.post('/api/tareas/:id/responder', requiereSesion(), async (req, res) => {
    try {
        const r = await respResponder('tareas', req.params.id, req.usuario, req.body);
        if (r.error) return res.status(r.status).json({ error: r.error });
        let aviso = null;
        if (!r.acepta) {
            const mapa = await tarMapa(tarParticipantes(r.fila));
            aviso = { enviado: await tarWhatsApp('respuesta', [],
                `*${nombreUsr(req.usuario)} no aceptó una tarea*\n\n*Motivo:* ${r.motivo}\n\n${tarDetalle(r.fila, mapa)}\n\nEntra aquí para asignarla a otra persona:`, r.fila) };
        }
        res.json({ success: true, aviso });
    } catch (e) { console.error('[TAREAS] responder:', e.message); res.status(500).json({ error: 'No se pudo guardar tu respuesta. Intenta de nuevo.' }); }
});

// Completar / reabrir: quien la recibe, quien la asignó o Admin/CEO
async function tarCambiarEstado(req, res, hecha) {
    try {
        const antes = await tarCargar(req, res); if (!antes) return;
        if (!tarPuedeCompletar(req.usuario, antes)) return res.status(403).json({ error: 'Solo quien recibe la tarea, quien la asignó o Admin/CEO puede hacer esto' });
        const ahora = new Date().toISOString();
        const { data, error } = await supabase.from('tareas').update({
            estado: hecha ? 'Completada' : 'Pendiente', fecha_completada: hecha ? ahora : null,
            completada_por: hecha ? String(req.usuario.id) : null, updated_at: ahora,
        }).eq('id', antes.id).eq('estado', hecha ? 'Pendiente' : 'Completada').select();
        if (error) throw error;
        const t = (data || [])[0];
        if (!t) return res.status(409).json({ error: hecha ? 'La tarea ya estaba completada' : 'La tarea ya estaba pendiente' });
        const mapa = await tarMapa([...tarParticipantes(t), req.usuario.id]);
        tarSincronizar(t.id);
        const quien = nombreUsr(mapa.get(String(req.usuario.id)));
        const texto = `${hecha ? `*${quien} completó una tarea*` : `*${quien} reabrió una tarea*`}\n\n${tarDetalle(t, mapa)}`;
        const whatsapp = await tarWhatsApp(hecha ? 'completada' : 'reabierta',
            [...mapa].filter(([id]) => id !== String(req.usuario.id)).map(([, usuario]) => ({ usuario, texto })), texto);
        res.json({ success: true, tarea: tarSalida(t, mapa, req.usuario), whatsapp });
    } catch (e) { console.error('[TAREAS] estado:', e.message); res.status(500).json({ error: tarError(e) }); }
}
app.post('/api/tareas/:id/completar', requiereSesion(), (req, res) => tarCambiarEstado(req, res, true));
app.post('/api/tareas/:id/reabrir', requiereSesion(), (req, res) => tarCambiarEstado(req, res, false));

app.delete('/api/tareas/:id', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        await tarCola.get(req.params.id); // si se está creando el evento de Google, esperar su id
        const t = await tarCargar(req, res); if (!t) return;
        const { error } = await supabase.from('tareas').delete().eq('id', t.id);
        if (error) throw error;
        if (t.google_event_id) tarEnCola(t.id, () => servCalendario('eliminar', { id: t.id, google_event_id: t.google_event_id }, null, []));
        let whatsapp = true;
        if (t.estado === 'Pendiente') {
            const mapa = await tarMapa(tarParticipantes(t));
            const texto = `*Tarea cancelada*\n\n${tarDetalle(t, mapa)}`;
            whatsapp = await tarWhatsApp('cancelada', [...mapa].filter(([id]) => id !== String(req.usuario.id)).map(([, usuario]) => ({ usuario, texto })), texto);
        }
        res.json({ success: true, whatsapp });
    } catch (e) { console.error('[TAREAS] DELETE:', e.message); res.status(500).json({ error: tarError(e) }); }
});

// Recordatorio un día antes, a la misma hora. Se revisa cada 5 minutos; si el servidor estuvo
// apagado se manda al volver, mientras la tarea no haya pasado. TAREAS_RECORDATORIOS=off lo apaga.
async function tarRecordatorios() {
    const ahora = new Date();
    const { data, error } = await supabase.from('tareas').select('*').eq('estado', 'Pendiente').is('recordatorio_en', null)
        .gt('fecha', ahora.toISOString()).lte('fecha', new Date(ahora.getTime() + TAR_DIA_MS).toISOString());
    if (error) throw new Error(tarError(error));
    for (const f of data || []) {
        // Se aparta antes de enviar para no mandarlo dos veces
        const { data: tomada } = await supabase.from('tareas').update({ recordatorio_en: ahora.toISOString() })
            .eq('id', f.id).eq('estado', 'Pendiente').is('recordatorio_en', null).select();
        const t = (tomada || [])[0];
        if (!t) continue;
        const mapa = await tarMapa(tarParticipantes(t));
        const texto = `*Recordatorio de tarea*\n\n${tarDetalle(t, mapa)}`;
        const ok = await tarWhatsApp('recordatorio', [...mapa.values()].map(usuario => ({ usuario, texto })), texto);
        if (!ok) await supabase.from('tareas').update({ recordatorio_en: null }).eq('id', t.id); // se reintenta en 5 minutos
    }
}
if (String(process.env.TAREAS_RECORDATORIOS || '').toLowerCase() !== 'off') {
    cron.schedule('*/5 * * * *', () => tarRecordatorios().catch(e => console.error('[TAREAS] Recordatorios:', e.message)));
}

// Sube un PDF a Supabase (3 intentos); si no se puede, lo guarda en /uploads de este servidor.
// Devuelve un enlace público, o null si fallaron los dos.
async function guardarPdfSeguro(carpeta, prefijo, pdfBytes) {
    const nombre = `${prefijo}_${Date.now()}_${crypto.randomBytes(8).toString('hex')}.pdf`;
    for (let i = 1; i <= 3; i++) {
        try {
            const { error } = await supabase.storage.from('archivos_renew')
                .upload(`${carpeta}/${nombre}`, pdfBytes, { contentType: 'application/pdf', upsert: true });
            if (!error) return supabase.storage.from('archivos_renew').getPublicUrl(`${carpeta}/${nombre}`).data.publicUrl;
            throw error;
        } catch (e) {
            console.error(`[STORAGE ERROR - ${prefijo}] intento ${i}:`, e?.message || e);
            if (i < 3) await new Promise(r => setTimeout(r, i * 1000));
        }
    }
    try {
        const dir = path.join(__dirname, 'uploads', carpeta);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, nombre), pdfBytes);
        console.warn(`[STORAGE] ${nombre} guardado en el servidor porque Supabase no lo aceptó`);
        return `${PUBLIC_BASE_URL}/uploads/${carpeta}/${nombre}`;
    } catch (e) {
        console.error(`[STORAGE ERROR - ${prefijo}] tampoco se pudo guardar en el servidor:`, e.message);
        return null;
    }
}

app.post('/api/generar-plantilla-pozo', async (req, res) => {
    console.log('[/api/generar-plantilla-pozo] Petición recibida.');
    try {
        let d = req.body.datos || req.body;
        const moldePath = path.join(__dirname, 'PLANTILLAS_RENEW_POZO_molde.pdf');

        if (!fs.existsSync(moldePath)) {
            return res.status(404).json({ error: 'No se encontró el PDF de molde de pozo' });
        }

        console.log('[PDF] Generando plantilla pozo con molde:', moldePath);
        const pdfBytes = await generarPozoPDF(moldePath, d);

        // El enlace no debe faltar nunca en el aviso: reintenta y, si no, guarda en este servidor
        const finalUrl = await guardarPdfSeguro('plantillas_pozo', 'plantilla_pozo', pdfBytes);

        let cliente = null;
        let proyecto = null;
        let targetClienteId = d.clienteId || null;
        if (d.proyectoId) {
            const { data: proy } = await supabase.from('proyectos_dinamicos')
                .select('*').eq('id', d.proyectoId).maybeSingle();
            if (proy) proyecto = proy;
            if (!targetClienteId && proy?.cliente_id) targetClienteId = proy.cliente_id;
        }
        const pozoDatos = {
            tanques: d.tanques || '', medidas: d.medidas || '', material: d.material || '',
            tds: d.tds || '', dureza: d.dureza || '', ph: d.ph || '', hierro: d.hierro || '',
            color: d.color || '', olor: d.olor || '', sulfuro: d.sulfuro || '', tanil: d.tanil || '', nota: d.nota || '',
        };
        if (targetClienteId) {
            const { data: cli, error: cliErr } = await supabase.from('clientes_maestro')
                .select('*').eq('id', targetClienteId).maybeSingle();
            // Sin leer la ficha no se guarda: se borrarían sus otros adjuntos
            if (!cli) console.error(`[PLANTILLA POZO] No se pudo leer el cliente ${targetClienteId}:`, cliErr?.message || 'no existe');
            else {
                cliente = cli;
                const adj = (!cli.adjuntos_oficina || Array.isArray(cli.adjuntos_oficina)) ? {} : cli.adjuntos_oficina;
                adj.plantilla_pozo_url = finalUrl || adj.plantilla_pozo_url;
                adj.pozo_datos = pozoDatos;
                const { error: updErr } = await supabase.from('clientes_maestro')
                    .update({ adjuntos_oficina: adj, ...(finalUrl ? { plantilla_pozo_url: finalUrl } : {}) })
                    .eq('id', targetClienteId);
                if (updErr) console.error('[PLANTILLA POZO] Error guardando en el cliente:', updErr.message);
            }
        }

        // Aviso a n8n (grupo de WhatsApp de plantillas de pozo) con todos los datos
        const vendedorId = cliente?.vendedor_asignado_id || proyecto?.asignado_a || proyecto?.responsable_id || null;
        let vendedorNombre = null;
        if (vendedorId) {
            try {
                const { data: v } = await supabase.from('usuarios').select('nombre, apellido')
                    .eq('id', String(vendedorId).split(',')[0].trim()).single();
                if (v) vendedorNombre = `${v.nombre || ''} ${v.apellido || ''}`.trim() || null;
            } catch (e) { /* sin vendedor */ }
        }
        fetch(process.env.POZO_WEBHOOK_URL || 'https://n8n.renewgroup.site/webhook/plantilla-pozo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                evento: 'plantilla_pozo_generada',
                pdf_url: finalUrl,
                fecha: new Date().toISOString(),
                pozo: {
                    nombre: d.nombre || '', tanques: d.tanques || '', medidas: d.medidas || '',
                    material: d.material || '', tds: d.tds || '', dureza: d.dureza || '', ph: d.ph || '',
                    hierro: d.hierro || '', color: d.color || '', olor: d.olor || '',
                    sulfuro: d.sulfuro || '', tanil: d.tanil || '', nota: d.nota || '',
                },
                creado_por: d.creadoPor || null,
                cliente: cliente ? {
                    id: cliente.id, nombre: cliente.nombre || '', telefono: cliente.telefono || '',
                    email: cliente.email || '', direccion: cliente.direccion || '',
                } : null,
                proyecto: proyecto ? { id: proyecto.id, nombre: proyecto.nombre || '' } : null,
                vendedor: vendedorNombre,
            }),
        }).catch(err => console.error('Error al disparar webhook plantilla-pozo:', err));

        res.json({ 
            success: true, 
            url: finalUrl,
            pozo_datos: pozoDatos,
            pdfBase64: Buffer.from(pdfBytes).toString('base64')
        });
    } catch (err) {
        console.error('[/api/generar-plantilla-pozo] Error:', err);
        res.status(500).json({ error: err.message });
    }
});

// ── CONTRATO PDF ENDPOINT ──
// ── CONTRATO PDF ENDPOINT ──
app.post('/api/generar-contrato', async (req, res) => {
    console.log('[/api/generar-contrato] Received request. Payload size:', JSON.stringify(req.body).length);
    try {
        const datos = req.body.datos || req.body;
        const moldePath = path.join(__dirname, 'CONTRATO-RENEW-WATER', 'molde_contrato.pdf');
        
        if (!fs.existsSync(moldePath)) {
            console.error('[PDF ERROR] Molde no encontrado en:', moldePath);
            return res.status(404).json({ error: 'No se encontró el molde del contrato' });
        }

        console.log('[PDF] Generando contrato con molde:', moldePath, 'para proyecto:', datos.proyectoId);
        const pdfBytes = await generarPDF(moldePath, datos);
        console.log('[PDF] Generado correctamente. Tamaño:', pdfBytes.length, 'bytes');

        // 1. Subir PDF a Supabase Storage
        const fileName = `contratos/contrato_water_${Date.now()}_${Math.round(Math.random() * 1E9)}.pdf`;
        console.log('[STORAGE] Subiendo archivo:', fileName);
        const { error: uploadError } = await supabase.storage
            .from('archivos_renew')
            .upload(fileName, pdfBytes, { contentType: 'application/pdf', upsert: true });

        let finalUrl = null;
        if (uploadError) {
            console.error('[STORAGE ERROR] Failed to upload:', uploadError);
            return res.status(500).json({ error: 'Error al subir el PDF al almacenamiento', details: uploadError });
        } else {
            const { data: { publicUrl } } = supabase.storage.from('archivos_renew').getPublicUrl(fileName);
            finalUrl = publicUrl;
            console.log('[STORAGE] Subido con éxito. URL pública:', finalUrl);
            
            // 2. Actualizar el registro del cliente
            let clienteId = datos.clienteId;

            if (!clienteId && datos.proyectoId) {
                console.log('[DB] Buscando cliente para proyecto:', datos.proyectoId);
                const { data: proy, error: proyError } = await supabase.from('proyectos_dinamicos').select('cliente_id').eq('id', datos.proyectoId).single();
                
                if (proyError) {
                    console.error('[DB ERROR] Failed to find project:', proyError);
                }
                if (proy) clienteId = proy.cliente_id;
            }

            if (clienteId) {
                console.log('[DB] Actualizando URLs para cliente:', clienteId);
                const { data: cli } = await supabase.from('clientes_maestro').select('adjuntos_oficina').eq('id', clienteId).single();
                const adjuntos = cli?.adjuntos_oficina || {};
                adjuntos.contrato_url = finalUrl;
                
                const { error: updateError } = await supabase.from('clientes_maestro')
                    .update({ 
                        adjuntos_oficina: adjuntos,
                        contrato_water_url: finalUrl 
                    })
                    .eq('id', clienteId);
                
                if (updateError) {
                    console.error('[DB ERROR] Failed to update client:', updateError);
                } else {
                    console.log(`[SUPABASE] Cliente ${clienteId} actualizado con éxito.`);
                }
            } else {
                console.warn('[PDF WARNING] No se pudo determinar el clienteId para el guardado (proyectoId:', datos.proyectoId, ')');
            }
        }

        res.json({ success: true, url: finalUrl });
    } catch (error) {
        console.error('[/api/generar-contrato] Critical Error:', error);
        res.status(500).json({ error: 'Error en el servidor: ' + error.message });
    }
});

// Copia del ID en la columna id_photo (compatibilidad). Va aparte: si falla, no afecta al resto
async function guardarColumnaIdPhoto(clienteId, url) {
  const { error } = await supabase.from('clientes_maestro').update({ id_photo: url }).eq('id', clienteId);
  if (error) console.warn(`[ID] No se pudo escribir id_photo del cliente ${clienteId}:`, error.message);
}

async function uploadBase64ToSupabase(base64Data, pathPrefix, nombre = 'id') {
  if (!base64Data || !base64Data.startsWith('data:image')) return null;
  
  try {
    const base64 = base64Data.split(',')[1];
    const buffer = Buffer.from(base64, 'base64');
    const extension = base64Data.split(';')[0].split('/')[1];
    const fileName = `${pathPrefix}/${nombre}_${Date.now()}_${Math.round(Math.random() * 1E9)}.${extension}`;
    
    const { error: uploadError } = await supabase.storage
        .from('archivos_renew')
        .upload(fileName, buffer, { contentType: `image/${extension}`, upsert: true });

    if (uploadError) {
        console.error(`[STORAGE ERROR - ${pathPrefix}]`, uploadError);
        return null;
    }
    
    const { data: { publicUrl } } = supabase.storage.from('archivos_renew').getPublicUrl(fileName);
    return publicUrl;
  } catch (err) {
    console.error(`[UPLOAD ERROR - ${pathPrefix}]`, err);
    return null;
  }
}

// ── FOTO DE EVIDENCIA (el cliente firmando) ──
// Cada plantilla guarda la suya en adjuntos_oficina, junto al documento que respalda.
const EVIDENCIAS = {
    credito: { campo: 'evidencia_credito_url', titulo: 'Aplicación de Crédito' },
    orden: { campo: 'evidencia_orden_url', titulo: 'Orden de Trabajo' },
    confirmacion: { campo: 'evidencia_confirmacion_url', titulo: 'Confirmación de Instalación' },
};
const fotoEvidenciaValida = (f) => typeof f === 'string' && f.length <= 8e6 && /^data:image\/(jpeg|png|webp);base64,/.test(f);
const subirEvidencia = async (foto, tipo) => (fotoEvidenciaValida(foto) ? uploadBase64ToSupabase(foto, 'evidencias', `evidencia_${tipo}`) : null);

// Saca la foto de los datos (no debe viajar al PDF ni a n8n) y devuelve { url, estado }.
// Solo el propio servidor puede mandar el enlace de una foto ya subida (firma por WhatsApp).
async function tomarEvidencia(req, datos, tipo) {
    const foto = datos.foto_evidencia, enlace = datos.foto_evidencia_url;
    delete datos.foto_evidencia;
    delete datos.foto_evidencia_url;
    if (datos._borrador) return { url: null, estado: 'sin-foto' };
    const url = (enlace && req.headers['x-interno'] === CLAVE_INTERNA) ? enlace : await subirEvidencia(foto, tipo);
    if (foto && !url) console.error(`[EVIDENCIA] Llegó la foto (${tipo}) pero no se pudo guardar.`);
    return { url, estado: url ? 'ok' : (foto ? 'error' : 'sin-foto') };
}

// Fotos que acompañan al PDF en el WhatsApp del cliente (flujo n8n/fotos-cliente.json)
const FOTOS_CLIENTE_N8N = process.env.FOTOS_CLIENTE_WEBHOOK_URL || 'https://n8n.renewgroup.site/webhook/fotos-cliente';
async function enviarFotosCliente({ nombre, telefono, tipo, idFoto, coIdFoto, evidencia }) {
    const whatsapp = _whatsappNumero(telefono), titulo = EVIDENCIAS[tipo].titulo;
    const abs = (u) => (u.startsWith('/') ? PUBLIC_BASE_URL + u : u);
    const fotos = [
        idFoto && { url: abs(idFoto), titulo: 'Foto de tu identificación' },
        coIdFoto && { url: abs(coIdFoto), titulo: 'Foto de identificación del co-aplicante' },
        evidencia && { url: abs(evidencia), titulo: `Foto de evidencia de tu firma - ${titulo}` },
    ].filter(Boolean);
    if (!fotos.length || whatsapp.length < 11) return false;
    return firmaN8n({ evento: 'fotos_cliente', documento: titulo, cliente: { nombre: _txt(nombre), whatsapp }, fotos }, FOTOS_CLIENTE_N8N);
}
// Confirmación firmada: PDF (sin los extras, que son internos) y fotos al cliente.
// Entra por la segunda entrada del flujo n8n/firma-cliente.json
const COPIA_CLIENTE_N8N = process.env.COPIA_CLIENTE_WEBHOOK_URL || 'https://n8n.renewgroup.site/webhook/confirmacion-cliente';
async function enviarConfirmacionCliente({ nombre, telefono, clienteId, pdfUrl, evidencia }) {
    const whatsapp = _whatsappNumero(telefono);
    if (!pdfUrl || whatsapp.length < 11) return false;
    const abs = (u) => (u.startsWith('/') ? PUBLIC_BASE_URL + u : u);
    const idFoto = await idGuardadoDe(clienteId, telefono);
    return firmaN8n({
        evento: 'copia_cliente', documento: EVIDENCIAS.confirmacion.titulo, pdf_url: abs(pdfUrl), cliente: { nombre: _txt(nombre), whatsapp },
        fotos: [
            idFoto && { url: abs(idFoto), titulo: 'Foto de tu identificación' },
            evidencia && { url: abs(evidencia), titulo: `Foto de evidencia de tu firma - ${EVIDENCIAS.confirmacion.titulo}` },
        ].filter(Boolean),
    }, COPIA_CLIENTE_N8N);
}
// ID ya guardado en la ficha: solo si se le va a escribir al mismo teléfono que tiene registrado ese cliente
async function idGuardadoDe(clienteId, telefono) {
    if (!clienteId) return null;
    const { data: c } = await supabase.from('clientes_maestro').select('*').eq('id', clienteId).maybeSingle();
    const tel = _whatsappNumero(telefono);
    if (!c || tel.length < 11 || _whatsappNumero(c.telefono) !== tel) return null;
    const adj = c.adjuntos_oficina && !Array.isArray(c.adjuntos_oficina) ? c.adjuntos_oficina : {};
    return [adj.id_photo_url, c.adjunto_id_url, c.id_photo].find(u => /^(https?:\/\/|\/api\/|\/uploads\/)/.test(_txt(u))) || null;
}

// ── APLICACIÓN DE CRÉDITO PDF ENDPOINT ──
app.post('/api/generar-pdf', async (req, res) => {
  const rawData = req.body.datos || req.body;
  console.log(`[/api/generar-pdf] <i class="fa-solid fa-rocket"></i> Petición Recibida | Proyecto: ${rawData.proyectoId} | Cliente: ${rawData.aplicante?.nombreCompleto || 'Sin nombre'}`);
  try {
    const moldePath = path.join(__dirname, 'FORMULARIO-RENEW-WATER-main', 'molde_credito_v9.pdf');

    if (!fs.existsSync(moldePath)) {
        console.error('[PDF ERROR] Molde no encontrado en:', moldePath);
        return res.status(404).json({ error: 'No se encontró el molde de crédito' });
    }

    const evidencia = await tomarEvidencia(req, rawData, 'credito');

    // ── MAPEO EXACTO SEGÚN REQUERIMIENTO DEL USUARIO ──
    const a = rawData.aplicante || {};
    const co = rawData.coAplicante || {};
    const ea = rawData.empleoAplicante || {};
    const eco = rawData.empleoCoAplicante || {};

    const datos = {
      // Información General
      "monto_credito": rawData.monto_credito || a.monto || '',
      "proyectoId": rawData.proyectoId || '',
      
      // Aplicante Principal
      "aplicante_nombre": a.nombreCompleto || '',
      "aplicante_dob": a.fechaNacimiento || '',
      "aplicante_ssn": a.seguroSocial || '',
      "aplicante_licencia": a.licencia || '',
      "aplicante_estado_lic": a.licenciaEstado || '',
      "aplicante_expedicion_lic": a.licenciaExpedicion || '',
      "aplicante_expiracion_lic": a.licenciaExpiracion || '',
      "aplicante_telefono": a.telefono || '',
      "aplicante_email": a.email || '',
      "aplicante_direccion": a.direccion || '',
      "aplicante_tiempo_casa": a.tiempoViviendo || '',
      "aplicante_pago_casa": a.pagoMensual || '',
      
      "aplicante_tipo_house": a.tipoVivienda === 'Casa' ? 'X' : '',
      "aplicante_tipo_dept": a.tipoVivienda === 'Departamento' ? 'X' : '',
      "aplicante_tipo_condo": a.tipoVivienda === 'Condo' ? 'X' : '',
      "aplicante_tipo_mobile": a.tipoVivienda === 'Mobile Home' ? 'X' : '',
      
      "aplicante_estatus_paid": a.estatusVivienda === 'Pagado' ? 'X' : '',
      "aplicante_estatus_mortgage": a.estatusVivienda === 'Hipotecado' ? 'X' : '',
      "aplicante_estatus_rent": a.estatusVivienda === 'Rentado' ? 'X' : '',

      // Empleo Aplicante
      "aplicante_empresa": ea.nombreEmpleo || '',
      "aplicante_tel_trabajo": ea.telefonoTrabajo || '',
      "aplicante_dir_trabajo": ea.direccionTrabajo || '',
      "aplicante_cargo": ea.posicion || '',
      "aplicante_tiempo_trabajo": ea.tiempoTrabajo || '',
      "aplicante_ingreso_monto": ea.pagoMensual || '',

      "aplicante_job_full": ea.tipoIngreso === 'Tiempo Completo' ? 'X' : '',
      "aplicante_job_part": ea.tipoIngreso === 'Medio Tiempo' ? 'X' : '',
      "aplicante_job_own": ea.tipoIngreso === 'Propio Negocio' ? 'X' : '',
      "aplicante_job_retired": ea.tipoIngreso === 'Pensionado' ? 'X' : '',
      
      "aplicante_check_monthly": ea.frecuenciaPago === 'Mensual' ? 'X' : '',
      "aplicante_check_yearly": ea.frecuenciaPago === 'Anual' ? 'X' : '',

      // Co-Aplicante
      "co_nombre": co.nombreCompleto || '',
      "co_dob": co.fechaNacimiento || '',
      "co_ssn": co.seguroSocial || '',
      "co_licencia": co.licencia || '',
      "co_estado_lic": co.licenciaEstado || '',
      "co_expedicion_lic": co.licenciaExpedicion || '',
      "co_expiracion_lic": co.licenciaExpiracion || '',
      "co_telefono": co.telefono || '',
      "co_email": co.email || '',
      "co_direccion": co.direccion || '',
      "co_tiempo_casa": co.tiempoViviendo || '',
      "co_pago_casa": co.pagoMensual || '',

      "co_tipo_house": co.tipoVivienda === 'Casa' ? 'X' : '',
      "co_tipo_dept": co.tipoVivienda === 'Departamento' ? 'X' : '',
      "co_tipo_condo": co.tipoVivienda === 'Condo' ? 'X' : '',
      "co_tipo_mobile": co.tipoVivienda === 'Mobile Home' ? 'X' : '',
      
      "co_estatus_paid": co.estatusVivienda === 'Pagado' ? 'X' : '',
      "co_estatus_mortgage": co.estatusVivienda === 'Hipotecado' ? 'X' : '',
      "co_estatus_rent": co.estatusVivienda === 'Rentado' ? 'X' : '',

      // Empleo Co-Aplicante
      "co_empresa": eco.nombreEmpleo || '',
      "co_tel_trabajo": eco.telefonoTrabajo || '',
      "co_dir_trabajo": eco.direccionTrabajo || '',
      "co_cargo": eco.posicion || '',
      "co_tiempo_trabajo": eco.tiempoTrabajo || '',
      "co_ingreso_monto": eco.pagoMensual || '',

      "co_job_full": eco.tipoIngreso === 'Tiempo Completo' ? 'X' : '',
      "co_job_part": eco.tipoIngreso === 'Medio Tiempo' ? 'X' : '',
      "co_job_own": eco.tipoIngreso === 'Propio Negocio' ? 'X' : '',
      "co_job_retired": eco.tipoIngreso === 'Pensionado' ? 'X' : '',
      
      "co_check_monthly": eco.frecuenciaPago === 'Mensual' ? 'X' : '',
      "co_check_yearly": eco.frecuenciaPago === 'Anual' ? 'X' : '',

      // Firmas y Otros
      "firma_aplicante": rawData.firma_aplicante || rawData.signature || '',
      "firma_co_aplicante": rawData.firma_co_aplicante || '',
      "fecha_firma_aplicante": new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }),
      "fecha_firma_co": new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }),
      "nombre_dealer": rawData.nombre_dealer || rawData.dealer_name || '',
      "fecha_firma_dealer": new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
    };

    // Mantener compatibilidad con cualquier otro campo enviado directamente
    Object.keys(rawData).forEach(k => {
        if (!datos[k] && typeof rawData[k] !== 'object') {
            datos[k] = rawData[k];
        }
    });
    

    const pdfBytes = await generarPDF(moldePath, datos);

    // 0. Subir la foto del ID (aplicante y co-aplicante) para guardarla también en el cliente
    let idPhotoUrl = null;
    if (rawData.aplicante?.fotoId) {
        idPhotoUrl = await uploadBase64ToSupabase(rawData.aplicante.fotoId, 'creditos_ids');
        if (idPhotoUrl) rawData.aplicante.fotoIdUrl = idPhotoUrl;
        else console.error('[CREDITO] Llegó foto del ID pero no se pudo guardar. Inicio:', String(rawData.aplicante.fotoId).slice(0, 40));
    }
    const fotoIdEstado = !rawData.aplicante?.fotoId ? 'sin-foto' : (idPhotoUrl ? 'ok' : 'error');
    let coIdPhotoUrl = null;
    if (rawData.coAplicante?.fotoId) {
        coIdPhotoUrl = await uploadBase64ToSupabase(rawData.coAplicante.fotoId, 'creditos_ids');
    }

    // 1. Subir PDF a Supabase Storage
    const fileName = `creditos/app_credito_${Date.now()}_${Math.round(Math.random() * 1E9)}.pdf`;
    console.log(`[STORAGE] Iniciando subida de PDF: ${fileName}...`);
    
    const { error: uploadError, publicUrl } = await creditos.subir(fileName, pdfBytes);

    let finalUrl = null;
    if (uploadError) {
        console.error('[STORAGE ERROR - CREDIT] Falló la subida al bucket:', uploadError);
    } else {
        console.log(`[STORAGE] PDF subido con éxito a ${fileName}. Generando URL pública...`);
        finalUrl = publicUrl;
        console.log(`[STORAGE] URL Final para base de datos: ${finalUrl}`);
        
        // 2. Actualizar en Supabase (buscando el cliente_id primero)
        if (datos.proyectoId) {
            console.log(`[PDF-SYNC] <i class="fa-solid fa-magnifying-glass"></i> Buscando vinculación para Proyecto: "${datos.proyectoId}"`);
            try {
                // Búsqueda Flexible de Proyecto
                let { data: proy, error: pErr } = await supabase.from('proyectos_dinamicos').select('id, cliente_id').eq('id', datos.proyectoId).single();
                
                if (pErr || !proy) {
                   // Normalizar ID: quitar prefijos, pasar a minúsculas, cambiar - por _
                   const normalizedId = String(datos.proyectoId).replace('RENEW-', '').toLowerCase().replace(/-/g, '_');
                   console.log(`[PDF-SYNC] No hallado como "${datos.proyectoId}", probando normalizado: "${normalizedId}"...`);
                   const { data: p2 } = await supabase.from('proyectos_dinamicos').select('id, cliente_id').eq('id', normalizedId).single();
                   
                   if (p2) {
                       proy = p2;
                   } else {
                       // Un último intento con prefijo proy_ si no lo tiene
                       const prefixedId = normalizedId.startsWith('proy_') ? normalizedId : `proy_${normalizedId}`;
                       console.log(`[PDF-SYNC] Probando con prefijo: "${prefixedId}"...`);
                       const { data: p3 } = await supabase.from('proyectos_dinamicos').select('id, cliente_id').eq('id', prefixedId).single();
                       if (p3) proy = p3;
                       else {
                            // Intento final cambiando s por 5
                            const altId = normalizedId.replace(/s/g, '5');
                            if (altId !== normalizedId) {
                                console.log(`[PDF-SYNC] Probando alternativa s->5: "${altId}"...`);
                                const { data: p4 } = await supabase.from('proyectos_dinamicos').select('id, cliente_id').eq('id', altId).single();
                                if (p4) proy = p4;
                            }
                       }
                   }
                }

                if (proy && proy.cliente_id) {
                    const cliId = proy.cliente_id;
                    console.log(`[PDF-SYNC] <i class="fa-solid fa-check text-green-500"></i> Proyecto hallado: ${proy.id}. Cliente: ${cliId}. Actualizando...`);
                    
                    const { data: cli, error: cErr } = await supabase.from('clientes_maestro').select('adjuntos_oficina').eq('id', cliId).single();
                    if (cErr) {
                        console.error(`[PDF-SYNC] Error al obtener cliente ${cliId}:`, cErr.message);
                    }
                    
                    let adjuntos = cli?.adjuntos_oficina;
                    
                    // Si es null, undefined o un array [], convertir a objeto {}
                    if (!adjuntos || Array.isArray(adjuntos)) {
                        adjuntos = {};
                    }
                    
                    adjuntos.app_url = finalUrl;
                    adjuntos.ultima_credit_fecha = new Date().toISOString();
                    const cambiosCli = { credit_app_url: finalUrl };
                    if (idPhotoUrl) {
                        adjuntos.id_photo_url = idPhotoUrl;
                        cambiosCli.adjunto_id_url = idPhotoUrl;
                    }
                    if (coIdPhotoUrl) adjuntos.co_applicant_id_url = coIdPhotoUrl;
                    if (evidencia.url) adjuntos.evidencia_credito_url = evidencia.url;
                    if (rawData.aplicante?.licencia) cambiosCli.licencia = rawData.aplicante.licencia;
                    cambiosCli.adjuntos_oficina = adjuntos;

                    const { error: updateError } = await supabase.from('clientes_maestro')
                        .update(cambiosCli)
                        .eq('id', cliId);
                    
                    if (updateError) {
                        console.error(`[PDF-SYNC ERROR] Falló actualización cliente ${cliId}:`, updateError.message);
                    } else {
                        console.log(`[SUCCESS] Base de datos actualizada para cliente ${cliId}.`);
                        if (idPhotoUrl) await guardarColumnaIdPhoto(cliId, idPhotoUrl);
                    }
                } else {
                    console.warn(`[PDF-SYNC] <i class="fa-solid fa-triangle-exclamation text-orange-500"></i> No se pudo vincular el documento. El ID "${datos.proyectoId}" no fue encontrado en Supabase.`);
                }
            } catch (syncErr) {
                console.error(`[CRITICAL SYNC ERROR]`, syncErr);
            }
        } else {
            console.warn('[PDF-SYNC] No se puede vincular: proyectoId no presente en los datos recibidos.');
        }
    }


    // Webhook Trigger a n8n para Administración
    const WEBHOOK_URL = 'https://n8n.renewgroup.site/webhook/aplicacion-credito-o-trabajo';
    fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        evento: "aplicacion_credito_generada", 
        pdf_url: creditos.enlaceEnvio(finalUrl), 
        // Datos listos para enviar el documento al cliente por WhatsApp
        cliente: {
          nombre: _txt(rawData.aplicante?.nombreCompleto),
          telefono: _txt(rawData.aplicante?.telefono),
          whatsapp: _whatsappNumero(rawData.aplicante?.telefono),
          email: _txt(rawData.aplicante?.email),
          documento_url: creditos.enlaceEnvio(finalUrl),
          tipo_documento: 'aplicacion_credito'
        },
        id_photo_url: idPhotoUrl,
        co_id_photo_url: coIdPhotoUrl,
        evidencia_url: evidencia.url,
        // fotoId: en vez de la imagen completa (pesa varios MB) va el enlace de la foto, o vacío si no se subió
        datos: {
          ...rawData,
          aplicante: { ...rawData.aplicante, fotoId: idPhotoUrl || "" },
          ...(rawData.coAplicante ? { coAplicante: { ...rawData.coAplicante, fotoId: coIdPhotoUrl || "" } } : {})
        } 
      })
    }).catch(err => console.error("Error al disparar webhook crédito:", err));
    enviarFotosCliente({ tipo: 'credito', nombre: a.nombreCompleto, telefono: a.telefono, idFoto: idPhotoUrl, coIdFoto: coIdPhotoUrl, evidencia: evidencia.url })
      .catch(err => console.error('[EVIDENCIA] Fotos al cliente:', err.message));

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="aplicacion_credito.pdf"');
    res.setHeader('X-Foto-Id', fotoIdEstado);
    res.setHeader('X-Evidencia', evidencia.estado);
    if (evidencia.url) res.setHeader('X-Evidencia-Url', evidencia.url);
    res.setHeader('Access-Control-Expose-Headers', 'X-Document-Url, X-Foto-Id, X-Evidencia, X-Evidencia-Url');
    if (finalUrl) {
      res.setHeader('X-Document-Url', finalUrl);
    }
    return res.status(200).send(Buffer.from(pdfBytes));

  } catch (error) {
    console.error('[/api/generar-pdf] Error:', error);
    return res.status(500).json({ error: 'Error al generar el PDF de crédito', detalle: error.message });
  }
});

// ── ORDEN DE TRABAJO PDF ENDPOINT ──
app.post('/api/generar-orden', async (req, res) => {
    console.log('[/api/generar-orden] Received request. Payload size:', JSON.stringify(req.body).length);
    try {
        const rawData = req.body.datos || req.body;
        const moldePath = path.join(__dirname, 'FORMULARIO-RENEW-WATER-main', MOLDE_ORDEN);
        
        if (!fs.existsSync(moldePath)) {
            console.error('[PDF ERROR] Molde no encontrado en:', moldePath);
            return res.status(404).json({ error: 'No se encontró el molde de la orden de trabajo' });
        }

        const evidencia = await tomarEvidencia(req, rawData, 'orden');
        let clienteDeLaOrden = rawData.clienteId || null;
        const datos = buildWorkOrderPdfData(rawData, rawData.nombre_dealer || '');
        datos.proyectoId = rawData.proyectoId;

        console.log('[PDF] Generando orden con molde:', moldePath, 'para proyecto:', datos.proyectoId);
        const pdfBytes = await generarPDF(moldePath, datos, { fitImages: true });
        console.log('[PDF] Generado correctamente. Tamaño:', pdfBytes.length, 'bytes');

        // 0. Foto del ID: se sube antes de actualizar al cliente, para poder guardarla en su ficha
        const fotoId = rawData.comprador?.fotoId;
        let idPhotoUrl = null;
        if (fotoId && !rawData._borrador) {
            idPhotoUrl = await uploadBase64ToSupabase(fotoId, 'ordenes_ids');
            if (idPhotoUrl) rawData.comprador.fotoIdUrl = idPhotoUrl;
        }
        // El agente de WhatsApp no manda la imagen sino el enlace de una foto ya guardada
        const idDelCliente = idPhotoUrl || rawData.comprador?.fotoIdUrl || null;
        const fotoIdEstado = !fotoId ? 'sin-foto' : (idPhotoUrl ? 'ok' : 'error');

        // 1. Subir PDF a Supabase Storage
        // _borrador: vista previa para firmar (no toca al cliente ni avisa al grupo de aplicaciones)
        const esBorrador = !!rawData._borrador;
        const fileName = `${esBorrador ? 'ordenes/borradores' : 'ordenes'}/orden_trabajo_${Date.now()}_${Math.round(Math.random() * 1E9)}.pdf`;
        console.log('[STORAGE] Subiendo archivo:', fileName);
        const { error: uploadError } = await supabase.storage
            .from('archivos_renew')
            .upload(fileName, pdfBytes, { contentType: 'application/pdf', upsert: true });

        let finalUrl = null;
        if (uploadError) {
            console.error('[STORAGE ERROR] Failed to upload:', uploadError);
        } else {
            const { data: { publicUrl } } = supabase.storage.from('archivos_renew').getPublicUrl(fileName);
            finalUrl = publicUrl;
            console.log('[STORAGE] Subido con éxito. URL pública:', finalUrl);
            
            // 2. Actualizar la base de datos (resolviendo cliente_id)
            const proyId = rawData.proyectoId;
            // Firma por enlace: el servidor ya comprobó a qué cliente pertenece, aunque no tenga proyecto
            const porEnlace = req.headers['x-interno'] === CLAVE_INTERNA && rawData._origen === 'app';
            if (porEnlace && !proyId && !esBorrador) await guardarOrdenEnCliente(rawData.clienteId, rawData, finalUrl, idDelCliente, evidencia.url);
            // Orden hecha en persona: un enlace anterior sin firmar ya no debe reemplazarla
            if (proyId && !esBorrador && !porEnlace) await anularEnlacesFirma(proyId, 'orden_trabajo');
            if (proyId && !esBorrador) {
                console.log(`[PDF-SYNC-ORDEN] <i class="fa-solid fa-magnifying-glass"></i> Buscando vinculación para Proyecto: "${proyId}"`);
                try {
                    // Búsqueda Flexible
                    let { data: proy, error: pErr } = await supabase.from('proyectos_dinamicos').select('id, cliente_id').eq('id', proyId).single();
                    
                    if (pErr || !proy) {
                        const normalizedId = String(proyId).replace('RENEW-', '').toLowerCase().replace(/-/g, '_');
                        console.log(`[PDF-SYNC-ORDEN] No hallado como "${proyId}", probando normalizado: "${normalizedId}"...`);
                        const { data: p2 } = await supabase.from('proyectos_dinamicos').select('id, cliente_id').eq('id', normalizedId).single();
                        if (p2) {
                            proy = p2;
                        } else {
                            // Un último intento con prefijo proy_ si no lo tiene
                            const prefixedId = normalizedId.startsWith('proy_') ? normalizedId : `proy_${normalizedId}`;
                            console.log(`[PDF-SYNC-ORDEN] Probando con prefijo: "${prefixedId}"...`);
                            const { data: p3 } = await supabase.from('proyectos_dinamicos').select('id, cliente_id').eq('id', prefixedId).single();
                            if (p3) proy = p3;
                            else {
                                const altId = normalizedId.replace(/s/g, '5');
                                if (altId !== normalizedId) {
                                    console.log(`[PDF-SYNC-ORDEN] Probando alternativa s->5: "${altId}"...`);
                                    const { data: p4 } = await supabase.from('proyectos_dinamicos').select('id, cliente_id').eq('id', altId).single();
                                    if (p4) proy = p4;
                                }
                            }
                        }
                    }

                    if (proy && proy.cliente_id) {
                        const cliId = proy.cliente_id;
                        console.log(`[PDF-SYNC-ORDEN] Proyecto encontrado: ${proy.id}. Cliente asociado: ${cliId}.`);
                        
                        const { data: cli, error: cErr } = await supabase.from('clientes_maestro').select('adjuntos_oficina').eq('id', cliId).single();
                        if (cErr) {
                            console.error(`[DB ERROR] Error al obtener cliente ${cliId}:`, cErr.message);
                        }
                        
                        let adjuntos = cli?.adjuntos_oficina;
                        
                        if (!adjuntos || Array.isArray(adjuntos)) {
                            adjuntos = {};
                        }
                        
                        if (idDelCliente) adjuntos.id_photo_url = idDelCliente;
                        if (evidencia.url) adjuntos.evidencia_orden_url = evidencia.url;
                        clienteDeLaOrden = cliId;
                        adjuntos.orden_trabajo_url = finalUrl;
                        adjuntos.ultima_orden_fecha = new Date().toISOString();
                        // Datos (sin firmas ni fotos) para la Orden de Instalación del técnico
                        adjuntos.orden_trabajo_datos = {
                            comprador: { ciudad: rawData.comprador?.ciudad || '', estado: rawData.comprador?.estado || '', zipCode: rawData.comprador?.zipCode || rawData.comprador?.zip || '' },
                            equipos: rawData.equipos || {},
                            instalacion: rawData.instalacion || {},
                            representante: rawData.nombre_dealer || '',
                        };
                        
                        const { error: uErr } = await supabase.from('clientes_maestro')
                            .update({ 
                                adjuntos_oficina: adjuntos,
                                ...(idDelCliente && { adjunto_id_url: idDelCliente }),
                                ...(zipDeCliente({ adjuntos_oficina: adjuntos }) && { zip: zipDeCliente({ adjuntos_oficina: adjuntos }) })
                            })
                            .eq('id', cliId);
                        
                        if (uErr) {
                            console.error(`[DB ERROR] Falló la actualización de la orden para el cliente ${cliId}:`, uErr.message);
                        } else {
                            console.log(`[SUCCESS] Cliente ${cliId} vinculado correctamente con Orden de Trabajo: ${finalUrl}`);
                        }

                        if (idDelCliente) await guardarColumnaIdPhoto(cliId, idDelCliente);

                        // Actualizar también en el proyecto dinámico
                        await supabase.from('proyectos_dinamicos')
                            .update({ orden_trabajo_url: finalUrl })
                            .eq('id', proy.id);
                    } else {
                        console.warn(`[PDF-SYNC-ORDEN] <i class="fa-solid fa-triangle-exclamation text-orange-500"></i> No se pudo vincular el documento. El ID "${proyId}" no fue encontrado en Supabase.`);
                    }
                } catch (syncErr) {
                    console.error(`[CRITICAL SYNC ERROR ORDEN]`, syncErr);
                }
            }
        }

        // Webhook Trigger a n8n (solo la orden oficial)
        const WEBHOOK_URL = 'https://n8n.renewgroup.site/webhook/aplicacion-credito-o-trabajo';
        if (!esBorrador) fetch(WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            evento: "orden_trabajo_generada", 
            orden_url: finalUrl, 
            // Datos listos para enviar el documento al cliente por WhatsApp
            cliente: {
              nombre: [rawData.comprador?.nombre, rawData.comprador?.segundoNombre].map(_txt).filter(Boolean).join(' '),
              telefono: _txt(rawData.comprador?.telefono),
              whatsapp: _whatsappNumero(rawData.comprador?.telefono),
              email: _txt(rawData.comprador?.email),
              documento_url: finalUrl,
              tipo_documento: 'orden_trabajo'
            },
            id_photo_url: idPhotoUrl,
            evidencia_url: evidencia.url,
            datos: { ...rawData, comprador: { ...rawData.comprador, fotoId: idPhotoUrl || "" } } 
          })
        }).catch(err => console.error("Error al disparar webhook:", err));
        if (!esBorrador) (async () => enviarFotosCliente({
            tipo: 'orden', nombre: rawData.comprador?.nombre, telefono: rawData.comprador?.telefono, evidencia: evidencia.url,
            idFoto: idDelCliente || await idGuardadoDe(clienteDeLaOrden, rawData.comprador?.telefono),
        }))().catch(err => console.error('[EVIDENCIA] Fotos al cliente:', err.message));

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'attachment; filename="orden_trabajo.pdf"');
        res.setHeader('X-Foto-Id', fotoIdEstado);
        res.setHeader('X-Evidencia', evidencia.estado);
        if (evidencia.url) res.setHeader('X-Evidencia-Url', evidencia.url);
        res.setHeader('Access-Control-Expose-Headers', 'X-Document-Url, X-Foto-Id, X-Evidencia, X-Evidencia-Url');
        if (finalUrl) {
          res.setHeader('X-Document-Url', finalUrl);
        }
        return res.status(200).send(Buffer.from(pdfBytes));

    } catch (error) {
        console.error('[/api/generar-orden] Critical Error:', error);
        res.status(500).json({ error: 'Error en el servidor: ' + error.message });
    }
});

// ─── ENDPOINT: Sincronización de Formulario Externo (Crédito y Orden de Trabajo) ───
// Permite que enlaces independientes (Vercel / n8n) sincronicen automáticamente prospectos,
// proyectos dinámicos, PDFs y fotos de ID en Renew OS según las plantillas del sistema.
// Acepta tanto /api/webhook/formulario-externo como /api/webhook/formulario
// Aplicación de crédito → el cliente pasa a "En Proceso" con un proyecto en la FASE 1 del pipeline
// de su unidad (Water / Home). Si ya tiene un proyecto en ese pipeline, no se crea otro ni se mueve.
// Si la fase 1 tiene un campo de tipo "Aplicación de Crédito", se llena con el PDF (sin avanzar de fase).
async function crearProyectoFase1PorCredito({ clienteId, dept, responsableId, responsableNombre, pdfUrl, fechaIso, origen }) {
    const { data: pipelines } = await supabase.from('admin_pipelines').select('*');
    const clave = String(dept || 'Renew Water').toLowerCase().replace('renew ', '');
    const pip = (pipelines || []).find(p => String(p.nombre || '').trim().toLowerCase() === String(dept || '').toLowerCase())
        || (pipelines || []).find(p => String(p.nombre || '').toLowerCase().includes(clave))
        || (pipelines || []).find(p => p.id === 'pip_water');
    if (!pip) throw new Error(`No existe el pipeline de ${dept}`);

    const { data: existentes } = await supabase.from('proyectos_dinamicos').select('id, fase_id').eq('cliente_id', clienteId).eq('pipeline_id', pip.id);
    if (existentes && existentes.length) return { creado: false, proyectoId: existentes[0].id, pipelineId: pip.id, faseId: existentes[0].fase_id };

    const { data: fases } = await supabase.from('admin_fases').select('*').eq('pipeline_id', pip.id).order('orden', { ascending: true });
    const fase1 = (fases || [])[0];
    if (!fase1) throw new Error(`El pipeline ${pip.nombre} no tiene fases`);

    const fecha = fechaIso || new Date().toISOString();
    const proyectoId = `proy_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    const nuevo = {
        id: proyectoId,
        cliente_id: clienteId,
        pipeline_id: pip.id,
        fase_id: fase1.id,
        responsable_id: responsableId || null,
        fecha: fecha.split('T')[0],
        created_at: fecha,
        estado: 'Activo',
        ultima_actividad: new Date().toISOString(),
        ultima_actividad_label: 'Aplicación de Crédito Recibida',
        colaboradores: [],
        discusion: [{
            id: `disc_${Date.now()}`,
            autor: responsableNombre || 'Sistema',
            fecha: new Date().toISOString(),
            mensaje: `Proyecto iniciado en ${fase1.nombre} por Aplicación de Crédito (${origen || 'sistema'}).`
        }]
    };
    let { error } = await supabase.from('proyectos_dinamicos').insert([nuevo]);
    if (error && String(error.message || '').includes('created_at')) {
        delete nuevo.created_at; // la tabla no tiene esa columna: se usa "fecha"
        ({ error } = await supabase.from('proyectos_dinamicos').insert([nuevo]));
    }
    if (error) throw error;

    if (pdfUrl) {
        const { data: campos } = await supabase.from('admin_campos_formulario').select('id, tipo').eq('fase_id', fase1.id);
        const campo = (campos || []).find(c => /cr[eé]dito/i.test(c.tipo || ''));
        if (campo) {
            await supabase.from('respuestas_dinamicas').upsert({
                id: `resp_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
                proyecto_id: proyectoId, campo_id: campo.id, valor: pdfUrl
            }, { onConflict: 'id' });
        }
    }
    return { creado: true, proyectoId, pipelineId: pip.id, faseId: fase1.id };
}

const handlerFormularioExterno = async (req, res) => {
    try {
        console.log('[WEBHOOK-SYNC] Recibida petición de sincronización de formulario externo...');
        let payload = req.body;
        if (payload && payload.body && typeof payload.body === 'object') {
            payload = payload.body;
        }
        if (payload && payload.datos && typeof payload.datos === 'object') {
            payload = { ...payload, ...payload.datos };
        }
        if (payload && payload.true && typeof payload.true === 'object') {
            payload = payload.true;
        }
        // Desempaquetar si viene envuelto en una sola propiedad que contiene el formulario
        if (payload && typeof payload === 'object' && !payload.comprador && !payload.aplicante && !payload.tipo_formulario) {
            const keys = Object.keys(payload);
            if (keys.length === 1 && typeof payload[keys[0]] === 'object' && payload[keys[0]] !== null) {
                payload = payload[keys[0]];
            }
        }

        // El enlace independiente marca la orden de trabajo en "_tipo"
        const tipo = String(payload.tipo_formulario || payload.evento || payload._tipo || '').toLowerCase();
        const isCredit = tipo.includes('credito') || tipo.includes('credit');
        const isWorkOrder = tipo.includes('orden') || tipo.includes('trabajo') || tipo.includes('workorder');

        // Extraer comprador / aplicante
        const comp = payload.comprador || payload.aplicante || {};
        const coApp = payload.coAplicante || payload.co_aplicante || {};
        const emp = payload.empleoAplicante || payload.empleo || {};
        const inst = payload.instalacion || {};
        const fin = payload.finanzas || {};
        const firmas = payload.firmas || {};
        const dealerName = (payload.nombre_dealer || payload.dealerName || payload.nombre_rep || '').trim();
        const procedencia = payload.negocio_procedencia || payload.negocio || 'Renew Water';

        const nombreCliente = (
            comp.nombreCompleto || 
            `${comp.nombre || ''} ${comp.segundoNombre || comp.apellido || ''}`.trim() || 
            'Cliente Nuevo'
        ).trim();

        const telefono = comp.telefono || comp.phone || '';
        const email = comp.email || '';
        const direccion = comp.direccion || comp.address || '';
        const ciudad = comp.ciudad || comp.city || '';
        const estado = comp.estado || comp.state || '';
        const zip = comp.zipCode || comp.zip || '';
        const direccionCompleta = [direccion, ciudad, estado, zip].filter(Boolean).join(', ');
        const dob = comp.fechaNacimiento || comp.dob || '-';
        const stateId = comp.licenciaEstado || comp.estado || '-';

        // 1. Buscar o asignar Dealer (Vendedor) en usuarios
        let responsableId = null;
        let responsableNombre = dealerName || 'Representante';

        if (dealerName) {
            const cleanDealer = dealerName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const { data: users } = await supabase.from('usuarios').select('id, nombre, apellido, email, rol');
            if (users && users.length > 0) {
                // Coincidencia exacta
                let match = users.find(u => {
                    const full = `${u.nombre || ''} ${u.apellido || ''}`.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                    return full === cleanDealer;
                });
                // Coincidencia por partes (tanto nombre como apellido deben estar presentes si se ingresaron ambos)
                if (!match) {
                    const parts = cleanDealer.split(/\s+/).filter(Boolean);
                    if (parts.length > 1) {
                        match = users.find(u => {
                            const full = `${u.nombre || ''} ${u.apellido || ''}`.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                            return parts.every(p => full.includes(p));
                        });
                    } else if (parts.length === 1 && parts[0].length >= 3) {
                        // Solo se ingresó una sola palabra
                        match = users.find(u => {
                            const fn = (u.nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                            const ln = (u.apellido || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                            return fn === parts[0] || ln === parts[0];
                        });
                    }
                }
                if (match) {
                    responsableId = match.id;
                    responsableNombre = `${match.nombre || ''} ${match.apellido || ''}`.trim();
                    console.log(`[WEBHOOK-SYNC] Dealer "${dealerName}" asignado al usuario ID: ${responsableId} (${responsableNombre})`);
                } else {
                    const adminUser = users.find(u => (u.rol || '').includes('Admin') || (u.rol || '').includes('CEO')) || users[0];
                    if (adminUser) responsableId = adminUser.id;
                    console.log(`[WEBHOOK-SYNC] Dealer "${dealerName}" no encontrado exacto. Fallback a ID: ${responsableId}`);
                }
            }
        }

        // 2. Subir Foto del ID si viene en Base64
        // generar-pdf y generar-orden ya suben la foto y mandan el enlace en lugar de la imagen
        const enlaceFoto = (v) => (typeof v === 'string' && /^(https?:\/\/|\/api\/storage-proxy\/)/.test(v) ? v : null);
        let idPhotoUrl = payload.id_photo_url || enlaceFoto(comp.fotoIdUrl) || enlaceFoto(comp.fotoId);
        if (!idPhotoUrl && comp.fotoId && typeof comp.fotoId === 'string' && comp.fotoId.startsWith('data:image')) {
            idPhotoUrl = await uploadBase64ToSupabase(comp.fotoId, isCredit ? 'creditos_ids' : 'ordenes_ids');
            console.log(`[WEBHOOK-SYNC] Foto de ID subida a: ${idPhotoUrl}`);
        }

        // 3. Subir Foto del ID del Co-Aplicante si viene en Base64
        let coIdPhotoUrl = enlaceFoto(coApp.fotoIdUrl) || enlaceFoto(coApp.fotoId);
        if (coApp.fotoId && typeof coApp.fotoId === 'string' && coApp.fotoId.startsWith('data:image')) {
            coIdPhotoUrl = await uploadBase64ToSupabase(coApp.fotoId, 'creditos_ids');
        }

        // La foto llega completa solo desde el enlace independiente; lo generado por la plataforma ya la guardó
        const evidenciaUrl = await subirEvidencia(payload.foto_evidencia, isWorkOrder ? 'orden' : 'credito');

        // 4. Obtener o Generar el PDF
        let pdfUrl = payload.pdf_url || payload.orden_url || payload.document_url || null;
        if (!pdfUrl) {
            console.log('[WEBHOOK-SYNC] Generando PDF automáticamente...');
            const moldeName = isWorkOrder ? MOLDE_ORDEN : 'molde_credito_v9.pdf';
            const moldePath = path.join(__dirname, 'FORMULARIO-RENEW-WATER-main', moldeName);
            if (fs.existsSync(moldePath)) {
                let datosPDF = {};
                const todayStr = new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });

                if (isWorkOrder) {
                    datosPDF = buildWorkOrderPdfData(payload, dealerName);
                } else {
                    const ea = payload.empleoAplicante || payload.empleo || {};
                    const eco = payload.empleoCoAplicante || {};
                    datosPDF = {
                        "monto_credito": payload.monto_credito || comp.monto || '',
                        "aplicante_nombre": comp.nombreCompleto || `${comp.nombre || ''} ${comp.segundoNombre || ''}`.trim(),
                        "aplicante_dob": comp.fechaNacimiento || '',
                        "aplicante_ssn": comp.seguroSocial || '',
                        "aplicante_licencia": comp.licencia || '',
                        "aplicante_estado_lic": comp.licenciaEstado || '',
                        "aplicante_expedicion_lic": comp.licenciaExpedicion || '',
                        "aplicante_expiracion_lic": comp.licenciaExpiracion || '',
                        "aplicante_telefono": comp.telefono || '',
                        "aplicante_email": comp.email || '',
                        "aplicante_direccion": comp.direccion || '',
                        "aplicante_tiempo_casa": comp.tiempoViviendo || '',
                        "aplicante_pago_casa": comp.pagoMensual || '',
                        "aplicante_tipo_house": comp.tipoVivienda === 'Casa' ? 'X' : '',
                        "aplicante_tipo_dept": comp.tipoVivienda === 'Departamento' ? 'X' : '',
                        "aplicante_tipo_condo": comp.tipoVivienda === 'Condo' ? 'X' : '',
                        "aplicante_tipo_mobile": comp.tipoVivienda === 'Mobile Home' ? 'X' : '',
                        "aplicante_estatus_paid": comp.estatusVivienda === 'Pagado' ? 'X' : '',
                        "aplicante_estatus_mortgage": comp.estatusVivienda === 'Hipotecado' ? 'X' : '',
                        "aplicante_estatus_rent": comp.estatusVivienda === 'Rentado' ? 'X' : '',
                        "aplicante_empresa": ea.nombreEmpleo || '',
                        "aplicante_tel_trabajo": ea.telefonoTrabajo || '',
                        "aplicante_dir_trabajo": ea.direccionTrabajo || '',
                        "aplicante_cargo": ea.posicion || '',
                        "aplicante_tiempo_trabajo": ea.tiempoTrabajo || '',
                        "aplicante_ingreso_monto": ea.pagoMensual || '',
                        "aplicante_job_full": ea.tipoIngreso === 'Tiempo Completo' ? 'X' : '',
                        "aplicante_job_part": ea.tipoIngreso === 'Medio Tiempo' ? 'X' : '',
                        "aplicante_job_own": ea.tipoIngreso === 'Propio Negocio' ? 'X' : '',
                        "aplicante_job_retired": ea.tipoIngreso === 'Pensionado' ? 'X' : '',
                        "aplicante_check_monthly": ea.frecuenciaPago === 'Mensual' ? 'X' : '',
                        "aplicante_check_yearly": ea.frecuenciaPago === 'Anual' ? 'X' : '',
                        "co_nombre": coApp.nombreCompleto || `${coApp.nombre || ''} ${coApp.segundoNombre || ''}`.trim(),
                        "co_dob": coApp.fechaNacimiento || '',
                        "co_ssn": coApp.seguroSocial || '',
                        "co_licencia": coApp.licencia || '',
                        "co_estado_lic": coApp.licenciaEstado || '',
                        "co_telefono": coApp.telefono || '',
                        "co_email": coApp.email || '',
                        "co_direccion": coApp.direccion || '',
                        "co_empresa": eco.nombreEmpleo || '',
                        "firma_aplicante": firmas.firma_aplicante || firmas.comprador_1 || firmas.signature || '',
                        "firma_co_aplicante": firmas.firma_co_aplicante || firmas.comprador_2 || '',
                        "fecha_firma_aplicante": todayStr,
                        "fecha_firma_co": todayStr,
                        "nombre_dealer": dealerName,
                        "fecha_firma_dealer": todayStr
                    };
                }

                try {
                    const pdfBytes = await generarPDF(moldePath, datosPDF, { fitImages: isWorkOrder });
                    const folder = isWorkOrder ? 'ordenes' : 'creditos';
                    const prefix = isWorkOrder ? 'orden_trabajo' : 'app_credito';
                    const fileName = `${folder}/${prefix}_${Date.now()}_${Math.round(Math.random() * 1E9)}.pdf`;
                    const { error: upErr, publicUrl: urlCredito } = isWorkOrder ? await supabase.storage.from('archivos_renew').upload(fileName, pdfBytes, { contentType: 'application/pdf', upsert: true }) : await creditos.subir(fileName, pdfBytes);

                    if (!upErr) {
                        const { data: { publicUrl } } = supabase.storage.from('archivos_renew').getPublicUrl(fileName);
                        pdfUrl = isWorkOrder ? publicUrl : urlCredito;
                        console.log(`[WEBHOOK-SYNC] PDF generado y subido con éxito: ${pdfUrl}`);
                    } else {
                        console.error('[WEBHOOK-SYNC] Error subiendo PDF a Storage:', upErr);
                    }
                } catch (pdfGenErr) {
                    console.error('[WEBHOOK-SYNC] Error en generarPDF:', pdfGenErr);
                }
            }
        }

        // 5. Buscar Cliente existente en clientes_maestro (por teléfono o email)
        const cleanPhone = telefono.replace(/\D/g, '').slice(-10);
        const cleanEmail = email.trim().toLowerCase();

        const { data: allClients } = await supabase.from('clientes_maestro').select('*');
        let existingCli = null;

        if (allClients && allClients.length > 0) {
            if (cleanPhone && cleanPhone.length >= 7) {
                existingCli = allClients.find(c => (c.telefono || '').replace(/\D/g, '').slice(-10) === cleanPhone);
            }
            if (!existingCli && cleanEmail && cleanEmail.includes('@')) {
                existingCli = allClients.find(c => (c.email || '').trim().toLowerCase() === cleanEmail);
            }
        }

        let clienteId = existingCli ? existingCli.id : null;
        let adjuntos = (existingCli && existingCli.adjuntos_oficina && typeof existingCli.adjuntos_oficina === 'object' && !Array.isArray(existingCli.adjuntos_oficina)) 
            ? { ...existingCli.adjuntos_oficina } 
            : {};

        if (isWorkOrder) {
            if (pdfUrl) {
                adjuntos.orden_trabajo_url = pdfUrl;
                adjuntos.ultima_orden_fecha = new Date().toISOString();
            }
        } else {
            if (pdfUrl) {
                adjuntos.app_url = pdfUrl;
                adjuntos.ultima_credit_fecha = new Date().toISOString();
            }
        }

        if (idPhotoUrl) {
            adjuntos.id_photo_url = idPhotoUrl;
        }
        if (coIdPhotoUrl) {
            adjuntos.co_applicant_id_url = coIdPhotoUrl;
        }
        if (evidenciaUrl) adjuntos[EVIDENCIAS[isWorkOrder ? 'orden' : 'credito'].campo] = evidenciaUrl;

        const resolvedDept = procedencia.toLowerCase().includes('home') ? 'Renew Home' : 'Renew Water';
        const nowIso = new Date().toISOString();
        const todayDate = nowIso.split('T')[0];

        if (existingCli) {
            console.log(`[WEBHOOK-SYNC] Actualizando cliente existente: ${clienteId} (${existingCli.nombre})`);
            const depts = Array.isArray(existingCli.departamentos_activos) ? [...existingCli.departamentos_activos] : [];
            if (!depts.includes(resolvedDept)) depts.push(resolvedDept);

            const updateData = {
                adjuntos_oficina: adjuntos,
                departamentos_activos: depts,
                departamento: resolvedDept,
                // Orden de trabajo y aplicación de crédito: el cliente pasa a "En Proceso"
                // (un declinado/cancelado que vuelve a aplicar también se reactiva)
                estado: 'En Proceso',
                macro_estado: isWorkOrder ? 'Clientes' : 'En Proceso'
            };
            if (!isWorkOrder && pdfUrl) updateData.credit_app_url = pdfUrl;
            if (idPhotoUrl) {
                updateData.id_photo = idPhotoUrl;
                updateData.adjunto_id_url = idPhotoUrl;
            }
            if (responsableId && !existingCli.vendedor_asignado_id) {
                updateData.vendedor_asignado_id = responsableId;
                updateData.vendedor_asignado_nombre = responsableNombre;
            }

            const { error: updCliErr } = await supabase.from('clientes_maestro').update(updateData).eq('id', clienteId);
            if (updCliErr) {
                console.error('[WEBHOOK-SYNC] Error actualizando cliente en clientes_maestro:', updCliErr);
                throw updCliErr;
            }
        } else {
            clienteId = `cli_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
            console.log(`[WEBHOOK-SYNC] Creando nuevo prospecto/cliente: ${clienteId} (${nombreCliente})`);

            const newCli = {
                id: clienteId,
                nombre: nombreCliente,
                telefono: telefono,
                email: email,
                direccion: direccionCompleta,
                zip: zipDeCliente({ direccion: direccionCompleta, zip }) || zip,
                state_id: stateId,
                dob: dob,
                empresa: '',
                estado: 'En Proceso',
                macro_estado: isWorkOrder ? 'Clientes' : 'En Proceso',
                fecha: todayDate,
                fecha_inicio: nowIso,
                departamento: resolvedDept,
                departamentos_activos: [resolvedDept],
                origen_tipo: 'representante',
                origen_id: responsableId,
                origen_nombre: responsableNombre,
                vendedor_asignado_id: responsableId,
                vendedor_asignado_nombre: responsableNombre,
                adjuntos_oficina: adjuntos,
                id_photo: idPhotoUrl,
                adjunto_id_url: idPhotoUrl,
                credit_app_url: !isWorkOrder ? pdfUrl : null
            };

            const { error: insCliErr } = await supabase.from('clientes_maestro').insert([newCli]);
            if (insCliErr) {
                console.error('[WEBHOOK-SYNC] Error creando cliente en clientes_maestro:', insCliErr);
                throw insCliErr;
            }
        }

        // 6. Lógica de Proyecto según el tipo de formulario:
        // - Aplicación de Crédito: pasa a EN PROCESO, con su proyecto en la FASE 1 del pipeline
        //   (si ya tiene un proyecto en ese pipeline, se deja donde está).
        // - Orden de Trabajo: CLIENTE APROBADO (crea o avanza el proyecto en proyectos_dinamicos en la fase de Orden de Trabajo).
        let proyecto = null;
        let proyectoId = null;
        let pipelineId = null;
        let targetFaseId = null;

        if (isWorkOrder) {
            const { data: pipelines } = await supabase.from('admin_pipelines').select('*');
            const pipTarget = (pipelines || []).find(p => 
                p.nombre.trim().toLowerCase().includes(resolvedDept.toLowerCase().replace('renew ', '')) ||
                p.nombre.trim().toLowerCase() === resolvedDept.toLowerCase()
            ) || (pipelines || []).find(p => p.id === 'pip_water') || pipelines?.[0];

            pipelineId = pipTarget?.id || 'pip_water';

            const { data: allFases } = await supabase
                .from('admin_fases')
                .select('*')
                .eq('pipeline_id', pipelineId)
                .order('orden', { ascending: true });

            const fases = allFases || [];
            const firstFase = fases[0];
            const ordenTrabajoFase = fases.find(f => f.nombre.toLowerCase().includes('orden') || f.orden === 2) || firstFase;
            targetFaseId = ordenTrabajoFase?.id || firstFase?.id;

            // Buscar o Crear Proyecto Dinámico
            const { data: existingProjects } = await supabase
                .from('proyectos_dinamicos')
                .select('*')
                .eq('cliente_id', clienteId)
                .eq('pipeline_id', pipelineId);

            proyecto = existingProjects && existingProjects.length > 0 ? existingProjects[0] : null;
            proyectoId = proyecto ? proyecto.id : null;

            if (proyecto) {
                console.log(`[WEBHOOK-SYNC] Proyecto existente encontrado: ${proyectoId}. Avanzando a Orden de Trabajo...`);
                const disc = Array.isArray(proyecto.discusion) ? proyecto.discusion : [];
                disc.push({
                    id: `disc_${Date.now()}`,
                    autor: responsableNombre || 'Sistema',
                    fecha: nowIso,
                    mensaje: `Orden de Trabajo recibida. Proyecto avanzado a ${ordenTrabajoFase?.nombre || 'Orden de Trabajo'}.`
                });

                const proyUpdate = {
                    fase_id: targetFaseId,
                    ultima_actividad: nowIso,
                    ultima_actividad_label: 'Orden de Trabajo Recibida',
                    discusion: disc
                };

                if (responsableId && !proyecto.responsable_id) {
                    proyUpdate.responsable_id = responsableId;
                }

                await supabase.from('proyectos_dinamicos').update(proyUpdate).eq('id', proyectoId);
            } else {
                proyectoId = `proy_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
                console.log(`[WEBHOOK-SYNC] Creando nuevo proyecto dinámico para Orden de Trabajo: ${proyectoId}`);

                const newProy = {
                    id: proyectoId,
                    cliente_id: clienteId,
                    pipeline_id: pipelineId,
                    fase_id: targetFaseId,
                    responsable_id: responsableId,
                    fecha: todayDate,
                    estado: 'Activo',
                    ultima_actividad: nowIso,
                    ultima_actividad_label: 'Orden de Trabajo Recibida',
                    colaboradores: [],
                    discusion: [
                        {
                            id: `disc_${Date.now()}`,
                            autor: responsableNombre || 'Sistema',
                            fecha: nowIso,
                            mensaje: `Proyecto iniciado por Orden de Trabajo desde enlace independiente. Vendedor/Dealer: ${responsableNombre}.`
                        }
                    ]
                };

                const { error: insProyErr } = await supabase.from('proyectos_dinamicos').insert([newProy]);
                if (insProyErr) {
                    console.error('[WEBHOOK-SYNC] Error creando proyecto dinámico:', insProyErr);
                    throw insProyErr;
                }
            }

            // Sincronizar Campos Dinámicos (respuestas_dinamicas) para Orden de Trabajo
            if (pdfUrl && targetFaseId) {
                const { data: campos } = await supabase
                    .from('admin_campos_formulario')
                    .select('*')
                    .eq('fase_id', targetFaseId);

                if (campos && campos.length > 0) {
                    const campoTarget = campos.find(c => (c.tipo || '').toLowerCase().includes('orden')) || campos[0];
                    if (campoTarget) {
                        const respId = `resp_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
                        await supabase.from('respuestas_dinamicas').upsert({
                            id: respId,
                            proyecto_id: proyectoId,
                            campo_id: campoTarget.id,
                            valor: pdfUrl
                        }, { onConflict: 'id' });
                    }
                }
            }
        } else {
            const r = await crearProyectoFase1PorCredito({
                clienteId, dept: resolvedDept, responsableId, responsableNombre, pdfUrl,
                fechaIso: nowIso, origen: 'enlace independiente'
            });
            proyectoId = r.proyectoId; pipelineId = r.pipelineId; targetFaseId = r.faseId;
            console.log(`[WEBHOOK-SYNC] Aplicación de Crédito → En Proceso. Cliente: ${clienteId} | Proyecto: ${proyectoId} (${r.creado ? 'nuevo, fase 1' : 'ya existía'})`);
        }

        console.log(`[WEBHOOK-SYNC] Sincronización exitosa | Cliente: ${clienteId} | Proyecto: ${proyectoId}`);

        if (evidenciaUrl) (async () => enviarFotosCliente({
            tipo: isWorkOrder ? 'orden' : 'credito', nombre: nombreCliente, telefono, coIdFoto: coIdPhotoUrl, evidencia: evidenciaUrl,
            idFoto: idPhotoUrl || await idGuardadoDe(clienteId, telefono),
        }))().catch(e => console.error('[EVIDENCIA] Fotos al cliente:', e.message));

        return res.status(200).json({
            success: true,
            cliente_id: clienteId,
            proyecto_id: proyectoId,
            pipeline_id: pipelineId,
            fase_id: targetFaseId,
            responsable_id: responsableId,
            responsable_nombre: responsableNombre,
            pdf_url: pdfUrl,
            id_photo_url: idPhotoUrl,
            evidencia_url: evidenciaUrl,
            tipo_formulario: isWorkOrder ? 'orden_trabajo' : 'aplicacion_credito',
            mensaje: 'Prospecto y Proyecto sincronizados exitosamente en Renew OS'
        });

    } catch (error) {
        console.error('[WEBHOOK-SYNC ERROR]', error);
        return res.status(500).json({
            success: false,
            error: 'Error al sincronizar formulario externo con Renew OS',
            detalle: error.message
        });
    }
};

app.post('/api/webhook/formulario-externo', handlerFormularioExterno);
app.post('/api/webhook/formulario', handlerFormularioExterno);

// ─── ENDPOINT: Webhook Análisis Gratuito (Sitio Web renewwaterus.com) ───
// Recibe los datos del modal "Agenda tu prueba gratis" de la web oficial y crea o actualiza
// el lead en la sección Leads (call_center_prospectos), no en Clientes.
const handlerAnalisisGratuito = async (req, res) => {
    try {
        console.log('[ANALISIS-GRATUITO] Recibida solicitud desde sitio web / n8n...');
        let payload = req.body || {};
        if (payload.body && typeof payload.body === 'object') payload = payload.body;
        if (payload.datos && typeof payload.datos === 'object') payload = { ...payload, ...payload.datos };
        if (payload.data && typeof payload.data === 'object') payload = { ...payload, ...payload.data };
        if (payload.true && typeof payload.true === 'object') payload = payload.true;

        // Desempaquetar si viene envuelto en un objeto anidado
        if (payload && typeof payload === 'object' && !payload.nombre && !payload.telefono && !payload.phone && !payload.nombreCompleto && !payload.fullName) {
            const keys = Object.keys(payload);
            if (keys.length === 1 && typeof payload[keys[0]] === 'object' && payload[keys[0]] !== null) {
                payload = payload[keys[0]];
            }
        }

        const sanitizeField = (val) => {
            if (val === null || val === undefined) return '';
            let s = String(val).trim();
            while (s.startsWith('=')) {
                s = s.substring(1).trim();
            }
            return s;
        };

        const rawNombre = (
            payload.nombre || 
            payload.fullName || 
            payload.nombreCompleto || 
            payload.nombre_completo || 
            payload.name || 
            payload.full_name || 
            payload.cliente || 
            ''
        );
        const nombreCliente = sanitizeField(rawNombre) || 'Prospecto Web';

        const rawTel = (
            payload.telefono || 
            payload.phone || 
            payload.phoneFmt || 
            payload.tel || 
            payload.celular || 
            payload.numero || 
            ''
        );
        const telefono = sanitizeField(rawTel);

        const email = sanitizeField(payload.email || payload.emailRaw || payload.correo || '');
        const horario = sanitizeField(payload.horario || payload.preferredTime || payload.horario_preferido || payload.horarioPreferido || payload.preferred_time || payload.schedule || '');
        const zip = sanitizeField(payload.codigo_postal || payload.codigoPostal || payload.zip || payload.zip_code || payload.zipCode || payload.postal_code || '');
        const estado = sanitizeField(payload.estado || payload.stateName || payload.state || payload.state_id || 'Florida') || 'Florida';
        const zonaCubierta = payload.zona_cubierta !== undefined ? Boolean(payload.zona_cubierta) : (payload.zonaCubierta !== undefined ? Boolean(payload.zonaCubierta) : true);

        const cleanDigits = (str) => String(str || '').replace(/\D/g, '');
        const cleanTel = cleanDigits(telefono);
        const tel10 = cleanTel.length >= 10 ? cleanTel.slice(-10) : cleanTel;

        const now = new Date();
                const nowIso = now.toISOString();
        const direccionCompleta = [zip, estado].filter(Boolean).map(sanitizeField).join(', ');

        const notaLead = `🎯 Lead de Sitio Web (Análisis Gratuito - renewwaterus.com)\n` +
            `• Horario preferido: ${horario || 'No especificado'}\n` +
            `• Zona / Zip: ${zip || ''} ${estado || ''}\n` +
            `• Cobertura de zona: ${zonaCubierta ? 'Cubierta' : 'Por verificar'}\n` +
            `• Registrado: ${now.toLocaleString('es-ES', { timeZone: 'America/New_York' })}`;

        // El lead entra a la sección Leads (call_center_prospectos), NO a Clientes.
        // Si ya hay un lead activo con el mismo teléfono, se actualiza en vez de duplicarlo.
        const ORIGEN_WEB = 'Web Renew Water - Análisis Gratuito';
        let existente = null;
        if (tel10 && tel10.length >= 7) {
            const { data: activos, error: actErr } = await supabase
                .from('call_center_prospectos')
                .select('id, telefono, notas_pre')
                .in('estado', CC_ESTADOS_ACTIVOS);
            if (actErr) throw actErr;
            existente = (activos || []).find(e => cleanDigits(e.telefono).slice(-10) === tel10) || null;
        }

        let leadId;
        if (existente) {
            leadId = existente.id;
            const notasPrevias = (existente.notas_pre || '').trim();
            const updateData = {
                notas_pre: notasPrevias ? `${notasPrevias}\n\n---\n${notaLead}` : notaLead,
                pipeline: 'Renew Water',
                fuente: 'sitio_web',
                origen: ORIGEN_WEB,
                prioridad: 1
            };
            if (nombreCliente && nombreCliente !== 'Prospecto Web') updateData.nombre = nombreCliente;
            if (email) updateData.email = email;
            if (zip) updateData.zip_code = zip;
            const { error: updErr } = await supabase.from('call_center_prospectos').update(updateData).eq('id', leadId);
            if (updErr) throw updErr;
            console.log(`[ANALISIS-GRATUITO] Lead existente actualizado en Leads: ${leadId} (${nombreCliente})`);
        } else {
            leadId = `lead_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
            const ccLead = {
                id: leadId,
                nombre: nombreCliente,
                telefono: telefono,
                direccion: direccionCompleta,
                email: email,
                zip_code: zip,
                estado_geo: estado,
                pipeline: 'Renew Water',
                fuente: 'sitio_web',
                origen: ORIGEN_WEB,
                estado: 'pendiente',
                prioridad: 1, // Alta prioridad por ser lead directo de la web
                intentos_reasignacion: 0,
                operador_id: null,
                operador_nombre: null,
                fecha_creacion: nowIso,
                fecha_asignacion: null,
                fecha_expiracion: null,
                notas_pre: notaLead
            };
            const { error: insErr } = await supabase.from('call_center_prospectos').insert([ccLead]);
            if (insErr) throw insErr;
            console.log(`[ANALISIS-GRATUITO] Nuevo lead creado en Leads: ${leadId} (${nombreCliente})`);
        }

        return res.status(200).json({
            success: true,
            mensaje: existente ? 'Lead actualizado en Leads de Renew OS' : 'Lead creado en Leads de Renew OS',
            lead_id: leadId,
            lead: {
                id: leadId,
                nombre: nombreCliente,
                telefono: telefono,
                pipeline: 'Renew Water',
                horario_preferido: horario,
                zona: `${zip} ${estado}`.trim()
            }
        });

    } catch (error) {
        console.error('[ANALISIS-GRATUITO ERROR]', error);
        return res.status(500).json({
            success: false,
            error: 'Error al procesar formulario de análisis gratuito en Renew OS',
            detalle: error.message
        });
    }
};

app.post('/api/webhook/analisis-gratuito', handlerAnalisisGratuito);
app.post('/api/webhook/formulario-web', handlerAnalisisGratuito);
app.post('/api/webhook/lead-web', handlerAnalisisGratuito);



// ── CALL CENTER PROSPECTOS API ──────────────────────────────
// Lista compartida: todos los usuarios con acceso ven TODOS los leads activos
// (sin cola ni asignación por agente). Un lead sale de la lista solo cuando
// cambia de estado: 'aceptado' (convertido a cliente) o 'rechazado'.
const CC_ESTADOS_ACTIVOS = ['pendiente', 'confirmacion_pendiente', 'en_espera'];

// Migración única al arrancar: los leads que quedaron en la antigua cola o
// esperando confirmación pasan a 'pendiente' sin expiración.
(async () => {
    try {
        const { error } = await supabase.from('call_center_prospectos').update({
            estado: 'pendiente',
            fecha_expiracion: null,
        }).in('estado', ['confirmacion_pendiente', 'en_espera']);
        if (error) throw error;
    } catch (err) {
        console.error('[CC-MIGRACION] Error normalizando leads:', err.message);
    }
})();

// ── CHATS DEL AGENTE (WhatsApp vía Evolution API, solo lectura) ──────────────
// Requiere en el .env del servidor: EVOLUTION_API_KEY (la misma del nodo Config de n8n).
// Opcionales: EVOLUTION_API_URL, EVOLUTION_INSTANCE (la del agente) y EVOLUTION_INSTANCIAS
// (los números que se pueden ver en el panel, separados por coma; el del agente va incluido).
const EVO_URL = process.env.EVOLUTION_API_URL || 'https://evolutionapi.renewgroup.site';
const EVO_INST = process.env.EVOLUTION_INSTANCE || 'RenewIA'; // la instancia del agente de IA (la misma del nodo Config de n8n)
const EVO_INSTANCIAS = [...new Set([EVO_INST, ...String(process.env.EVOLUTION_INSTANCIAS || 'RenewGroup').split(',').map(x => x.trim()).filter(Boolean)])];

// La instancia pedida por el panel, solo si está permitida; si no, la del agente
const instanciaDe = (req) => {
    const pedida = String(req.query?.instancia || req.body?.instancia || '');
    return EVO_INSTANCIAS.includes(pedida) ? pedida : EVO_INST;
};

async function evo(ruta, body, instancia = EVO_INST) {
    if (!process.env.EVOLUTION_API_KEY) throw new Error('Falta EVOLUTION_API_KEY en el .env del servidor');
    const r = await fetch(`${EVO_URL}${ruta}/${encodeURIComponent(instancia)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: process.env.EVOLUTION_API_KEY },
        body: JSON.stringify(body || {}),
    });
    if (!r.ok) throw new Error(`Evolution ${ruta} respondió ${r.status}`);
    return r.json();
}

const soloDigitos = (t) => String(t || '').replace(/\D/g, '');
const ultimos10 = (t) => soloDigitos(t).slice(-10);

// Texto legible de un mensaje de WhatsApp (para la lista y las burbujas)
function textoMensaje(m) {
    const msg = (m && m.message) || {};
    if (msg.conversation) return msg.conversation;
    if (msg.extendedTextMessage) return msg.extendedTextMessage.text || '';
    if (msg.imageMessage) return msg.imageMessage.caption || '';
    if (msg.videoMessage) return msg.videoMessage.caption || '';
    if (msg.documentMessage) return msg.documentMessage.caption || '';
    if (msg.documentWithCaptionMessage) return msg.documentWithCaptionMessage.message?.documentMessage?.caption || '';
    if (msg.reactionMessage) return msg.reactionMessage.text || '';
    if (msg.interactiveMessage) return msg.interactiveMessage.body?.text || '';
    if (msg.buttonsResponseMessage) return msg.buttonsResponseMessage.selectedDisplayText || '';
    if (msg.listResponseMessage) return msg.listResponseMessage.title || '';
    return '';
}

function normalizarMensaje(m) {
    const msg = m.message || {};
    const doc = msg.documentMessage || msg.documentWithCaptionMessage?.message?.documentMessage;
    const updates = m.MessageUpdate || [];
    const estados = updates.map(u => u.status);
    const estado = estados.includes('READ') || estados.includes('PLAYED') ? 'leido'
        : estados.includes('DELIVERY_ACK') ? 'entregado' : 'enviado';
    return {
        id: m.key?.id,
        fromMe: !!m.key?.fromMe,
        ts: Number(m.messageTimestamp) || 0,
        tipo: m.messageType,
        texto: textoMensaje(m),
        archivo: doc ? (doc.fileName || doc.title || 'Documento') : null,
        estado,
        origen: m.source || null,
    };
}

// Etiqueta (nombre, rol) de un teléfono según usuarios y clientes del sistema
async function directorioTelefonos() {
    const [{ data: usuarios }, { data: clientes }, { data: leads }] = await Promise.all([
        supabase.from('usuarios').select('id, nombre, apellido, telefono, rol'),
        supabase.from('clientes_maestro').select('id, nombre, telefono, macro_estado'),
        supabase.from('call_center_prospectos').select('id, nombre, telefono, estado, operador_nombre').in('estado', CC_ESTADOS_ACTIVOS),
    ]);
    const dir = {};
    (leads || []).forEach(l => {
        const k = ultimos10(l.telefono);
        if (k.length === 10) dir[k] = { tipo: 'lead', id: l.id, nombre: l.nombre, detalle: `Lead · ${l.operador_nombre ? 'con ' + l.operador_nombre : 'sin operador'}` };
    });
    (clientes || []).forEach(c => {
        const k = ultimos10(c.telefono);
        if (k.length === 10) dir[k] = { tipo: 'cliente', id: c.id, nombre: c.nombre, detalle: c.macro_estado || 'Cliente' };
    });
    // Los usuarios ganan sobre clientes si comparten número
    (usuarios || []).forEach(u => {
        const k = ultimos10(u.telefono);
        const rol = Array.isArray(u.rol) ? u.rol.join(', ') : String(u.rol || '').replace(/[\[\]"]/g, '').replace(/,/g, ', ');
        if (k.length === 10) dir[k] = { tipo: 'equipo', id: u.id, nombre: `${u.nombre || ''} ${u.apellido || ''}`.trim(), detalle: rol || 'Equipo' };
    });
    return dir;
}

// Pausas vigentes del agente (tabla agente_pausas, ver supabase_chats_agente.sql).
// Devuelve null si la tabla todavía no existe, para que el panel avise en vez de fallar.
async function pausasVigentes() {
    const { data, error } = await supabase.from('agente_pausas').select('telefono, hasta, nombre')
        .or(`hasta.is.null,hasta.gt.${new Date().toISOString()}`);
    if (error) { console.warn('[AGENTE-PAUSAS] no disponible:', error.message); return null; }
    return new Map((data || []).map(p => [p.telefono, p]));
}

// Asignación, etiquetas y archivo de cada conversación (tabla agente_conversaciones) y cuántas notas tiene.
// Devuelve mapas vacíos si las tablas todavía no existen.
async function datosConversaciones() {
    const [{ data: convs, error: e1 }, { data: notas }] = await Promise.all([
        supabase.from('agente_conversaciones').select('clave, asignado_id, asignado_nombre, etiquetas, archivado_en'),
        supabase.from('agente_notas').select('clave'),
    ]);
    if (e1) return { convs: new Map(), notas: new Map(), disponible: false };
    const cuentaNotas = new Map();
    (notas || []).forEach(n => cuentaNotas.set(n.clave, (cuentaNotas.get(n.clave) || 0) + 1));
    return { convs: new Map((convs || []).map(c => [c.clave, c])), notas: cuentaNotas, disponible: true };
}

// Mensajes que no cuentan como "le escribieron y nadie contestó"
const TIPOS_SIN_RESPUESTA = ['reactionMessage', 'protocolMessage', 'stickerMessage'];

// Lista de conversaciones del número del agente, agrupadas por contacto.
// Se guarda 10 s en memoria: la pantalla y los avisos de todos los admins la piden seguido.
const LISTA_CACHE_MS = 10000;
const listaCache = new Map(); // instancia -> { t, datos }
const invalidarListaChats = () => listaCache.clear();

async function listaChats(instancia = EVO_INST) {
    const guardada = listaCache.get(instancia);
    if (guardada && Date.now() - guardada.t < LISTA_CACHE_MS) return guardada.datos;
    // Las pausas son del agente: en otro número no aplican
    const esAgente = instancia === EVO_INST;
    const [chats, dir, pausas, panel] = await Promise.all([evo('/chat/findChats', {}, instancia), directorioTelefonos(), esAgente ? pausasVigentes() : null, datosConversaciones()]);
    const porContacto = {};
    (Array.isArray(chats) ? chats : []).forEach(c => {
        const jid = c.remoteJid || '';
        if (!jid || jid === 'status@broadcast') return;
        const esGrupo = jid.endsWith('@g.us');
        // Teléfono real: del jid clásico, o del remoteJidAlt cuando WhatsApp usa @lid
        const alt = c.lastMessage?.key?.remoteJidAlt || '';
        const tel = esGrupo ? '' : jid.endsWith('@s.whatsapp.net') ? jid.split('@')[0] : alt.endsWith('@s.whatsapp.net') ? alt.split('@')[0] : '';
        const clave = tel || jid;
        const ultimo = c.lastMessage ? normalizarMensaje(c.lastMessage) : null;
        const actual = porContacto[clave] || { clave, jids: [], telefono: tel, esGrupo, nombreWa: null, foto: null, ultimo: null };
        if (!actual.jids.includes(jid)) actual.jids.push(jid);
        if (alt && !actual.jids.includes(alt)) actual.jids.push(alt);
        // pushName de un mensaje propio es el nombre de la cuenta de Renew, no el del contacto
        const pushContacto = c.lastMessage && !c.lastMessage.key?.fromMe ? c.lastMessage.pushName : null;
        actual.nombreWa = actual.nombreWa || c.pushName || pushContacto || null;
        actual.foto = actual.foto || c.profilePicUrl || null;
        if (ultimo && (!actual.ultimo || ultimo.ts > actual.ultimo.ts)) actual.ultimo = ultimo;
        porContacto[clave] = actual;
    });
    const lista = Object.values(porContacto).map(c => {
        const info = c.telefono ? dir[ultimos10(c.telefono)] : null;
        const meta = panel.convs.get(c.clave) || {};
        // Archivada hasta que llegue un mensaje posterior al momento de archivar
        const archivada = !!meta.archivado_en && (!c.ultimo || c.ultimo.ts * 1000 <= Date.parse(meta.archivado_en));
        return {
            ...c,
            nombre: info?.nombre || c.nombreWa || (c.telefono ? `+${c.telefono}` : c.esGrupo ? 'Grupo' : 'Contacto sin número'),
            tipo: c.esGrupo ? 'grupo' : info?.tipo || 'desconocido',
            detalle: info?.detalle || null,
            refId: info?.id || null,
            pendiente: !archivada && !c.esGrupo && !!c.ultimo && !c.ultimo.fromMe && !TIPOS_SIN_RESPUESTA.includes(c.ultimo.tipo),
            archivada,
            asignado: meta.asignado_id ? { id: meta.asignado_id, nombre: meta.asignado_nombre } : null,
            etiquetas: meta.etiquetas || [],
            notas: panel.notas.get(c.clave) || 0,
            pausa: (c.telefono && pausas?.get(ultimos10(c.telefono))) || null,
        };
    }).sort((a, b) => (b.ultimo?.ts || 0) - (a.ultimo?.ts || 0));
    const datos = { chats: lista, instancia, esAgente, pausasDisponibles: esAgente && pausas !== null, gestionDisponible: panel.disponible };
    listaCache.set(instancia, { t: Date.now(), datos });
    return datos;
}

// Interruptor temporal: Chats Agente IA apagado (número personal conectado).
// Para reactivar: definir AGENTE_CHATS_ACTIVO=1 en el entorno del servidor.
app.use('/api/agente-chats', (req, res, next) => {
    if (process.env.AGENTE_CHATS_ACTIVO === '1') return next();
    res.status(503).json({ error: 'Sección desactivada temporalmente' });
});

// GET: números (instancias) que se pueden ver, con su estado y cuántos chats esperan respuesta
let instanciasCache = null; // { t, datos }
app.get('/api/agente-chats/instancias', requiereSesion({ soloAdmin: true }), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
        if (!instanciasCache || Date.now() - instanciasCache.t > 60000) {
            const r = await fetch(`${EVO_URL}/instance/fetchInstances`, { headers: { apikey: process.env.EVOLUTION_API_KEY || '' } });
            const todas = r.ok ? await r.json() : [];
            instanciasCache = { t: Date.now(), datos: Array.isArray(todas) ? todas : [] };
        }
        const instancias = await Promise.all(EVO_INSTANCIAS.map(async (id) => {
            const info = instanciasCache.datos.find(i => i.name === id) || {};
            const conectada = info.connectionStatus === 'open';
            let pendientes = null;
            if (conectada) { try { pendientes = (await listaChats(id)).chats.filter(c => c.pendiente).length; } catch (e) { /* se muestra sin contador */ } }
            return { id, nombre: info.profileName || id, numero: (info.ownerJid || '').split('@')[0] || null, conectada, esAgente: id === EVO_INST, pendientes };
        }));
        res.json({ instancias });
    } catch (e) {
        console.error('[API/AGENTE-CHATS/INSTANCIAS] error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

app.get('/api/agente-chats', requiereSesion({ soloAdmin: true }), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
        res.json(await listaChats(instanciaDe(req)));
    } catch (e) {
        console.error('[API/AGENTE-CHATS] error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// GET: resumen liviano para el contador del menú y las notificaciones
app.get('/api/agente-chats/resumen', requiereSesion({ soloAdmin: true }), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
        // Todos los números juntos; si uno falla (desconectado), se cuentan los demás
        const listas = await Promise.all(EVO_INSTANCIAS.map(id => listaChats(id).then(d => ({ id, chats: d.chats })).catch(() => ({ id, chats: [] }))));
        const pendientes = listas.flatMap(l => l.chats.filter(c => c.pendiente).map(c => ({ ...c, instancia: l.id })))
            .sort((a, b) => b.ultimo.ts - a.ultimo.ts);
        res.json({
            pendientes: pendientes.length,
            // Últimos mensajes entrantes, para avisar de los nuevos
            recientes: pendientes.slice(0, 10).map(c => ({ clave: c.clave, instancia: c.instancia, nombre: c.nombre, tipo: c.tipo, ts: c.ultimo.ts, texto: (c.ultimo.texto || c.ultimo.archivo || '').slice(0, 120) })),
        });
    } catch (e) {
        console.error('[API/AGENTE-CHATS/RESUMEN] error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// GET: mensajes de un contacto (?jids=a,b&page=1). Une los jids @lid y @s.whatsapp.net del mismo número.
app.get('/api/agente-chats/mensajes', requiereSesion({ soloAdmin: true }), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
        const jids = String(req.query.jids || '').split(',').filter(j => /@(s\.whatsapp\.net|lid|g\.us)$/.test(j)).slice(0, 4);
        if (!jids.length) return res.status(400).json({ error: 'Falta jids' });
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const POR_PAGINA = 100;
        const resultados = await Promise.all(jids.map(remoteJid =>
            evo('/chat/findMessages', { where: { key: { remoteJid } }, page, offset: POR_PAGINA }, instanciaDe(req))
        ));
        const vistos = new Set();
        const mensajes = [];
        let hayMas = false;
        resultados.forEach(r => {
            const m = r?.messages || {};
            if ((m.pages || 0) > page) hayMas = true;
            (m.records || (Array.isArray(r) ? r : [])).forEach(x => {
                if (!x.key?.id || vistos.has(x.key.id)) return;
                if (['protocolMessage', 'reactionMessage', 'senderKeyDistributionMessage'].includes(x.messageType)) return;
                vistos.add(x.key.id);
                mensajes.push(normalizarMensaje(x));
            });
        });
        mensajes.sort((a, b) => a.ts - b.ts);
        // Quién del equipo envió a mano cada mensaje desde el panel (si la tabla existe)
        const propios = mensajes.filter(m => m.fromMe).map(m => m.id);
        if (propios.length) {
            const { data: autores } = await supabase.from('agente_mensajes_panel').select('mensaje_id, nombre').in('mensaje_id', propios);
            const porId = new Map((autores || []).map(a => [a.mensaje_id, a.nombre]));
            mensajes.forEach(m => { if (porId.has(m.id)) m.enviadoPor = porId.get(m.id); });
        }
        res.json({ mensajes, hayMas });
    } catch (e) {
        console.error('[API/AGENTE-CHATS/MENSAJES] error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// Freno anti-baneo para envíos manuales: WhatsApp castiga ráfagas y mensajes en cadena.
const ENVIO_MAX_POR_VENTANA = 20;          // mensajes manuales en total…
const ENVIO_VENTANA_MS = 10 * 60 * 1000;   // …cada 10 minutos
const ENVIO_PAUSA_MISMO_CHAT_MS = 3000;    // entre dos mensajes al mismo contacto
const enviosRecientes = [];
const ultimoEnvioPorChat = new Map();

// Devuelve el motivo para no enviar ahora, o null y registra el envío
function frenoEnvio(jid) {
    const ahora = Date.now();
    while (enviosRecientes.length && ahora - enviosRecientes[0] > ENVIO_VENTANA_MS) enviosRecientes.shift();
    if (enviosRecientes.length >= ENVIO_MAX_POR_VENTANA) return 'Has enviado muchos mensajes seguidos. Espera unos minutos para cuidar el número de un bloqueo de WhatsApp.';
    if (ahora - (ultimoEnvioPorChat.get(jid) || 0) < ENVIO_PAUSA_MISMO_CHAT_MS) return 'Espera unos segundos antes de mandar otro mensaje a este contacto.';
    enviosRecientes.push(ahora);
    ultimoEnvioPorChat.set(jid, ahora);
    return null;
}

// Para números normales Evolution espera solo los dígitos; @lid y grupos van con el jid completo
const numeroEvolution = (jid) => (jid.endsWith('@s.whatsapp.net') ? jid.split('@')[0] : jid);
const jidValido = (jid) => /@(s\.whatsapp\.net|lid|g\.us)$/.test(String(jid || ''));

// Deja constancia de un envío manual: autor del mensaje (para la conversación) y auditoría
async function registrarEnvioPanel(r, number, usr, detalle) {
    const nombre = `${usr.nombre || ''} ${usr.apellido || ''}`.trim();
    if (r?.key?.id) {
        const { error } = await supabase.from('agente_mensajes_panel').insert({ mensaje_id: r.key.id, telefono: ultimos10(number) || number, usuario_id: String(usr.id), nombre });
        if (error) console.warn('[AGENTE-CHATS] no se guardó el autor:', error.message || error.code);
    }
    await supabase.from('agente_auditoria').insert({
        telefono: number, usuario_id: String(usr.id), nivel: 'admin', accion: 'mensaje_manual_panel', permitido: true,
        detalle: `${nombre}: ${detalle}`.slice(0, 300),
    });
    invalidarListaChats();
    return nombre;
}

// POST: enviar un mensaje de texto desde el panel ({ jid, texto }). Solo Admin/CEO (según el pase de sesión).
app.post('/api/agente-chats/enviar', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const { jid } = req.body || {};
        const texto = String(req.body?.texto || '').trim();
        if (!jidValido(jid)) return res.status(400).json({ error: 'Conversación inválida' });
        if (!texto) return res.status(400).json({ error: 'Mensaje vacío' });
        if (texto.length > 4000) return res.status(400).json({ error: 'Mensaje demasiado largo' });

        const freno = frenoEnvio(jid);
        if (freno) return res.status(429).json({ error: freno });

        // delay: WhatsApp muestra "escribiendo…" antes del mensaje, como lo haría una persona
        const number = numeroEvolution(jid);
        const r = await evo('/message/sendText', { number, text: texto, delay: Math.min(1000 + texto.length * 20, 4000) }, instanciaDe(req));
        const enviadoPor = await registrarEnvioPanel(r, number, req.usuario, texto);
        res.json({ ok: true, mensaje: r?.key ? { ...normalizarMensaje({ ...r, MessageUpdate: [] }), enviadoPor } : null });
    } catch (e) {
        console.error('[API/AGENTE-CHATS/ENVIAR] error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// POST: enviar una foto o un PDF ({ jid, base64, mimetype, nombre, caption }). Máximo 10 MB.
const ARCHIVO_MAX_BYTES = 10 * 1024 * 1024;
const MIME_PERMITIDOS = { 'image/jpeg': 'image', 'image/png': 'image', 'image/webp': 'image', 'application/pdf': 'document' };
app.post('/api/agente-chats/enviar-archivo', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const { jid, mimetype } = req.body || {};
        const base64 = String(req.body?.base64 || '').replace(/^data:[^;]+;base64,/, '');
        const caption = String(req.body?.caption || '').trim().slice(0, 1000);
        const nombreArchivo = String(req.body?.nombre || 'archivo').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
        if (!jidValido(jid)) return res.status(400).json({ error: 'Conversación inválida' });
        const mediatype = MIME_PERMITIDOS[mimetype];
        if (!mediatype) return res.status(400).json({ error: 'Solo se pueden enviar fotos (JPG, PNG, WEBP) o PDF' });
        if (!base64 || Math.floor(base64.length * 3 / 4) > ARCHIVO_MAX_BYTES) return res.status(400).json({ error: 'El archivo está vacío o pasa de 10 MB' });

        const freno = frenoEnvio(jid);
        if (freno) return res.status(429).json({ error: freno });

        const number = numeroEvolution(jid);
        const r = await evo('/message/sendMedia', { number, mediatype, mimetype, media: base64, fileName: nombreArchivo, caption, delay: 1500 }, instanciaDe(req));
        const enviadoPor = await registrarEnvioPanel(r, number, req.usuario, `[${mediatype === 'image' ? 'foto' : 'PDF'} ${nombreArchivo}] ${caption}`);
        const mensaje = r?.key ? {
            ...normalizarMensaje({ ...r, MessageUpdate: [] }),
            tipo: mediatype === 'image' ? 'imageMessage' : 'documentMessage',
            archivo: mediatype === 'document' ? nombreArchivo : null,
            texto: caption, enviadoPor,
        } : null;
        res.json({ ok: true, mensaje });
    } catch (e) {
        console.error('[API/AGENTE-CHATS/ENVIAR-ARCHIVO] error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// Respuestas rápidas (tabla agente_respuestas_rapidas, ver supabase_chats_agente.sql)
app.get('/api/agente-chats/respuestas', requiereSesion({ soloAdmin: true }), async (req, res) => {
    const { data, error } = await supabase.from('agente_respuestas_rapidas').select('id, titulo, texto').order('titulo');
    if (error) return res.status(500).json({ error: 'Falta crear las tablas del chat: ejecuta supabase_chats_agente.sql en Supabase' });
    res.json({ respuestas: data || [] });
});

app.post('/api/agente-chats/respuestas', requiereSesion({ soloAdmin: true }), async (req, res) => {
    const titulo = String(req.body?.titulo || '').trim().slice(0, 60);
    const texto = String(req.body?.texto || '').trim().slice(0, 2000);
    if (!titulo || !texto) return res.status(400).json({ error: 'Escribe un título y el texto' });
    const { data, error } = await supabase.from('agente_respuestas_rapidas').insert({ titulo, texto, creado_por: String(req.usuario.id) }).select('id, titulo, texto').single();
    if (error) return res.status(500).json({ error: error.message || 'No se pudo guardar' });
    res.json({ respuesta: data });
});

app.delete('/api/agente-chats/respuestas/:id', requiereSesion({ soloAdmin: true }), async (req, res) => {
    const { error } = await supabase.from('agente_respuestas_rapidas').delete().eq('id', req.params.id);
    if (error) return res.status(500).json({ error: error.message || 'No se pudo borrar' });
    res.json({ ok: true });
});

// Clave de conversación válida: número en dígitos o jid de WhatsApp
const claveValida = (c) => /^\d{7,16}$/.test(String(c || '')) || jidValido(c);
const nombreDe = (u) => `${u?.nombre || ''} ${u?.apellido || ''}`.trim();
const FALTAN_TABLAS = 'Falta crear las tablas del chat: ejecuta supabase_chats_agente.sql en Supabase';

// PATCH: asignar, etiquetar o archivar una conversación ({ clave, asignado_id?, etiquetas?, archivar? })
app.patch('/api/agente-chats/conversacion', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const { clave } = req.body || {};
        if (!claveValida(clave)) return res.status(400).json({ error: 'Conversación inválida' });
        const cambios = { clave, actualizado: new Date().toISOString(), actualizado_por: String(req.usuario.id) };
        if ('asignado_id' in req.body) {
            if (req.body.asignado_id) {
                const { data: u } = await supabase.from('usuarios').select('id, nombre, apellido, is_suspended').eq('id', req.body.asignado_id).maybeSingle();
                if (!u || u.is_suspended) return res.status(400).json({ error: 'Ese usuario no existe o está suspendido' });
                cambios.asignado_id = String(u.id);
                cambios.asignado_nombre = nombreDe(u);
            } else {
                cambios.asignado_id = null;
                cambios.asignado_nombre = null;
            }
        }
        if (Array.isArray(req.body.etiquetas)) {
            cambios.etiquetas = [...new Set(req.body.etiquetas.map(e => String(e).trim().slice(0, 30)).filter(Boolean))].slice(0, 10);
        }
        if ('archivar' in req.body) cambios.archivado_en = req.body.archivar ? new Date().toISOString() : null;

        const { data, error } = await supabase.from('agente_conversaciones').upsert(cambios, { onConflict: 'clave' })
            .select('clave, asignado_id, asignado_nombre, etiquetas, archivado_en').single();
        if (error) throw new Error((await datosConversaciones()).disponible ? (error.message || 'No se pudo guardar') : FALTAN_TABLAS);
        if ('asignado_id' in req.body) {
            await supabase.from('agente_auditoria').insert({ telefono: clave, usuario_id: String(req.usuario.id), nivel: 'admin', accion: 'chat_asignado_panel', permitido: true, detalle: `${nombreDe(req.usuario)} → ${cambios.asignado_nombre || 'sin asignar'}` });
        }
        invalidarListaChats();
        res.json({ ok: true, conversacion: data });
    } catch (e) {
        console.error('[API/AGENTE-CHATS/CONVERSACION] error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// Notas internas de una conversación
app.get('/api/agente-chats/notas', requiereSesion({ soloAdmin: true }), async (req, res) => {
    const clave = String(req.query.clave || '');
    if (!claveValida(clave)) return res.status(400).json({ error: 'Conversación inválida' });
    const { data, error } = await supabase.from('agente_notas').select('id, texto, nombre, usuario_id, creado').eq('clave', clave).order('creado', { ascending: false });
    if (error) return res.status(500).json({ error: FALTAN_TABLAS });
    res.json({ notas: data || [] });
});

app.post('/api/agente-chats/notas', requiereSesion({ soloAdmin: true }), async (req, res) => {
    const clave = String(req.body?.clave || '');
    const texto = String(req.body?.texto || '').trim().slice(0, 2000);
    if (!claveValida(clave)) return res.status(400).json({ error: 'Conversación inválida' });
    if (!texto) return res.status(400).json({ error: 'La nota está vacía' });
    const { data, error } = await supabase.from('agente_notas')
        .insert({ clave, texto, usuario_id: String(req.usuario.id), nombre: nombreDe(req.usuario) })
        .select('id, texto, nombre, usuario_id, creado').single();
    if (error) return res.status(500).json({ error: FALTAN_TABLAS });
    invalidarListaChats();
    res.json({ nota: data });
});

app.delete('/api/agente-chats/notas/:id', requiereSesion({ soloAdmin: true }), async (req, res) => {
    const { error } = await supabase.from('agente_notas').delete().eq('id', req.params.id);
    if (error) return res.status(500).json({ error: error.message || 'No se pudo borrar' });
    invalidarListaChats();
    res.json({ ok: true });
});

// POST: crear un lead en el Call Center a partir de un número que escribió y no está en el sistema
// ({ telefono, nombre, nota }). Si ya hay un lead activo con ese número, solo le agrega la nota.
app.post('/api/agente-chats/crear-lead', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const telefono = soloDigitos(req.body?.telefono);
        const tel10 = telefono.slice(-10);
        const nombre = String(req.body?.nombre || '').trim().slice(0, 120) || 'Prospecto WhatsApp';
        const nota = String(req.body?.nota || '').trim().slice(0, 1000);
        if (tel10.length !== 10) return res.status(400).json({ error: 'Este contacto no tiene un número válido' });

        const ahora = new Date();
        const notaLead = `💬 Lead de WhatsApp (escribió al número del agente)\n` +
            `• Registrado desde Chats Agente IA por ${nombreDe(req.usuario)}\n` +
            `• Fecha: ${ahora.toLocaleString('es-ES', { timeZone: 'America/New_York' })}` +
            (nota ? `\n• Nota: ${nota}` : '');
        const ORIGEN_WHATSAPP = 'WhatsApp - Chats Agente IA';

        const { data: activos, error: actErr } = await supabase.from('call_center_prospectos').select('id, telefono, notas_pre').in('estado', CC_ESTADOS_ACTIVOS);
        if (actErr) throw actErr;
        const existente = (activos || []).find(l => soloDigitos(l.telefono).slice(-10) === tel10);
        let leadId;
        if (existente) {
            leadId = existente.id;
            const previas = (existente.notas_pre || '').trim();
            const { error } = await supabase.from('call_center_prospectos').update({ notas_pre: previas ? `${previas}\n\n---\n${notaLead}` : notaLead }).eq('id', leadId);
            if (error) throw error;
        } else {
            leadId = `lead_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const { error } = await supabase.from('call_center_prospectos').insert([{
                id: leadId, nombre, telefono: '+' + telefono, pipeline: 'Renew Water',
                fuente: 'whatsapp', origen: ORIGEN_WHATSAPP, estado: 'pendiente', prioridad: 1,
                intentos_reasignacion: 0, operador_id: null, operador_nombre: null,
                fecha_creacion: ahora.toISOString(), fecha_asignacion: null, fecha_expiracion: null,
                notas_pre: notaLead,
            }]);
            if (error) throw error;
        }
        await supabase.from('agente_auditoria').insert({ telefono: tel10, usuario_id: String(req.usuario.id), nivel: 'admin', accion: 'lead_creado_panel', permitido: true, detalle: `${nombreDe(req.usuario)}: ${leadId} (${nombre})` });
        invalidarListaChats();
        res.json({ ok: true, lead_id: leadId, existia: !!existente });
    } catch (e) {
        console.error('[API/AGENTE-CHATS/CREAR-LEAD] error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// POST: pausar al agente con un contacto ({ telefono, horas }). horas vacío = hasta reanudar.
app.post('/api/agente-chats/pausa', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const tel = ultimos10(req.body?.telefono);
        if (tel.length !== 10) return res.status(400).json({ error: 'Este contacto no tiene un número que el agente atienda' });
        const horas = Number(req.body?.horas) || 0;
        const hasta = horas > 0 ? new Date(Date.now() + Math.min(horas, 24 * 30) * 3600e3).toISOString() : null;
        const nombre = `${req.usuario.nombre || ''} ${req.usuario.apellido || ''}`.trim();
        const { error } = await supabase.from('agente_pausas').upsert({ telefono: tel, hasta, pausado_por: String(req.usuario.id), nombre, creado: new Date().toISOString() }, { onConflict: 'telefono' });
        if (error) {
            // El error de "tabla inexistente" a veces llega sin mensaje: se confirma leyendo la tabla
            const faltaTabla = (await pausasVigentes()) === null;
            throw new Error(faltaTabla ? 'Falta crear la tabla de pausas: ejecuta supabase_chats_agente.sql en Supabase' : (error.message || error.code || 'No se pudo guardar la pausa'));
        }
        await supabase.from('agente_auditoria').insert({ telefono: tel, usuario_id: String(req.usuario.id), nivel: 'admin', accion: 'agente_pausado_panel', permitido: true, detalle: `${nombre}: ${hasta ? 'hasta ' + hasta : 'sin límite'}` });
        invalidarListaChats();
        res.json({ ok: true, pausa: { telefono: tel, hasta, nombre } });
    } catch (e) {
        console.error('[API/AGENTE-CHATS/PAUSA] error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// DELETE: reanudar al agente con un contacto (?telefono=)
app.delete('/api/agente-chats/pausa', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const tel = ultimos10(req.query.telefono);
        if (tel.length !== 10) return res.status(400).json({ error: 'Número inválido' });
        const { error } = await supabase.from('agente_pausas').delete().eq('telefono', tel);
        if (error) throw error;
        const nombre = `${req.usuario.nombre || ''} ${req.usuario.apellido || ''}`.trim();
        await supabase.from('agente_auditoria').insert({ telefono: tel, usuario_id: String(req.usuario.id), nivel: 'admin', accion: 'agente_reanudado_panel', permitido: true, detalle: nombre });
        invalidarListaChats();
        res.json({ ok: true });
    } catch (e) {
        console.error('[API/AGENTE-CHATS/PAUSA] error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// GET: imagen/documento de un mensaje (se descarga de Evolution bajo demanda)
app.get('/api/agente-chats/media/:id', requiereSesion({ soloAdmin: true }), async (req, res) => {
    try {
        const r = await evo('/chat/getBase64FromMediaMessage', { message: { key: { id: req.params.id } } }, instanciaDe(req));
        if (!r?.base64) return res.status(404).send('Sin archivo');
        res.setHeader('Content-Type', r.mimetype || 'application/octet-stream');
        res.setHeader('Cache-Control', 'private, max-age=86400');
        res.send(Buffer.from(r.base64, 'base64'));
    } catch (e) {
        console.error('[API/AGENTE-CHATS/MEDIA] error:', e.message);
        res.status(500).send('No se pudo obtener el archivo');
    }
});

// GET: Usuarios (para asignaciones manuales en Call Center)
app.get('/api/usuarios', requiereSesion(), async (req, res) => {
    try {
        const { data, error } = await supabase.from('usuarios').select('id, nombre, apellido, rol');
        if (error) throw error;
        res.json(data || []);
    } catch (e) {
        console.error('[API/USUARIOS] GET error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// GET: Listar prospectos — filtrado por operador_id o estado
app.get('/api/cc-prospectos', requiereSesion(), async (req, res) => {
    try {
        const { operador_id, estado } = req.query;
        let query = supabase
            .from('call_center_prospectos')
            .select('*')
            .order('prioridad', { ascending: false }) // Alta prioridad primero
            .order('fecha_creacion', { ascending: true });

        if (operador_id) query = query.eq('operador_id', operador_id);
        if (estado)      query = query.eq('estado', estado);

        const { data, error } = await query;
        if (error) throw error;
        res.json((data || []).filter(l => referidos.leadVisible(req.usuario, l)));
    } catch (e) {
        console.error('[CC-PROSPECTOS] GET error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// Un referido de otro vendedor no se puede abrir, cambiar ni borrar por su dirección directa
const soloLeadVisible = async (req, res, next) => {
    try {
        const { data, error } = await supabase.from('call_center_prospectos').select('id, fuente, operador_id').eq('id', req.params.id).maybeSingle();
        if (error) throw error;
        if (data && !referidos.leadVisible(req.usuario, data)) return res.status(404).json({ error: 'No se encontró el lead' });
        next();
    } catch (e) {
        console.error('[CC-PROSPECTOS] acceso:', e.message);
        res.status(500).json({ error: e.message });
    }
};

// GET: Prospecto individual
app.get('/api/cc-prospectos/:id', requiereSesion(), soloLeadVisible, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('call_center_prospectos')
            .select('*')
            .eq('id', req.params.id)
            .single();
        if (error) throw error;
        res.json(data);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// DEBUG ONLY
app.get('/api/zadarma/debug', requiereSesion({ soloAdmin: true }), (req, res) => {
    const fs = require('fs');
    try {
        const log = fs.readFileSync(path.join(__dirname, 'zadarma_debug.jsonl'), 'utf8');
        res.type('text/plain').send(log);
    } catch(e) {
        res.send('No log yet');
    }
});
// POST: Ingresar nuevos prospectos (scraper n8n / manual / referidos / cualquier fuente)
// Body: { nombre, telefono, direccion, email?, pipeline?, fuente? }
//  OR batch: { leads: [ { ... } ] }
app.post('/api/cc-prospectos', requiereSesion(), async (req, res) => {
    try {
        // 1. Normalizar entrada (lead único o batch)
        let leadsIn = [];
        if (Array.isArray(req.body.leads)) {
            leadsIn = req.body.leads;
        } else if (req.body.telefono) {
            leadsIn = [req.body];
        } else {
            return res.status(400).json({ error: 'Se requiere telefono o un array de leads' });
        }

        const resultados = [];
        const summary = { asignados: 0, en_espera: 0, duplicados: 0, distribution: {} };

        for (let idx = 0; idx < leadsIn.length; idx++) {
            const lead = leadsIn[idx];
            const leadId = 'cc_' + Date.now().toString(36) + '_' + idx;

            // ── Detección de duplicados por teléfono ──
            const cleanTel = (lead.telefono || '').replace(/\D/g, '').slice(-10);
            if (cleanTel.length >= 7) {
                const { data: existentes } = await supabase
                    .from('call_center_prospectos')
                    .select('id, telefono, estado')
                    .in('estado', CC_ESTADOS_ACTIVOS);
                
                const isDuplicate = (existentes || []).some(e => 
                    (e.telefono || '').replace(/\D/g, '').slice(-10) === cleanTel
                );
                
                if (isDuplicate) {
                    console.log(`[CC-PROSPECTOS] Lead ${lead.nombre || lead.telefono} omitido — teléfono duplicado (${cleanTel})`);
                    resultados.push({ id: leadId, nombre: lead.nombre, telefono: lead.telefono, estado: 'duplicado', _skipped: true });
                    summary.duplicados++;
                    continue;
                }
            }

            // Operador opcional (solo informativo); el lead es visible para todos
            let operador = null;
            if (lead.operador_id) {
                const { data: usr } = await supabase.from('usuarios').select('id, nombre, apellido').eq('id', lead.operador_id).single();
                if (usr) operador = usr;
            }

            const nuevoLead = {
                id:                    leadId,
                nombre:               lead.nombre     || null,
                telefono:             lead.telefono,
                direccion:            lead.direccion  || null,
                email:                lead.email      || null,
                ciudad:               lead.ciudad     || null,
                estado_geo:           lead.estado_geo || lead.estado || null,
                zip_code:             lead.zip_code   || null,
                pipeline:             lead.pipeline   || lead.ecosistema || null,
                fuente:               lead.fuente     || 'scraper',
                origen:               lead.origen     || null,
                estado:               'pendiente',
                prioridad:            0,
                intentos_reasignacion: 0,
                operador_id:          operador ? operador.id : null,
                operador_nombre:      operador ? `${operador.nombre || ''} ${operador.apellido || ''}`.trim() : null,
                fecha_creacion:       new Date().toISOString(),
                fecha_asignacion:     operador ? new Date().toISOString() : null,
                fecha_expiracion:     null
            };
            summary.asignados++;

            resultados.push(nuevoLead);
        }

        // Batch insert (excluding duplicates)
        const leadsToInsert = resultados.filter(r => !r._skipped);
        let data = [];
        if (leadsToInsert.length > 0) {
            const { data: inserted, error } = await supabase
                .from('call_center_prospectos')
                .insert(leadsToInsert)
                .select();
            if (error) throw error;
            data = inserted || [];
        }

        console.log(`[CC-PROSPECTOS] ${leadsIn.length} leads procesados — Nuevos: ${summary.asignados}, Duplicados: ${summary.duplicados}`);
        res.json({ success: true, total: leadsIn.length, ...summary, data });

    } catch (e) {
        console.error('[CC-PROSPECTOS] POST error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// PATCH: Agente responde (acepta o rechaza) un prospecto asignado
// Body: { accion: 'aceptar' | 'rechazar', ...otros_campos }
app.patch('/api/cc-prospectos/:id', requiereSesion(), soloLeadVisible, async (req, res) => {
    try {
        const { id } = req.params;
        const { accion, ...extraFields } = req.body;
        const now = new Date().toISOString();

        if (accion === 'aceptar') {
            // El lead sigue en la lista hasta que se convierte (estado 'aceptado')
            const { error } = await supabase.from('call_center_prospectos')
                .update({ ...extraFields, estado: 'pendiente', fecha_gestion: now }).eq('id', id);
            if (error) throw error;
            return res.json({ success: true, accion: 'aceptado' });
        }

        if (accion === 'rechazar') {
            // Rechazo definitivo → sale de la lista para todos
            const { error } = await supabase.from('call_center_prospectos')
                .update({ ...extraFields, estado: 'rechazado', fecha_expiracion: null, fecha_gestion: now }).eq('id', id);
            if (error) throw error;
            return res.json({ success: true, accion: 'rechazado' });
        }

        if (accion === 'timeout') {
            // Ya no hay temporizador por agente: se ignora (compatibilidad)
            return res.json({ success: true, accion: 'sin_cambios' });
        }

        // Actualización genérica de otros campos (ecosistema, notas, etc.)
        const { error } = await supabase.from('call_center_prospectos')
            .update({ ...req.body, fecha_gestion: now })
            .eq('id', id);
        if (error) throw error;
        res.json({ success: true });

    } catch (e) {
        console.error('[CC-PROSPECTOS] PATCH error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// POST: Procesar cola — ya no existe cola por agente; se mantiene por compatibilidad (n8n / admin)
app.post('/api/cc-prospectos/procesar-cola', requiereSesion(), (req, res) => {
    res.json({ success: true, procesados: 0, en_cola: 0, mensaje: 'Lista compartida: no hay cola por agente' });
});

// DELETE: Eliminar un prospecto de la tabla
app.delete('/api/cc-prospectos/:id', requiereSesion(), soloLeadVisible, async (req, res) => {
    try {
        const { id } = req.params;
        const { error } = await supabase.from('call_center_prospectos').delete().eq('id', id);
        if (error) throw error;
        res.json({ success: true });
    } catch (e) {
        console.error('[CC-PROSPECTOS] DELETE error:', e.message);
        res.status(500).json({ error: e.message });
    }
});

// DELETE: Eliminar un registro específico

app.post('/api/delete', requiereSesion(), async (req, res) => {
    try {
        const { table, id, column } = req.body;
        if (!table || !id) return res.status(400).json({ error: 'Faltan parámetros' });
        const prohibido = tablaProhibida(table, req.usuario);
        if (prohibido) return res.status(403).json({ error: prohibido });

        const col = column || 'id';
        console.log(`[SUPABASE] Intentando borrar de ${table} donde ${col} = ${id}`);
        
        const { error, count } = await supabase
            .from(table)
            .delete({ count: 'exact' })
            .eq(col, id);

        if (error) {
            console.error('[SUPABASE ERROR] delete:', error.message);
            return res.status(500).json({ error: textoErrorSupabase(error), details: error });
        }

        console.log(`[SUPABASE] Borrado exitoso en ${table}. Filas eliminadas: ${count}`);
        res.json({ success: true, count });
    } catch (error) {
        console.error('[CRITICAL ERROR] api/delete:', error);
        res.status(500).json({ error: 'Fallo crítico al eliminar de Supabase' });
    }
});

// Borrar una fase completa en orden: respuestas de sus campos → campos → fase.
// Se hace aquí (con los datos reales de Supabase) para no depender de lo que la app tenga en memoria,
// y si algo lo impide se devuelve el motivo exacto.
const textoErrorSupabase = (e) => e ? (e.message || e.details || e.hint || e.code || JSON.stringify(e)) : '';
app.post('/api/delete-fase', requiereSesion({ soloAdmin: true }), async (req, res) => {
    const faseId = req.body && req.body.id;
    if (!faseId) return res.status(400).json({ error: 'Falta la fase a borrar' });
    try {
        // Proyectos parados en esta fase: no se pueden quedar sin fase
        const { data: proys, error: eP } = await supabase.from('proyectos_dinamicos').select('id').eq('fase_id', faseId);
        if (eP) return res.status(500).json({ error: 'No se pudo revisar los proyectos de la fase: ' + textoErrorSupabase(eP) });
        if (proys && proys.length) {
            return res.status(409).json({ error: `No se puede borrar: hay ${proys.length} proyecto(s) en esta fase. Muévelos a otra fase primero.` });
        }

        const { data: campos, error: eC } = await supabase.from('admin_campos_formulario').select('id').eq('fase_id', faseId);
        if (eC) return res.status(500).json({ error: 'No se pudo leer los campos de la fase: ' + textoErrorSupabase(eC) });
        const campoIds = (campos || []).map(c => c.id);

        if (campoIds.length) {
            const { error: eR } = await supabase.from('respuestas_dinamicas').delete().in('campo_id', campoIds);
            if (eR) return res.status(500).json({ error: 'No se pudieron borrar las respuestas de la fase: ' + textoErrorSupabase(eR) });
            const { error: eD } = await supabase.from('admin_campos_formulario').delete().in('id', campoIds);
            if (eD) return res.status(500).json({ error: 'No se pudieron borrar los campos de la fase: ' + textoErrorSupabase(eD) });
        }

        const { error: eF } = await supabase.from('admin_fases').delete().eq('id', faseId);
        if (eF) return res.status(500).json({ error: 'No se pudo borrar la fase: ' + textoErrorSupabase(eF) });

        console.log(`[SUPABASE] Fase ${faseId} borrada (${campoIds.length} campos) por ${req.usuario.nombre || req.usuario.id}`);
        res.json({ success: true, campoIds });
    } catch (error) {
        console.error('[CRITICAL ERROR] api/delete-fase:', error);
        res.status(500).json({ error: 'Fallo al borrar la fase: ' + (error.message || error) });
    }
});

app.post('/api/delete-bulk', requiereSesion(), async (req, res) => {
    try {
        const { table, ids, column } = req.body;
        if (!table || !ids || !Array.isArray(ids)) {
            return res.status(400).json({ error: 'Faltan parámetros o ids no es un array' });
        }
        const prohibido = tablaProhibida(table, req.usuario);
        if (prohibido) return res.status(403).json({ error: prohibido });

        const col = column || 'id';
        console.log(`[SUPABASE] Bulk delete en ${table} donde ${col} IN (${ids.join(', ')})`);
        
        const { error, count } = await supabase
            .from(table)
            .delete({ count: 'exact' })
            .in(col, ids);

        if (error) {
            console.error('[SUPABASE ERROR] bulk delete:', error.message);
            return res.status(500).json({ error: textoErrorSupabase(error), details: error });
        }

        console.log(`[SUPABASE] Bulk delete exitoso en ${table}. Filas eliminadas: ${count}`);
        res.json({ success: true, count });
    } catch (error) {
        console.error('[CRITICAL ERROR] api/delete-bulk:', error);
        res.status(500).json({ error: 'Fallo crítico en borrado masivo' });
    }
});

// ── 2. STORAGE MANAGEMENT (PRESERVED) ──

const upload = multer({ 
    storage: multer.memoryStorage(),
    limits: { fileSize: 500 * 1024 * 1024 } // 500MB
});

// Helper function to upload — saves locally and returns public URL accessible from anywhere
const subirArchivo = async (file, folder) => {
    if (!file || !file.buffer) {
        throw new Error('Archivo inválido o sin buffer');
    }
    const ext = path.extname(file.originalname);
    
    // Normalize folder name and file name
    let targetFolder = folder.replace(/^\//, '').replace(/\/$/, '');
    const fileName = `${targetFolder}/${Date.now()}-${Math.round(Math.random() * 1E9)}${ext}`;

    if (targetFolder === 'creditos') { // aplicaciones de crédito: al almacén privado
        const { error, publicUrl } = await creditos.subir(fileName, file.buffer, file.mimetype);
        if (error) throw error;
        return publicUrl;
    }

    console.log(`[STORAGE] Uploading to Supabase: archivos_renew/${fileName}`);

    try {
        const { data, error } = await supabase.storage
            .from('archivos_renew')
            .upload(fileName, file.buffer, {
                contentType: file.mimetype,
                upsert: true
            });

        if (error) {
            console.error('[STORAGE SUPABASE ERROR]', error);
            throw error;
        }

        const { data: { publicUrl } } = supabase.storage
            .from('archivos_renew')
            .getPublicUrl(fileName);

        console.log('[STORAGE] <i class="fa-solid fa-check text-green-500"></i> Upload successful:', publicUrl);
        return publicUrl;
    } catch (err) {
        console.error(`[STORAGE CRITICAL ERROR]:`, err.message);
        throw err;
    }
};

// Startup check for storage bucket
async function initStorage() {
    try {
        console.log('[STORAGE] Verificando bucket "archivos_renew"...');
        const { data: buckets, error: bErr } = await supabaseStorage.storage.listBuckets();
        if (bErr) throw bErr;

        const exists = buckets.find(b => b.name === 'archivos_renew');
        const bucketOptions = {
            public: true,
            allowedMimeTypes: ['image/*', 'application/pdf', 'video/*'],
            fileSizeLimit: 524288000 // 500MB
        };

        if (!exists) {
            console.log('[STORAGE] El bucket "archivos_renew" no existe. Creándolo...');
            const { error: cErr } = await supabaseStorage.storage.createBucket('archivos_renew', bucketOptions);
            if (cErr) console.error('[STORAGE] <i class="fa-solid fa-xmark text-red-500"></i> Error creando bucket:', cErr.message);
            else console.log('[STORAGE] <i class="fa-solid fa-check text-green-500"></i> Bucket "archivos_renew" creado exitosamente.');
        } else {
            console.log('[STORAGE] El bucket "archivos_renew" ya existe. Asegurando configuración de 500MB...');
            const { error: uErr } = await supabaseStorage.storage.updateBucket('archivos_renew', bucketOptions);
            if (uErr) {
                console.warn('[STORAGE] <i class="fa-solid fa-triangle-exclamation text-orange-500"></i> No se pudo actualizar el límite del bucket desde el código:', uErr.message);
                console.warn('[STORAGE] 💡 POR FAVOR: Ve a tu panel de Supabase -> Storage -> Buckets -> archivos_renew -> Settings y cambia "File size limit" a 500MB manualmente.');
            }
            else console.log('[STORAGE] <i class="fa-solid fa-check text-green-500"></i> Configuración de bucket (500MB) verificada con éxito.');
        }
    } catch (err) {
        console.error('[STORAGE] Error inicializando bucket:', err.message);
    }
}
initStorage();

app.post('/api/upload', requiereSesion(), upload.single('file'), async (req, res) => {
    try {
        console.log('[API-UPLOAD] Request received');
        if (!req.file) {
            console.error('[API-UPLOAD] No file in request');
            return res.status(400).json({ error: 'No file uploaded' });
        }
        
        // Use 'type' or 'folder' from body, or fallback to 'others'
        const folder = req.body.type || req.body.folder || 'others';
        console.log(`[API-UPLOAD] Uploading ${req.file.originalname} to folder: ${folder}`);

        const url = await subirArchivo(req.file, folder);
        console.log('[API-UPLOAD] Success:', url);
        res.json({ success: true, url: fixUrl(url) });
    } catch (e) {
        console.error('[API-UPLOAD] Critical Error:', e);
        res.status(500).json({ 
            success: false, 
            error: e.message || 'Fallo subiendo material',
            details: e.toString()
        });
    }
});

// /api/upload-academia – acepta los campos 'video' y/o 'miniatura'
// También acepta 'file' genérico para compatibilidad con llamadas antiguas
app.post('/api/upload-academia', requiereSesion(), upload.fields([
    { name: 'video',     maxCount: 1 },
    { name: 'miniatura', maxCount: 1 },
    { name: 'file',      maxCount: 1 }
]), async (req, res) => {
    try {
        let videoUrl     = null;
        let miniaturaUrl = null;

        const files = req.files || {};

        // Soporte para campo 'video' o 'file' (compatibilidad)
        const videoFile     = (files['video']     && files['video'][0])     || (files['file'] && files['file'][0])     || null;
        const miniaturaFile = (files['miniatura'] && files['miniatura'][0]) || null;

        if (videoFile)     videoUrl     = await subirArchivo(videoFile,     'academia');
        if (miniaturaFile) miniaturaUrl = await subirArchivo(miniaturaFile, 'academia');

        res.json({ success: true, videoUrl, miniaturaUrl });
    } catch (e) {
        console.error('[ACADEMIA-UPLOAD] Error:', e);
        res.status(500).json({ success: false, error: e.message || 'Fallo subiendo material de academia' });
    }
});

// New endpoint for Signed Upload URLs (Bypasses 413 Request Entity Too Large)
app.post('/api/get-upload-url', requiereSesion(), async (req, res) => {
    try {
        const { fileName, folder } = req.body;
        if (!fileName || !folder) throw new Error('Nombre de archivo y carpeta requeridos');

        const path = `${folder}/${Date.now()}_${fileName.replace(/\s+/g, '_')}`;
        
        // Use createSignedUploadUrl if available in your Supabase version, 
        // or just return the path to use with the public key if policies allow.
        // For security, we'll use the signed URL approach.
        const { data, error } = await supabase.storage
            .from('archivos_renew')
            .createSignedUploadUrl(path);

        if (error) throw error;

        res.json({ 
            success: true, 
            uploadUrl: data.signedUrl,
            publicUrl: `${SUPABASE_URL}/storage/v1/object/public/archivos_renew/${path}`,
            token: data.token
        });
    } catch (e) {
        console.error('[API-SIGNED-URL] Error:', e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// Chunked Upload Endpoints (using binary body to bypass multipart limits)
app.post('/api/upload-chunk', requiereSesion(), express.raw({ type: 'application/octet-stream', limit: '10mb' }), async (req, res) => {
    try {
        const { uploadId, chunkIndex } = req.query;
        if (!uploadId || !req.body) throw new Error('Faltan datos de fragmento');

        const uploadPath = path.join(CHUNK_DIR, uploadId);
        if (!fs.existsSync(uploadPath)) fs.mkdirSync(uploadPath, { recursive: true });

        const chunkPath = path.join(uploadPath, `chunk-${chunkIndex}`);
        fs.writeFileSync(chunkPath, req.body);

        res.json({ success: true });
    } catch (e) {
        console.error('[CHUNK] Error:', e);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/complete-upload', requiereSesion(), async (req, res) => {
    try {
        const { uploadId, fileName, folder, totalChunks, contentType } = req.body;
        if (!uploadId || !fileName || !folder || !totalChunks) {
            return res.status(400).json({ success: false, error: 'Faltan parámetros (uploadId, fileName, folder, totalChunks)' });
        }

        const uploadPath = path.join(CHUNK_DIR, uploadId);
        const finalPath  = path.join(CHUNK_DIR, `${uploadId}-final`);

        // ── Ensamblado de fragmentos ──
        const writeStream = fs.createWriteStream(finalPath);
        for (let i = 0; i < totalChunks; i++) {
            const chunkPath = path.join(uploadPath, `chunk-${i}`);
            if (!fs.existsSync(chunkPath)) throw new Error(`Fragmento ${i} no encontrado en el servidor. Vuelve a intentar la subida.`);
            const data = fs.readFileSync(chunkPath);
            writeStream.write(data);
            fs.unlinkSync(chunkPath); // Liberar espacio inmediatamente
        }
        writeStream.end();

        await new Promise((resolve, reject) => {
            writeStream.on('finish', resolve);
            writeStream.on('error', reject);
        });

        const finalFileName = `${Date.now()}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const storagePath  = `${folder}/${finalFileName}`;

        console.log(`[COMPLETE UPLOAD] Procesando subida. Folder: "${folder}", FileName: "${fileName}"`);

        // ── Guardado Local para Academia (Bypass Supabase 50MB limit) ──
        if (folder === 'academia') {
            const localUploadsDir = path.join(__dirname, 'uploads', folder);
            if (!fs.existsSync(localUploadsDir)) fs.mkdirSync(localUploadsDir, { recursive: true });
            
            const localFilePath = path.join(localUploadsDir, finalFileName);
            fs.copyFileSync(finalPath, localFilePath);
            
            // Limpieza de temporales
            try { fs.unlinkSync(finalPath); } catch (_) {}
            try { if (fs.readdirSync(uploadPath).length === 0) fs.rmdirSync(uploadPath); } catch (_) {}

            const publicUrl = `https://renewgroup.site/uploads/${folder}/${finalFileName}`;
            console.log(`[LOCAL STORAGE] <i class="fa-solid fa-check text-green-500"></i> Upload exitoso a VPS: ${publicUrl}`);
            return res.json({ success: true, url: publicUrl });
        }

        // ── Aplicaciones de crédito: al almacén privado ──
        if (folder === 'creditos') {
            const { error: errCred, publicUrl: urlCred } = await creditos.subir(storagePath, fs.readFileSync(finalPath), contentType || 'application/pdf');
            try { fs.unlinkSync(finalPath); } catch (_) {}
            if (errCred) throw errCred;
            return res.json({ success: true, url: urlCred });
        }

        // ── Guardar localmente (todos los tipos, no solo academia) ──
        const localUploadsDir2 = path.join(__dirname, 'uploads', folder);
        if (!fs.existsSync(localUploadsDir2)) fs.mkdirSync(localUploadsDir2, { recursive: true });
        const localFilePath2 = path.join(localUploadsDir2, finalFileName);
        fs.copyFileSync(finalPath, localFilePath2);

        // ── Limpieza de temporales ──
        try { fs.unlinkSync(finalPath); } catch (_) {}
        try { if (fs.readdirSync(uploadPath).length === 0) fs.rmdirSync(uploadPath); } catch (_) {}

        const publicUrl = `${PUBLIC_BASE_URL}/uploads/${folder}/${finalFileName}`;
        console.log(`[STORAGE] <i class="fa-solid fa-check text-green-500"></i> Upload exitoso (local): ${publicUrl}`);
        res.json({ success: true, url: publicUrl });

    } catch (e) {
        console.error('[COMPLETE] Critical Error:', e);
        res.status(500).json({ 
            success: false, 
            error: e.message || 'Fallo al completar la subida',
            details: e.toString(),
            source: 'complete-upload'
        });
    }
});

// ── Aplicaciones de crédito: solo con código de WhatsApp (reglas en creditos-protegidos.js) ──
// Va antes del proxy de archivos para atender esos enlaces.
const enviarPorReferidos = async (evento, mensajes) => { // flujo n8n/referidos.json
    const r = await fetch(process.env.REFERIDOS_WEBHOOK_URL || 'https://n8n.renewgroup.site/webhook/referidos', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ evento, mensajes }), signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) console.error(`[WHATSAPP] n8n respondió ${r.status} (${evento})`);
    return r.ok;
};
const creditos = iniciarCreditos({ app, supabase: supabaseStorage, cron, authSecret: AUTH_SECRET, publicBaseUrl: PUBLIC_BASE_URL, enviarWhatsApp: enviarPorReferidos });

// ── PROXY para imágenes antiguas guardadas en Supabase con IP interna ──
// Permite que URLs como /api/storage-proxy/announcements/... funcionen públicamente
app.use('/api/storage-proxy', async (req, res) => {
    try {
        let filePath = req.path.replace(/^\//, ''); // Quitamos la barra inicial
        if (!filePath) return res.status(404).json({ error: 'Ruta de archivo no especificada' });
        
        // Si el filePath empieza con archivos_renew/, lo mantenemos. 
        // El internalUrl final debe ser: {IP}/storage/v1/object/public/{filePath}
        const internalUrl = `${SUPABASE_URL}/storage/v1/object/public/${filePath}`;
        console.log(`[PROXY] Fetching file: ${internalUrl}`);
        
        const https = require('https');
        const http = require('http');
        const protocol = internalUrl.startsWith('https') ? https : http;
        
        protocol.get(internalUrl, (proxyRes) => {
            // Forward headers
            const headers = {
                'Content-Type': proxyRes.headers['content-type'] || 'application/octet-stream',
                'Cache-Control': 'public, max-age=31536000',
                'Access-Control-Allow-Origin': '*'
            };
            res.writeHead(proxyRes.statusCode, headers);
            proxyRes.pipe(res);
        }).on('error', (err) => {
            console.error('[PROXY ERROR] Failed to fetch:', internalUrl, err.message);
            if (!res.headersSent) {
                res.status(502).json({ error: 'No se pudo recuperar el archivo del almacenamiento interno.' });
            } else {
                res.end();
            }
        });
    } catch (e) {
        console.error('[PROXY CRITICAL]', e.message);
        if (!res.headersSent) {
            res.status(500).json({ error: e.message });
        } else {
            res.end();
        }
    }
});

// ── ZADARMA API INTEGRATION ─────────────────────────────────────────
const ZADARMA_KEY = 'cd41f69ba094fd7f962e';
const ZADARMA_SECRET = '43e065ae9b6e36670558';

function generateZadarmaSignature(method, params) {
    const sortedKeys = Object.keys(params).sort();
    let queryString = '';
    sortedKeys.forEach((k, i) => {
        queryString += `${k}=${encodeURIComponent(params[k])}`;
        if (i < sortedKeys.length - 1) queryString += '&';
    });

    const crypto = require('crypto');
    const md5 = crypto.createHash('md5').update(queryString).digest('hex');
    const data = method + queryString + md5;
    
    // Zadarma API (PHP backend) expects the HMAC SHA1 to be output as a HEX string, 
    // and THEN that HEX string is base64 encoded.
    const hmacHex = crypto.createHmac('sha1', ZADARMA_SECRET).update(data).digest('hex');
    const signature = Buffer.from(hmacHex).toString('base64');
    
    return { queryString, signature };
}

app.post('/api/zadarma/call', requiereSesion(), async (req, res) => {
    try {
        let { from, to } = req.body;
        if (!from || !to) return res.status(400).json({ error: 'Faltan parámetros (from, to)' });

        // Si el SIP viene con el formato 524497-100, extraer solo la extensión (100)
        let ext = from;
        if (from.includes('-')) {
            ext = from.split('-')[1];
        }

        const params = { from: ext, to, sip: ext };
        const method = '/v1/request/callback/';
        const { queryString, signature } = generateZadarmaSignature(method, params);

        const response = await fetch(`https://api.zadarma.com${method}?${queryString}`, {
            method: 'GET',
            headers: {
                'Authorization': `${ZADARMA_KEY}:${signature}`
            }
        });

        const data = await response.json();
        res.json(data);
    } catch (e) {
        console.error('[ZADARMA CALL]', e);
        res.status(500).json({ error: e.message });
    }
});

app.get('/api/zadarma/webrtc-key', requiereSesion(), async (req, res) => {
    try {
        const { sip } = req.query;
        if (!sip) return res.status(400).json({ error: 'Falta parámetro (sip)' });

        const params = { sip };
        const method = '/v1/webrtc/get_key/';
        const { queryString, signature } = generateZadarmaSignature(method, params);

        const response = await fetch(`https://api.zadarma.com${method}?${queryString}`, {
            method: 'GET',
            headers: {
                'Authorization': `${ZADARMA_KEY}:${signature}`
            }
        });

        const data = await response.json();
        res.json(data);
    } catch (e) {
        console.error('[ZADARMA WEBRTC]', e);
        res.status(500).json({ error: e.message });
    }
});

app.get('/api/zadarma/webhook', (req, res) => {
    if (req.query.zd_echo) {
        return res.send(req.query.zd_echo);
    }
    res.status(400).send('Bad Request');
});

app.post('/api/zadarma/webhook', express.urlencoded({ extended: true }), async (req, res) => {
    try {
        console.log('[ZADARMA WEBHOOK] Evento recibido', req.body);
        const fs = require('fs');
        fs.appendFileSync(path.join(__dirname, 'zadarma_debug.jsonl'), JSON.stringify(req.body) + '\\n');
        
        if (req.query.zd_echo) {
            return res.send(req.query.zd_echo);
        }

        const event = req.body.event;
        
        // 1. Cuando termina la llamada, guardamos el historial básico
        if (event === 'NOTIFY_END' || event === 'NOTIFY_OUT_END' || event === 'NOTIFY_INTERNAL') {
            const { destination, duration, caller_id, call_id_with_rec } = req.body;
            const prospectPhone = destination || caller_id;
            console.log(`[ZADARMA] Llamada terminada para ${prospectPhone}: Duración ${duration}s`);
            
            if (prospectPhone) {
                const cleanPhone = prospectPhone.replace(/\\D/g, '').slice(-10);
                
                // 1. Buscar en call_center_prospectos
                const { data: leads } = await supabase.from('call_center_prospectos').select('id, telefono, historial_llamadas');
                
                if (leads) {
                    const matchingLeads = leads.filter(l => (l.telefono || '').replace(/\D/g, '').slice(-10) === cleanPhone);
                    for (const lead of matchingLeads) {
                        const history = lead.historial_llamadas || [];
                        history.push({
                            call_id: call_id_with_rec || null,
                            fecha: new Date().toISOString(),
                            duracion: duration || 0,
                            grabacion_url: null,
                            tipo: (event === 'NOTIFY_END' || event === 'NOTIFY_INTERNAL') ? 'Entrante' : 'Saliente'
                        });
                        await supabase.from('call_center_prospectos').update({ historial_llamadas: history }).eq('id', lead.id);
                        console.log(`[ZADARMA] Historial guardado para el lead ${lead.id}`);
                    }
                }
                
                // 2. Buscar en clientes_maestro
                const { data: clientes } = await supabase.from('clientes_maestro').select('id, telefono, historial_llamadas');
                if (clientes) {
                    const matchingClientes = clientes.filter(c => (c.telefono || '').replace(/\D/g, '').slice(-10) === cleanPhone);
                    for (const cliente of matchingClientes) {
                        const history = cliente.historial_llamadas || [];
                        history.push({
                            call_id: call_id_with_rec || null,
                            fecha: new Date().toISOString(),
                            duracion: duration || 0,
                            grabacion_url: null,
                            tipo: (event === 'NOTIFY_END' || event === 'NOTIFY_INTERNAL') ? 'Entrante' : 'Saliente'
                        });
                        await supabase.from('clientes_maestro').update({ historial_llamadas: history }).eq('id', cliente.id);
                        console.log(`[ZADARMA] Historial guardado para el CLIENTE ${cliente.id}`);
                    }
                }
            }
        }
        
        // 2. Cuando la grabación está lista, pedimos el link usando la API de Zadarma
        if (event === 'NOTIFY_RECORD') {
            const { call_id_with_rec, pbx_call_id } = req.body;
            console.log(`[ZADARMA] NOTIFY_RECORD recibido para call_id_with_rec: ${call_id_with_rec}, pbx_call_id: ${pbx_call_id}`);
            
            if (pbx_call_id || call_id_with_rec) {
                try {
                    const { api: z_api } = require('zadarma');
                    const response = await z_api({
                        api_method: '/v1/pbx/record/request/',
                        api_user_key: 'cd41f69ba094fd7f962e',
                        api_secret_key: '43e065ae9b6e36670558',
                        params: {
                            pbx_call_id: pbx_call_id || '',
                            call_id: call_id_with_rec || '',
                            lifetime: 7200
                        }
                    });
                    
                    console.log(`[ZADARMA API] Respuesta link:`, response);
                    
                    if (response && response.status === 'success' && response.links && response.links.length > 0) {
                        const call_record_link = response.links[0];
                        
                        
                        
                        // 1. Intentar guardar en leads
                        const { data: leads } = await supabase.from('call_center_prospectos').select('id, historial_llamadas');
                        if (leads) {
                            for (const lead of leads) {
                                if (!lead.historial_llamadas) continue;
                                const callIndex = lead.historial_llamadas.findIndex(h => h.call_id === call_id_with_rec || h.call_id === pbx_call_id);
                                if (callIndex !== -1) {
                                    lead.historial_llamadas[callIndex].grabacion_url = call_record_link;
                                    await supabase.from('call_center_prospectos').update({ historial_llamadas: lead.historial_llamadas }).eq('id', lead.id);
                                    console.log(`[ZADARMA] Grabación vinculada exitosamente al lead ${lead.id}`);
                                }
                            }
                        }
                        
                        // 2. Intentar guardar en clientes_maestro
                        const { data: clientes } = await supabase.from('clientes_maestro').select('id, historial_llamadas');
                        if (clientes) {
                            for (const cliente of clientes) {
                                if (!cliente.historial_llamadas) continue;
                                const callIndex = cliente.historial_llamadas.findIndex(h => h.call_id === call_id_with_rec || h.call_id === pbx_call_id);
                                if (callIndex !== -1) {
                                    cliente.historial_llamadas[callIndex].grabacion_url = call_record_link;
                                    await supabase.from('clientes_maestro').update({ historial_llamadas: cliente.historial_llamadas }).eq('id', cliente.id);
                                    console.log(`[ZADARMA] Grabación vinculada exitosamente al CLIENTE ${cliente.id}`);
                                }
                            }
                        }
                    }
                } catch(err) {
                    console.error('[ZADARMA API] Error pidiendo el link:', err);
                }
            }
        }

        res.json({ success: true });
    } catch (e) {
        console.error('[ZADARMA WEBHOOK ERROR]', e);
        res.status(500).json({ error: e.message });
    }
});

// ── INVENTARIO: mover stock en el servidor ──
// La app manda "suma N" o "resta N" y el servidor aplica el cambio sobre el stock real de Supabase.
// Así dos personas moviendo el mismo artículo a la vez no se pisan (antes se guardaba el número
// que cada pantalla tenía y el último en guardar borraba el movimiento del otro).
const invCola = new Map(); // un movimiento a la vez por artículo
app.post('/api/inventario/mover', requiereSesion(), (req, res) => {
    const { id, delta, permitirNegativo, item } = req.body || {};
    const d = Math.trunc(Number(delta));
    if (!id || !d) return res.status(400).json({ error: 'Faltan el artículo o la cantidad' });
    const previo = invCola.get(id) || Promise.resolve();
    const tarea = previo.catch(() => {}).then(async () => {
        const { data: fila, error: eL } = await supabase.from('inventario_global').select('*').eq('id', id).maybeSingle();
        if (eL) return res.status(500).json({ error: 'No se pudo leer el inventario: ' + eL.message });
        const actual = fila ? (Number(fila.stock_actual) || 0) : 0;
        const nuevo = actual + d;
        if (nuevo < 0 && !permitirNegativo) {
            return res.status(409).json({ error: `No hay suficiente stock (quedan ${actual})`, stock: actual });
        }
        let err;
        if (fila) {
            ({ error: err } = await supabase.from('inventario_global').update({ stock_actual: nuevo }).eq('id', id));
        } else {
            // Artículo de la lista de precios que aún no tenía fila en esa sede: se crea
            const base = (item && typeof item === 'object') ? item : {};
            const nuevoReg = {
                id,
                nombre_item: base.nombre_item || null, ecosistema: base.ecosistema || null, category: base.category || null,
                locacion: base.locacion || null, storage: base.storage || base.locacion || null,
                medida: base.medida || null, boton: base.boton || null, color: base.color || null,
                stock_actual: nuevo
            };
            ({ error: err } = await supabase.from('inventario_global').insert([nuevoReg]));
        }
        if (err) return res.status(500).json({ error: 'No se pudo guardar el stock: ' + err.message });
        res.json({ ok: true, stock: nuevo });
    }).catch(e => {
        console.error('[INVENTARIO] mover:', e);
        if (!res.headersSent) res.status(500).json({ error: 'Fallo al mover el stock' });
    }).finally(() => { if (invCola.get(id) === tarea) invCola.delete(id); });
    invCola.set(id, tarea);
});

// ── UBICACIONES DE CLIENTES PARA LOS MAPAS ──
// El servidor ubica cada dirección una sola vez con Google y guarda las coordenadas
// (fuera de la carpeta pública). Los mapas piden todas en una sola llamada y cargan al instante.
const GEO_KEY = process.env.GOOGLE_MAPS_KEY || 'AIzaSyCFoQ242PO7RbV_EVjrT7Qt1uDDxuMqLE4';
const GEO_FILE = process.env.GEOCACHE_PATH || path.join(os.homedir(), '.renew-geocache.json');
let geoCache = {};
try { geoCache = JSON.parse(fs.readFileSync(GEO_FILE, 'utf8')) || {}; } catch (e) { geoCache = {}; }
let geoGuardarT = null;
const geoGuardar = () => {
    clearTimeout(geoGuardarT);
    geoGuardarT = setTimeout(() => fs.writeFile(GEO_FILE, JSON.stringify(geoCache), () => {}), 1000);
};
const geoPreparar = (addr) => {
    let a = String(addr || '').replace(/\s+/g, ' ').trim();
    if (!a || a.includes('@')) return '';
    if (!/\b(usa|us|united states|estados unidos|puerto rico|venezuela|colombia|m[eé]xico)\b/i.test(a)) a += ', USA';
    return a;
};
async function geoUbicar(address) {
    const c = geoCache[address];
    if (c && typeof c.lat === 'number') return c;
    if (c && c.n && Date.now() - c.n < 7 * 864e5) return null;
    for (let intento = 0; intento < 4; intento++) {
        try {
            const r = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?region=us&address=${encodeURIComponent(address)}&key=${GEO_KEY}`);
            const j = await r.json();
            if (j.status === 'OVER_QUERY_LIMIT') { await new Promise(ok => setTimeout(ok, 1000 * (intento + 1))); continue; }
            if (j.status === 'OK' && j.results && j.results[0]) {
                const { lat, lng } = j.results[0].geometry.location;
                geoCache[address] = { lat, lng }; geoGuardar();
                return geoCache[address];
            }
            if (j.status === 'ZERO_RESULTS') { geoCache[address] = { n: Date.now() }; geoGuardar(); }
            else console.warn('[GEO]', j.status, j.error_message || '');
            return null;
        } catch (e) { await new Promise(ok => setTimeout(ok, 500)); }
    }
    return null;
}
let geoTrabajando = null;
async function geoUbicarTodos() {
    if (geoTrabajando) return geoTrabajando;
    geoTrabajando = (async () => {
        const clientes = [];
        for (let off = 0; ; off += 1000) {
            const { data, error } = await supabase.from('clientes_maestro').select('direccion').range(off, off + 999);
            if (error || !data) break;
            clientes.push(...data);
            if (data.length < 1000) break;
        }
        const faltan = [...new Set(clientes.map(c => geoPreparar(c.direccion)).filter(a => a && !geoCache[a]))];
        // 10 a la vez (el servicio de Google acepta hasta 50 por segundo)
        for (let i = 0; i < faltan.length; i += 10) await Promise.all(faltan.slice(i, i + 10).map(geoUbicar));
        if (faltan.length) console.log(`[GEO] ${faltan.length} direcciones nuevas revisadas`);
    })().catch(e => console.warn('[GEO] error:', e.message)).finally(() => { geoTrabajando = null; });
    return geoTrabajando;
}

// GET /api/geo-clientes → { direccionPreparada: [lat, lng] }
app.get('/api/geo-clientes', requiereSesion(), async (req, res) => {
    // Si hay direcciones sin ubicar, se espera un máximo de 15 s; lo que falte llega en la siguiente carga
    await Promise.race([geoUbicarTodos(), new Promise(ok => setTimeout(ok, 15000))]);
    const out = {};
    Object.entries(geoCache).forEach(([a, v]) => { if (v && typeof v.lat === 'number') out[a] = [v.lat, v.lng]; });
    res.json({ ubicaciones: out });
});
// Ubicaciones que encontró el navegador (para direcciones que el servidor aún no tenía)
app.post('/api/geo-clientes', requiereSesion(), (req, res) => {
    const items = Array.isArray(req.body && req.body.items) ? req.body.items.slice(0, 500) : [];
    items.forEach(it => {
        const a = geoPreparar(it && it.address);
        // "exacta": la eligió una persona en Google Maps (o movió el pin) y reemplaza la que hubiera
        if (a && typeof it.lat === 'number' && typeof it.lng === 'number' && (it.exacta === true || !(geoCache[a] && geoCache[a].lat))) geoCache[a] = { lat: it.lat, lng: it.lng };
    });
    geoGuardar();
    res.json({ ok: true });
});
setTimeout(geoUbicarTodos, 20000);
setInterval(geoUbicarTodos, 10 * 60 * 1000);

// ── Programa de referidos (reglas y rutas en referidos.js) ──
const referidos = iniciarReferidos({
    app, supabase, cron, requiereSesion, esAdmin, nombreUsr, terminado: proyTerminado,
    authSecret: AUTH_SECRET, publicBaseUrl: PUBLIC_BASE_URL, grupoAdmin: TAR_GRUPO_ADMIN,
    asignacion: (vendedor, usuario) => conAsignacion({}, vendedor, usuario),
    enviarWhatsApp: enviarPorReferidos,
});

// ── Vigilante: revisa Supabase, n8n y WhatsApp, enciende lo apagado y avisa (guardian.js) ──
iniciarGuardian({
    app, supabase, cron, requiereSesion, tokenAgente: process.env.AGENTE_TOKEN, supabaseUrl: SUPABASE_URL,
    // Flujo n8n/vigilante.json: confirma que el WhatsApp salió. Mientras no esté importado, se usa el de referidos.
    enviarPorN8n: async (evento, mensajes) => {
        const r = await fetch(process.env.GUARDIAN_WEBHOOK_URL || 'https://n8n.renewgroup.site/webhook/vigilante', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ evento, mensajes }), signal: AbortSignal.timeout(45000),
        });
        return r.status === 404 ? enviarPorReferidos(evento, mensajes) : r.ok;
    },
});

app.listen(port, '0.0.0.0', () => {
    console.log(`\n<i class="fa-solid fa-rocket"></i> RENEW CLOUD SERVER RUNNING`);
    console.log(`<i class="fa-solid fa-satellite-dish"></i> Admin Panel : http://localhost:${port}/admin.html`);
    console.log(`<i class="fa-solid fa-mobile"></i> Mobile App  : http://localhost:${port}/index.html`);
    console.log(`<i class="fa-solid fa-lock"></i> Database    : SUPABASE (Live Connection)`);
    console.log(`<i class="fa-solid fa-image"></i>️  Public URL  : ${PUBLIC_BASE_URL}\n`);
});

