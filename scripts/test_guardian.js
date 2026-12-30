// Prueba del vigilante con fallas simuladas. No se conecta a nada: node scripts/test_guardian.js
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { iniciarGuardian, explicar, limpiar, fallosOcultos } = require('../guardian.js');
for (const k of ['N8N_API_KEY', 'EVOLUTION_API_KEY']) delete process.env[k];
let T = Date.parse('2026-12-30T15:00:00Z');
const res = (j, status = 200) => ({ ok: status < 400, status, json: async () => j });

function mundo(carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'guardian-'))) {
    const m = { carpeta, wa: [], cmds: [], apagados: new Set(), noEnciende: new Set(), docker: true, supa: null, n8nOk: true, waOk: true, evo: 'open', ejec: [], flujos: [{ id: 'w1', name: 'Tareas', active: true }], conteo: 100, rutas: {} };
    const pon = (v) => (r, ...f) => { m.rutas[v + r] = f.at(-1); };
    m.app = { get: pon('GET '), post: pon('POST '), put: pon('PUT ') };
    m.g = iniciarGuardian({
        app: m.app, carpeta, ahora: () => T, arrancar: false, tokenAgente: 'secreto', supabaseUrl: 'https://gateway.renewgroup.site', requiereSesion: () => (q, s, n) => n(), cron: null,
        supabase: { from: () => ({ select: (c, o) => (o?.head ? Promise.resolve(m.supa ? { error: m.supa } : { count: m.conteo }) : { limit: async () => ({ data: [], error: m.supa }) }) }) },
        enviarPorN8n: async (e, l) => { if (!m.waOk) return false; m.wa.push(...l); return true; },
        pedir: async (url, o = {}) => {
            if (url.includes('/healthz')) { if (!m.n8nOk) throw new Error('connect ECONNREFUSED'); return res({}); }
            if (url.includes('/storage/')) return res({});
            if (url.includes('/connectionState/')) return res({ instance: { state: m.evo } });
            if (url.includes('/sendText/')) { if (!m.waOk) return res({}, 500); m.wa.push(JSON.parse(o.body)); return res({}); }
            if (o.headers?.['X-N8N-API-KEY'] !== 'buena') return res({}, 401);
            const id = /executions\/(\d+)/.exec(url)?.[1];
            if (id) return res(m.ejec.find(e => e.id === id));
            if (url.includes('/executions')) return res({ data: [...m.ejec].reverse().map(({ data, workflowData, ...e }) => e) });
            return res({ data: m.flujos });
        },
        ejecutar: async (c, a) => {
            m.cmds.push(a.join(' ')); if (!m.docker) throw new Error('permission denied');
            if (a[0] === 'ps') return ['supabase-db', 'supabase-rest', 'supabase-storage', 'supabase-gateway', 'n8n-app', 'otro'].map(n => `${n}|${m.apagados.has(n) ? 'exited' : 'running'}|x`).join('\n');
            if (a[0] === 'inspect') return '0|false|2026-12-29T22:25:00Z';
            if (a[0] === 'start') { if (m.noEnciende.has(a[1])) throw new Error('No space left on device'); m.apagados.delete(a[1]); }
            return '';
        },
    });
    m.g.auditar.vence = async () => 60;
    m.llamar = async (r, body = {}, headers = {}) => { let out, st = 200; const s = { setHeader() {}, status(x) { st = x; return s; }, json(j) { out = j; } }; await m.rutas[r]({ body, headers, usuario: { nombre: 'Ana' } }, s); return { st, out }; };
    m.config = (x) => m.llamar('PUT /api/guardian/config', x);
    return m;
}
const quieto = () => new Promise(ok => setTimeout(ok, 15));
const casos = {
    async 'contenedores apagados: enciende la base primero, no toca los ajenos y avisa a los dos números'() {
        const m = mundo(); await m.config({ numeros: ['(813) 555-0101', '+58 416 555 0102'] }); await quieto(); m.wa.length = 0; m.cmds.length = 0;
        ['otro', 'n8n-app', 'supabase-rest', 'supabase-db'].forEach(n => m.apagados.add(n));
        await m.g.revisar(); await quieto();
        assert.deepEqual(m.cmds.filter(c => c.startsWith('start')), ['start supabase-db', 'start supabase-rest', 'start n8n-app']);
        assert.deepEqual(m.wa.map(x => x.whatsapp), ['18135550101', '584165550102']);
        assert.match(m.wa[0].texto, /Se encendió/);
    },
    async 'la base no enciende: aviso urgente con la causa, y no sigue con los demás'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'] }); await quieto(); m.wa.length = 0; m.cmds.length = 0;
        m.apagados.add('supabase-db').add('supabase-rest'); m.noEnciende.add('supabase-db');
        await m.g.revisar(); await m.g.revisar(); await quieto();
        assert(!m.cmds.includes('start supabase-rest')); assert.equal(m.wa.filter(x => /URGENTE/.test(x.texto)).length, 1); assert.match(m.wa[0].texto, /disco del servidor está lleno/i);
    },
    async 'Supabase no responde: avisa a la segunda vez, reinicia solo rest y gateway, y avisa cuando vuelve'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'] }); await quieto(); m.wa.length = 0; m.cmds.length = 0;
        m.supa = { message: 'fetch failed' }; await m.g.revisar(); await quieto(); assert.equal(m.wa.length, 0);
        for (let i = 0; i < 4; i++) { T += 3e5; await m.g.revisar(); } await quieto();
        assert.deepEqual(m.cmds.filter(c => c.startsWith('restart')), ['restart supabase-rest', 'restart supabase-gateway']);
        assert.equal(m.wa.length, 1); m.supa = null; T += 3e5; await m.g.revisar(); await quieto();
        assert.match(m.wa[1].texto, /volvió a funcionar/); assert.equal(m.g.estado.servicios.supabase.ok, true);
    },
    async 'sin permiso sobre Docker: sigue revisando y avisando, sin intentar nada'() {
        const m = mundo(); m.docker = false; m.n8nOk = false; await m.g.revisar(); await m.g.revisar();
        assert.equal(m.g.estado.docker, false); assert.equal(m.g.estado.servicios.n8n.caido, true); assert(!m.cmds.some(c => /^(re)?start/.test(c)));
    },
    async 'error en un flujo de n8n: avisa una vez, con paso, causa y enlace; lo anterior no se avisa'() {
        const m = mundo(); m.ejec.push({ id: '5', status: 'error', workflowId: 'w1', data: {}, workflowData: { name: 'Viejo' } });
        await m.config({ numeros: ['8135550101'], n8n_key: 'buena' }); await quieto(); assert.equal(m.wa.length, 0);
        m.ejec.push({ id: '6', status: 'error', workflowId: 'w1', startedAt: new Date(T).toISOString(), workflowData: { name: 'Tareas' }, data: { resultData: { lastNodeExecuted: 'WhatsApp', error: { message: 'Request failed with status code 401' } } } });
        await m.g.revisarFlujos(); await m.g.revisarFlujos(); await quieto();
        assert.equal(m.wa.length, 1); assert.match(m.wa[0].texto, /Error en n8n: Tareas[\s\S]*"WhatsApp"[\s\S]*clave es incorrecta[\s\S]*workflow\/w1\/executions\/6/);
        const r = await m.llamar('POST /api/guardian/n8n-error', { workflow: { id: 'w1', name: 'Tareas' }, execution: { id: '6' } }, { 'x-agente-token': 'secreto' }); assert.equal(r.out.repetido, true);
    },
    async 'fallo oculto: el flujo sale "correcto" pero el WhatsApp no llegó'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'], n8n_key: 'buena' }); await quieto();
        const nodes = [{ name: 'WhatsApp', onError: 'continueRegularOutput' }, { name: 'Otro' }], mal = { data: { main: [[{ json: { error: { message: '{"exists":false}' } } }, { json: { ok: 1 } }]] } };
        m.ejec.push({ id: '1', status: 'success', workflowId: 'w1', data: {}, workflowData: {} }, { id: '7', status: 'success', workflowId: 'w1', workflowData: { name: 'Tareas', nodes }, data: { resultData: { runData: { WhatsApp: [mal], Otro: [mal] } } } });
        m.g.estado.n8n.cursor = 6; await m.g.revisarFlujos(); await quieto();
        assert.equal(m.wa.length, 1); assert.match(m.wa[0].texto, /no tiene WhatsApp/); assert.equal(fallosOcultos(m.ejec[1]).length, 1);
    },
    async 'una ejecución en curso no se pierde ni bloquea a las demás'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'], n8n_key: 'buena' }); await quieto(); m.g.estado.n8n.cursor = 9;
        const e = (id, status) => ({ id, status, workflowId: 'w1', startedAt: new Date(T).toISOString(), workflowData: { name: 'F' + id }, data: { resultData: { error: { message: 'falla ' + id } } } });
        m.ejec = [e('10', 'running'), e('11', 'error')]; await m.g.revisarFlujos(); await m.g.revisarFlujos(); await quieto(); assert.equal(m.wa.length, 1);
        m.ejec[0].status = 'error'; await m.g.revisarFlujos(); await quieto(); assert.equal(m.wa.length, 2); assert.equal(m.g.estado.n8n.cursor, 11);
    },
    async 'n8n avisa al instante: token obligatorio'() {
        const m = mundo(), b = { workflow: { id: 'w1', name: 'Firma' }, execution: { id: '99', lastNodeExecuted: 'Enlace', error: { message: 'timeout' } } };
        await m.config({ numeros: ['8135550101'] }); await quieto();
        assert.equal((await m.llamar('POST /api/guardian/n8n-error', b, { 'x-agente-token': 'malo' })).st, 401);
        assert.equal((await m.llamar('POST /api/guardian/n8n-error', b)).st, 401);
        await m.llamar('POST /api/guardian/n8n-error', b, { 'x-agente-token': 'secreto' }); await quieto(); assert.equal(m.wa.length, 1);
    },
    async 'WhatsApp caído: el aviso espera y sale cuando vuelve, aunque el sistema se reinicie'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'] }); await quieto(); m.waOk = false;
        m.g.avisar('hola', 'x'); await quieto(); assert.equal(m.g.estado.cola.length, 1);
        const n = mundo(m.carpeta); T += 12 * 6e4; await n.g.revisar(); await quieto(); assert.match(n.wa[0].texto, /hola[\s\S]*No se pudo avisar antes/); assert.equal(n.g.estado.cola.length, 0);
    },
    async 'con clave de Evolution avisa directo, sin pasar por n8n'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'], evo_key: 'k' }); await quieto(); m.n8nOk = false; await m.g.revisar(); await m.g.revisar(); await quieto();
        assert.equal(m.wa[0].number, '18135550101'); assert.match(m.wa[0].text, /n8n no funciona/);
    },
    async 'el sistema estuvo apagado: al volver dice cuánto y por qué'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'] }); await quieto(); T += 3 * 36e5;
        await m.g.revisar(); await quieto(); assert.match(m.wa.at(-1).texto, /estuvo apagado[\s\S]*3 h/);
    },
    async 'auditoría: resumen, tabla que pierde registros y flujo apagado'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'], n8n_key: 'buena' }); await quieto(); await m.g.auditar(); assert.match(m.wa.at(-1).texto, /todo bien/);
        m.conteo = 40; m.flujos[0].active = false; T += 12 * 36e5; m.g.estado.latido = T; await m.g.auditar(); await quieto();
        assert.match(m.wa.at(-1).texto, /de 100 a 40/); assert.match(m.wa.at(-1).texto, /se apagaron: Tareas/);
    },
    async 'freno: muchos errores distintos no inundan el WhatsApp'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'] }); await quieto();
        for (let i = 0; i < 50; i++) m.g.avisar('e', 'error' + i); await quieto(); assert.equal(m.wa.length, 12);
    },
    async 'claves: no salen por la API, rechaza la incorrecta y números incompletos'() {
        const m = mundo(); assert.equal((await m.config({ n8n_key: 'mala' })).st, 400); assert.equal((await m.config({ numeros: ['555'] })).st, 400);
        await m.config({ n8n_key: 'buena', evo_key: 'ultrasecreta' }); await quieto();
        assert(!/buena|ultrasecreta/.test(JSON.stringify((await m.llamar('GET /api/guardian')).out))); assert.equal(fs.statSync(path.join(m.carpeta, 'config.json')).mode & 0o777, 0o600);
    },
    async 'privacidad y causas'() {
        const t = limpiar('apikey: ABC123 postgres://postgres:clave@db eyJhbGciOiJIUzI1NiJ9.aaa.bbb ana@gmail.com +1 (813) 555-0101'); assert(!/ABC123|:clave@|eyJ|ana@|555/.test(t), t);
        assert.match(explicar('relation "x" does not exist').causa, /Falta una tabla/); assert.match(explicar('rarísimo').causa, /no reconocida/);
    },
    async 'los errores del servidor quedan en el historial, sin bucles'() {
        const m = mundo(), a = console.error, b = console.warn; console.error = console.warn = () => {}; const g = mundo().g; const antes = g.historial().length;
        g.escucharConsola(); console.error('[FIRMA] n8n respondió 404 (x)'); console.warn('[SUPABASE SYNC WARNING] Table sync had issues:', 'invalid input syntax'); console.warn('[GEO] nada'); console.error('[GUARDIAN] propio');
        console.error = a; console.warn = b; assert.equal(g.historial().length - antes, 2); assert.equal(g.historial().at(-2).titulo, 'Firmas');
    },
};
(async () => {
    let mal = 0;
    for (const [n, f] of Object.entries(casos)) { try { await f(); console.log('ok   ', n); } catch (e) { mal++; console.log('FALLA', n, '\n      ', String(e.message).slice(0, 500)); } }
    console.log(mal ? `${mal} con falla` : `${Object.keys(casos).length} pruebas bien`); process.exit(mal ? 1 : 0);
})();
