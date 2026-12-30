// Prueba del vigilante con fallas simuladas. No se conecta a nada: node scripts/test_guardian.js
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
// Las dos cuentas reales no se escriben aquí: se cambian sus huellas por las de correos de prueba
const crypto = require('crypto'), Module = require('module'), archivo = require.resolve('../guardian.js');
const huella = (c) => crypto.createHash('sha256').update(c).digest('hex');
const mod = new Module(archivo); mod.filename = archivo; mod.paths = module.paths;
mod._compile(fs.readFileSync(archivo, 'utf8').replace(/const CUENTAS = .*/, `const CUENTAS = ['${huella('uno@x.co')}', '${huella('dos@x.co')}'];`), archivo);
const { iniciarGuardian, explicar, limpiar, fallosOcultos } = mod.exports;
for (const k of ['N8N_API_KEY', 'EVOLUTION_API_KEY']) delete process.env[k];
let T = Date.parse('2026-12-30T15:00:00Z');
const res = (j, status = 200) => ({ ok: status < 400, status, json: async () => j });

function mundo(carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'guardian-'))) {
    const m = { carpeta, wa: [], cmds: [], apagados: new Set(), docker: true, supa: null, n8nOk: true, waOk: true, evo: 'open', ejec: [], flujos: [{ id: 'w1', name: 'Tareas', active: true }], conteo: 100, rutas: {}, usuarios: [{ id: 'j', email: 'Uno@x.co' }, { id: 'm', email: 'dos@x.co' }, { id: 'a', email: 'admin@x.co', rol: 'CEO', telefono: '8135559999' }] };
    const pon = (v) => (r, ...f) => { m.rutas[v + r] = f; };
    m.app = { get: pon('GET '), post: pon('POST '), put: pon('PUT ') };
    m.g = iniciarGuardian({
        app: m.app, carpeta, ahora: () => T, arrancar: false, tokenAgente: 'secreto', supabaseUrl: 'https://gateway.renewgroup.site', requiereSesion: () => (q, s, n) => n(), cron: null,
        supabase: { from: () => ({ select: (c, o) => (o?.head ? Promise.resolve(m.supa ? { error: m.supa } : { count: m.conteo }) : { limit: async () => ({ data: m.supa ? null : m.usuarios, error: m.supa }) }) }) },
        enviarPorN8n: async (e, l) => { if (!m.waOk || m.sinN8n) return false; m.wa.push(...l); return true; },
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
            
            return '';
        },
    });
    m.g.auditar.vence = async () => 60;
    m.llamar = async (r, body = {}, headers = {}, id = 'j') => {
        let out, st = 200; const s = { setHeader() {}, status(x) { st = x; return s; }, json(j) { out = j; } }, q = { body, headers, usuario: { id, nombre: 'Ana' } };
        for (const f of m.rutas[r].flat()) { let sigue = false; await f(q, s, () => { sigue = true; }); if (!sigue) break; }
        return { st, out };
    };
    m.config = (x) => m.llamar('PUT /api/guardian/config', x);
    return m;
}
const quieto = () => new Promise(ok => setTimeout(ok, 15));
const casos = {
    async 'contenedor apagado: avisa una vez a los dos números, dice la causa y avisa cuando vuelve'() {
        const m = mundo(); await m.config({ numeros: ['(813) 555-0101', '+58 416 555 0102'] }); await quieto(); m.wa.length = 0;
        m.apagados.add('otro').add('supabase-rest'); for (let i = 0; i < 3; i++) { T += 3e5; await m.g.revisar(); } await quieto();
        assert.deepEqual(m.wa.map(x => x.whatsapp), ['18135550101', '584165550102']); assert.match(m.wa[0].texto, /supabase-rest está apagado[\s\S]*Motivo/);
        m.apagados.clear(); await m.g.revisar(); await quieto(); assert.match(m.wa[2].texto, /volvió a encender/);
    },
    async 'solo mira: con todo caído nunca enciende, reinicia ni ejecuta nada en el servidor'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'] }); m.apagados.add('supabase-db').add('n8n-app'); m.supa = { message: 'fetch failed' }; m.n8nOk = false;
        for (let i = 0; i < 4; i++) { T += 3e5; await m.g.revisar(); } await m.g.auditar();
        assert(m.cmds.length); assert.deepEqual([...new Set(m.cmds.map(c => c.split(' ')[0]))].sort(), ['inspect', 'ps']);
    },
    async 'Supabase no responde: avisa a la segunda vez, una sola, y avisa cuando vuelve'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'] }); await quieto(); m.wa.length = 0;
        m.supa = { message: 'fetch failed' }; await m.g.revisar(); await quieto(); assert.equal(m.wa.length, 0);
        for (let i = 0; i < 4; i++) { T += 3e5; await m.g.revisar(); } await quieto(); assert.equal(m.wa.length, 1);
        m.supa = null; T += 3e5; await m.g.revisar(); await quieto(); assert.match(m.wa[1].texto, /volvió a funcionar/);
    },
    async 'acceso: solo las dos cuentas; ni un CEO, ni quien copie el correo'() {
        const m = mundo(), ver = async (id) => (await m.llamar('GET /api/guardian', {}, {}, id)).st;
        assert.deepEqual([await ver('j'), await ver('m'), await ver('a')], [200, 200, 403]);
        for (const r of ['GET /api/guardian/acceso', 'PUT /api/guardian/config', 'POST /api/guardian/revisar', 'POST /api/guardian/probar']) assert.equal((await m.llamar(r, {}, {}, 'a')).st, 403, r);
        m.usuarios.push({ id: 'x', email: ' UNO@x.co', telefono: '8135550666' }); assert.deepEqual([await ver('x'), await ver('j'), await ver('m')], [403, 403, 200]);
        await m.g.revisar(); assert(!(m.g.estado.telefonos || []).includes('18135550666'));
    },
    async 'sin números escritos usa los teléfonos de las dos cuentas'() {
        const m = mundo(); m.usuarios[0].telefono = '813-555-0101'; m.usuarios[1].telefono = '+584165550102'; m.n8nOk = true;
        await m.g.revisar(); m.g.avisar('hola', 'z'); await quieto(); assert.deepEqual(m.wa.map(x => x.whatsapp), ['18135550101', '584165550102']);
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
    async 'avisa por n8n; si n8n está caído y hay clave de Evolution, sale directo'() {
        const m = mundo(); await m.config({ numeros: ['8135550101'], evo_key: 'k' }); await quieto(); m.g.avisar('a', 'a'); await quieto(); assert.equal(m.wa[0].whatsapp, '18135550101');
        const n = mundo(); await n.config({ numeros: ['8135550101'], evo_key: 'k' }); await quieto(); n.sinN8n = true; n.g.avisar('b', 'b'); await quieto(); assert.equal(n.wa[0].number, '18135550101');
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
