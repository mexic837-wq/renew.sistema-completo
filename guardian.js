// Vigilante del sistema: revisa Supabase, n8n, WhatsApp y el servidor; enciende lo que esté apagado; avisa por WhatsApp y
// guarda el historial de errores con su causa.
//   - Revisión rápida cada 5 minutos, errores de los flujos de n8n cada minuto y auditoría completa a las 8:00 y 20:00 (Florida).
//   - Todo se guarda en archivos del servidor, no en Supabase: tiene que funcionar justo cuando Supabase está caído.
//   - Solo ENCIENDE contenedores que ya existen o reinicia los que no responden. Nunca borra, recrea ni actualiza nada,
//     y nunca reinicia la base de datos si está encendida (podría cortar un guardado): en ese caso avisa.
// La segunda vigilancia, por si se apaga el servidor entero, es .github/workflows/guardian.yml.
const fs = require('fs'), os = require('os'), path = require('path'), tls = require('tls'), crypto = require('crypto');
const { execFile } = require('child_process');

const MIN = 60e3, HORA = 60 * MIN, DIA = 24 * HORA;
const ZONA = 'America/New_York';
const DIAS_HISTORIAL = 60;
const REPETIR_AVISO = 6 * HORA;     // el mismo error no se vuelve a avisar antes de esto
const MAX_AVISOS_HORA = 12;
const FALLOS_PARA_ACTUAR = 2;       // revisiones seguidas con fallo antes de avisar y reparar
const ESPERA_REINICIO = 30 * MIN;   // entre reinicios del mismo contenedor
const BASE = 'supabase-db';
// En este orden se encienden: la base primero
const CONTENEDORES = [BASE, 'supabase-rest', 'supabase-storage', 'supabase-gateway', 'supabase-meta', 'supabase-studio', 'n8n-app'];
const NOMBRES = { supabase: 'Supabase (base de datos)', archivos: 'Supabase (archivos)', n8n: 'n8n', whatsapp: 'WhatsApp', disco: 'Disco del servidor', memoria: 'Memoria del servidor', contenedores: 'Contenedores' };
// Qué contenedores reiniciar cuando están encendidos pero el servicio no responde. La base nunca.
const REINICIAR = { supabase: ['supabase-rest', 'supabase-gateway'], archivos: ['supabase-storage'], n8n: ['n8n-app'] };
const TABLAS = ['usuarios', 'clientes_maestro', 'proyectos_dinamicos', 'respuestas_dinamicas', 'admin_fases', 'admin_campos_formulario', 'admin_pipelines',
    'recibos_pagos', 'tareas', 'servicios_mantenimiento', 'referidos', 'referidores', 'solicitudes_firma', 'call_center_prospectos', 'calendario_eventos'];

// ── Texto ──
/** Quita claves, correos y teléfonos: el historial y los avisos no deben llevar datos privados. */
const limpiar = (t) => String(t ?? '')
    .replace(/eyJ[\w-]{10,}(\.[\w-]+)*/g, '[clave]')
    .replace(/\b(postgres(?:ql)?:\/\/)[^\s@]+@/gi, '$1[clave]@')
    .replace(/((?:api[-_]?key|token|password|secret|authorization|bearer)["']?\s*[:= ]\s*["']?)[^\s"',}]+/gi, '$1[clave]')
    .replace(/[\w.+-]+@(?!g\.us|s\.whatsapp)[\w-]+\.[\w.]+/g, '[correo]')
    .replace(/(?<![\w-])\+?\d[\d ().-]{8,}\d(?![\w-])/g, (m) => (m.replace(/\D/g, '').length >= 10 ? '[teléfono]' : m))
    .replace(/\s+/g, ' ').trim().slice(0, 600);

const REGLAS = [
    [/ECONNREFUSED|connection refused/i, 'El servicio está apagado o no acepta conexiones.', 'El vigilante intenta encenderlo. Si sigue, revisa el servidor.'],
    [/ENOTFOUND|EAI_AGAIN|getaddrinfo/i, 'No se encontró la dirección del servicio en internet.', 'Revisa el dominio y la conexión del servidor.'],
    [/ENOSPC|no space left/i, 'El disco del servidor está lleno.', 'Libera espacio en el servidor cuanto antes: con el disco lleno la base de datos se apaga.'],
    [/out of memory|OOM|heap/i, 'El servidor se quedó sin memoria.', 'Revisa qué consume memoria o amplía el plan del servidor.'],
    [/does not exist|schema cache|could not find the|42P01|42703|PGRST20[0-9]/i, 'Falta una tabla o columna en Supabase.', 'Ejecuta el archivo .sql que corresponda en Supabase.'],
    [/duplicate key|23505/i, 'Se intentó guardar algo que ya existe.', 'Casi siempre es un envío repetido; revisa si el registro ya está.'],
    [/row-level security|permission denied|42501/i, 'Supabase no dio permiso para esa operación.', 'Revisa los permisos de esa tabla.'],
    [/violates|invalid input syntax|22P02|23502|23503/i, 'Se intentó guardar un dato con formato incorrecto o incompleto.', 'Revisa el dato que indica el detalle.'],
    [/exists["']?\s*:\s*false|not.*(on|registered).*whatsapp|"number"/i, 'El número no tiene WhatsApp o está mal escrito.', 'Corrige el teléfono de esa persona en el sistema.'],
    [/connection closed|instance.*(not|dis)connect|not connected|sesi[oó]n de whatsapp/i, 'WhatsApp está desconectado.', 'Vuelve a escanear el código QR de RenewIA en Evolution.'],
    [/oauth|invalid_grant|refresh token|token.*expired/i, 'Venció el permiso de la cuenta de Google.', 'En n8n, abre Credentials y vuelve a conectar la cuenta.'],
    [/insufficient.*(credit|balance|funds)|\b402\b/i, 'Se acabó el saldo del servicio.', 'Recarga el saldo del servicio que indica el detalle.'],
    [/\b429\b|rate limit|too many requests|quota/i, 'Se hicieron demasiadas peticiones seguidas.', 'Suele resolverse solo. Si se repite, hay que espaciar los envíos.'],
    [/\b401\b|\b403\b|unauthorized|forbidden/i, 'Una clave es incorrecta o venció.', 'Revisa la clave o credencial de ese paso.'],
    [/\b404\b|not registered|not found/i, 'La dirección o el flujo no existe, o el flujo está apagado.', 'Revisa en n8n que el flujo esté activo.'],
    [/timeout|timed out|ETIMEDOUT|aborted|did not respond/i, 'El servicio tardó demasiado en responder.', 'Si se repite, el servicio está sobrecargado o caído.'],
    [/fetch failed|socket hang up|ECONNRESET|network/i, 'Se cortó la conexión con el servicio.', 'Si se repite, revisa que el servicio esté encendido.'],
    [/\b50[0234]\b|bad gateway|service unavailable/i, 'El servicio al que se llamó está fallando.', 'Revisa que ese servicio esté encendido.'],
    [/cannot read propert|is not defined|undefined|is not a function|unexpected token/i, 'Llegó un dato vacío o con una forma que el programa no esperaba.', 'Hay que revisar ese paso con el detalle del error.'],
];
/** Causa probable y qué hacer, en palabras sencillas. */
function explicar(texto) {
    const r = REGLAS.find(([re]) => re.test(String(texto || '')));
    return r ? { causa: r[1], hacer: r[2] } : { causa: 'Causa no reconocida.', hacer: 'Revisa el detalle del error.' };
}
// Etiquetas del servidor que no se entienden solas
const ETIQUETAS = { 'SUPABASE SYNC WARNING': 'Datos que no se guardaron', 'SUPABASE TIMEOUT': 'Supabase tardó y una lista salió vacía', 'PRESERVAR-DOCS': 'No se pudieron revisar los documentos antes de guardar',
    'SUPABASE UPSERT ERROR': 'Un guardado falló', 'SUPABASE ERROR': 'Supabase devolvió un error', 'NETWORK ERROR': 'No se pudo leer de Supabase', 'CRITICAL SYNC REJECTION': 'Un guardado falló',
    'GoogleSheets Sync': 'Lista de precios (Google Sheets)', FIRMA: 'Firmas', TAREAS: 'Tareas', SERVICIOS: 'Servicios', REFERIDOS: 'Referidos', WHATSAPP: 'Envío de WhatsApp', SESION: 'Sesiones' };
const huella = (origen, titulo, detalle) => crypto.createHash('sha1')
    .update(`${origen}|${titulo}|${String(detalle || '').replace(/[0-9a-f-]{16,}|\d+/gi, '#').slice(0, 160)}`).digest('hex').slice(0, 12);
const fechaFlorida = (t) => new Date(t).toLocaleString('es-US', { timeZone: ZONA, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).replace(/([ap])\.\s?m\./, '$1m');
const duracion = (ms) => { const m = Math.max(1, Math.round(ms / MIN)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`; };
const numeroWa = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length === 10 ? '1' + d : d.length >= 11 && d.length <= 15 ? d : ''; };

// ── n8n ──
const mensajeDe = (e) => (typeof e === 'string' ? e : [e?.message, e?.description].filter(Boolean).join(' — ') || JSON.stringify(e || '').slice(0, 300));
/** Error que detuvo una ejecución de n8n */
function errorDeEjecucion(ej) {
    const r = ej?.data?.resultData || {};
    return { paso: r.lastNodeExecuted || r.error?.node?.name || '', mensaje: mensajeDe(r.error || 'La ejecución terminó con error') };
}
/** Pasos que fallaron en una ejecución "correcta": nodos configurados para seguir aunque fallen */
function fallosOcultos(ej) {
    const siguen = new Set((ej?.workflowData?.nodes || []).filter(n => /^continue/.test(n.onError || '') || n.continueOnFail).map(n => n.name));
    const out = [];
    for (const [paso, vueltas] of Object.entries(ej?.data?.resultData?.runData || {})) {
        if (!siguen.has(paso)) continue;
        const errores = [];
        for (const v of vueltas || []) {
            if (v?.error) { errores.push(mensajeDe(v.error)); continue; }
            for (const rama of v?.data?.main || []) for (const it of rama || []) if (it?.error || it?.json?.error) errores.push(mensajeDe(it.error || it.json.error));
        }
        if (errores.length) out.push({ paso, mensaje: errores[0], veces: errores.length });
    }
    return out;
}

function iniciarGuardian({ app, supabase, cron, requiereSesion, tokenAgente, enviarPorN8n, supabaseUrl,
    carpeta = process.env.GUARDIAN_DIR || path.join(os.homedir(), '.renew-guardian'), pedir = (...a) => fetch(...a), ejecutar, ahora = () => Date.now(), arrancar = true }) {
    const N8N = process.env.N8N_URL || 'https://n8n.renewgroup.site';
    const EVO = process.env.EVOLUTION_API_URL || 'https://evolutionapi.renewgroup.site', INST = process.env.EVOLUTION_INSTANCE || 'RenewIA';
    const F = { estado: path.join(carpeta, 'estado.json'), config: path.join(carpeta, 'config.json'), historial: path.join(carpeta, 'historial.jsonl') };
    const consola = { error: console.error.bind(console), warn: console.warn.bind(console), log: console.log.bind(console) };
    try { fs.mkdirSync(carpeta, { recursive: true, mode: 0o700 }); } catch (e) { consola.error('[GUARDIAN] carpeta:', e.message); }
    const leerJson = (f, d) => { try { return { ...d, ...JSON.parse(fs.readFileSync(f, 'utf8')) }; } catch (e) { return d; } };
    const guardarJson = (f, o) => { // se escribe aparte y se cambia de nombre: un corte de luz no lo deja a medias
        try { fs.writeFileSync(f + '.tmp', JSON.stringify(o), { mode: 0o600 }); fs.renameSync(f + '.tmp', f); } catch (e) { consola.error('[GUARDIAN] no se pudo guardar', path.basename(f), e.message); }
    };
    let config = leerJson(F.config, { numeros: [], n8n_key: '', evo_key: '' });
    const estado = leerJson(F.estado, { latido: 0, servicios: {}, avisados: {}, enviados: [], cola: [], n8n: { cursor: 0, flujos: {} }, reinicios: {}, tablas: {}, auditoria: null });
    const guardar = () => guardarJson(F.estado, estado);
    const claveN8n = () => config.n8n_key || process.env.N8N_API_KEY || '';
    const claveEvo = () => config.evo_key || process.env.EVOLUTION_API_KEY || '';
    const correr = ejecutar || ((cmd, args, ms = 60000) => new Promise((ok, mal) => execFile(cmd, args, { timeout: ms }, (e, out, err) => (e ? mal(new Error(String(err || e.message).trim().slice(0, 300))) : ok(String(out))))));
    const traer = (url, o = {}, ms = 15000) => pedir(url, { ...o, signal: AbortSignal.timeout(ms) });

    // ── Historial ──
    let historial = [];
    try {
        const desde = ahora() - DIAS_HISTORIAL * DIA;
        const lineas = fs.readFileSync(F.historial, 'utf8').split('\n').filter(Boolean);
        historial = lineas.map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(x => x && x.t > desde).slice(-5000);
        if (historial.length < lineas.length) fs.writeFileSync(F.historial, historial.map(x => JSON.stringify(x) + '\n').join(''), { mode: 0o600 });
    } catch (e) { /* todavía no hay historial */ }

    /** nivel: 'error' | 'aviso' | 'ok'. Devuelve el registro guardado. */
    function registrar({ origen, nivel = 'error', titulo, detalle = '', causa, hacer, enlace = '' }) {
        detalle = limpiar(detalle); titulo = limpiar(titulo).slice(0, 160);
        const x = nivel === 'ok' ? { causa: '', hacer: '' } : explicar(`${detalle} ${titulo}`);
        const h = huella(origen, titulo, detalle), prev = historial.at(-1);
        if (prev && prev.h === h && ahora() - prev.t < 10 * MIN) { prev.veces = (prev.veces || 1) + 1; return prev; } // en ráfaga cuenta como uno
        const r = { id: crypto.randomUUID(), t: ahora(), origen, nivel, titulo, detalle, causa: causa ?? x.causa, hacer: hacer ?? x.hacer, enlace, h };
        historial.push(r);
        if (historial.length > 5000) historial = historial.slice(-4500);
        try { fs.appendFileSync(F.historial, JSON.stringify(r) + '\n', { mode: 0o600 }); } catch (e) { consola.error('[GUARDIAN] historial:', e.message); }
        return r;
    }

    // ── WhatsApp a los números de guardia ──
    async function mandar(texto) {
        const numeros = config.numeros.map(numeroWa).filter(Boolean);
        if (!numeros.length) return false;
        if (claveEvo()) { // directo: funciona aunque n8n esté caído
            const r = await Promise.allSettled(numeros.map(number => traer(`${EVO}/message/sendText/${encodeURIComponent(INST)}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', apikey: claveEvo() }, body: JSON.stringify({ number, text: texto }),
            }, 20000).then(x => { if (!x.ok) throw new Error(`Evolution respondió ${x.status}`); })));
            if (r.some(x => x.status === 'fulfilled')) return true;
        }
        try { return !!(await enviarPorN8n('vigilante', numeros.map(whatsapp => ({ nombre: 'Guardia', whatsapp, texto })))); } catch (e) { return false; }
    }
    async function vaciarCola() {
        while (estado.cola.length) {
            const m = estado.cola[0];
            if (!(await mandar(ahora() - m.t > 10 * MIN ? `${m.texto}\n\n_Ocurrió el ${fechaFlorida(m.t)}. No se pudo avisar antes._` : m.texto))) return;
            estado.cola.shift(); guardar();
        }
    }
    let enviando = Promise.resolve();
    // Todo sale por una sola fila: dos envíos a la vez mandarían el mismo aviso dos veces
    const enviarCola = () => (enviando = enviando.then(vaciarCola).catch(e => consola.error('[GUARDIAN] aviso:', e.message)));
    /** Manda un aviso. Con h, no repite el mismo antes de REPETIR_AVISO. */
    function avisar(texto, h = '') {
        if (h) {
            if (ahora() - (estado.avisados[h] || 0) < REPETIR_AVISO) return enviando;
            estado.avisados[h] = ahora();
            for (const k in estado.avisados) if (ahora() - estado.avisados[k] > DIA) delete estado.avisados[k];
        }
        estado.enviados = estado.enviados.filter(t => ahora() - t < HORA);
        if (h && estado.enviados.length >= MAX_AVISOS_HORA) return enviando; // queda en el historial y en el resumen
        estado.enviados.push(ahora());
        estado.cola.push({ t: ahora(), texto }); estado.cola = estado.cola.slice(-30); guardar();
        return enviarCola();
    }
    const PANEL = 'https://renewgroup.site/admin.html';
    const mensaje = (titulo, r) => [`*${titulo}*`, '', r.detalle && `*Qué pasó:* ${r.detalle.slice(0, 350)}`, r.causa && `*Causa probable:* ${r.causa}`, r.hacer && `*Qué hacer:* ${r.hacer}`, `*Hora:* ${fechaFlorida(r.t)} (Florida)`, '', r.enlace || `Renew OS > Salud del sistema: ${PANEL}`]
        .filter(x => x !== '' || true).filter(x => x !== undefined && x !== false).join('\n').replace(/\n{3,}/g, '\n\n');

    // ── Contenedores ──
    async function contenedores() {
        const out = await correr('docker', ['ps', '-a', '--format', '{{.Names}}|{{.State}}|{{.Status}}'], 20000);
        const hay = new Map(out.split('\n').filter(Boolean).map(l => { const [n, s, d] = l.split('|'); return [n, { nombre: n, encendido: s === 'running', detalle: d }]; }));
        return CONTENEDORES.filter(n => hay.has(n)).map(n => hay.get(n));
    }
    async function porQueSeApago(nombre) {
        try {
            const [cod, mem, fin] = (await correr('docker', ['inspect', '-f', '{{.State.ExitCode}}|{{.State.OOMKilled}}|{{.State.FinishedAt}}', nombre], 15000)).trim().split('|');
            const reinicio = ahora() - os.uptime() * 1000, cuando = Date.parse(fin);
            if (mem === 'true') return `se quedó sin memoria (${fechaFlorida(cuando)})`;
            if (Math.abs(cuando - reinicio) < 15 * MIN || cuando < reinicio) return `el servidor se reinició el ${fechaFlorida(reinicio)}`;
            return `se detuvo el ${fechaFlorida(cuando)} con código ${cod}`;
        } catch (e) { return 'no se pudo saber por qué'; }
    }
    const baseLista = async () => {
        for (let i = 0; i < 30; i++) {
            try { await correr('docker', ['exec', BASE, 'pg_isready', '-U', 'postgres'], 10000); return true; } catch (e) { await new Promise(ok => setTimeout(ok, 2000)); }
        }
        return false;
    };
    /** Enciende los apagados. Devuelve lo que hizo. */
    async function encender(lista) {
        const hecho = [];
        for (const c of lista.filter(x => !x.encendido)) {
            const motivo = await porQueSeApago(c.nombre);
            try {
                await correr('docker', ['start', c.nombre]);
                if (c.nombre === BASE && !(await baseLista())) throw new Error('la base de datos no terminó de arrancar');
                hecho.push({ nombre: c.nombre, ok: true, motivo });
            } catch (e) {
                hecho.push({ nombre: c.nombre, ok: false, motivo, error: e.message });
                if (c.nombre === BASE) break; // sin base, lo demás no sirve
            }
        }
        return hecho;
    }

    // ── Revisiones: cada una lanza error si algo está mal, o devuelve un texto corto ──
    const REVISIONES = {
        async supabase() {
            const t0 = Date.now();
            const { error } = await Promise.race([supabase.from('usuarios').select('id').limit(1), new Promise((_, mal) => setTimeout(() => mal(new Error('Supabase no respondió (timeout)')), 15000).unref())]);
            if (error) throw new Error(error.message || 'Supabase respondió con error');
            return `Responde en ${Date.now() - t0} ms`;
        },
        async archivos() {
            const r = await traer(`${supabaseUrl}/storage/v1/status`);
            if (r.status >= 500) throw new Error(`El almacén de archivos respondió ${r.status}`);
            return 'Responde';
        },
        async n8n() {
            const r = await traer(`${N8N}/healthz/readiness`);
            if (!r.ok) throw new Error(`n8n respondió ${r.status}`);
            return 'Encendido y conectado a su base';
        },
        async whatsapp() {
            if (!claveEvo()) return null; // sin clave no se puede revisar
            const r = await traer(`${EVO}/instance/connectionState/${encodeURIComponent(INST)}`, { headers: { apikey: claveEvo() } });
            if (!r.ok) throw new Error(`Evolution respondió ${r.status}`);
            const s = (await r.json())?.instance?.state;
            if (s !== 'open') throw new Error(`WhatsApp ${INST} no está conectado (instance not connected, estado: ${s || 'desconocido'})`);
            return `${INST} conectado`;
        },
        async disco() {
            const s = await fs.promises.statfs('/'), uso = Math.round(100 * (1 - s.bavail / s.blocks));
            if (uso >= 90) throw new Error(`El disco está al ${uso}%: casi no space left`);
            return `${uso}% usado`;
        },
        async memoria() {
            const m = /MemAvailable:\s+(\d+)/.exec(await fs.promises.readFile('/proc/meminfo', 'utf8').catch(() => '')), libre = m ? m[1] * 1024 : os.freemem();
            const uso = Math.round(100 * (1 - libre / os.totalmem()));
            if (uso >= 95) throw new Error(`La memoria está al ${uso}% (riesgo de out of memory)`);
            return `${uso}% usada`;
        },
    };

    async function reparar(clave) {
        const out = [];
        for (const nombre of REINICIAR[clave] || []) {
            if (ahora() - (estado.reinicios[nombre] || 0) < ESPERA_REINICIO) continue;
            estado.reinicios[nombre] = ahora();
            try { await correr('docker', ['restart', nombre], 90000); out.push(`Se reinició ${nombre}.`); } catch (e) { out.push(`No se pudo reiniciar ${nombre}: ${limpiar(e.message)}`); }
        }
        return out.join(' ');
    }

    let revisando = null;
    const revisar = () => (revisando ??= hacerRevision().finally(() => { revisando = null; }));
    async function hacerRevision() {
        // Hueco sin latidos: el servidor o el sistema estuvo apagado
        const hueco = estado.latido ? ahora() - estado.latido : 0;
        if (hueco > 15 * MIN) {
            const subio = ahora() - os.uptime() * 1000, reinicio = subio > estado.latido;
            const r = registrar({ origen: 'servidor', titulo: 'El sistema estuvo apagado', detalle: `Sin señal desde el ${fechaFlorida(estado.latido)}, unos ${duracion(hueco)}.`,
                causa: reinicio ? `El servidor completo se reinició el ${fechaFlorida(subio)}.` : 'El servidor siguió encendido, pero el programa de Renew estuvo detenido.',
                hacer: reinicio ? 'Si no lo reinició nadie del equipo, pregunta al proveedor del servidor.' : 'Revisa si hubo una publicación en ese momento.' });
            avisar(mensaje('El sistema estuvo apagado y ya volvió', r));
        }
        estado.latido = ahora(); guardar();

        // 1. Encender lo apagado, sin esperar a que falle dos veces
        let arreglos = [];
        try {
            const lista = await contenedores();
            estado.contenedores = lista; estado.docker = true;
            if (lista.some(c => !c.encendido)) {
                arreglos = await encender(lista);
                for (const a of arreglos) {
                    const r = registrar({ origen: 'contenedores', nivel: a.ok ? 'aviso' : 'error', titulo: a.ok ? `${a.nombre} estaba apagado y se encendió` : `${a.nombre} está apagado y no enciende`,
                        detalle: a.ok ? '' : `${a.error} (se apagó: ${a.motivo})`, ...(a.ok ? { causa: `Motivo: ${a.motivo}`, hacer: 'No hay que hacer nada.' } : {}) });
                    if (!a.ok) avisar(mensaje(`URGENTE: ${a.nombre} no enciende`, r), r.h);
                }
                const bien = arreglos.filter(a => a.ok);
                if (bien.length) avisar([`*Se encendió lo que estaba apagado*`, '', ...bien.map(a => `• ${a.nombre}`), '', `*Motivo:* ${bien[0].motivo}`, `*Hora:* ${fechaFlorida(ahora())} (Florida)`].join('\n'), 'encendido' + bien.map(a => a.nombre).join());
                estado.contenedores = await contenedores();
            }
        } catch (e) { estado.docker = false; estado.dockerError = limpiar(e.message); } // sin permiso sobre Docker solo se avisa
        if (arreglos.length) await new Promise(ok => setTimeout(ok, arrancar ? 8000 : 0));

        // 2. Preguntar a cada servicio
        const res = await Promise.all(Object.entries(REVISIONES).map(async ([k, f]) => { try { return [k, await f(), null]; } catch (e) { return [k, null, e]; } }));
        for (const [k, texto, error] of res) {
            const s = estado.servicios[k] || (estado.servicios[k] = { fallos: 0 });
            s.t = ahora();
            if (!error) {
                if (s.caido) {
                    const r = registrar({ origen: k, nivel: 'ok', titulo: `${NOMBRES[k]} volvió a funcionar`, detalle: `Estuvo mal ${duracion(ahora() - s.desde)}.` });
                    avisar(`*${r.titulo}*\n\n${r.detalle}\n*Hora:* ${fechaFlorida(r.t)} (Florida)`);
                }
                Object.assign(s, { ok: texto === null ? null : true, texto: texto === null ? 'Falta la clave de Evolution' : texto, fallos: 0, caido: false, desde: null });
                continue;
            }
            s.fallos++; s.ok = false; s.texto = limpiar(error.message); s.desde = s.desde || ahora();
            if (s.fallos < FALLOS_PARA_ACTUAR) continue;
            const encendida = estado.contenedores?.find(c => c.nombre === BASE)?.encendido !== false;
            const hecho = estado.docker && encendida ? await reparar(k) : '';
            if (!s.caido || hecho) {
                const r = registrar({ origen: k, titulo: `${NOMBRES[k]} no funciona`, detalle: `${s.texto}${hecho ? ' ' + hecho : ''}` });
                if (!s.caido) avisar(mensaje(`ALERTA: ${NOMBRES[k]} no funciona`, r), 'caido-' + k + s.desde);
            }
            s.caido = true;
        }
        guardar();
        enviarCola();
        return estado.servicios;
    }

    // ── Errores de los flujos de n8n ──
    const n8nApi = async (ruta) => {
        const r = await traer(`${N8N}/api/v1${ruta}`, { headers: { 'X-N8N-API-KEY': claveN8n() } }, 20000);
        if (!r.ok) throw new Error(`n8n respondió ${r.status} al consultar ${ruta.split('?')[0]}`);
        return r.json();
    };
    function anotarFlujo({ flujo, paso, detalle, enlace, oculto, veces }) {
        const r = registrar({ origen: 'n8n', titulo: `${flujo}${paso ? ` · ${paso}` : ''}`, detalle: `${detalle}${veces > 1 ? ` (${veces} veces)` : ''}`, enlace });
        if (oculto) r.oculto = true;
        avisar(mensaje(oculto ? `Un paso falló en n8n: ${flujo}` : `Error en n8n: ${flujo}`, { ...r, detalle: `${paso ? `En el paso "${paso}". ` : ''}${r.detalle}` }), r.h);
        return r;
    }
    let mirando = null;
    const revisarFlujos = () => (mirando ??= hacerFlujos().finally(() => { mirando = null; }));
    async function hacerFlujos() {
        if (!claveN8n()) return;
        try {
            const nuevas = [];
            let cursor = '';
            const primera = !estado.n8n.cursor;
            for (let i = 0; i < 5; i++) { // de la más nueva hacia atrás hasta la última que se vio
                const j = await n8nApi(`/executions?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
                const l = (j.data || []).map(e => ({ ...e, id: Number(e.id) }));
                nuevas.push(...l.filter(e => e.id > estado.n8n.cursor));
                cursor = j.nextCursor;
                if (primera || !cursor || l.some(e => e.id <= estado.n8n.cursor)) break;
            }
            if (primera) { estado.n8n.cursor = Math.max(1, ...nuevas.map(e => e.id)); guardar(); return; } // no avisa de lo anterior a instalarse
            nuevas.sort((a, b) => a.id - b.id);
            // Las que siguen corriendo se miran cuando terminen: el cursor no las pasa (hasta un día)
            const abierta = nuevas.find(e => ['running', 'waiting', 'new'].includes(e.status) && ahora() - Date.parse(e.startedAt || e.createdAt || 0) < DIA);
            const vistas = new Set(estado.n8n.vistas || []);
            const listas = nuevas.filter(e => !['running', 'waiting', 'new'].includes(e.status) && !vistas.has(e.id)).slice(0, 40);
            for (const e of listas) {
                const ej = await n8nApi(`/executions/${e.id}?includeData=true`);
                const flujo = ej.workflowData?.name || estado.n8n.flujos[e.workflowId]?.nombre || `Flujo ${e.workflowId}`;
                const enlace = `${N8N}/workflow/${e.workflowId}/executions/${e.id}`;
                if (['error', 'crashed'].includes(e.status)) { const x = errorDeEjecucion(ej); anotarFlujo({ flujo, paso: x.paso, detalle: x.mensaje, enlace }); }
                else for (const x of fallosOcultos(ej)) anotarFlujo({ flujo, paso: x.paso, detalle: x.mensaje, veces: x.veces, enlace, oculto: true });
                vistas.add(e.id);
            }
            const pendiente = nuevas.find(e => !vistas.has(e.id) && (e.id === abierta?.id || !['running', 'waiting', 'new'].includes(e.status)));
            estado.n8n.cursor = pendiente ? pendiente.id - 1 : Math.max(estado.n8n.cursor, ...nuevas.map(e => e.id));
            estado.n8n.vistas = [...vistas].filter(id => id > estado.n8n.cursor);
            estado.n8n.error = ''; estado.n8n.t = ahora();
        } catch (e) { estado.n8n.error = limpiar(e.message); }
        guardar();
    }
    /** Flujos que alguien apagó o que desaparecieron */
    async function revisarActivos() {
        if (!claveN8n()) return null;
        const antes = estado.n8n.flujos || {}, hoy = {};
        let cursor = '';
        do {
            const j = await n8nApi(`/workflows?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
            for (const w of j.data || []) if (!w.isArchived) hoy[w.id] = { nombre: w.name, activo: !!w.active };
            cursor = j.nextCursor;
        } while (cursor);
        const apagados = Object.keys(antes).filter(id => antes[id].activo && !hoy[id]?.activo).map(id => antes[id].nombre);
        estado.n8n.flujos = hoy; guardar();
        for (const n of apagados) registrar({ origen: 'n8n', nivel: 'aviso', titulo: `El flujo "${n}" ya no está activo`, causa: 'Alguien lo apagó o lo borró, o n8n no pudo activarlo.', hacer: 'Si no fue a propósito, actívalo en n8n.' });
        return { total: Object.keys(hoy).length, activos: Object.values(hoy).filter(w => w.activo).length, apagados };
    }

    // ── Auditoría completa (cada 12 horas) ──
    const vence = (host) => new Promise((ok, mal) => {
        const s = tls.connect({ host, port: 443, servername: host, timeout: 10000 }, () => { const d = Date.parse(s.getPeerCertificate().valid_to); s.end(); ok(Math.floor((d - ahora()) / DIA)); });
        s.on('error', mal); s.on('timeout', () => { s.destroy(); mal(new Error('timeout')); });
    });
    async function auditar({ manual = false } = {}) {
        const desde = estado.auditoria?.t || ahora() - 12 * HORA, puntos = [];
        const punto = (ok, texto) => puntos.push({ ok, texto });
        await revisar(); await revisarFlujos();
        for (const [k, s] of Object.entries(estado.servicios)) punto(s.ok, `${NOMBRES[k]}: ${s.texto}`);
        if (estado.docker) { const m = (estado.contenedores || []).filter(c => !c.encendido); punto(!m.length, m.length ? `Apagados: ${m.map(c => c.nombre).join(', ')}` : `Contenedores: ${(estado.contenedores || []).length} encendidos`); }
        else punto(null, 'Contenedores: el vigilante no tiene permiso para verlos, no puede encenderlos');

        // Tablas: que respondan y que no se hayan vaciado
        const conteos = {}, malas = [];
        await Promise.all(TABLAS.map(async t => {
            const { count, error } = await supabase.from(t).select('*', { count: 'exact', head: true }).then(r => r, e => ({ error: e }));
            if (error || count == null) return malas.push(`${t} (${limpiar(error?.message) || 'no responde'})`);
            conteos[t] = count;
            const antes = estado.tablas[t];
            if (antes >= 20 && count < antes * 0.9) {
                registrar({ origen: 'supabase', titulo: `La tabla ${t} perdió registros`, detalle: `Tenía ${antes} y ahora ${count}.`, causa: 'Se borraron muchos registros de una vez.', hacer: 'Confirma si fue a propósito antes de seguir trabajando.' });
                punto(false, `${t} bajó de ${antes} a ${count} registros`);
            }
        }));
        Object.assign(estado.tablas, conteos);
        punto(!malas.length, malas.length ? `Tablas con problema: ${malas.join(', ')}` : `${TABLAS.length} tablas principales responden`);
        if (malas.length) registrar({ origen: 'supabase', titulo: malas.length === 1 ? 'Una tabla no responde' : `${malas.length} tablas no responden`, detalle: malas.join(', ') });

        try { const f = await revisarActivos(); if (f) punto(f.apagados.length ? false : true, f.apagados.length ? `Flujos que se apagaron: ${f.apagados.join(', ')}` : `Flujos de n8n: ${f.activos} activos de ${f.total}`); else punto(null, 'Flujos de n8n: falta la clave de n8n para revisarlos'); }
        catch (e) { punto(false, `Flujos de n8n: ${limpiar(e.message)}`); }
        for (const h of [new URL(supabaseUrl).hostname, new URL(N8N).hostname, 'renewgroup.site']) {
            try { const d = await (auditar.vence || vence)(h); if (d < 14) punto(false, `El certificado de ${h} vence en ${d} días`); } catch (e) { punto(null, `Certificado de ${h}: no se pudo revisar`); }
        }
        const errores = historial.filter(x => x.t > desde && x.nivel === 'error');
        const grupos = Object.values(errores.reduce((a, x) => { const g = (a[x.h] ??= { ...x, n: 0 }); g.n += x.veces || 1; return a; }, {})).sort((a, b) => b.n - a.n);
        const mal = puntos.filter(p => p.ok === false);
        estado.auditoria = { t: ahora(), puntos, errores: errores.length, manual }; guardar();
        registrar({ origen: 'auditoria', nivel: mal.length ? 'aviso' : 'ok', titulo: mal.length ? `Auditoría: ${mal.length} ${mal.length === 1 ? 'punto' : 'puntos'} por revisar` : 'Auditoría: todo bien', detalle: mal.map(p => p.texto).join(' · '), causa: '', hacer: '' });
        if (!manual) await avisar([`*Revisión del sistema: ${mal.length ? 'hay puntos por revisar' : 'todo bien'}*`, fechaFlorida(ahora()) + ' (Florida)', '',
            ...(mal.length ? mal.map(p => `• ${p.texto}`) : ['Supabase, n8n y el servidor funcionan.']), '',
            grupos.length ? `*Errores desde la última revisión:* ${grupos.length} distintos` : 'Sin errores desde la última revisión.',
            ...grupos.slice(0, 5).map(g => `• ${g.titulo}${g.n > 1 ? ` (${g.n})` : ''}: ${g.causa}`), '', `Detalle: Renew OS > Salud del sistema\n${PANEL}`].join('\n').replace(/\n{3,}/g, '\n\n'));
        return estado.auditoria;
    }

    // ── Errores del propio sistema: todo lo que el servidor escribe como error queda en el historial ──
    function escucharConsola() {
        const texto = (a) => a.map(x => (x instanceof Error ? x.message : typeof x === 'object' ? (x?.message || (() => { try { return JSON.stringify(x); } catch (e) { return ''; } })()) : String(x))).join(' ');
        const anotar = (a) => {
            try {
                const t = texto(a);
                if (/^\[GUARDIAN\]/.test(t)) return;
                const m = t.match(/^\[([^\]]+)\]\s*/);
                registrar({ origen: 'sistema', titulo: m ? (ETIQUETAS[m[1]] || m[1]) : 'Error del servidor', detalle: m ? t.slice(m[0].length) : t });
            } catch (e) { /* anotar nunca debe romper nada */ }
        };
        console.error = (...a) => { consola.error(...a); anotar(a); };
        // Advertencias que en realidad son datos que no se guardaron o no se leyeron
        console.warn = (...a) => { consola.warn(...a); if (/^\[(SUPABASE SYNC WARNING|SUPABASE TIMEOUT|PRESERVAR-DOCS)\]/.test(String(a[0]))) anotar(a); };
    }

    // ── Rutas ──
    // n8n avisa al instante cuando un flujo falla (n8n/vigilante.json)
    app.post('/api/guardian/n8n-error', (req, res) => {
        const dado = Buffer.from(String(req.headers['x-agente-token'] || '')), bueno = Buffer.from(String(tokenAgente || ''));
        if (!bueno.length || dado.length !== bueno.length || !crypto.timingSafeEqual(dado, bueno)) return res.status(401).json({ error: 'Token incorrecto: debe ser el mismo AGENTE_TOKEN del servidor' });
        const b = req.body || {}, id = Number(b.execution?.id) || 0;
        // Si la revisión de cada minuto ya la vio, no se repite
        if (id && (id <= estado.n8n.cursor && claveN8n() || (estado.n8n.vistas || []).includes(id))) return res.json({ ok: true, repetido: true });
        if (id) estado.n8n.vistas = [...(estado.n8n.vistas || []), id].slice(-500);
        anotarFlujo({ flujo: b.workflow?.name || 'Flujo sin nombre', paso: b.execution?.lastNodeExecuted || '', detalle: mensajeDe(b.execution?.error || b.trigger?.error || 'Error sin detalle'),
            enlace: b.workflow?.id && id ? `${N8N}/workflow/${encodeURIComponent(b.workflow.id)}/executions/${id}` : '' });
        res.json({ ok: true });
    });
    const admin = requiereSesion({ soloAdmin: true });
    const publica = () => ({ numeros: config.numeros, n8n_key: !!claveN8n(), evo_key: !!claveEvo() });
    app.get('/api/guardian', admin, (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.json({
            servicios: Object.entries(NOMBRES).filter(([k]) => estado.servicios[k]).map(([k, nombre]) => ({ clave: k, nombre, ...estado.servicios[k] })),
            contenedores: estado.contenedores || [], docker: estado.docker ?? null, n8n: { error: estado.n8n.error || '', t: estado.n8n.t || null, flujos: Object.values(estado.n8n.flujos || {}) },
            auditoria: estado.auditoria, porEnviar: estado.cola.length, config: publica(), historial: historial.slice(-300).reverse().map(({ h, ...x }) => x),
        });
    });
    app.put('/api/guardian/config', admin, async (req, res) => {
        const b = req.body || {}, nueva = { ...config };
        if ('numeros' in b) {
            const n = (Array.isArray(b.numeros) ? b.numeros : []).map(x => String(x || '').trim()).filter(Boolean);
            if (n.length > 4 || n.some(x => !numeroWa(x))) return res.status(400).json({ error: 'Escribe cada número completo, con el código del país' });
            nueva.numeros = [...new Set(n.map(numeroWa))];
        }
        for (const k of ['n8n_key', 'evo_key']) if (typeof b[k] === 'string' && b[k].trim()) nueva[k] = b[k].trim();
        if (nueva.n8n_key !== config.n8n_key) {
            const r = await traer(`${N8N}/api/v1/workflows?limit=1`, { headers: { 'X-N8N-API-KEY': nueva.n8n_key } }).catch(() => null);
            if (!r?.ok) return res.status(400).json({ error: r?.status === 401 ? 'n8n no aceptó esa clave' : 'No se pudo comprobar la clave con n8n' });
        }
        config = nueva; guardarJson(F.config, config);
        registrar({ origen: 'auditoria', nivel: 'ok', titulo: 'Se cambió la configuración del vigilante', detalle: `Por ${req.usuario?.nombre || ''} ${req.usuario?.apellido || ''}` });
        revisar().then(revisarFlujos).then(revisarActivos).catch(() => {});
        res.json({ ok: true, config: publica() });
    });
    app.post('/api/guardian/revisar', admin, async (req, res) => {
        try { res.json({ ok: true, auditoria: await auditar({ manual: true }) }); } catch (e) { consola.error('[GUARDIAN] revisar:', e.message); res.status(500).json({ error: 'No se pudo completar la revisión' }); }
    });
    app.post('/api/guardian/probar', admin, async (req, res) => {
        if (!config.numeros.length) return res.status(400).json({ error: 'Primero guarda los números de WhatsApp' });
        const ok = await mandar(`*Prueba del vigilante de Renew*\n\nSi lees esto, los avisos de errores llegan a este número.\n*Hora:* ${fechaFlorida(ahora())} (Florida)`);
        res.status(ok ? 200 : 502).json(ok ? { ok } : { error: 'No se pudo enviar el WhatsApp' });
    });

    if (arrancar) {
        escucharConsola();
        const seguro = (n, f) => () => f().catch(e => consola.error(`[GUARDIAN] ${n}:`, e.message));
        setTimeout(seguro('revisión', revisar), 30000);
        cron.schedule('*/5 * * * *', seguro('revisión', revisar));
        cron.schedule('* * * * *', seguro('flujos', revisarFlujos));
        cron.schedule('0 8,20 * * *', seguro('auditoría', auditar), { timezone: ZONA });
    }
    return { revisar, revisarFlujos, revisarActivos, auditar, registrar, avisar, estado, historial: () => historial, escucharConsola };
}

module.exports = { iniciarGuardian, explicar, limpiar, fallosOcultos, errorDeEjecucion };
