// Pruebas del programa de referidos (no toca Supabase ni manda WhatsApp): node --test scripts/test_referidos.js
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../referidos.js');
const { montar } = require('./referidos_prueba.js');

const PEDRO = '8135551000', DIR_PEDRO = '100 Main Street, Tampa, FL 33602';
async function entorno(t) {
    const e = montar();
    const srv = e.app.listen(0); await new Promise(r => srv.once('listening', r));
    t.after(() => srv.close());
    let ip = 0;
    e.pedir = async (metodo, ruta, body, token) => {
        const r = await fetch(`http://localhost:${srv.address().port}/api/referidos${ruta}`, { method: metodo, body: body && JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `10.0.0.${ip++ % 250}`, ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
        return { status: r.status, ...(await r.json()) };
    };
    e.codigo = () => e.whatsapp.filter(m => m.evento === 'codigo_acceso').at(-1).texto.match(/\*(\d{6})\*/)[1];
    e.entrar = async (telefono, nombre, direccion, enlace) => {
        e.reloj.ms += 61000;
        assert.equal((await e.pedir('POST', '/codigo', { telefono })).status, 200);
        const r = await e.pedir('POST', '/entrar', { telefono, codigo: e.codigo() });
        if (r.token) return r.token;
        const p = await e.pedir('POST', '/perfil', { nombre, enlace }, r.registro);
        e.db.referidores.find(x => x.telefono === telefono).direccion = direccion || null; // como si viniera de su ficha
        return p.token;
    };
    let n = 0;
    e.referir = (pase, x = {}) => { n++; return e.pedir('POST', '/mis-referidos', { nombre: `Persona ${n}`, telefono: '813555' + (2000 + n), direccion: `${n} Oak Ave, Tampa, FL 33610`, acepta: true, ...x }, pase); };
    // El referido compra y su instalación termina
    e.comprar = (ref, x = {}, equipos = { suavizadorCasa: true }) => {
        const cid = 'c_' + ref.id + (x.sufijo || '');
        if (!e.db.clientes_maestro.some(c => c.id === cid)) e.db.clientes_maestro.push({ id: cid, telefono: ref.telefono, adjuntos_oficina: { orden_trabajo_datos: { equipos, finanzas: { precioContado: '$8,000' } } } });
        const p = { id: 'p_' + ref.id + (x.sufijo || ''), cliente_id: cid, pipeline_id: 'pw', fase_id: 'f3', estado: 'Activo', created_at: new Date(e.reloj.ms).toISOString(), ...x };
        e.db.proyectos_dinamicos.push(p); return p;
    };
    return e;
}

test('montos: 1 y 5 = 500, 6 y 9 = 700, 10 y 11 = 1000; ósmosis siempre 200', () => {
    assert.deepEqual([1, 5, 6, 9, 10, 11].map(n => R.montoPremio(n, 'sistema')), [500, 500, 700, 700, 1000, 1000]);
    assert.deepEqual([1, 6, 10].map(n => R.montoPremio(n, 'osmosis')), [200, 200, 200]);
});
test('teléfonos y misma casa', () => {
    assert.equal(R.tel10('+1 (813) 555-1000'), '8135551000');
    assert.equal(R.tel10('555-1000'), ''); assert.equal(R.tel10('1135551000'), '');
    const si = [['100 Main Street, Tampa, FL 33602', '100 main st tampa fl 33602'], ['100 N Main St Apt 4, Tampa', '100 North Main Street #4, Tampa'], ['100 Main St, Apt 4, Tampa, FL 33602', '100 Main St Unit 4, Tampa, FL 33602']];
    const no = [['100 Main St, Tampa, FL 33602', '102 Main St, Tampa, FL 33602'], ['100 Main St Apt 4, Tampa', '100 Main St Apt 5, Tampa'], ['100 Main St, Tampa, FL 33602', '100 Main St, Miami, FL 33101'], ['Tampa', 'Tampa'], ['', '']];
    si.forEach(([a, b]) => assert.ok(R.mismaCasa(a, b), `${a} = ${b}`));
    no.forEach(([a, b]) => assert.ok(!R.mismaCasa(a, b), `${a} ≠ ${b}`));
});
test('tipo de equipo según la Orden de Trabajo', () => {
    assert.equal(R.equipoDeOrden({ equipos: { osmosisReversa: true, aguaCiudad: true } }), 'osmosis');
    assert.equal(R.equipoDeOrden({ equipos: { osmosisReversa: true, suavizadorCasa: true } }), 'sistema');
    assert.equal(R.equipoDeOrden(null), 'sistema');
});
test('configuración inválida se rechaza', () => {
    const base = R.CONFIG_BASE;
    assert.ok(R.validarConfig(base));
    assert.throws(() => R.validarConfig({ ...base, niveles: [{ desde: 2, monto: 5 }] }));
    assert.throws(() => R.validarConfig({ ...base, niveles: [{ desde: 1, monto: 5 }, { desde: 1, monto: 6 }] }));
    assert.throws(() => R.validarConfig({ ...base, osmosis: -1 }));
    assert.equal(R.validarConfig({ ...base, opciones: { equipo: { foto: 'javascript:alert(1)' } } }).opciones.equipo.foto, '');
});

test('recorrido completo: Luis → Pedro → María → instalación → aprobación → pago', async (t) => {
    const e = await entorno(t);
    const luis = (await e.pedir('GET', '/vendedor', null, 'u1')).enlace.split('r=')[1];
    assert.equal((await e.pedir('GET', '/enlace/' + luis)).nombre, 'Luis');
    const pedro = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO, luis);
    assert.equal(e.db.referidores[0].vendedor_id, 'u1');
    e.whatsapp.length = 0;
    assert.equal((await e.referir(pedro, { nombre: 'María López Díaz' })).status, 200);
    await new Promise(r => setTimeout(r, 30));
    assert.deepEqual(e.whatsapp.map(m => m.whatsapp).sort(), ['18135550101', '1' + PEDRO, 'grupo'].sort());
    const lead = e.db.call_center_prospectos[0];
    assert.equal(lead.fuente, 'referido'); assert.equal(lead.operador_id, 'u1');
    const maria = e.db.referidos[0], proy = e.comprar(maria, { fase_id: 'f1' });
    await e.revisar();
    let mi = await e.pedir('GET', '/mi', null, pedro);
    assert.equal(mi.referidos[0].etapa, 'En proceso'); assert.equal(mi.referidos[0].nombre, 'María L.'); assert.equal(mi.ganados, 0);
    e.whatsapp.length = 0; proy.fase_id = 'f3';
    await e.revisar(); await e.revisar(); await Promise.all([e.revisar(), e.revisar()]);
    assert.equal(e.db.referidos_premios.length, 1, 'revisar varias veces no repite el premio');
    assert.deepEqual(e.whatsapp.map(m => m.whatsapp).sort(), ['18135550101', '1' + PEDRO, 'grupo'].sort());
    mi = await e.pedir('GET', '/mi', null, pedro);
    assert.equal(mi.pendiente, 500); assert.deepEqual(mi.premios[0].puede.map(o => o.clave), ['dinero']);
    assert.ok(!/8,?000|"venta"|motivo|8135552|Oak/.test(JSON.stringify(mi)), 'el cliente no ve ventas, motivos ni contacto');
    const id = mi.premios[0].id;
    assert.equal((await e.pedir('POST', `/premios/${id}/elegir`, { opcion: 'especial' }, pedro)).status, 400);
    assert.equal((await e.pedir('POST', `/premios/${id}/pagar`, {}, 'u2')).status, 409, 'no se paga sin aprobar');
    assert.equal((await e.pedir('POST', `/premios/${id}/aprobar`, { equipo: 'sistema' }, 'u2')).status, 400, 'falta la opción');
    assert.equal((await e.pedir('POST', `/premios/${id}/elegir`, { opcion: 'dinero' }, pedro)).status, 200);
    assert.equal((await e.pedir('POST', `/premios/${id}/aprobar`, { equipo: 'sistema' }, 'u1')).status, 403, 'un vendedor no aprueba');
    assert.equal((await e.pedir('POST', `/premios/${id}/aprobar`, { equipo: 'sistema' }, 'u2')).status, 200);
    assert.equal((await e.pedir('POST', `/premios/${id}/elegir`, { opcion: 'dinero' }, pedro)).status, 409);
    e.whatsapp.length = 0;
    const pagos = await Promise.all([1, 2].map(() => e.pedir('POST', `/premios/${id}/pagar`, { referencia: 'Zelle' }, 'u2')));
    assert.deepEqual(pagos.map(p => p.status).sort(), [200, 409], 'dos clics no pagan dos veces');
    assert.equal(e.whatsapp.filter(m => m.evento === 'premio_pagado').length, 1);
    await e.revisar();
    mi = await e.pedir('GET', '/mi', null, pedro);
    assert.equal(mi.pagado, 500); assert.equal(mi.referidos[0].etapa, 'Premio ganado');
});

test('once ventas: los niveles suben sin cambiar los premios anteriores', async (t) => {
    const e = await entorno(t);
    const k = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO), enlace = k;
    for (let i = 0; i < 11; i++) await e.referir(enlace);
    e.db.referidos.forEach((r, i) => e.comprar(r, {}, i === 1 ? { osmosisReversa: true } : undefined));
    await e.revisar();
    assert.deepEqual(e.db.referidos_premios.map(p => p.monto), [500, 200, 500, 500, 500, 700, 700, 700, 700, 1000, 1000]);
    const mi = await e.pedir('GET', '/mi', null, k);
    assert.equal(mi.nivel, 3); assert.equal(mi.siguienteNivel, null); assert.equal(mi.total, 7000);
});

test('quién no cuenta: repetido, mismo teléfono, misma casa, lead o cliente previo, y la carrera', async (t) => {
    const e = await entorno(t);
    e.db.clientes_maestro.push({ id: 'viejo', telefono: '(813) 555-7001' });
    e.db.call_center_prospectos.push({ id: 'l0', telefono: '+18135557002', estado: 'rechazado' });
    const a = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO), b = await e.entrar('8135551001', 'Rosa Díaz', '9 Pine Rd, Tampa, FL 33602');
    assert.equal((await e.referir(a, { telefono: PEDRO })).codigo, 'propio');
    const casos = [{ direccion: '100 main st, tampa fl 33602' }, { telefono: '8135557001' }, { telefono: '8135557002' }];
    for (const c of casos) { const r = await e.referir(a, c); assert.equal(r.status, 200); assert.equal(r.cuenta, false); assert.equal(r.casa, !!c.direccion); assert.equal(r.motivo, undefined, 'el motivo interno no se revela'); }
    assert.ok(e.db.referidos.every(r => r.estado === 'No cuenta' && r.motivo));
    await Promise.all([e.referir(a, { telefono: '8135557777' }), e.referir(b, { telefono: '8135557777' })]);
    assert.equal(e.db.referidos.filter(r => r.telefono === '8135557777' && r.estado === 'Registrado').length, 1, 'solo gana uno');
    assert.equal(e.db.call_center_prospectos.filter(l => l.telefono === '8135557777').length, 1);
    const c = await e.entrar('8135551002', 'Raúl Paz', '3 Fir Rd, Tampa, FL 33602');
    assert.equal((await e.referir(c, { telefono: '8135557777' })).cuenta, false);
    assert.equal((await e.referir(c, { telefono: '8135557777' })).codigo, 'repetido');
});

test('12 meses, cancelados, otras líneas y dos proyectos', async (t) => {
    const e = await entorno(t);
    const enlace = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO);
    for (let i = 0; i < 5; i++) await e.referir(enlace);
    const [tarde, atiempo, cancela, solar, doble] = e.db.referidos, est = (r) => e.db.referidos.find(x => x.id === r.id).estado;
    const pa = e.comprar(atiempo, { fase_id: 'f1' }), pc = e.comprar(cancela);
    e.comprar(solar, { pipeline_id: 'ps' }); e.comprar(doble);
    e.db.proyectos_dinamicos.push({ ...e.db.proyectos_dinamicos.at(-1), id: 'segundo' });
    await e.revisar();
    assert.equal(e.db.referidos_premios.length, 3); assert.equal(est(solar), 'Registrado');
    pc.estado = 'Declinado'; await e.revisar();
    const premioC = () => e.db.referidos_premios.find(p => p.referido_id === cancela.id);
    assert.equal(premioC().estado, 'Anulado'); assert.equal(est(cancela), 'Cancelado');
    pc.estado = 'Activo'; await e.revisar(); assert.equal(premioC().estado, 'Por aprobar');
    e.reloj.ms += 370 * 864e5; e.comprar(tarde); pa.fase_id = 'f3'; await e.revisar();
    assert.equal(est(tarde), 'Vencido'); assert.equal(est(atiempo), 'Instalado', 'abrió el proyecto a tiempo aunque terminó después');
    assert.equal(e.db.referidos_premios.length, 4);
});

test('alerta de 24 horas: una sola vez y solo si nadie lo tocó', async (t) => {
    const e = await entorno(t);
    const enlace = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO);
    await e.referir(enlace); await e.referir(enlace);
    e.db.call_center_prospectos[1].historial_llamadas = [{}];
    e.reloj.ms += 23 * 36e5; await e.revisar(); assert.ok(!e.whatsapp.some(m => m.evento === 'referido_24h'));
    e.reloj.ms += 2 * 36e5; await e.revisar(); await e.revisar();
    assert.equal(e.whatsapp.filter(m => m.evento === 'referido_24h').length, 1);
});

test('acceso: código, límites y pases separados', async (t) => {
    const e = await entorno(t);
    await e.pedir('POST', '/codigo', { telefono: PEDRO });
    assert.equal((await e.pedir('POST', '/codigo', { telefono: PEDRO })).status, 429);
    const bueno = e.codigo(), malo = bueno === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) assert.equal((await e.pedir('POST', '/entrar', { telefono: PEDRO, codigo: malo })).status, 400);
    assert.equal((await e.pedir('POST', '/entrar', { telefono: PEDRO, codigo: bueno })).status, 400, 'tras 5 fallos ya no vale ni el bueno');
    e.reloj.ms += 61000; await e.pedir('POST', '/codigo', { telefono: PEDRO }); e.reloj.ms += 11 * 60000;
    assert.equal((await e.pedir('POST', '/entrar', { telefono: PEDRO, codigo: e.codigo() })).status, 400, 'vencido');
    const k = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO);
    assert.equal((await e.pedir('POST', '/entrar', { telefono: PEDRO, codigo: e.codigo() })).status, 400, 'un código sirve una vez');
    assert.ok(!JSON.stringify(e.db.referidos_codigos).includes(e.codigo()));
    for (const r of ['/admin', '/vendedor']) assert.equal((await e.pedir('GET', r, null, k)).status, 401);
    assert.equal((await e.pedir('GET', '/mi', null, 'u2')).status, 401);
    assert.equal((await e.pedir('GET', '/admin', null, 'u1')).status, 403);
    // Otro referidor no toca premios ajenos
    await e.referir(k); e.comprar(e.db.referidos[0]); await e.revisar();
    const otro = await e.entrar('8135551001', 'Rosa Díaz', '9 Pine Rd, Tampa');
    assert.equal((await e.pedir('POST', `/premios/${e.db.referidos_premios[0].id}/elegir`, { opcion: 'dinero' }, otro)).status, 404);
    assert.equal((await e.pedir('GET', '/mi', null, otro)).referidos.length, 0);
});

test('el pase de un referidor no abre la sesión del personal', () => {
    const jwt = require('jsonwebtoken'), crypto = require('crypto');
    const llave = crypto.createHmac('sha256', 's').update('referidos').digest('hex');
    assert.throws(() => jwt.verify(jwt.sign({ sub: 'u2' }, llave), 's'));
});

test('el vendedor registra en nombre del cliente y queda anotado', async (t) => {
    const e = await entorno(t);
    const r = await e.pedir('POST', '/vendedor/registrar', { referidor: { telefono: PEDRO, nombre: 'Pedro Gómez' }, referido: { nombre: 'María López', telefono: '8135558000', direccion: '5 Elm St, Tampa', acepta: true } }, 'u1');
    assert.equal(r.cuenta, true);
    assert.equal(e.db.referidos[0].registrado_por, 'u1'); assert.equal(e.db.referidos[0].registrado_por_nombre, 'Luis Pérez');
    assert.ok(await e.entrar(PEDRO), 'Pedro entra después con su teléfono, sin registrarse otra vez');
});

const TV = { nombre: 'TV 65"', foto: '/uploads/tv.jpg' };
test('premio sorpresa: solo Admin/CEO, vale el del mes en que se ganó y no cambia si ya lo escogieron', async (t) => {
    const e = await entorno(t);
    e.reloj.ms = Date.parse('2027-02-01T04:50:00Z'); // 31 de enero, 11:50 p. m. en Florida
    for (const [m, r, b] of [['PUT', '/premio-mes/2027-01', TV], ['DELETE', '/premio-mes/2027-01'], ['PUT', '/config', R.CONFIG_BASE]]) assert.equal((await e.pedir(m, r, b, 'u1')).status, 403);
    assert.equal((await e.pedir('PUT', '/premio-mes/2027-01', { nombre: 'TV' }, 'u2')).status, 400, 'falta la foto');
    for (const m of ['2026-12', '2029-01', '2027-13', 'x']) assert.equal((await e.pedir('PUT', '/premio-mes/' + m, TV, 'u2')).status, 400, m);
    assert.equal((await e.pedir('PUT', '/premio-mes/2027-01', TV, 'u2')).status, 200);
    const k = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO), enlace = k;
    for (let i = 0; i < 3; i++) await e.referir(enlace);
    e.comprar(e.db.referidos[0]); e.comprar(e.db.referidos[1], {}, { osmosisReversa: true }); await e.revisar();
    let mi = await e.pedir('GET', '/mi', null, k);
    assert.equal(mi.premioMes.nombre, 'TV 65"');
    const claves = (p) => p.puede.map(o => o.clave), de = (n) => mi.premios.find(p => p.numero === n);
    assert.deepEqual(claves(de(1)), ['dinero', 'especial']);
    assert.equal((await e.pedir('POST', `/premios/${de(1).id}/elegir`, { opcion: 'especial' }, k)).status, 200);
    await e.pedir('PUT', '/premio-mes/2027-01', { ...TV, nombre: 'Bicicleta' }, 'u2');
    e.reloj.ms += 15 * 60000; // ya es febrero en Florida, sin premio cargado
    e.comprar(e.db.referidos[2]); await e.revisar();
    mi = await e.pedir('GET', '/mi', null, k);
    assert.equal(mi.premioMes, null);
    assert.deepEqual(claves(de(3)), ['dinero'], 'febrero no tiene premio');
    assert.equal(de(1).opcion_nombre, 'TV 65"', 'lo escogido no cambia');
    assert.equal(de(2).puede[1].nombre, 'Bicicleta', 'quien ganó en enero lo puede escoger en febrero');
    assert.equal((await e.pedir('POST', `/premios/${de(3).id}/elegir`, { opcion: 'especial' }, k)).status, 400);
    assert.equal((await e.pedir('PUT', '/premio-mes/2027-01', TV, 'u2')).status, 400, 'enero ya pasó');
    // Admin corrige el equipo: paga lo del día en que se ganó, aunque cambie la configuración
    await e.pedir('PUT', '/config', { ...R.CONFIG_BASE, niveles: [{ desde: 1, monto: 9 }] }, 'u2');
    assert.equal(de(2).monto, 200);
    await e.pedir('POST', `/premios/${de(2).id}/aprobar`, { equipo: 'sistema', opcion: 'dinero' }, 'u2');
    assert.equal(e.db.referidos_premios.find(p => p.numero === 2).monto, 500);
});

test('privacidad: cada vendedor ve solo lo de su enlace; Admin y CEO ven todo', async (t) => {
    const e = await entorno(t);
    const liga = async (u) => (await e.pedir('GET', '/vendedor', null, u)).enlace.split('r=')[1];
    assert.notEqual(await liga('u1'), await liga('u3'));
    const pedro = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO, await liga('u1')), rosa = await e.entrar('8135551001', 'Rosa Díaz', '9 Pine Rd, Tampa', await liga('u3'));
    await e.referir(pedro, { nombre: 'María de Luis' }); await e.referir(rosa, { nombre: 'Juan de Marta' });
    e.db.referidos.forEach(r => e.comprar(r)); await e.revisar();
    const ve = async (u) => { const v = await e.pedir('GET', '/vendedor', null, u); return [v.referidos.map(r => r.nombre), v.referidores.map(r => r.nombre), v.admin]; };
    assert.deepEqual(await ve('u1'), [['María de Luis'], ['Pedro Gómez'], false]);
    assert.deepEqual(await ve('u3'), [['Juan de Marta'], ['Rosa Díaz'], false]);
    const v = await e.pedir('GET', '/vendedor', null, 'u1');
    assert.equal(v.referidos[0].premios[0].estado, 'Por aprobar'); assert.ok(!/venta|8000/.test(JSON.stringify(v)));
    assert.equal((await e.pedir('GET', '/admin', null, 'u2')).referidos.length, 2);
    // Registrar a nombre de alguien de otro vendedor
    const cuerpo = { referidor: { telefono: '8135551001' }, referido: { nombre: 'Otra Persona', telefono: '8135558800', direccion: '5 Elm St, Tampa', acepta: true } };
    assert.equal((await e.pedir('POST', '/vendedor/registrar', cuerpo, 'u1')).status, 403);
    assert.equal(e.db.referidos.length, 2);
    // Leads
    const [mio, ajeno] = e.db.call_center_prospectos, [luis, ana, marta] = e.db.usuarios;
    assert.ok(e.leadVisible(luis, mio)); assert.ok(!e.leadVisible(luis, ajeno)); assert.ok(e.leadVisible(marta, ajeno)); assert.ok(e.leadVisible(ana, ajeno));
    assert.ok(e.leadVisible(luis, { fuente: 'sitio_web', operador_id: 'u3' }), 'los demás leads siguen igual');
    assert.ok(e.leadVisible(luis, { fuente: 'referido', operador_id: null }), 'sin vendedor lo atiende Call Center');
});

test('solo teléfonos de EE. UU.: un +58 no entra ni se registra', async (t) => {
    for (const v of ['+58 414 123 4567', '58 0414-1234567', '0414 1234567']) assert.equal(R.tel10(v), '', v);
    assert.equal(R.tel10('+1 (813) 555-1000'), '8135551000');
    const e = await entorno(t);
    assert.equal((await e.pedir('GET', '/niveles')).venezuela, false);
    assert.equal((await e.pedir('POST', '/codigo', { telefono: '584141234567' })).status, 400);
    const k = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO);
    assert.equal((await e.referir(k, { telefono: '0424 765 4321' })).status, 400);
});

test('seguimiento: contacto, notas y proyecto desde Referidos, sin duplicar ni cruzar vendedores', async (t) => {
    const e = await entorno(t);
    const liga = (await e.pedir('GET', '/vendedor', null, 'u1')).enlace.split('r=')[1];
    const pedro = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO, liga);
    e.whatsapp.length = 0;
    await e.referir(pedro, { nombre: 'María López' });
    await new Promise(r => setTimeout(r, 30));
    const ref = e.db.referidos[0], caso = `/caso/${ref.id}`, ve = async (u, r) => (await e.pedir('GET', r, null, u)).referidos[0];
    for (const w of ['grupo', '18135550101']) {
        const m = e.whatsapp.find(x => x.whatsapp === w).texto;
        assert.ok(m.includes(`/index.html?deepScreen=referidos&referido=${ref.id}`) && m.includes(`wa.me/1${ref.telefono}`), m);
    }
    let v = await ve('u1', '/vendedor');
    assert.deepEqual([v.contactado, v.notas, v.proyecto, 'lead_id' in v], [false, '', null, false], 'la nota automática no se muestra');
    // Otro vendedor y sin sesión: nada
    for (const [u, c] of [['u3', 404], [null, 401]]) for (const a of ['seguimiento', 'proyecto']) assert.equal((await e.pedir('POST', `${caso}/${a}`, {}, u)).status, c);
    assert.equal(e.db.proyectos_dinamicos.length, 0);
    assert.equal((await e.pedir('POST', `${caso}/seguimiento`, { notas: 'Llamar el martes' }, 'u1')).status, 200);
    v = await ve('u1', '/vendedor'); assert.equal(v.notas, 'Llamar el martes'); assert.ok(v.contactado);
    assert.match(e.db.call_center_prospectos[0].notas_pre, /^Programa de referidos.*\nLlamar el martes$/s);
    // Dos clics a la vez: un solo cliente y un solo proyecto. El vendedor no puede ponerlo a nombre de otro
    e.whatsapp.length = 0;
    const [a, b] = await Promise.all([1, 2].map(() => e.pedir('POST', `${caso}/proyecto`, { responsable_id: 'u3' }, 'u1')));
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    const otra = await e.pedir('POST', `${caso}/proyecto`, {}, 'u2'); assert.equal(otra.nuevo, false);
    assert.equal(e.db.clientes_maestro.length, 1); assert.equal(e.db.proyectos_dinamicos.length, 1);
    const [cli] = e.db.clientes_maestro, [pro] = e.db.proyectos_dinamicos;
    assert.deepEqual([cli.nombre, cli.vendedor_asignado_id, cli.origen_tipo, cli.macro_estado, cli.notas], ['María López', 'u1', 'referido', 'En Proceso', 'Llamar el martes']);
    assert.deepEqual([pro.cliente_id, pro.pipeline_id, pro.fase_id, pro.responsable_id], [cli.id, 'pw', 'f1', 'u1']);
    assert.equal(e.db.call_center_prospectos[0].estado, 'aceptado');
    await e.revisar();
    const x = await ve('u2', '/admin'); assert.equal(x.estado, 'En proceso'); assert.deepEqual(x.proyecto, { id: pro.id, fase: 'Aprobación', paso: 1, pasos: 3 });
    // Termina la instalación: el premio sale como siempre
    pro.fase_id = 'f3'; await e.revisar(); assert.equal(e.db.referidos_premios.length, 1); assert.equal(e.db.referidos[0].estado, 'Instalado');
});
test('proyecto: Admin escoge quién atiende, se usa el cliente que ya exista y no aplica a quien no cuenta', async (t) => {
    const e = await entorno(t);
    const k = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO);
    await e.referir(k); await e.referir(k); await e.referir(k, { direccion: DIR_PEDRO });
    const [uno, dos, no] = e.db.referidos;
    assert.equal((await e.pedir('POST', `/caso/${uno.id}/proyecto`, {}, 'u1')).status, 404, 'sin vendedor solo lo ve administración');
    assert.equal((await e.pedir('POST', `/caso/${uno.id}/proyecto`, { responsable_id: 'u3' }, 'u2')).nuevo, true);
    assert.equal(e.db.proyectos_dinamicos[0].responsable_id, 'u3'); assert.equal(e.db.clientes_maestro[0].vendedor_asignado_nombre, 'Marta Ríos');
    e.db.clientes_maestro.push({ id: 'previo', telefono: '+1 ' + dos.telefono, vendedor_asignado_id: 'u1', departamentos_activos: ['Solar'] });
    assert.equal((await e.pedir('POST', `/caso/${dos.id}/proyecto`, {}, 'u2')).cliente_id, 'previo');
    const p = e.db.clientes_maestro.find(c => c.id === 'previo'); assert.equal(p.vendedor_asignado_id, 'u1'); assert.deepEqual(p.departamentos_activos, ['Solar', 'Water']);
    assert.equal(no.estado, 'No cuenta'); assert.equal((await e.pedir('POST', `/caso/${no.id}/proyecto`, {}, 'u2')).status, 409);
    assert.deepEqual((await e.pedir('GET', '/admin', null, 'u2')).vendedores.map(x => x.id), ['u2', 'u1', 'u3']);
});

test('enlace a un cliente: entra sin registrarse, una sola vez, y solo lo envía quien lo atiende', async (t) => {
    const e = await entorno(t), { db, reloj, whatsapp } = e;
    const otro = db.usuarios.find(u => u.id !== 'u1' && !/admin|ceo/i.test(String(u.rol)));
    db.clientes_maestro.push(
        { id: 'c1', nombre: 'Marta Díaz', telefono: '(813) 555-7001', direccion: '9 Palm Ave, Tampa, FL 33602', vendedor_asignado_id: 'u1' },
        { id: 'c2', nombre: 'Sin Dirección', telefono: '8135557002', direccion: null, vendedor_asignado_id: 'u1' },
        { id: 'c3', nombre: 'Mal Teléfono', telefono: '123', vendedor_asignado_id: 'u1' });
    const ver = (c, u) => e.pedir('GET', `/invitar/${c}`, null, u), enviar = (c, u, b = {}) => e.pedir('POST', `/invitar/${c}`, b, u);
    const accesoDe = () => whatsapp.at(-1).texto.match(/\?acceso=([\w-]+)/)[1], entrar = (acceso) => e.pedir('POST', '/acceso', { acceso });

    assert.equal((await ver('c1')).status, 401);
    assert.equal((await ver('c1', otro.id)).status, 403);
    assert.equal((await enviar('c1', otro.id)).status, 403);
    assert.equal((await enviar('c3', 'u1')).status, 400);
    assert.equal((await ver('nada', 'u1')).status, 404);
    assert.equal(db.referidores?.length || 0, 0);
    db.proyectos_dinamicos.push({ id: 'pc', cliente_id: 'c1', colaboradores: [JSON.stringify({ id: otro.id })] });
    assert.equal((await ver('c1', otro.id)).status, 200, 'colabora en su proyecto');

    assert.equal((await enviar('c1', 'u1')).status, 200);
    const r = db.referidores[0], a1 = accesoDe();
    assert.equal(whatsapp.at(-1).whatsapp, '18135557001');
    assert.equal(r.nombre, 'Marta Díaz'); assert.equal(r.vendedor_id, 'u1'); assert.equal(r.cliente_id, 'c1');
    assert.ok(!JSON.stringify(db.referidores).includes(a1), 'el acceso no se guarda en claro');
    assert.equal((await enviar('c1', 'u1')).status, 429);
    reloj.ms += 61e3;
    assert.equal((await enviar('c1', 'u2', { idioma: 'en' })).status, 200);
    const a2 = accesoDe();
    assert.match(whatsapp.at(-1).texto, /Hi Marta/);
    assert.equal((await entrar(a1)).status, 410, 'el anterior deja de servir');
    const x = await entrar(a2);
    assert.equal(x.status, 200);
    const mi = await e.pedir('GET', '/mi', null, x.token);
    assert.equal(mi.nombre, 'Marta Díaz');
    assert.equal((await entrar(a2)).status, 410, 'una sola vez');
    assert.equal((await ver('c1', 'u1')).entro, true);
    assert.equal(db.referidores.length, 1);

    // Sin dirección en su ficha: tampoco se le piden datos, ni con el enlace ni con el código
    await enviar('c2', 'u1');
    assert.equal((await entrar(accesoDe())).status, 200);
    await e.pedir('POST', '/codigo', { telefono: '8135557002' });
    const cod = whatsapp.at(-1).texto.match(/\*(\d{6})\*/)[1];
    assert.ok((await e.pedir('POST', '/entrar', { telefono: '8135557002', codigo: cod })).token);

    // Vence a los 30 días
    reloj.ms += 61e3; await enviar('c2', 'u1'); const viejo = accesoDe();
    reloj.ms += 31 * 864e5;
    assert.equal((await entrar(viejo)).status, 410);

    // Ya refería con otro vendedor: conserva el suyo
    r.vendedor_id = otro.id; await enviar('c1', 'u1');
    assert.equal(db.referidores[0].vendedor_id, otro.id);
});

test('a quien refiere solo se le pide el nombre; si es cliente, su casa sale de su ficha', async (t) => {
    const e = await entorno(t);
    const k = await e.entrar(PEDRO, 'Pedro Gómez'), enlace = k;
    assert.equal(e.db.referidores[0].direccion, null);
    assert.ok(await e.entrar(PEDRO), 'vuelve a entrar sin que le pidan nada');
    assert.equal(e.db.referidores.length, 1);
    await e.referir(enlace, { direccion: DIR_PEDRO });
    assert.equal(e.db.referidos[0].estado, 'Registrado', 'sin ficha no se puede comparar');
    e.db.clientes_maestro.push({ id: 'cp', telefono: '(813) 555-1000', direccion: DIR_PEDRO });
    await e.referir(enlace, { direccion: '100 Main St, Tampa, FL 33602' });
    assert.equal(e.db.referidos[1].motivo, 'Es la misma casa de quien refiere');
    assert.equal((await e.referir(enlace, { direccion: '' })).status, 400, 'al amigo sí se le pide');
});

test('agregar a mano: a quién se avisa, permiso obligatorio, límite diario y enlaces viejos', async (t) => {
    const e = await entorno(t), liga = (await e.pedir('GET', '/vendedor', null, 'u1')).enlace.split('r=')[1];
    const con = await e.entrar(PEDRO, 'Pedro Gómez', null, liga), sin = await e.entrar('8135551001', 'Rosa Díaz');
    const avisos = async (pase, x) => { e.whatsapp.length = 0; assert.equal((await e.referir(pase, x)).cuenta, true); await new Promise(r => setTimeout(r, 30)); return e.whatsapp.map(m => m.whatsapp).sort(); };
    assert.deepEqual(await avisos(con, { telefono: '8135559001' }), ['18135550101', '1' + PEDRO, 'grupo'].sort(), 'equipo, representante y quien refirió; nunca al amigo');
    assert.deepEqual(await avisos(sin, { telefono: '8135559002' }), ['18135551001', 'grupo'], 'sin representante: equipo y quien refirió');
    assert.match(e.whatsapp.find(m => m.whatsapp === 'grupo').texto, /sin asignar/);
    assert.equal((await e.referir(con, { acepta: false })).codigo, 'acepta');
    assert.equal((await e.referir(undefined)).status, 401);
    assert.equal((await e.referir('u1')).status, 401);
    assert.equal((await e.referir(con, { direccion: '' })).codigo, 'direccion');
    for (let i = 0; i < 19; i++) assert.equal((await e.referir(con)).status, 200);
    assert.equal((await e.referir(con)).codigo, 'dia');
    e.reloj.ms += 25 * 36e5;
    assert.equal((await e.referir(con)).status, 200);
    // El formulario público de los amigos ya no existe; el enlace viejo solo da la entrada
    const viejo = e.db.referidores[0].codigo;
    const r = await e.pedir('POST', '/registrar', { enlace: viejo, nombre: 'Ana Ruiz', telefono: '8135559003', direccion: '1 Oak Ave, Tampa', acepta: true }).catch(() => ({ status: 404 }));
    assert.equal(r.status, 404);
    assert.equal((await e.pedir('GET', '/enlace/' + viejo)).tipo, 'referidor');
    assert.equal((await e.pedir('GET', '/mi', null, con)).enlace, undefined);
});

test('pasar a prospecto: una sola ficha, sin proyecto, y el premio sigue ligado', async (t) => {
    const e = await entorno(t), liga = (await e.pedir('GET', '/vendedor', null, 'u1')).enlace.split('r=')[1];
    const pedro = await e.entrar(PEDRO, 'Pedro Gómez', DIR_PEDRO, liga), sola = await e.entrar('8135551001', 'Rosa Díaz');
    await e.referir(pedro, { nombre: 'María López' }); await e.referir(sola, { nombre: 'Juan Sosa' }); await e.referir(pedro, { nombre: 'Eva Ruiz' }); await e.referir(pedro, { direccion: DIR_PEDRO });
    const [maria, juan, eva, no] = e.db.referidos, pasar = (r, u, b = {}) => e.pedir('POST', `/caso/${r.id}/prospecto`, b, u);
    for (const [u, c] of [['u3', 404], [null, 401]]) assert.equal((await pasar(maria, u)).status, c);
    assert.equal((await pasar(no, 'u1')).status, 409);
    const dos = await Promise.all([pasar(maria, 'u1'), pasar(maria, 'u1')]);
    assert.deepEqual(dos.map(x => x.status).sort(), [200, 409]);
    assert.equal((await pasar(maria, 'u1')).nuevo, false);
    assert.equal(e.db.clientes_maestro.length, 1); assert.equal(e.db.proyectos_dinamicos.length, 0);
    const [c] = e.db.clientes_maestro;
    assert.deepEqual([c.nombre, c.macro_estado, c.vendedor_asignado_id, c.origen_nombre], ['María López', 'Prospecto', 'u1', 'Pedro Gómez']);
    assert.equal(e.db.call_center_prospectos[0].estado, 'aceptado');
    await e.revisar();
    let v = (await e.pedir('GET', '/vendedor', null, 'u1')).referidos.find(r => r.id === maria.id);
    assert.deepEqual([v.estado, v.ficha, v.cliente_id, v.proyecto], ['Registrado', 'Prospecto', c.id, null]);
    // Admin lo asigna: se avisa al vendedor y, si no tenía, queda como suyo
    e.whatsapp.length = 0;
    assert.equal((await pasar(juan, 'u2', { responsable_id: 'u3' })).nuevo, true);
    await new Promise(r => setTimeout(r, 30));
    assert.equal(e.db.referidos[1].vendedor_id, 'u3'); assert.equal(e.whatsapp.length, 1); assert.match(e.whatsapp[0].texto, /Nuevo prospecto para ti/);
    // Si ya tenía ficha, se usa esa
    e.db.clientes_maestro.push({ id: 'previa', telefono: eva.telefono, vendedor_asignado_id: 'u1', macro_estado: 'Prospecto' });
    assert.deepEqual([(await pasar(eva, 'u1')).cliente_id, e.db.clientes_maestro.length], ['previa', 3]);
    // Después el proyecto y el premio
    assert.equal((await e.pedir('POST', `/caso/${maria.id}/proyecto`, {}, 'u1')).cliente_id, c.id);
    e.db.proyectos_dinamicos[0].fase_id = 'f3'; await e.revisar();
    assert.equal(e.db.referidos_premios[0].referidor_id, e.db.referidores[0].id);
});

test('cuántos referidos tiene cada cliente: todos ven el número, cada vendedor solo sus nombres', async (t) => {
    const e = await entorno(t), liga = (await e.pedir('GET', '/vendedor', null, 'u1')).enlace.split('r=')[1];
    const pedro = await e.entrar(PEDRO, 'Pedro Gómez', null, liga);
    await e.referir(pedro, { nombre: 'De Luis' }); await e.referir(pedro, { nombre: 'De Marta' }); e.db.referidos[1].vendedor_id = 'u3';
    e.db.clientes_maestro.push({ id: 'cp', nombre: 'Pedro Gómez', telefono: PEDRO, vendedor_asignado_id: 'u1' });
    const luis = await e.pedir('GET', '/invitar/cp', null, 'u1'), ana = await e.pedir('GET', '/invitar/cp', null, 'u2');
    assert.deepEqual([luis.referidos, luis.lista.map(x => x.nombre)], [2, ['De Luis']]);
    assert.equal(ana.lista.length, 2);
    const [f] = (await e.pedir('GET', '/vendedor', null, 'u1')).referidores;
    assert.deepEqual([f.referidos, f.ganados, f.nivel], [2, 0, 1]);
});
