/* ============================================================
   RENEW – components/logo-particulas.js
   Animación de bienvenida de Inicio:
   - Miles de partículas llegan desde los bordes y forman el logo de Renew
     (toman el color real del logo: turquesa → amarillo).
   - Ya formado, el logo "respira" y las partículas se apartan del mouse.
   - Puntitos de luz flotando en el fondo de la tarjeta.
   También lo usa la página de referidos (js/referidos-cliente.js) con más partículas y brillo.
   Solo se anima mientras se ve; con "reducir movimiento" queda el logo fijo.
   ============================================================ */

const LOGO = 'assets/images/renew copia logo.png';

export function montarLogoParticulas({ tarjeta, lienzoLogo, lienzoFondo, imgRespaldo, cantidad, brillo = false, tamano = 1, zona = tarjeta, logo = true }) {
    if (!tarjeta || !lienzoLogo || !lienzoFondo) return null;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = lienzoLogo.getContext('2d');
    const ctxF = lienzoFondo.getContext('2d');
    const W = lienzoLogo.clientWidth || 300, H = lienzoLogo.clientHeight || 230;
    lienzoLogo.width = W * dpr; lienzoLogo.height = H * dpr;
    ctx.scale(dpr, dpr);

    const movil = window.innerWidth < 768;
    // Entrada en remolino: cada partícula sale de un anillo alrededor del logo girando hacia adentro
    const lanzar = (p) => {
        const ang = Math.random() * Math.PI * 2, dist = Math.max(W, H) * (0.55 + Math.random() * 0.55);
        p.x = W / 2 + Math.cos(ang) * dist; p.y = H / 2 + Math.sin(ang) * dist;
        const giro = 7 + Math.random() * 6;
        p.vx = -Math.sin(ang) * giro; p.vy = Math.cos(ang) * giro;
    };
    let parts = [], luces = [], raton = { x: -9999, y: -9999 };
    let t0 = 0, raf = 0, visible = true, vivo = true;

    // ── Puntos del logo a partir de la imagen ──
    const img = new Image();
    img.onload = () => {
        if (!vivo) return;
        const esc = Math.min(W / img.width, H / img.height) * 0.92;
        const iw = Math.round(img.width * esc), ih = Math.round(img.height * esc);
        const ox = (W - iw) / 2, oy = (H - ih) / 2;
        const off = document.createElement('canvas');
        off.width = iw; off.height = ih;
        const o = off.getContext('2d', { willReadFrequently: true });
        o.drawImage(img, 0, 0, iw, ih);
        let datos;
        try { datos = o.getImageData(0, 0, iw, ih).data; } catch (e) { return; }
        const puntos = [];
        const paso = movil ? 2 : 1;
        for (let y = 0; y < ih; y += paso) {
            for (let x = 0; x < iw; x += paso) {
                const k = (y * iw + x) * 4;
                if (datos[k + 3] > 140) puntos.push([x + ox, y + oy, datos[k], datos[k + 1], datos[k + 2]]);
            }
        }
        const max = cantidad || (movil ? 900 : 2400);
        // Mezcla y recorta para no pasar del máximo
        for (let i = puntos.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [puntos[i], puntos[j]] = [puntos[j], puntos[i]]; }
        parts = puntos.slice(0, max).map(([tx, ty, r, g, b]) => {
            const p = {
                x: 0, y: 0, tx, ty, vx: 0, vy: 0,
                c: `rgb(${r},${g},${b})`,
                s: (1 + Math.random() * 1.2) * tamano,
                fase: Math.random() * Math.PI * 2,
                retraso: 0.25 + Math.random() * 0.6,
            };
            lanzar(p);
            return p;
        });
        if (imgRespaldo) imgRespaldo.style.display = 'none';
        lienzoLogo.style.display = 'block';
        t0 = performance.now();
        if (!raf) raf = requestAnimationFrame(cuadro);
    };

    // ── Luces del fondo ──
    let anchoF = 0, altoF = 0;
    const prepararFondo = () => {
        const fw = tarjeta.clientWidth, fh = tarjeta.clientHeight;
        if (fw === anchoF && fh === altoF) return; // en celular, mostrar u ocultar la barra del navegador no cambia nada
        anchoF = fw; altoF = fh;
        lienzoFondo.width = fw * dpr; lienzoFondo.height = fh * dpr;
        ctxF.setTransform(dpr, 0, 0, dpr, 0, 0);
        const n = movil ? 18 : 42;
        luces = Array.from({ length: n }, () => ({
            x: Math.random() * fw, y: Math.random() * fh,
            r: 0.6 + Math.random() * 1.8,
            vy: -(0.08 + Math.random() * 0.22), vx: (Math.random() - 0.5) * 0.12,
            a: 0.15 + Math.random() * 0.5, fase: Math.random() * Math.PI * 2,
            amarilla: Math.random() < 0.35,
        }));
    };
    prepararFondo();
    if (logo) img.src = LOGO;
    else { t0 = performance.now(); raf = requestAnimationFrame(cuadro); }

    function cuadro(ahora) {
        raf = 0;
        if (!vivo) return;
        if (!document.body.contains(lienzoLogo)) { destruir(); return; }
        const t = (ahora - t0) / 1000;

        // Logo
        ctx.clearRect(0, 0, W, H);
        const respira = Math.sin(t * 1.6) * 0.6;
        for (const p of parts) {
            const avance = Math.max(0, t - p.retraso);
            // Destino con un leve vaivén ("respira") ya formado
            const dx = p.tx + Math.cos(t * 1.3 + p.fase) * 0.6;
            const dy = p.ty + Math.sin(t * 1.1 + p.fase) * 0.6 + respira;
            const fuerza = avance > 0 ? Math.min(0.012 + avance * 0.03, 0.09) : 0;
            p.vx += (dx - p.x) * fuerza;
            p.vy += (dy - p.y) * fuerza;
            // El mouse aparta las partículas
            const mx = p.x - raton.x, my = p.y - raton.y, d2 = mx * mx + my * my;
            if (d2 < 2200) { const d = Math.sqrt(d2) || 1, f = (47 - d) / 47 * 2.2; p.vx += mx / d * f; p.vy += my / d * f; }
            const roce = avance > 0 ? 0.86 : 0.97;
            p.vx *= roce; p.vy *= roce;
            p.x += p.vx; p.y += p.vy;
            const alfa = Math.min(1, 0.25 + avance * 1.2);
            ctx.fillStyle = p.c;
            if (brillo) { ctx.globalAlpha = alfa * 0.16; ctx.fillRect(p.x - p.s, p.y - p.s, p.s * 3, p.s * 3); }
            ctx.globalAlpha = alfa;
            ctx.fillRect(p.x, p.y, p.s, p.s);
        }
        ctx.globalAlpha = 1;

        // Fondo
        const fw = lienzoFondo.width / dpr, fh = lienzoFondo.height / dpr;
        ctxF.clearRect(0, 0, fw, fh);
        for (const l of luces) {
            l.x += l.vx; l.y += l.vy;
            if (l.y < -5) { l.y = fh + 5; l.x = Math.random() * fw; }
            if (l.x < -5) l.x = fw + 5; else if (l.x > fw + 5) l.x = -5;
            const a = l.a * (0.55 + 0.45 * Math.sin(t * 1.5 + l.fase));
            ctxF.beginPath();
            ctxF.fillStyle = l.amarilla ? `rgba(234,212,40,${a})` : `rgba(0,223,191,${a})`;
            ctxF.shadowColor = l.amarilla ? 'rgba(234,212,40,.8)' : 'rgba(0,223,191,.8)';
            ctxF.shadowBlur = 6;
            ctxF.arc(l.x, l.y, l.r, 0, Math.PI * 2);
            ctxF.fill();
        }
        ctxF.shadowBlur = 0;

        if (visible && !document.hidden) raf = requestAnimationFrame(cuadro);
    }

    const seguir = () => { if (vivo && visible && !document.hidden && !raf && (parts.length || !logo)) raf = requestAnimationFrame(cuadro); };
    const io = new IntersectionObserver((es) => { visible = es.some(e => e.isIntersecting); seguir(); });
    io.observe(tarjeta);
    const alVer = () => seguir();
    document.addEventListener('visibilitychange', alVer);
    const alMover = (e) => { const r = lienzoLogo.getBoundingClientRect(); raton.x = e.clientX - r.left; raton.y = e.clientY - r.top; };
    const alSalir = () => { raton.x = raton.y = -9999; };
    zona.addEventListener('mousemove', alMover);
    zona.addEventListener('mouseleave', alSalir);
    let tRes = null;
    const alRedimensionar = () => { clearTimeout(tRes); tRes = setTimeout(prepararFondo, 150); };
    window.addEventListener('resize', alRedimensionar);

    function destruir() {
        vivo = false;
        cancelAnimationFrame(raf);
        io.disconnect();
        document.removeEventListener('visibilitychange', alVer);
        window.removeEventListener('resize', alRedimensionar);
        zona.removeEventListener('mousemove', alMover);
        zona.removeEventListener('mouseleave', alSalir);
    }

    // Vuelve a formar el logo desde los bordes (al regresar a la pestaña Inicio)
    function reiniciar() {
        if (!parts.length) return;
        for (const p of parts) lanzar(p);
        t0 = performance.now();
        seguir();
    }

    return { reiniciar, destruir };
}
