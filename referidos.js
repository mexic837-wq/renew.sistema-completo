// ══════════════════════════════════════════════════════════════════════════════
// PROGRAMA DE REFERIDOS — tablas en supabase_referidos.sql
//   - Refiere cualquier persona: entra en referidos.html con su teléfono y un código de WhatsApp.
//   - Su pase es distinto al del personal: no abre ninguna otra ruta del sistema, ni al revés.
//   - El premio nace cuando el proyecto de agua queda terminado; uno por proyecto.
//   - Las fases se guardan desde varias pantallas, así que una revisión cada 10 minutos compara
//     referidos con proyectos en vez de depender de un solo botón.
// server.js le pasa lo que ya existe (base, sesión, reglas de proyecto) con iniciarReferidos().
// ══════════════════════════════════════════════════════════════════════════════
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const MIN = 60 * 1000, HORA = 60 * MIN, DIA = 24 * HORA;
const CODIGO_VIGENCIA = 10 * MIN, CODIGO_INTENTOS = 5, CODIGO_ESPERA = MIN, CODIGO_POR_HORA = 5;
const POR_DIA = 20; // personas que puede agregar al día quien refiere
const MISMA_CASA = 'Es la misma casa de quien refiere';
const CONFIG_BASE = {
    niveles: [{ desde: 1, monto: 500 }, { desde: 6, monto: 700 }, { desde: 10, monto: 1000 }],
    osmosis: 200,
    opciones: {
        equipo: { activo: false, nombre: '', nombre_en: '', descripcion: '', descripcion_en: '', foto: '', desde: 1 },
    },
};
const VIVOS = ['Registrado', 'En proceso', 'Instalado', 'Premio ganado', 'Cancelado'];

// ── Reglas puras (se prueban en scripts/test_referidos.js) ─────────────────────
const texto = (v, max = 160) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const sinAcentos = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Con true acepta celulares de Venezuela (+58) para pruebas del equipo. En false, solo EE. UU.
const PRUEBAS_VENEZUELA = false;

/** Teléfono de EE. UU. en 10 dígitos (o de Venezuela como 58 + 10 dígitos), o '' si no es válido. */
function tel10(v) {
    let d = String(v || '').replace(/\D/g, '');
    const ve = PRUEBAS_VENEZUELA && d.match(/^(?:580?|0)(4\d{9})$/); // 58 414…, 58 0414… o 0414…
    if (ve) return '58' + ve[1];
    if (d.length === 11 && d[0] === '1') d = d.slice(1);
    return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) ? d : '';
}

/** Número completo para WhatsApp. */
const conPais = (t) => (t.length === 12 ? t : '1' + t);
const legible = (t) => (t.length === 12 ? t.replace(/^58(\d{3})(\d{3})(\d{4})$/, '+58 $1 $2 $3') : t.replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3'));
// Lo que el sistema anota solo al crear el lead; se conserva, pero no se muestra como nota de seguimiento
const NOTA_AUTO = /^Programa de referidos\.[^\n]*Contactar en menos de 24 horas\.\s*/;

const VIAS = { street: 'st', avenue: 'ave', av: 'ave', road: 'rd', drive: 'dr', lane: 'ln', court: 'ct', circle: 'cir', boulevard: 'blvd', place: 'pl', terrace: 'ter', trail: 'trl', parkway: 'pkwy', highway: 'hwy', north: 'n', south: 's', east: 'e', west: 'w', northwest: 'nw', northeast: 'ne', southwest: 'sw', southeast: 'se', apartment: 'apt', unit: 'apt', suite: 'apt', ste: 'apt', '#': 'apt' };
/** { calle, apto, zip } comparables aunque se escriban distinto ("123 Main Street" = "123 main st"). */
function partesDireccion(dir) {
    const limpia = sinAcentos(dir).replace(/#/g, ' # ');
    const zip = (limpia.match(/(?:^|[\s,])(\d{5})(?:-\d{4})?\s*(?:,?\s*(?:usa|us|united states))?\s*$/) || [])[1] || '';
    const pal = (s) => s.replace(/[^a-z0-9#\s]/g, ' ').split(/\s+/).filter(Boolean).map(p => VIAS[p] || p);
    const trozos = limpia.split(',');
    const calle = pal(trozos[0]);
    let i = calle.indexOf('apt'), apto = i > 0 ? calle.slice(i + 1).filter(p => p !== 'apt').join('') : '';
    if (i < 0 && trozos[1]) { // "123 Main St, Apt 4, Tampa"
        const s = pal(trozos[1]);
        if (s[0] === 'apt') apto = s.filter(p => p !== 'apt').join('');
    }
    const base = (i > 0 ? calle.slice(0, i) : calle).filter(p => p !== zip || p === calle[0]);
    return { calle: base.join(' '), apto, zip };
}
function mismaCasa(a, b) {
    const x = partesDireccion(a), y = partesDireccion(b);
    if (!/^\d+\s+\S/.test(x.calle) || !/^\d+\s+\S/.test(y.calle)) return false; // sin número no se puede comparar
    if (x.zip && y.zip && x.zip !== y.zip) return false;
    if (x.apto !== y.apto) return false;
    // Sin comas, la ciudad queda pegada a la calle: basta con que una empiece igual que la otra
    const [corta, larga] = [x.calle, y.calle].sort((m, n) => m.length - n.length);
    return larga === corta || (corta.split(' ').length >= 3 && larga.startsWith(corta + ' '));
}

const nivelesOrdenados = (cfg) => [...cfg.niveles].sort((a, b) => a.desde - b.desde);
/** Nivel (1, 2, 3…) y monto del premio número n. Los anteriores no cambian al subir. */
function nivelDe(n, cfg = CONFIG_BASE) {
    const niveles = nivelesOrdenados(cfg);
    let i = 0;
    niveles.forEach((x, k) => { if (n >= x.desde) i = k; });
    return { nivel: i + 1, desde: niveles[i].desde, monto: Number(niveles[i].monto), siguiente: niveles[i + 1] || null };
}
const montoPremio = (n, equipo, cfg = CONFIG_BASE) => (equipo === 'osmosis' ? Number(cfg.osmosis) : nivelDe(n, cfg).monto);

/** 'osmosis' solo si la Orden de Trabajo marca ósmosis y ningún otro sistema. Admin lo confirma al aprobar. */
function equipoDeOrden(orden) {
    const e = (orden && orden.equipos) || {};
    const ro = !!(e.osmosisReversa || e.osmosisReverso);
    const otro = !!(e.suavizadorCasa || e.suavizadorCasa_entera || e.aguaPozo || e.otro || e.otros || e.otro_texto);
    return ro && !otro ? 'osmosis' : 'sistema';
}
function ventaDeOrden(orden) {
    const n = parseFloat(String(orden?.finanzas?.precioContado ?? '').replace(/[^0-9.]/g, ''));
    return n > 0 ? n : null;
}

function validarConfig(b) {
    const niveles = (Array.isArray(b?.niveles) ? b.niveles : []).map(x => ({ desde: parseInt(x.desde, 10), monto: Number(x.monto) })).sort((x, y) => x.desde - y.desde);
    if (!niveles.length || niveles.length > 6) throw new Error('Debe haber entre 1 y 6 niveles');
    if (niveles[0].desde !== 1) throw new Error('El primer nivel debe empezar en 1');
    niveles.forEach((x, i) => {
        if (!Number.isInteger(x.desde) || (i && x.desde <= niveles[i - 1].desde)) throw new Error('Cada nivel debe empezar en un número mayor que el anterior');
        if (!(x.monto >= 0 && x.monto <= 100000)) throw new Error('Revisa los montos de los niveles');
    });
    const osmosis = Number(b.osmosis);
    if (!(osmosis >= 0 && osmosis <= 100000)) throw new Error('Revisa el monto de ósmosis inversa');
    const o = b.opciones?.equipo || {};
    const equipo = { activo: !!o.activo, ...fichaPremio(o), desde: Math.max(1, parseInt(o.desde, 10) || 1) };
    if (equipo.activo && !equipo.nombre) throw new Error('Escribe el nombre del equipo antes de activarlo');
    return { niveles, osmosis, opciones: { equipo } };
}
function fichaPremio(o) {
    const foto = texto(o?.foto, 500);
    return {
        nombre: texto(o?.nombre, 80), nombre_en: texto(o?.nombre_en, 80), descripcion: texto(o?.descripcion, 240), descripcion_en: texto(o?.descripcion_en, 240),
        foto: /^(https:\/\/|\/(api|uploads|assets)\/)[^"'()\s]+$/.test(foto) ? foto : '',
    };
}
/** Mes 'AAAA-MM' de un momento, en hora de Florida. */
const mesDe = (f) => new Date(f).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).slice(0, 7);

// Código fijo del enlace de cada vendedor: sale de su id, así un QR impreso no caduca
const codigoVendedor = (id) => 'V' + crypto.createHash('sha256').update('renew-referidos:' + id).digest('hex').slice(0, 9).toUpperCase();
const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUWXYZ'; // sin 0/O, 1/I/L ni V (reservada a vendedores)
const codigoNuevo = () => Array.from({ length: 7 }, () => ALFABETO[crypto.randomInt(ALFABETO.length)]).join('');
const nuevoId = (p) => `${p}_${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`;
const nombreCorto = (n) => { const p = texto(n, 60).split(' ').filter(Boolean); return p.length > 1 ? `${p[0]} ${p[1][0].toUpperCase()}.` : (p[0] || ''); };

// ── Textos que recibe el referidor ─────────────────────────────────────────────
const dolares = (n) => '$' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const TXT = {
    es: {
        codigo: (c) => `*Renew Referidos*\nTu código es *${c}*. Vence en 10 minutos.\n\nNo lo compartas con nadie: Renew nunca te lo va a pedir.`,
        registrado: (n) => `*¡Tienes un nuevo referido!*\nAgregaste a ${n} El equipo Renew le va a contactar en menos de 24 horas.\n\nSigue su avance aquí:`,
        ganado: (n, m, sube) => `*¡Ganaste un premio!*\nLa instalación de ${n} está completa y tu recompensa es de *${dolares(m)}*.${sube ? `\n\n*Subiste al nivel ${sube.nivel}:* tu próximo referido vale ${dolares(sube.monto)}.` : ''}\n\nEntra y escoge cómo la quieres recibir:`,
        invitar: (n, m, url) => `*Renew Referidos*\nHola ${n}, ya tienes tu panel para recomendar Renew Water. Ganas hasta *${m}* por cada persona que instale su sistema.\n\n*Entra aquí, sin registrarte:*\n${url}\n\nDentro de tu panel agregas a las personas que quieras recomendar: su nombre, teléfono y dirección. Este acceso es solo tuyo, no lo reenvíes.`,
        pagado: (q) => `*Tu premio fue entregado*\n${q}\n\n¡Gracias por recomendar Renew! Míralo aquí:`,
    },
    en: {
        codigo: (c) => `*Renew Referrals*\nYour code is *${c}*. It expires in 10 minutes.\n\nDo not share it with anyone: Renew will never ask for it.`,
        registrado: (n) => `*You have a new referral!*\nYou added ${n} The Renew team will reach out within 24 hours.\n\nFollow their progress here:`,
        ganado: (n, m, sube) => `*You earned a reward!*\n${n}'s installation is complete and your reward is *${dolares(m)}*.${sube ? `\n\n*You reached level ${sube.nivel}:* your next referral is worth ${dolares(sube.monto)}.` : ''}\n\nSign in and choose how to receive it:`,
        invitar: (n, m, url) => `*Renew Referrals*\nHi ${n}, your dashboard to recommend Renew Water is ready. You earn up to *${m}* for each person who installs their system.\n\n*Open it here, no sign-up needed:*\n${url}\n\nInside your dashboard you add the people you want to recommend: their name, phone and address. This access is only for you, please do not forward it.`,
        pagado: (q) => `*Your reward has been delivered*\n${q}\n\nThank you for recommending Renew! See it here:`,
    },
};

class ErrorVisible extends Error { constructor(msg, status = 400, extra = {}) { super(msg); this.status = status; this.extra = extra; } }

/** La página se ve como /referidos. Va antes de express.static, que la entrega con sus cabeceras. */
function direccionPagina(app) {
    const ir = (req, res) => res.redirect(302, '/referidos' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''));
    app.get('/', (req, res, next) => (/^referidos\./i.test(req.hostname || '') ? ir(req, res) : next()));
    app.get('/referidos.html', ir); // enlaces y QR que ya se compartieron
    app.get('/referidos', (req, res, next) => {
        if (req.path.endsWith('/')) return ir(req, res);
        req.url = req.url.replace(/^[^?]*/, '/referidos.html');
        next();
    });
}

function iniciarReferidos({ app, supabase, cron, requiereSesion, esAdmin, nombreUsr, terminado, authSecret, publicBaseUrl, enviarWhatsApp, grupoAdmin, asignacion = () => null, ahora = () => Date.now() }) {
    // Llave propia: un pase de referidor no vale en requiereSesion y el del personal no vale aquí
    const LLAVE = crypto.createHmac('sha256', authSecret).update('referidos').digest('hex');
    const PAGINA = (process.env.REFERIDOS_URL || `${publicBaseUrl}/referidos`).replace(/\/$/, '');
    const APP = `${publicBaseUrl}/index.html`;
    const iso = (ms = ahora()) => new Date(ms).toISOString();
    const enlaceDe = (codigo) => `${PAGINA}?r=${codigo}`;
    const T = (r) => TXT[r?.idioma === 'en' ? 'en' : 'es'];

    const ok = ({ data, error }) => { if (error) throw error; return data; };
    // Lee una tabla completa por páginas (la base puede limitar las filas por consulta)
    async function todas(tabla, columnas, filtro = (q) => q) {
        const filas = [];
        for (let i = 0; ; i += 1000) {
            const pagina = ok(await filtro(supabase.from(tabla).select(columnas)).order('id').range(i, i + 999)) || [];
            filas.push(...pagina);
            if (pagina.length < 1000) return filas;
        }
    }
    async function porIds(tabla, columnas, campo, ids) {
        const unicos = [...new Set(ids.filter(Boolean).map(String))], filas = [];
        for (let i = 0; i < unicos.length; i += 150) filas.push(...(ok(await supabase.from(tabla).select(columnas).in(campo, unicos.slice(i, i + 150))) || []));
        return filas;
    }
    const uno = async (tabla, campo, valor) => ok(await supabase.from(tabla).select('*').eq(campo, valor).maybeSingle());

    async function config() {
        const f = await uno('referidos_config', 'id', 'general');
        const d = f?.datos || {};
        return {
            ...CONFIG_BASE, ...d,
            opciones: {
                equipo: { ...CONFIG_BASE.opciones.equipo, ...(d.opciones?.equipo || {}) },
            },
        };
    }

    const ruta = (fn) => async (req, res) => {
        try { await fn(req, res); } catch (e) {
            if (e instanceof ErrorVisible) return res.status(e.status).json({ error: e.message, ...e.extra });
            console.error('[REFERIDOS]', req.method, req.path, e.message);
            const falta = /referid/.test(e.message || '') && /(does not exist|schema cache|find the table)/i.test(e.message);
            res.status(500).json({ error: falta && req.usuario ? 'Falta actualizar las tablas de referidos en Supabase (supabase_referidos.sql)' : 'No se pudo completar. Intenta de nuevo.', codigo: 'servidor' });
        }
    };

    // Freno por IP. Se toma la última dirección de x-forwarded-for (la que anota el proxy; el resto lo puede inventar el visitante)
    const visitas = new Map();
    function frenar(req, clave, max, ventana = HORA) {
        const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',').pop().trim();
        const k = `${clave}|${ip}`, t = ahora();
        const v = visitas.get(k);
        if (!v || t - v.desde > ventana) visitas.set(k, { desde: t, n: 1 });
        else if (++v.n > max) throw new ErrorVisible('Demasiados intentos. Espera un rato e inténtalo de nuevo.', 429, { codigo: 'limite' });
        if (visitas.size > 5000) for (const [q, x] of visitas) if (t - x.desde > ventana) visitas.delete(q);
    }

    // Avisos: nunca detienen lo que se está guardando
    async function avisar(evento, mensajes) {
        const lista = mensajes.filter(m => m && m.whatsapp && m.texto);
        if (!lista.length) return false;
        try { return await enviarWhatsApp(evento, lista); } catch (e) { console.error('[REFERIDOS] WhatsApp:', e.message); return false; }
    }
    const alReferidor = (r, txt) => ({ nombre: r.nombre, whatsapp: conPais(r.telefono), texto: `${txt}\n${PAGINA}` });
    // Los avisos al equipo abren la sección Referidos y, si se trata de uno, su ficha
    const enSistema = (ref, ver) => `\n\n*Abrir en el sistema:*\n${APP}?deepScreen=referidos${ref ? `&referido=${encodeURIComponent(ref)}` : ''}${ver ? `&ver=${ver}` : ''}`;
    const alEquipo = (txt, ref, ver) => ({ nombre: 'Administración', whatsapp: grupoAdmin, texto: txt + enSistema(ref, ver) });
    async function alVendedor(id, txt, ref) {
        if (!id) return null;
        const v = ok(await supabase.from('usuarios').select('id, nombre, apellido, telefono, is_suspended').eq('id', id).maybeSingle());
        const t = tel10(v?.telefono);
        return v && !v.is_suspended && t ? { nombre: nombreUsr(v), whatsapp: conPais(t), texto: txt + enSistema(ref) } : null;
    }

    async function vendedorActivo(id) {
        if (!id) return null;
        const v = ok(await supabase.from('usuarios').select('id, nombre, apellido, is_suspended').eq('id', id).maybeSingle());
        return v && !v.is_suspended ? v : null;
    }
    async function vendedorPorCodigo(codigo) {
        if (!/^V[0-9A-F]{9}$/.test(codigo)) return null;
        return (await todas('usuarios', 'id, nombre, apellido, is_suspended')).find(u => !u.is_suspended && codigoVendedor(u.id) === codigo) || null;
    }
    const limpiarCodigo = (c) => String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 12);

    // ── Acceso del referidor ─────────────────────────────────────────────────
    const hashCodigo = (tel, c) => crypto.createHmac('sha256', LLAVE).update(`${tel}:${c}`).digest('hex');
    const pase = (datos, dura) => jwt.sign(datos, LLAVE, { expiresIn: dura });
    function leerPase(req, tipo) {
        const cab = req.headers.authorization || '';
        try {
            const d = jwt.verify(cab.startsWith('Bearer ') ? cab.slice(7) : '', LLAVE);
            if (d.tipo === tipo) return d;
        } catch (e) { /* abajo */ }
        throw new ErrorVisible('Tu sesión expiró. Entra de nuevo con tu teléfono.', 401, { codigo: 'sesion' });
    }
    async function referidorDe(req) {
        const d = leerPase(req, 'referidor');
        const r = await uno('referidores', 'id', d.sub);
        if (!r) throw new ErrorVisible('Tu sesión expiró. Entra de nuevo con tu teléfono.', 401, { codigo: 'sesion' });
        return r;
    }

    app.post('/api/referidos/codigo', ruta(async (req, res) => {
        frenar(req, 'codigo', 12);
        const tel = tel10(req.body?.telefono);
        if (!tel) throw new ErrorVisible('Escribe un teléfono válido de 10 dígitos.', 400, { codigo: 'telefono' });
        const t = ahora(), previo = await uno('referidos_codigos', 'telefono', tel);
        const mismaVentana = previo && t - new Date(previo.ventana_desde).getTime() < HORA;
        if (previo?.codigo_hash && t - new Date(previo.ultimo_envio).getTime() < CODIGO_ESPERA) throw new ErrorVisible('Espera un minuto para pedir otro código.', 429, { codigo: 'espera' });
        if (mismaVentana && previo.envios >= CODIGO_POR_HORA) throw new ErrorVisible('Pediste muchos códigos. Intenta de nuevo en una hora.', 429, { codigo: 'limite' });
        const codigo = String(crypto.randomInt(1000000)).padStart(6, '0');
        ok(await supabase.from('referidos_codigos').upsert({
            telefono: tel, codigo_hash: hashCodigo(tel, codigo), expira_en: iso(t + CODIGO_VIGENCIA), intentos: 0,
            envios: mismaVentana ? previo.envios + 1 : 1, ventana_desde: mismaVentana ? previo.ventana_desde : iso(t), ultimo_envio: iso(t),
        }, { onConflict: 'telefono' }));
        const enviado = await avisar('codigo_acceso', [{ nombre: '', whatsapp: conPais(tel), texto: TXT[req.body?.idioma === 'en' ? 'en' : 'es'].codigo(codigo) }]);
        if (!enviado) {
            ok(await supabase.from('referidos_codigos').update({ codigo_hash: null }).eq('telefono', tel)); // puede reintentar sin esperar
            throw new ErrorVisible('No pudimos enviar el código por WhatsApp. Intenta de nuevo en un momento.', 502, { codigo: 'whatsapp' });
        }
        res.json({ ok: true });
    }));

    app.post('/api/referidos/entrar', ruta(async (req, res) => {
        frenar(req, 'entrar', 40);
        const tel = tel10(req.body?.telefono), codigo = String(req.body?.codigo || '').replace(/\D/g, '');
        const malo = new ErrorVisible('El código no es correcto o ya venció.', 400, { codigo: 'codigo' });
        const f = tel && codigo.length === 6 ? await uno('referidos_codigos', 'telefono', tel) : null;
        if (!f?.codigo_hash || new Date(f.expira_en).getTime() < ahora() || f.intentos >= CODIGO_INTENTOS) throw malo;
        // Se anota el intento antes de comparar; si otro intento ganó la carrera, este no cuenta como válido
        const anotado = ok(await supabase.from('referidos_codigos').update({ intentos: f.intentos + 1 }).eq('telefono', tel).eq('intentos', f.intentos).eq('codigo_hash', f.codigo_hash).select('telefono'));
        if (!anotado?.length) throw malo;
        if (!crypto.timingSafeEqual(Buffer.from(hashCodigo(tel, codigo)), Buffer.from(f.codigo_hash))) throw malo;
        ok(await supabase.from('referidos_codigos').update({ codigo_hash: null }).eq('telefono', tel));
        const r = await uno('referidores', 'telefono', tel);
        if (r) return res.json({ token: pase({ sub: r.id, tipo: 'referidor' }, '90d') });
        res.json({ nuevo: true, registro: pase({ tel, tipo: 'registro' }, '30m') });
    }));

    async function crearReferidor({ nombre, telefono, direccion, idioma, vendedor, creadoPor }) {
        for (let i = 0; i < 5; i++) {
            const fila = {
                id: nuevoId('rfr'), nombre, telefono, direccion: direccion || null, codigo: codigoNuevo(), idioma: idioma === 'en' ? 'en' : 'es',
                vendedor_id: vendedor ? String(vendedor.id) : null, vendedor_nombre: vendedor ? nombreUsr(vendedor) : null, creado_por: creadoPor || null, created_at: iso(),
            };
            const { error } = await supabase.from('referidores').insert(fila);
            if (!error) return fila;
            if (error.code !== '23505') throw error;
            const ya = await uno('referidores', 'telefono', telefono);
            if (ya) return ya; // lo creó otra pestaña; si no, chocó el código y se intenta con otro
        }
        throw new Error('No se pudo crear el código del referidor');
    }

    app.post('/api/referidos/perfil', ruta(async (req, res) => {
        const { tel } = leerPase(req, 'registro');
        const nombre = texto(req.body?.nombre, 80);
        if (nombre.length < 3) throw new ErrorVisible('Escribe tu nombre completo.', 400, { codigo: 'nombre' });
        const idioma = req.body?.idioma === 'en' ? 'en' : 'es';
        // Llega por el enlace de un vendedor, o por el de otro referidor (hereda su vendedor)
        const codigo = limpiarCodigo(req.body?.enlace);
        const vendedor = codigo ? (await vendedorPorCodigo(codigo) || await vendedorActivo((await uno('referidores', 'codigo', codigo))?.vendedor_id)) : null;
        let r = await uno('referidores', 'telefono', tel);
        if (r) {
            const cambios = { nombre, idioma };
            if (!r.vendedor_id && vendedor) Object.assign(cambios, { vendedor_id: String(vendedor.id), vendedor_nombre: nombreUsr(vendedor) });
            ok(await supabase.from('referidores').update(cambios).eq('id', r.id));
        } else {
            r = await crearReferidor({ nombre, telefono: tel, idioma, vendedor });
            avisar('referidor_nuevo', [await alVendedor(r.vendedor_id, `*Nuevo referidor*\n${nombre} se unió al programa de referidos con tu enlace.`)]);
        }
        res.json({ token: pase({ sub: r.id, tipo: 'referidor' }, '90d') });
    }));

    // ── Acceso personal de un cliente: lo envía el equipo y entra sin registrarse ──
    const hashAcceso = (a) => crypto.createHmac('sha256', LLAVE).update('acceso:' + a).digest('hex');
    /** Sus datos salen de la plataforma. Si ya refería (por su teléfono o su ficha), es el mismo referidor. */
    async function clienteParaInvitar(req) {
        const c = await uno('clientes_maestro', 'id', String(req.params.cliente)), yo = String(req.usuario.id);
        if (!c) throw new ErrorVisible('No se encontró el cliente', 404);
        const idColab = (x) => { try { x = typeof x === 'string' ? JSON.parse(x) : x; } catch (e) { /* ya es el id */ } return String(x?.id ?? x ?? ''); };
        const atiende = esAdmin(req.usuario) || String(c.vendedor_asignado_id || '').split(',').some(x => x.trim() === yo)
            || (ok(await supabase.from('proyectos_dinamicos').select('*').eq('cliente_id', c.id)) || []).some(p =>
                [p.responsable_id, p.asignado_a, p.vendedor_id].some(x => String(x ?? '') === yo) || (Array.isArray(p.colaboradores) && p.colaboradores.some(x => idColab(x) === yo)));
        if (!atiende) throw new ErrorVisible('Solo puede enviarlo quien atiende a este cliente, un Admin o el CEO.', 403);
        const tel = tel10(c.telefono), nombre = texto(c.nombre, 80);
        if (!tel) throw new ErrorVisible('El teléfono de este cliente no es válido. Corrígelo en sus datos e intenta de nuevo.');
        if (!nombre) throw new ErrorVisible('A este cliente le falta el nombre.');
        const r = await uno('referidores', 'telefono', tel) || ok(await supabase.from('referidores').select('*').eq('cliente_id', c.id).limit(1))?.[0] || null;
        // Conserva su vendedor si ya tenía uno; si no, lo atiende el representante del cliente
        const vendedor = await vendedorActivo(r?.vendedor_id) || await vendedorActivo(String(c.vendedor_asignado_id || '').split(',')[0].trim());
        return { c, tel, nombre, r, vendedor };
    }
    const invitacion = async (nombre, url) => {
        const cfg = await config(), max = dolares(Math.max(...cfg.niveles.map(n => Number(n.monto)))), corto = nombre.split(' ')[0];
        return { es: TXT.es.invitar(corto, max, url), en: TXT.en.invitar(corto, max, url) };
    };
    app.get('/api/referidos/invitar/:cliente', requiereSesion(), ruta(async (req, res) => {
        const { tel, nombre, r, vendedor } = await clienteParaInvitar(req);
        const suyos = (r ? await todas('referidos', '*', q => q.eq('referidor_id', r.id)) : []).filter(x => x.estado !== 'No cuenta');
        const casos = await conSeguimiento(suyos.filter(x => esAdmin(req.usuario) || x.vendedor_id === String(req.usuario.id)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))));
        res.json({
            telefono: tel, idioma: r?.idioma === 'en' ? 'en' : 'es', vendedor: vendedor ? nombreUsr(vendedor) : '', mensajes: await invitacion(nombre, PAGINA),
            enviado_en: r?.invitado_en || null, enviado_por: r?.invitado_por || '', ya: !!r, entro: !!(r?.invitado_en && !r.acceso_hash), referidos: suyos.length,
            lista: casos.map(x => ({ id: x.id, nombre: x.nombre, estado: x.estado, contactado: x.contactado, cliente_id: x.cliente_id, proyecto: x.proyecto, created_at: x.created_at })), // solo los que puede ver quien pregunta
        });
    }));
    app.post('/api/referidos/invitar/:cliente', requiereSesion(), ruta(async (req, res) => {
        const { c, tel, nombre, r: previo, vendedor } = await clienteParaInvitar(req);
        if (previo?.invitado_en && ahora() - new Date(previo.invitado_en).getTime() < CODIGO_ESPERA) throw new ErrorVisible('Se le acaba de enviar. Espera un minuto para enviarlo otra vez.', 429);
        const idioma = req.body?.idioma === 'en' ? 'en' : 'es', direccion = texto(c.direccion, 200);
        const r = previo || await crearReferidor({ nombre, telefono: tel, direccion, idioma, vendedor, creadoPor: String(req.usuario.id) });
        const acceso = crypto.randomBytes(24).toString('base64url');
        ok(await supabase.from('referidores').update({
            telefono: tel, cliente_id: r.cliente_id || c.id, idioma, direccion: r.direccion || direccion || null, acceso_hash: hashAcceso(acceso), acceso_expira: iso(ahora() + 30 * DIA),
            invitado_en: iso(), invitado_por: nombreUsr(req.usuario), ...(!r.vendedor_id && vendedor ? { vendedor_id: String(vendedor.id), vendedor_nombre: nombreUsr(vendedor) } : {}),
        }).eq('id', r.id));
        const textos = await invitacion(nombre, `${PAGINA}?acceso=${acceso}`);
        if (!await avisar('invitar_cliente', [{ nombre, whatsapp: conPais(tel), texto: textos[idioma] }])) {
            // El acceso anterior vuelve a quedar como estaba y se puede reintentar sin esperar
            ok(await supabase.from('referidores').update({ acceso_hash: r.acceso_hash || null, acceso_expira: r.acceso_expira || null, invitado_en: r.invitado_en || null, invitado_por: r.invitado_por || null }).eq('id', r.id));
            throw new ErrorVisible('No se pudo enviar por WhatsApp. Intenta de nuevo en un momento.', 502);
        }
        res.json({ ok: true });
    }));
    // Sirve una sola vez: si lo reenvía después de entrar, la otra persona no ve su panel
    app.post('/api/referidos/acceso', ruta(async (req, res) => {
        frenar(req, 'acceso', 30);
        const a = String(req.body?.acceso || ''), malo = new ErrorVisible('Este acceso ya se usó o venció. Entra con tu teléfono.', 410, { codigo: 'acceso' });
        if (!/^[\w-]{32}$/.test(a)) throw malo;
        const h = hashAcceso(a), r = await uno('referidores', 'acceso_hash', h);
        if (!r || new Date(r.acceso_expira).getTime() < ahora()) throw malo;
        if (!ok(await supabase.from('referidores').update({ acceso_hash: null, acceso_expira: null }).eq('id', r.id).eq('acceso_hash', h).select('id'))?.length) throw malo;
        res.json({ token: pase({ sub: r.id, tipo: 'referidor' }, '90d'), idioma: r.idioma });
    }));

    app.put('/api/referidos/idioma', ruta(async (req, res) => {
        const r = await referidorDe(req);
        ok(await supabase.from('referidores').update({ idioma: req.body?.idioma === 'en' ? 'en' : 'es' }).eq('id', r.id));
        res.json({ ok: true });
    }));

    // ── Premio sorpresa de cada mes ──────────────────────────────────────────
    const premiosMes = async () => new Map((ok(await supabase.from('referidos_premios_mes').select('*').order('mes')) || []).map(m => [m.mes, m]));
    const mesActual = (meses) => { const m = meses.get(mesDe(ahora())); return m ? { mes: m.mes, ...fichaPremio(m) } : null; };
    // Lo que puede escoger quien ganó: el equipo según su nivel y el premio del mes en que ganó
    function opcionesPara(p, cfg, meses) {
        const ops = [{ clave: 'dinero', nombre: 'Dinero' }], e = cfg.opciones.equipo, m = meses.get(p.mes || mesDe(p.created_at));
        if (m) ops.push({ clave: 'especial', ...fichaPremio(m) });
        if (e.activo && p.numero >= e.desde) ops.push({ clave: 'equipo', ...fichaPremio(e) });
        return ops;
    }

    app.get('/api/referidos/mi', ruta(async (req, res) => {
        const r = await referidorDe(req);
        const [cfg, meses, refs, premios] = await Promise.all([
            config(), premiosMes(),
            todas('referidos', 'id, nombre, estado, created_at', q => q.eq('referidor_id', r.id)),
            todas('referidos_premios', '*', q => q.eq('referidor_id', r.id)),
        ]);
        const validos = premios.filter(p => p.estado !== 'Anulado');
        const ganados = validos.length, actual = nivelDe(ganados + 1, cfg); // el nivel es lo que vale su próximo referido
        const suma = (estados) => validos.filter(p => estados.includes(p.estado)).reduce((s, p) => s + Number(p.monto), 0);
        res.json({
            nombre: r.nombre, idioma: r.idioma, vendedor: r.vendedor_nombre || '',
            ganados, nivel: actual.nivel, proximoMonto: actual.monto,
            siguienteNivel: actual.siguiente ? { ...actual.siguiente, faltan: actual.siguiente.desde - 1 - ganados } : null,
            niveles: nivelesOrdenados(cfg), osmosis: Number(cfg.osmosis),
            total: suma(['Por aprobar', 'Aprobado', 'Pagado']), pagado: suma(['Pagado']), pendiente: suma(['Por aprobar', 'Aprobado']),
            premioMes: mesActual(meses),
            // Solo nombre corto y etapa simple: nunca crédito, montos de venta ni motivos
            referidos: refs.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(x => ({
                id: x.id, nombre: nombreCorto(x.nombre), fecha: x.created_at,
                etapa: ['Cancelado', 'Vencido', 'No cuenta'].includes(x.estado) ? 'Cerrado' : x.estado,
            })),
            premios: validos.sort((a, b) => b.numero - a.numero).map(p => ({
                id: p.id, numero: p.numero, nombre: nombreCorto(refs.find(x => x.id === p.referido_id)?.nombre), equipo: p.equipo, monto: Number(p.monto),
                estado: p.estado, opcion: p.opcion, opcion_nombre: p.opcion_nombre, puede: opcionesPara(p, cfg, meses), fecha: p.created_at,
            })),
        });
    }));

    app.post('/api/referidos/premios/:id/elegir', ruta(async (req, res) => {
        const r = await referidorDe(req);
        const p = await uno('referidos_premios', 'id', req.params.id);
        if (!p || p.referidor_id !== r.id) throw new ErrorVisible('No encontramos ese premio.', 404);
        const op = opcionesPara(p, await config(), await premiosMes()).find(o => o.clave === req.body?.opcion);
        if (!op) throw new ErrorVisible('Esa opción no está disponible.');
        const f = ok(await supabase.from('referidos_premios').update({ opcion: op.clave, opcion_nombre: op.nombre }).eq('id', p.id).eq('estado', 'Por aprobar').select('id'));
        if (!f?.length) throw new ErrorVisible('Este premio ya está en proceso de entrega y no se puede cambiar.', 409, { codigo: 'cerrado' });
        res.json({ ok: true });
    }));

    // Montos vigentes, para la portada
    app.get('/api/referidos/niveles', ruta(async (req, res) => {
        frenar(req, 'niveles', 200);
        res.json({ niveles: nivelesOrdenados(await config()), venezuela: PRUEBAS_VENEZUELA });
    }));

    // ── Registro de un referido ──────────────────────────────────────────────
    app.get('/api/referidos/enlace/:codigo', ruta(async (req, res) => {
        frenar(req, 'enlace', 120);
        const codigo = limpiarCodigo(req.params.codigo);
        const v = await vendedorPorCodigo(codigo);
        if (v) return res.json({ tipo: 'vendedor', nombre: texto(v.nombre, 40).split(' ')[0] });
        const r = codigo ? await uno('referidores', 'codigo', codigo) : null;
        if (!r) throw new ErrorVisible('Este enlace no es válido.', 404, { codigo: 'enlace' });
        res.json({ tipo: 'referidor', nombre: texto(r.nombre, 40).split(' ')[0] });
    }));

    function datosReferido(b) {
        const d = { nombre: texto(b?.nombre, 80), telefono: tel10(b?.telefono), direccion: texto(b?.direccion, 200), email: texto(b?.email, 120) };
        if (d.nombre.length < 3) throw new ErrorVisible('Escribe el nombre completo.', 400, { codigo: 'nombre' });
        if (!d.telefono) throw new ErrorVisible('Escribe un teléfono válido de 10 dígitos.', 400, { codigo: 'telefono' });
        if (!/\d/.test(d.direccion) || d.direccion.length < 8) throw new ErrorVisible('Escribe la dirección completa.', 400, { codigo: 'direccion' });
        if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw new ErrorVisible('El correo no es válido.', 400, { codigo: 'email' });
        if (b?.acepta !== true) throw new ErrorVisible('Falta confirmar que esta persona acepta que Renew la contacte.', 400, { codigo: 'acepta' });
        return d;
    }

    // Por qué no cuenta ('' = sí cuenta)
    async function motivoNoCuenta(d, referidor) {
        if (d.telefono === referidor.telefono) return 'Es el mismo teléfono de quien refiere';
        // A quien refiere no se le pide dirección: si es cliente, vale la de su ficha
        const clientes = await todas('clientes_maestro', 'id, telefono, direccion');
        const casas = [referidor.direccion, ...clientes.filter(c => c.id === referidor.cliente_id || tel10(c.telefono) === referidor.telefono).map(c => c.direccion)];
        if (casas.some(casa => mismaCasa(d.direccion, casa))) return MISMA_CASA;
        const ya = ok(await supabase.from('referidos').select('referidor_id').eq('telefono', d.telefono).neq('estado', 'No cuenta').limit(1));
        if (ya?.length) return ya[0].referidor_id === referidor.id ? 'Ya lo había referido esta misma persona' : 'Ya lo había referido otra persona';
        if (clientes.some(c => tel10(c.telefono) === d.telefono)) return 'Ya era cliente o prospecto de Renew';
        if ((await todas('call_center_prospectos', 'id, telefono')).some(c => tel10(c.telefono) === d.telefono)) return 'Ya era un lead de Renew';
        return '';
    }

    async function registrarReferido(d, referidor, usuario = null) {
        const motivo = await motivoNoCuenta(d, referidor);
        // El vendedor del referidor lo atiende; si ya no está activo, queda para Call Center
        const vendedor = await vendedorActivo(referidor.vendedor_id);
        const fila = {
            id: nuevoId('ref'), referidor_id: referidor.id, ...d, email: d.email || null, estado: motivo ? 'No cuenta' : 'Registrado', motivo: motivo || null,
            vendedor_id: vendedor ? String(vendedor.id) : null, vendedor_nombre: vendedor ? nombreUsr(vendedor) : null,
            registrado_por: usuario ? String(usuario.id) : null, registrado_por_nombre: usuario ? nombreUsr(usuario) : null,
            acepta_contacto: true, acepta_en: iso(), vence_en: iso(new Date(ahora()).setUTCFullYear(new Date(ahora()).getUTCFullYear() + 1)), created_at: iso(), updated_at: iso(),
        };
        let { error } = await supabase.from('referidos').insert(fila);
        if (error?.code === '23505') { // otra persona lo agregó en este mismo instante
            Object.assign(fila, { estado: 'No cuenta', motivo: 'Ya lo había referido otra persona' });
            ({ error } = await supabase.from('referidos').insert(fila));
        }
        if (error) throw error;
        const contacto = `*Nombre:* ${d.nombre}\n*Teléfono:* ${legible(d.telefono)}\n*WhatsApp:* wa.me/${conPais(d.telefono)}\n*Dirección:* ${d.direccion}\n*Lo refirió:* ${referidor.nombre}${usuario ? `\n*Lo registró:* ${nombreUsr(usuario)}` : ''}`;
        if (fila.estado === 'No cuenta') {
            const txt = `*Referido que no cuenta para premio*\n${contacto}\n*Motivo:* ${fila.motivo}\n\nYa estaba en el sistema: puede valer la pena llamarle.`;
            avisar('referido_no_cuenta', [await alVendedor(fila.vendedor_id, txt, fila.id), alEquipo(txt, fila.id)]);
            return fila;
        }
        const lead_id = nuevoId('lead');
        const r = await supabase.from('call_center_prospectos').insert([{
            id: lead_id, nombre: d.nombre, telefono: d.telefono, direccion: d.direccion, email: d.email || null, zip_code: partesDireccion(d.direccion).zip || null,
            pipeline: 'Renew Water', fuente: 'referido', origen: `Referido por ${referidor.nombre}`, estado: 'pendiente', prioridad: 1, intentos_reasignacion: 0,
            operador_id: fila.vendedor_id, operador_nombre: fila.vendedor_nombre, fecha_creacion: iso(), fecha_asignacion: fila.vendedor_id ? iso() : null, fecha_expiracion: null,
            notas_pre: `Programa de referidos. Lo refirió ${referidor.nombre} (${referidor.telefono}).${fila.vendedor_nombre ? ` Vendedor: ${fila.vendedor_nombre}.` : ''} Contactar en menos de 24 horas.`,
        }]);
        if (r.error) { // sin lead nadie lo atendería: se deshace para que pueda intentarlo otra vez
            await supabase.from('referidos').delete().eq('id', fila.id);
            throw r.error;
        }
        ok(await supabase.from('referidos').update({ lead_id }).eq('id', fila.id));
        fila.lead_id = lead_id;
        const txt = `*Nuevo referido*\n${contacto}${fila.vendedor_nombre ? `\n*Vendedor:* ${fila.vendedor_nombre}` : '\n*Vendedor:* sin asignar (Call Center)'}\n\nHay que contactarle en menos de 24 horas.`;
        avisar('referido_nuevo', [await alVendedor(fila.vendedor_id, txt, fila.id), alEquipo(txt, fila.id), alReferidor(referidor, T(referidor).registrado(nombreCorto(d.nombre).replace(/\.?$/, '.')))]);
        return fila;
    }

    // Quien refiere agrega a la persona a mano desde su panel. A ella no se le envía ningún mensaje ni enlace.
    app.post('/api/referidos/mis-referidos', ruta(async (req, res) => {
        const r = await referidorDe(req), d = datosReferido({ ...req.body, email: '' });
        if (d.telefono === r.telefono) throw new ErrorVisible('Ese es tu propio teléfono. Escribe el de la persona que recomiendas.', 400, { codigo: 'propio' });
        const suyos = await todas('referidos', 'id, telefono, registrado_por, created_at', q => q.eq('referidor_id', r.id));
        if (suyos.some(x => x.telefono === d.telefono)) throw new ErrorVisible('Ya habías agregado a alguien con ese teléfono.', 409, { codigo: 'repetido' });
        if (suyos.filter(x => !x.registrado_por && ahora() - new Date(x.created_at).getTime() < DIA).length >= POR_DIA) throw new ErrorVisible(`Puedes agregar hasta ${POR_DIA} personas por día. Sigue mañana.`, 429, { codigo: 'dia' });
        const f = await registrarReferido(d, r);
        res.json({ ok: true, cuenta: f.estado !== 'No cuenta', casa: f.motivo === MISMA_CASA });
    }));

    // ── Seguimiento: contacto, notas y proyecto de cada referido ─────────────
    const DECLINADO = /^(declinad|cancelad)/i;
    const esAgua = (p) => /water|agua/i.test(p?.nombre || '');
    async function lineaAgua() {
        const [pipelines, fases] = await Promise.all([todas('admin_pipelines', 'id, nombre'), todas('admin_fases', 'id, nombre, orden, pipeline_id')]);
        return { agua: pipelines.filter(esAgua), fases: fases.sort((a, b) => a.orden - b.orden) };
    }
    /** Agrega a cada referido si ya lo contactaron, sus notas y en qué fase va su proyecto. */
    async function conSeguimiento(refs) {
        const [leads, proyectos, { agua, fases }, clientes] = await Promise.all([
            porIds('call_center_prospectos', 'id, notas_pre, fecha_gestion, historial_llamadas', 'id', refs.map(r => r.lead_id)),
            porIds('proyectos_dinamicos', '*', 'cliente_id', refs.map(r => r.cliente_id)), lineaAgua(),
            porIds('clientes_maestro', 'id, macro_estado, vendedor_asignado_nombre', 'id', refs.map(r => r.cliente_id)),
        ]);
        const L = new Map(leads.map(l => [String(l.id), l])), C = new Map(clientes.map(c => [String(c.id), c])), ids = new Set(agua.map(p => String(p.id)));
        return refs.map(({ lead_id, ...r }) => {
            const c = C.get(String(r.cliente_id)), l = L.get(String(lead_id)), suyos = proyectos.filter(p => r.cliente_id && String(p.cliente_id) === String(r.cliente_id) && ids.has(String(p.pipeline_id)));
            const p = suyos.find(x => !DECLINADO.test(x.estado || '')) || null;
            const f = p && fases.filter(x => String(x.pipeline_id) === String(p.pipeline_id)), i = p ? f.findIndex(x => x.id === p.fase_id) : -1;
            return {
                ...r, notas: String(l?.notas_pre || '').replace(NOTA_AUTO, ''), con_notas: !!l,
                contactado: !!(l?.fecha_gestion || l?.historial_llamadas?.length || r.cliente_id), contactado_en: l?.fecha_gestion || null,
                ficha: c ? c.macro_estado || 'Prospecto' : '', atiende: c?.vendedor_asignado_nombre || r.vendedor_nombre || '',
                proyecto: p && { id: p.id, fase: i >= 0 ? f[i].nombre : 'Completado', paso: i >= 0 ? i + 1 : f.length, pasos: f.length },
            };
        });
    }
    // Un vendedor solo abre los referidos de su enlace; Admin y CEO, todos
    async function suReferido(req) {
        const r = await uno('referidos', 'id', String(req.params.id));
        if (!r || (!esAdmin(req.usuario) && r.vendedor_id !== String(req.usuario.id))) throw new ErrorVisible('No se encontró este referido', 404);
        return r;
    }
    app.post('/api/referidos/caso/:id/seguimiento', requiereSesion(), ruta(async (req, res) => {
        const r = await suReferido(req), l = r.lead_id && await uno('call_center_prospectos', 'id', r.lead_id);
        if (!l) throw new ErrorVisible('Este referido no tiene lead para guardar el seguimiento', 409);
        const cambios = { fecha_gestion: l.fecha_gestion || iso() };
        if (typeof req.body?.notas === 'string') cambios.notas_pre = `${(String(l.notas_pre || '').match(NOTA_AUTO) || [''])[0].trim()}\n${req.body.notas.trim().slice(0, 4000)}`.trim();
        ok(await supabase.from('call_center_prospectos').update(cambios).eq('id', l.id));
        res.json({ ok: true });
    }));

    const creando = new Set(); // dos clics seguidos no crean dos fichas ni dos proyectos
    const unaVez = (fn) => ruta(async (req, res) => {
        const r = await suReferido(req);
        if (r.estado === 'No cuenta') throw new ErrorVisible('Este referido no cuenta para premio. Atiéndelo desde Leads o Clientes.', 409);
        if (creando.has(r.id)) throw new ErrorVisible('Ya se está creando. Espera un momento.', 409);
        creando.add(r.id);
        try { await fn(req, res, r); } finally { creando.delete(r.id); }
    });
    /** Su ficha en Clientes: la que ya tenga (por vínculo o teléfono) o una nueva como Prospecto. */
    async function fichaDe(r, req, linea) {
        const yo = req.usuario;
        const responsable = (esAdmin(yo) && req.body?.responsable_id && await vendedorActivo(String(req.body.responsable_id))) || await vendedorActivo(r.vendedor_id) || yo;
        const quien = { id: String(responsable.id), nombre: nombreUsr(responsable) };
        let cliente = r.cliente_id && await uno('clientes_maestro', 'id', r.cliente_id);
        if (!cliente) { // pudo crearse desde Leads o Clientes sin quedar vinculado todavía
            const c = (await todas('clientes_maestro', 'id, telefono')).find(x => tel10(x.telefono) === r.telefono);
            cliente = c && await uno('clientes_maestro', 'id', c.id);
        }
        const lead = r.lead_id && await uno('call_center_prospectos', 'id', r.lead_id), nueva = !cliente;
        if (nueva) {
            const referidor = await uno('referidores', 'id', r.referidor_id);
            cliente = {
                id: nuevoId('cli'), nombre: r.nombre, telefono: r.telefono, direccion: r.direccion, email: r.email || '', zip: partesDireccion(r.direccion).zip || null,
                empresa: linea.nombre, departamento: linea.nombre, departamentos_activos: ['Water'], notas: String(lead?.notas_pre || '').replace(NOTA_AUTO, '') || null,
                estado: 'Lead', macro_estado: 'Prospecto', fecha: iso(), origen_tipo: 'referido', origen_nombre: referidor?.nombre || '', origen_id: String(yo.id),
                vendedor_asignado_id: quien.id, vendedor_asignado_nombre: quien.nombre, historial_llamadas: lead?.historial_llamadas || [],
            };
            const adj = quien.id !== String(yo.id) && asignacion(quien, yo);
            if (adj) cliente.adjuntos_oficina = adj;
            ok(await supabase.from('clientes_maestro').insert([cliente]));
        }
        // Se vincula enseguida: si algo falla después, el siguiente intento sigue con este mismo cliente
        const cambios = { ...(r.cliente_id !== cliente.id ? { cliente_id: cliente.id } : {}), ...(!r.vendedor_id && nueva ? { vendedor_id: quien.id, vendedor_nombre: quien.nombre } : {}) };
        if (Object.keys(cambios).length) ok(await supabase.from('referidos').update({ ...cambios, updated_at: iso() }).eq('id', r.id));
        Object.assign(r, cambios);
        return { cliente, quien, lead, nueva };
    }
    const cerrarLead = async (lead, linea) => { // sale de la lista de Leads
        if (lead) ok(await supabase.from('call_center_prospectos').update({ estado: 'aceptado', ecosistema: linea.nombre, fecha_gestion: lead.fecha_gestion || iso() }).eq('id', lead.id));
    };
    async function lineaConFases() {
        const { agua, fases } = await lineaAgua(), linea = agua[0], fase = fases.find(f => linea && String(f.pipeline_id) === String(linea.id));
        if (!fase) throw new ErrorVisible('No se encontró la línea Renew Water con sus fases', 409);
        return { agua, linea, fase };
    }

    // Pasar a prospecto: queda en Clientes, sin proyecto todavía
    app.post('/api/referidos/caso/:id/prospecto', requiereSesion(), unaVez(async (req, res, r) => {
        const yo = req.usuario, { linea } = await lineaConFases();
        const { cliente, quien, lead, nueva } = await fichaDe(r, req, linea);
        await cerrarLead(lead, linea);
        if (nueva && quien.id !== String(yo.id)) {
            avisar('referido_prospecto', [await alVendedor(quien.id, `*Nuevo prospecto para ti*\n*Nombre:* ${r.nombre}\n*Teléfono:* ${legible(r.telefono)}\n*Dirección:* ${r.direccion}\n*Llegó por:* programa de referidos\n*Te lo asignó:* ${nombreUsr(yo)}`, quien.id === r.vendedor_id ? r.id : '')]);
        }
        res.json({ ok: true, nuevo: nueva, cliente_id: cliente.id });
    }));

    app.post('/api/referidos/caso/:id/proyecto', requiereSesion(), unaVez(async (req, res, r) => {
        const yo = req.usuario, { agua, linea, fase } = await lineaConFases();
        const { cliente, quien, lead } = await fichaDe(r, req, linea);
        const ids = agua.map(p => String(p.id));
        const previos = await porIds('proyectos_dinamicos', '*', 'cliente_id', [cliente.id]);
        let proyecto = previos.find(p => ids.includes(String(p.pipeline_id)) && !DECLINADO.test(p.estado || '')), nuevo = !proyecto;
        if (nuevo) {
            proyecto = { id: nuevoId('proy'), cliente_id: cliente.id, pipeline_id: linea.id, fase_id: fase.id, responsable_id: quien.id, fecha: iso().slice(0, 10), colaboradores: [], discusion: [] };
            ok(await supabase.from('proyectos_dinamicos').insert([proyecto]));
            const activos = Array.isArray(cliente.departamentos_activos) ? cliente.departamentos_activos : [];
            ok(await supabase.from('clientes_maestro').update({
                estado: 'En Proceso', macro_estado: 'En Proceso', departamentos_activos: activos.some(d => /water/i.test(d)) ? activos : [...activos, 'Water'],
                ...(cliente.vendedor_asignado_id ? {} : { vendedor_asignado_id: quien.id, vendedor_asignado_nombre: quien.nombre }),
            }).eq('id', cliente.id));
        }
        if (['Registrado', 'Cancelado'].includes(r.estado)) ok(await supabase.from('referidos').update({ estado: 'En proceso', en_proceso_en: r.en_proceso_en || iso(), updated_at: iso() }).eq('id', r.id));
        await cerrarLead(lead, linea);
        if (nuevo) {
            const txt = `*Proyecto creado para un referido*\n*Cliente:* ${r.nombre}\n*Línea:* ${linea.nombre}\n*Responsable:* ${quien.nombre}\n*Lo creó:* ${nombreUsr(yo)}`;
            avisar('referido_proyecto', [quien.id !== String(yo.id) && await alVendedor(quien.id, txt, quien.id === r.vendedor_id ? r.id : ''), alEquipo(txt, r.id)]);
        }
        res.json({ ok: true, nuevo, proyecto_id: proyecto.id, cliente_id: cliente.id });
    }));

    // ── Vendedor ─────────────────────────────────────────────────────────────
    app.get('/api/referidos/vendedor', requiereSesion(), ruta(async (req, res) => {
        const yo = String(req.usuario.id);
        const referidores = await todas('referidores', 'id, nombre, telefono, codigo, created_at', q => q.eq('vendedor_id', yo));
        const refs = await todas('referidos', 'id, referidor_id, nombre, telefono, direccion, estado, motivo, registrado_por_nombre, vence_en, en_proceso_en, created_at, lead_id, cliente_id', q => q.eq('vendedor_id', yo));
        const casos = await conSeguimiento(refs);
        // Del premio ve en qué va, no el precio de la venta ni las notas de administración
        const premios = await porIds('referidos_premios', 'referido_id, estado, monto, opcion_nombre, created_at, aprobado_en, pagado_en', 'referido_id', refs.map(x => x.id));
        const nombres = new Map(referidores.map(r => [r.id, r.nombre]));
        // Cuántos lleva cada quien, aunque otro vendedor atienda alguno
        const [todosSuyos, ganados, cfg] = await Promise.all([
            porIds('referidos', 'referidor_id, estado', 'referidor_id', referidores.map(r => r.id)), porIds('referidos_premios', 'referidor_id, estado', 'referidor_id', referidores.map(r => r.id)), config(),
        ]);
        for (const r of await porIds('referidores', 'id, nombre', 'id', refs.map(x => x.referidor_id).filter(id => !nombres.has(id)))) nombres.set(r.id, r.nombre);
        res.json({
            enlace: enlaceDe(codigoVendedor(yo)), admin: esAdmin(req.usuario), premioMes: mesActual(await premiosMes()),
            referidores: referidores.map(r => {
                const n = ganados.filter(p => p.referidor_id === r.id && p.estado !== 'Anulado').length;
                return { id: r.id, nombre: r.nombre, telefono: r.telefono, referidos: todosSuyos.filter(x => x.referidor_id === r.id && x.estado !== 'No cuenta').length, ganados: n, nivel: nivelDe(n + 1, cfg).nivel };
            })
                .sort((a, b) => b.referidos - a.referidos || a.nombre.localeCompare(b.nombre)),
            referidos: casos.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(x => ({ ...x, referidor: nombres.get(x.referidor_id) || '', premios: premios.filter(p => p.referido_id === x.id) })),
        });
    }));

    app.post('/api/referidos/vendedor/registrar', requiereSesion(), ruta(async (req, res) => {
        const d = datosReferido(req.body?.referido);
        const tel = tel10(req.body?.referidor?.telefono), nombre = texto(req.body?.referidor?.nombre, 80);
        if (!tel) throw new ErrorVisible('Escribe el teléfono de quien refiere (10 dígitos).');
        let r = await uno('referidores', 'telefono', tel);
        if (!r) {
            if (nombre.length < 3) throw new ErrorVisible('Escribe el nombre de quien refiere.');
            r = await crearReferidor({ nombre, telefono: tel, vendedor: req.usuario, creadoPor: String(req.usuario.id) });
        }
        if (!r.vendedor_id) {
            const suyo = { vendedor_id: String(req.usuario.id), vendedor_nombre: nombreUsr(req.usuario) };
            ok(await supabase.from('referidores').update(suyo).eq('id', r.id).is('vendedor_id', null));
            Object.assign(r, suyo);
        } else if (r.vendedor_id !== String(req.usuario.id) && !esAdmin(req.usuario)) {
            throw new ErrorVisible('Esta persona ya refiere con otro vendedor. Habla con administración.', 403);
        }
        const f = await registrarReferido(d, r, req.usuario);
        res.json({ ok: true, cuenta: f.estado !== 'No cuenta', motivo: f.motivo || '', referidor: r.nombre });
    }));

    // Al convertir el lead en cliente (Leads → Guardar)
    app.post('/api/referidos/vincular', requiereSesion(), ruta(async (req, res) => {
        const lead = String(req.body?.lead_id || ''), cliente = String(req.body?.cliente_id || '');
        if (!lead || !cliente) throw new ErrorVisible('Faltan datos');
        ok(await supabase.from('referidos').update({ cliente_id: cliente, updated_at: iso() }).eq('lead_id', lead).is('cliente_id', null));
        res.json({ ok: true });
    }));

    // ── Admin y CEO ──────────────────────────────────────────────────────────
    const soloAdmin = requiereSesion({ soloAdmin: true });
    app.get('/api/referidos/admin', soloAdmin, ruta(async (req, res) => {
        const [cfg, meses, referidores, refs, premios, usuarios] = await Promise.all([config(), premiosMes(), todas('referidores', '*'), todas('referidos', '*'), todas('referidos_premios', '*'), todas('usuarios', 'id, nombre, apellido, rol, is_suspended')]);
        const casos = await conSeguimiento(refs);
        const R = new Map(referidores.map(r => [r.id, r])), X = new Map(refs.map(r => [r.id, r]));
        const desc = (a, b) => String(b.created_at).localeCompare(String(a.created_at));
        res.json({
            config: cfg, enlace: enlaceDe(codigoVendedor(String(req.usuario.id))), mesActual: mesDe(ahora()), premiosMes: [...meses.values()],
            vendedores: usuarios.filter(u => !u.is_suspended && !/^\W*t[ée]cnico\W*$/i.test([].concat(u.rol || '').join(' '))).map(u => ({ id: String(u.id), nombre: nombreUsr(u) })).sort((a, b) => a.nombre.localeCompare(b.nombre)),
            referidos: casos.sort(desc).map(x => ({ ...x, referidor: R.get(x.referidor_id)?.nombre || '' })),
            premios: premios.sort(desc).map(p => ({ ...p, referidor: R.get(p.referidor_id)?.nombre || '', referidor_tel: R.get(p.referidor_id)?.telefono || '', referido: X.get(p.referido_id)?.nombre || '', vendedor: X.get(p.referido_id)?.vendedor_nombre || '', disponibles: opcionesPara(p, cfg, meses).map(({ clave, nombre }) => ({ clave, nombre })) })),
            referidores: referidores.map(r => {
                const suyos = premios.filter(p => p.referidor_id === r.id && p.estado !== 'Anulado');
                return {
                    id: r.id, nombre: r.nombre, telefono: r.telefono, vendedor: r.vendedor_nombre || '', created_at: r.created_at,
                    referidos: refs.filter(x => x.referidor_id === r.id && x.estado !== 'No cuenta').length, ganados: suyos.length,
                    nivel: nivelDe(suyos.length + 1, cfg).nivel, total: suyos.reduce((s, p) => s + Number(p.monto), 0), ventas: suyos.reduce((s, p) => s + Number(p.venta || 0), 0),
                };
            }).sort((a, b) => b.referidos - a.referidos || b.ganados - a.ganados),
        });
    }));

    app.put('/api/referidos/config', soloAdmin, ruta(async (req, res) => {
        let datos;
        try { datos = validarConfig(req.body); } catch (e) { throw new ErrorVisible(e.message); }
        ok(await supabase.from('referidos_config').upsert({ id: 'general', datos, actualizado_por: String(req.usuario.id), updated_at: iso() }, { onConflict: 'id' }));
        res.json({ ok: true, config: datos });
    }));

    // Premio sorpresa de un mes: el actual o hasta un año adelante (los pasados quedan como historial)
    function mesEditable(mes) {
        const max = new Date(ahora()); max.setUTCFullYear(max.getUTCFullYear() + 1);
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes) || mes > mesDe(max)) throw new ErrorVisible('Ese mes no es válido');
        if (mes < mesDe(ahora())) throw new ErrorVisible('Ese mes ya pasó y no se puede cambiar');
        return mes;
    }
    app.put('/api/referidos/premio-mes/:mes', soloAdmin, ruta(async (req, res) => {
        const mes = mesEditable(req.params.mes), f = fichaPremio(req.body);
        if (!f.nombre) throw new ErrorVisible('Escribe el nombre del premio');
        if (!f.foto) throw new ErrorVisible('Sube una foto del premio');
        ok(await supabase.from('referidos_premios_mes').upsert({ mes, ...f, puesto_por: nombreUsr(req.usuario), updated_at: iso() }, { onConflict: 'mes' }));
        res.json({ ok: true });
    }));
    app.delete('/api/referidos/premio-mes/:mes', soloAdmin, ruta(async (req, res) => {
        ok(await supabase.from('referidos_premios_mes').delete().eq('mes', mesEditable(req.params.mes)));
        res.json({ ok: true });
    }));

    // Cambia el premio solo si sigue en el estado esperado (dos clics o dos personas a la vez no lo repiten)
    async function moverPremio(id, desde, cambios) {
        const f = ok(await supabase.from('referidos_premios').update(cambios).eq('id', id).in('estado', desde).select('*'));
        if (!f?.length) throw new ErrorVisible('Este premio ya cambió de estado. Actualiza la página.', 409);
        return f[0];
    }
    app.post('/api/referidos/premios/:id/aprobar', soloAdmin, ruta(async (req, res) => {
        const p = await uno('referidos_premios', 'id', req.params.id);
        if (!p) throw new ErrorVisible('No se encontró el premio', 404);
        const equipo = req.body?.equipo, opcion = req.body?.opcion || p.opcion;
        const op = opcion && opcion === p.opcion ? { nombre: p.opcion_nombre } : opcionesPara(p, await config(), await premiosMes()).find(o => o.clave === opcion);
        if (!['sistema', 'osmosis'].includes(equipo)) throw new ErrorVisible('Confirma qué equipo se instaló');
        if (!op) throw new ErrorVisible('Falta escoger cómo se entrega el premio');
        await moverPremio(p.id, ['Por aprobar'], {
            estado: 'Aprobado', equipo, monto: equipo === 'osmosis' ? p.monto_osmosis : p.monto_sistema,
            opcion, opcion_nombre: op.nombre, aprobado_por: nombreUsr(req.usuario), aprobado_en: iso(),
        });
        ok(await supabase.from('referidos').update({ estado: 'Premio ganado', updated_at: iso() }).eq('id', p.referido_id));
        res.json({ ok: true });
    }));
    app.post('/api/referidos/premios/:id/pagar', soloAdmin, ruta(async (req, res) => {
        const p = await moverPremio(req.params.id, ['Aprobado'], { estado: 'Pagado', pagado_por: nombreUsr(req.usuario), pagado_en: iso(), referencia_pago: texto(req.body?.referencia, 120) || null });
        const r = await uno('referidores', 'id', p.referidor_id);
        const que = p.opcion === 'dinero' ? dolares(p.monto) : p.opcion_nombre;
        const enviado = await avisar('premio_pagado', [r && alReferidor(r, T(r).pagado(que))]);
        res.json({ ok: true, enviado });
    }));
    app.post('/api/referidos/premios/:id/anular', soloAdmin, ruta(async (req, res) => {
        const motivo = texto(req.body?.motivo, 240);
        if (motivo.length < 3) throw new ErrorVisible('Escribe el motivo');
        await moverPremio(req.params.id, ['Por aprobar', 'Aprobado'], { estado: 'Anulado', motivo: `${motivo} (${nombreUsr(req.usuario)})`, anulado_auto: false });
        res.json({ ok: true });
    }));

    // ── Revisión automática: referidos ↔ proyectos ───────────────────────────
    let revisando = false;
    async function revisar() {
        if (revisando) return null;
        revisando = true;
        try {
            const refs = await todas('referidos', '*', q => q.in('estado', VIVOS));
            if (!refs.length) return { premios: 0 };
            // Vínculo por teléfono: cuando se registró, ese teléfono no era de ningún cliente
            const sinCliente = refs.filter(r => !r.cliente_id);
            if (sinCliente.length) {
                const porTel = new Map();
                for (const c of await todas('clientes_maestro', 'id, telefono')) { const t = tel10(c.telefono); if (t && !porTel.has(t)) porTel.set(t, c.id); }
                for (const r of sinCliente) if (porTel.has(r.telefono)) {
                    r.cliente_id = porTel.get(r.telefono);
                    ok(await supabase.from('referidos').update({ cliente_id: r.cliente_id }).eq('id', r.id));
                }
            }
            const ids = refs.map(r => r.cliente_id);
            const [clientes, proyectos, premios, pipelines, fases, cfg] = await Promise.all([
                porIds('clientes_maestro', 'id, adjuntos_oficina', 'id', ids), porIds('proyectos_dinamicos', '*', 'cliente_id', ids),
                todas('referidos_premios', '*'), todas('admin_pipelines', 'id, nombre'), todas('admin_fases', 'id, nombre, orden, pipeline_id'), config(),
            ]);
            const agua = new Set(pipelines.filter(p => /water|agua/i.test(p.nombre || '')).map(p => String(p.id)));
            let nuevos = 0;
            refs.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
            for (const r of refs) {
                const vence = new Date(r.vence_en).getTime();
                // Cuenta el proyecto que se abrió dentro de los 12 meses, aunque la instalación termine después
                const suyos = proyectos.filter(p => r.cliente_id && String(p.cliente_id) === String(r.cliente_id) && agua.has(String(p.pipeline_id))
                    && (!(p.created_at || p.fecha) || new Date(p.created_at || p.fecha).getTime() <= vence));
                const caido = (p) => /^(declinad|cancelad)/i.test(p.estado || '');
                const vigentes = suyos.filter(p => !caido(p));
                const listos = vigentes.filter(p => terminado(p, fases)).sort((a, b) => String(a.fecha_cierre || '').localeCompare(String(b.fecha_cierre || '')));

                for (const p of premios.filter(x => x.referido_id === r.id)) {
                    const sigue = listos.some(x => String(x.id) === p.proyecto_id);
                    const declinado = suyos.some(x => String(x.id) === p.proyecto_id && caido(x));
                    if (declinado && ['Por aprobar', 'Aprobado'].includes(p.estado)) {
                        const f = ok(await supabase.from('referidos_premios').update({ estado: 'Anulado', anulado_auto: true, motivo: 'El proyecto se canceló' }).eq('id', p.id).eq('estado', p.estado).select('id'));
                        if (f?.length) Object.assign(p, { estado: 'Anulado', anulado_auto: true });
                    } else if (sigue && p.estado === 'Anulado' && p.anulado_auto) { // se reactivó el proyecto
                        ok(await supabase.from('referidos_premios').update({ estado: 'Por aprobar', anulado_auto: false, motivo: null }).eq('id', p.id));
                        Object.assign(p, { estado: 'Por aprobar', anulado_auto: false });
                    }
                }

                for (const proy of listos.filter(p => !premios.some(x => x.proyecto_id === String(p.id)))) {
                    const orden = clientes.find(c => String(c.id) === String(r.cliente_id))?.adjuntos_oficina?.orden_trabajo_datos;
                    const numero = premios.filter(p => p.referidor_id === r.referidor_id && p.estado !== 'Anulado').length + 1;
                    const equipo = equipoDeOrden(orden);
                    const premio = {
                        id: nuevoId('prm'), referido_id: r.id, referidor_id: r.referidor_id, proyecto_id: String(proy.id), numero, equipo,
                        monto_sistema: montoPremio(numero, 'sistema', cfg), monto_osmosis: montoPremio(numero, 'osmosis', cfg), monto: montoPremio(numero, equipo, cfg),
                        venta: ventaDeOrden(orden), estado: 'Por aprobar', mes: mesDe(ahora()), created_at: iso(),
                    };
                    const { error } = await supabase.from('referidos_premios').insert(premio);
                    if (error?.code === '23505') continue;
                    if (error) throw error;
                    premios.push(premio); nuevos++;
                    const dueno = await uno('referidores', 'id', r.referidor_id);
                    const antes = nivelDe(numero, cfg), despues = nivelDe(numero + 1, cfg);
                    const txt = `*Venta por referido completada*\n${r.nombre} ya tiene su instalación terminada.\n*Lo refirió:* ${dueno?.nombre || ''}\n*Premio por aprobar:* ${dolares(premio.monto)} (premio número ${numero})`;
                    avisar('premio_ganado', [await alVendedor(r.vendedor_id, txt, r.id), alEquipo(txt, '', 'premios'), dueno && alReferidor(dueno, T(dueno).ganado(nombreCorto(r.nombre), premio.monto, despues.nivel > antes.nivel ? despues : null))]);
                }

                const mios = premios.filter(p => p.referido_id === r.id && p.estado !== 'Anulado');
                const estado = mios.some(p => ['Aprobado', 'Pagado'].includes(p.estado)) ? 'Premio ganado' : listos.length ? 'Instalado' : vigentes.length ? 'En proceso'
                    : ahora() > vence ? 'Vencido' : suyos.length ? 'Cancelado' : 'Registrado';
                if (estado !== r.estado || (vigentes.length && !r.en_proceso_en)) ok(await supabase.from('referidos').update({ estado, updated_at: iso(), ...(vigentes.length && !r.en_proceso_en ? { en_proceso_en: iso() } : {}) }).eq('id', r.id));
                r.estado = estado;
            }

            // 24 horas sin contacto: el lead sigue sin tocar (ni gestión ni llamadas)
            const tarde = refs.filter(r => r.estado === 'Registrado' && !r.alerta_24h_en && !r.cliente_id && r.lead_id && ahora() - new Date(r.created_at).getTime() > DIA);
            if (tarde.length) {
                const leads = new Map((await porIds('call_center_prospectos', '*', 'id', tarde.map(r => r.lead_id))).map(l => [l.id, l]));
                for (const r of tarde) {
                    const l = leads.get(r.lead_id), llamadas = Array.isArray(l?.historial_llamadas) ? l.historial_llamadas.length : 0;
                    ok(await supabase.from('referidos').update({ alerta_24h_en: iso() }).eq('id', r.id));
                    if (!l || l.fecha_gestion || llamadas || l.estado !== 'pendiente') continue;
                    const txt = `*Referido sin contactar*\nPasaron 24 horas y nadie ha contactado a ${r.nombre} (${legible(r.telefono)}).\n*WhatsApp:* wa.me/${conPais(r.telefono)}${r.vendedor_nombre ? `\n*Vendedor:* ${r.vendedor_nombre}` : ''}`;
                    avisar('referido_24h', [await alVendedor(r.vendedor_id, txt, r.id), alEquipo(txt, r.id)]);
                }
            }
            return { premios: nuevos };
        } finally { revisando = false; }
    }
    // Leads: un referido con vendedor solo lo ven ese vendedor, Admin y CEO
    const leadVisible = (usuario, lead) => esAdmin(usuario) || String(lead?.fuente || '').toLowerCase() !== 'referido' || !lead.operador_id || String(lead.operador_id) === String(usuario.id);
    const revisarSeguro = () => revisar().catch(e => console.error('[REFERIDOS] revisión:', e.message));
    if (cron) cron.schedule('*/10 * * * *', revisarSeguro);
    return { revisar, leadVisible };
}

module.exports = { iniciarReferidos, direccionPagina, tel10, mismaCasa, partesDireccion, nivelDe, montoPremio, equipoDeOrden, validarConfig, mesDe, codigoVendedor, nombreCorto, CONFIG_BASE };
