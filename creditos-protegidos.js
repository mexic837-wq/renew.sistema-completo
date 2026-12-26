// Aplicaciones de crédito: solo las abren los teléfonos de la tabla creditos_accesos, con un código de WhatsApp.
//   - Los archivos viven en un almacén privado; el enlace de siempre (/api/storage-proxy/archivos_renew/creditos/…)
//     ahora pide el código y, con el pase, entrega el documento.
//   - Todo empieza cuando existe la tabla (supabase_creditos_accesos.sql). Antes de eso nada cambia.
//   - Una revisión cada 5 minutos pasa al almacén privado lo que siga en el público (lo anterior y lo que suba otro sistema).
//   - El código se envía con el flujo n8n/referidos.json, el mismo de Renew Referidos.
const crypto = require('crypto');
const path = require('path');
const jwt = require('jsonwebtoken');

const PUBLICO = 'archivos_renew', PRIVADO = 'creditos_privados', PROXY = '/api/storage-proxy/' + PUBLICO + '/';
const ES_CREDITO = /^(creditos\/[^/]+|clientes\/[^/]+\/credit_app_[^/]+)$/;
const MIN = 60e3, HORA = 60 * MIN;
const VIGENCIA = 10 * MIN, INTENTOS = 5, ESPERA = MIN, POR_HORA = 5; // del código
const PASE_HORAS = 12;  // tiempo que un teléfono verificado puede abrir documentos sin otro código
const ENVIO_MIN = 10;   // tiempo que n8n tiene para adjuntar el PDF recién generado
const COOKIE = 'renew_creditos';

// En el lugar del PDF público queda este aviso: abre la misma dirección en la plataforma, que pide el código.
// Es un SVG porque el almacén solo acepta imágenes, PDF y videos. Si no se ejecuta, muestra el botón.
const AVISO = 'image/svg+xml';
const aviso = (url) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><title>Documento protegido</title><rect width="400" height="300" fill="#052530"/><a href="${url}"><text x="200" y="125" fill="#fff" font-family="sans-serif" font-size="20" font-weight="700" text-anchor="middle">Documento protegido</text><rect x="90" y="150" width="220" height="44" rx="12" fill="#0b7a69"/><text x="200" y="178" fill="#fff" font-family="sans-serif" font-size="15" text-anchor="middle">Verificar con WhatsApp</text></a><script>location.replace(${JSON.stringify(url)})</script></svg>`;

const digitos = (v) => String(v || '').replace(/\D/g, '');
const noExiste = (e) => ['42P01', 'PGRST205'].includes(e?.code);
/** Ruta dentro del almacén si el enlace es de una aplicación de crédito, o ''. */
function rutaCredito(url) {
    let r = String(url || '').split(/[?#]/)[0];
    const i = r.lastIndexOf(PUBLICO + '/');
    if (i < 0) return '';
    try { r = decodeURIComponent(r.slice(i + PUBLICO.length + 1)); } catch (e) { return ''; }
    return ES_CREDITO.test(r) && !r.includes('..') ? r : '';
}

function iniciarCreditos({ app, supabase, cron, authSecret, publicBaseUrl, enviarWhatsApp, ahora = () => Date.now() }) {
    const LLAVE = crypto.createHmac('sha256', authSecret).update('creditos').digest('hex'); // no sirve para entrar al sistema, ni al revés
    const almacen = (b) => supabase.storage.from(b);
    const tabla = () => supabase.from('creditos_accesos');
    const ok = ({ data, error }) => { if (error) throw error; return data; };

    // ── ¿Ya está encendido? Solo si la tabla existe. Una vez visto, no se vuelve a apagar ──
    let encendido = false;
    async function activo() {
        if (encendido) return true;
        const { error } = await tabla().select('telefono').limit(1);
        if (error && noExiste(error)) return false;
        if (error) throw error; // ante la duda no se entrega nada
        return (encendido = true);
    }
    let listo = null;
    const almacenPrivado = () => (listo ??= (async () => {
        const opciones = { public: false, allowedMimeTypes: ['application/pdf', 'image/*'], fileSizeLimit: 52428800 };
        const hay = ok(await supabase.storage.getBucket(PRIVADO).then(r => (r.data ? r : { data: null })));
        if (!hay) ok(await supabase.storage.createBucket(PRIVADO, opciones));
        else if (hay.public) ok(await supabase.storage.updateBucket(PRIVADO, opciones));
    })().catch(e => { listo = null; throw e; }));

    /** Guarda una aplicación nueva. Devuelve { error, publicUrl } como la subida de siempre. */
    async function subir(ruta, bytes, contentType = 'application/pdf') {
        try {
            const privado = await activo();
            if (privado) await almacenPrivado();
            const { error } = await almacen(privado ? PRIVADO : PUBLICO).upload(ruta, bytes, { contentType, upsert: true });
            if (error) return { error, publicUrl: null };
            return { error: null, publicUrl: privado ? publicBaseUrl + PROXY + ruta : almacen(PUBLICO).getPublicUrl(ruta).data.publicUrl };
        } catch (error) { return { error, publicUrl: null }; }
    }
    /** Enlace para que n8n adjunte el PDF al momento: sirve unos minutos y después pide el código como los demás. */
    function enlaceEnvio(url) {
        const ruta = encendido && rutaCredito(url);
        return ruta ? `${url}?envio=${jwt.sign({ ruta, tipo: 'envio' }, LLAVE, { expiresIn: ENVIO_MIN * 60 })}` : url;
    }

    // ── Freno por IP (la última de x-forwarded-for es la que anota nuestro proxy) ──
    const visitas = new Map();
    function frenado(req, clave, max) {
        const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',').pop().trim();
        const k = `${clave}|${ip}`, t = ahora(), v = visitas.get(k);
        if (visitas.size > 5000) for (const [q, x] of visitas) if (t - x.desde > HORA) visitas.delete(q);
        if (!v || t - v.desde > HORA) { visitas.set(k, { desde: t, n: 1 }); return false; }
        return ++v.n > max;
    }
    const hash = (tel, c) => crypto.createHmac('sha256', LLAVE).update(`${tel}:${c}`).digest('hex');
    /** Fila autorizada que coincide con lo que escribió la persona (con o sin código de país). */
    async function autorizado(telefono) {
        const d = digitos(telefono).slice(-10);
        if (d.length < 10) return null;
        return (ok(await tabla().select('*')) || []).find(x => x.activo !== false && digitos(x.telefono).slice(-10) === d) || null;
    }

    async function mandarCodigo(f) {
        const t = ahora(), misma = f.ventana_desde && t - Date.parse(f.ventana_desde) < HORA;
        if (f.codigo_hash && t - Date.parse(f.ultimo_envio) < ESPERA) return;
        if (misma && f.envios >= POR_HORA) return;
        const codigo = String(crypto.randomInt(1000000)).padStart(6, '0'), iso = (ms) => new Date(ms).toISOString();
        ok(await tabla().update({
            codigo_hash: hash(f.telefono, codigo), expira_en: iso(t + VIGENCIA), intentos: 0, ultimo_envio: iso(t),
            envios: misma ? f.envios + 1 : 1, ventana_desde: misma ? f.ventana_desde : iso(t),
        }).eq('telefono', f.telefono));
        const texto = `*Renew - Aplicaciones de crédito*\nTu código es *${codigo}*. Vence en 10 minutos.\n\nNo lo compartas con nadie. Si no lo pediste, ignora este mensaje.`;
        const salio = await enviarWhatsApp('codigo_creditos', [{ nombre: f.nombre || '', whatsapp: digitos(f.telefono), texto }]).catch(e => { console.error('[CREDITOS] WhatsApp:', e.message); return false; });
        if (!salio) ok(await tabla().update({ codigo_hash: null }).eq('telefono', f.telefono)); // puede reintentar sin esperar
    }

    // La respuesta es la misma esté o no el número en la lista
    app.post('/api/creditos/codigo', async (req, res) => {
        if (frenado(req, 'codigo', 12)) return res.status(429).json({ error: 'Demasiados intentos. Espera una hora e inténtalo de nuevo.' });
        if (digitos(req.body?.telefono).length < 10) return res.status(400).json({ error: 'Escribe tu número completo, con código de área.' });
        res.json({ ok: true });
        try { const f = await autorizado(req.body.telefono); if (f) await mandarCodigo(f); } catch (e) { console.error('[CREDITOS] código:', e.message); }
    });

    app.post('/api/creditos/entrar', async (req, res) => {
        try {
            if (frenado(req, 'entrar', 40)) return res.status(429).json({ error: 'Demasiados intentos. Espera una hora e inténtalo de nuevo.' });
            const malo = () => res.status(400).json({ error: 'El código no es correcto o ya venció.' });
            const codigo = digitos(req.body?.codigo), f = codigo.length === 6 ? await autorizado(req.body?.telefono) : null;
            if (!f?.codigo_hash || Date.parse(f.expira_en) < ahora() || f.intentos >= INTENTOS) return malo();
            // El intento se anota antes de comparar: varios a la vez no dan intentos de más
            const anotado = ok(await tabla().update({ intentos: f.intentos + 1 }).eq('telefono', f.telefono).eq('intentos', f.intentos).eq('codigo_hash', f.codigo_hash).select('telefono'));
            if (!anotado?.length || !crypto.timingSafeEqual(Buffer.from(hash(f.telefono, codigo)), Buffer.from(f.codigo_hash))) return malo();
            ok(await tabla().update({ codigo_hash: null }).eq('telefono', f.telefono));
            const pase = jwt.sign({ sub: f.telefono, tipo: 'pase' }, LLAVE, { expiresIn: PASE_HORAS + 'h' });
            res.setHeader('Set-Cookie', `${COOKIE}=${pase}; Path=${PROXY}; Max-Age=${PASE_HORAS * 3600}; HttpOnly; SameSite=Lax${publicBaseUrl.startsWith('https') ? '; Secure' : ''}`);
            res.json({ ok: true });
        } catch (e) {
            console.error('[CREDITOS] entrar:', e.message);
            res.status(500).json({ error: 'No se pudo completar. Intenta de nuevo.' });
        }
    });

    async function conPase(req, ruta) {
        const leer = (t) => { try { return jwt.verify(t, LLAVE); } catch (e) { return null; } };
        const envio = req.query?.envio && leer(String(req.query.envio));
        if (envio?.tipo === 'envio' && envio.ruta === ruta) return true;
        const c = String(req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(COOKIE + '='));
        const d = c && leer(c.slice(COOKIE.length + 1));
        return d?.tipo === 'pase' && !!(await autorizado(d.sub)); // si se le quita el acceso, el pase deja de servir
    }

    // Va antes del proxy de archivos: las aplicaciones de crédito se atienden aquí, el resto sigue igual
    app.use('/api/storage-proxy', async (req, res, next) => {
        const ruta = rutaCredito(req.path);
        if (!ruta) return next();
        try {
            if (!(await activo())) return next();
            res.set({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "frame-ancestors 'self'" });
            if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).end();
            if (!(await conPase(req, ruta))) return res.status(401).sendFile(path.join(__dirname, 'acceso-credito.html'), { cacheControl: false });
            for (const b of [PRIVADO, PUBLICO]) { // en el público solo si todavía no se ha pasado
                const { data } = await almacen(b).download(ruta);
                if (!data || data.type.startsWith(AVISO)) continue;
                res.set({ 'Content-Type': /^(application\/pdf|image\/(png|jpe?g|webp|gif))$/.test(data.type) ? data.type : 'application/pdf', 'Content-Disposition': 'inline; filename="aplicacion_de_credito"' });
                return res.send(Buffer.from(await data.arrayBuffer()));
            }
            res.status(404).send('No se encontró este documento.');
        } catch (e) {
            console.error('[CREDITOS] abrir:', e.message);
            res.status(503).send('No se pudo abrir el documento. Intenta de nuevo en un momento.');
        }
    });

    // ── Pasar lo público al almacén privado ──
    // Se borra del público solo después de comprobar que la copia privada es idéntica.
    const ponerAviso = async (ruta) => ok(await almacen(PUBLICO).upload(ruta, Buffer.from(aviso(publicBaseUrl + PROXY + ruta.split('/').map(encodeURIComponent).join('/'))), { contentType: AVISO, cacheControl: '60', upsert: true }));
    async function listar(cual) {
        const filas = [];
        for (let i = 0; ; i += 100) {
            const pagina = ok(await almacen(cual).list('creditos', { limit: 100, offset: i, sortBy: { column: 'name', order: 'asc' } })) || [];
            filas.push(...pagina.filter(x => x.id));
            if (pagina.length < 100) return filas;
        }
    }
    async function pasar(ruta) {
        const { data } = await almacen(PUBLICO).download(ruta);
        if (data?.type.startsWith(AVISO)) return false;
        if (!data) { await ponerAviso(ruta); return false; } // ya estaba en el privado
        const bytes = Buffer.from(await data.arrayBuffer());
        ok(await almacen(PRIVADO).upload(ruta, bytes, { contentType: data.type || 'application/pdf', upsert: true }));
        const copia = Buffer.from(await ok(await almacen(PRIVADO).download(ruta)).arrayBuffer());
        if (!bytes.length || !bytes.equals(copia)) throw new Error('la copia no coincide');
        ok(await almacen(PUBLICO).remove([ruta]));
        await ponerAviso(ruta);
        return true;
    }
    let pasando = false;
    async function proteger() {
        if (pasando) return null;
        pasando = true;
        let movidos = 0, fallos = 0;
        try {
            if (!(await activo())) return null;
            await almacenPrivado();
            const conAviso = new Set(), rutas = new Set();
            for (const x of await listar(PUBLICO)) (x.metadata?.mimetype === AVISO ? conAviso : rutas).add('creditos/' + x.name);
            for (const x of await listar(PRIVADO)) if (!conAviso.has('creditos/' + x.name)) rutas.add('creditos/' + x.name);
            // Las más antiguas quedaron en la carpeta de cada cliente
            for (let i = 0; ; i += 1000) {
                const filas = ok(await supabase.from('clientes_maestro').select('id, credit_app_url, adjuntos_oficina').order('id').range(i, i + 999)) || [];
                filas.flatMap(c => [c.credit_app_url, c.adjuntos_oficina?.app_url]).map(rutaCredito).filter(r => r.startsWith('clientes/')).forEach(r => rutas.add(r));
                if (filas.length < 1000) break;
            }
            for (const r of rutas) { try { if (await pasar(r)) movidos++; } catch (e) { fallos++; console.error('[CREDITOS] no se pudo proteger', r, e.message); } }
            if (movidos || fallos) console.log(`[CREDITOS] protegidas: ${movidos}, con error: ${fallos}`);
        } catch (e) { console.error('[CREDITOS] revisión:', e.message); } finally { pasando = false; }
        return { movidos, fallos };
    }
    if (cron) cron.schedule('*/5 * * * *', proteger);
    activo().catch(() => {});

    return { subir, enlaceEnvio, proteger };
}

module.exports = { iniciarCreditos, rutaCredito };
