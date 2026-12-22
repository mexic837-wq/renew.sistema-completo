/* ============================================================
   RENEW OS – components/cumpleanos.js
   Tarjeta animada de cumpleaños (portal y Renew OS): pastel con velas,
   globos y confeti. Tocar el pastel sopla o vuelve a encender las velas.
   ============================================================ */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Paleta de Renew: turquesa, verde lima y ámbar del logo sobre azul noche
const COLORES = ['#00dfbf', '#84cc16', '#fbbf24', '#5eead4', '#bef264', '#ffffff'];
const sinMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const CSS = `
.bd-fondo{position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(2,10,16,.76);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:bdFade .2s ease;}
.bd-tarjeta{position:relative;width:100%;max-width:390px;max-height:calc(100vh - 36px);overflow:hidden auto;scrollbar-width:none;border-radius:32px;padding:30px 24px 24px;box-sizing:border-box;text-align:center;color:#fff;background:radial-gradient(circle at 50% 0,rgba(0,223,191,.6) 0,transparent 60%),radial-gradient(circle at 100% 100%,rgba(132,204,22,.28) 0,transparent 48%),linear-gradient(165deg,#0f766e,#0b3b46 55%,#071a26);border:1px solid rgba(0,223,191,.35);box-shadow:0 30px 80px rgba(0,223,191,.28);animation:bdEntra .55s cubic-bezier(.2,1.4,.4,1);}
.bd-tarjeta>*{position:relative;}
.bd-tarjeta .bd-globo{position:absolute;bottom:-90px;width:38px;height:48px;border-radius:50% 50% 48% 48%;opacity:.5;animation:bdSube linear infinite;pointer-events:none;}
.bd-globo::after{content:'';position:absolute;left:50%;top:100%;width:1px;height:38px;background:rgba(255,255,255,.6);}
.bd-tarjeta .bd-cerrar{position:absolute;top:16px;right:16px;z-index:2;width:38px;height:38px;border:0;border-radius:50%;background:rgba(255,255,255,.2);color:#fff;font-size:1.3rem;line-height:1;cursor:pointer;}
.bd-foto{width:104px;height:104px;margin:0 auto 14px;border-radius:50%;border:4px solid #fff;box-sizing:border-box;overflow:hidden;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#84cc16,#0d9488);font-size:2.2rem;font-weight:900;box-shadow:0 0 0 7px rgba(0,223,191,.3),0 14px 30px rgba(0,0,0,.25);}
.bd-foto img{width:100%;height:100%;object-fit:cover;}
.bd-sup{margin:0;font-size:.74rem;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:#bef264;}
.bd-nombre{margin:6px 0 12px;font-size:1.55rem;font-weight:900;line-height:1.15;color:#fff;overflow-wrap:anywhere;}
.bd-cuando{display:inline-block;padding:9px 16px;border-radius:99px;background:rgba(255,255,255,.18);font-size:.84rem;font-weight:800;}
.bd-pastel{display:block;margin:14px auto 0;padding:0;border:0;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent;}
.bd-pastel:focus-visible,.bd-cerrar:focus-visible,.bd-quitar:focus-visible{outline:3px solid #bef264;outline-offset:3px;border-radius:18px;}
.bd-llama{transform-box:fill-box;transform-origin:50% 100%;animation:bdLlama .5s ease-in-out infinite alternate;transition:opacity .25s;}
.bd-llama:nth-of-type(2){animation-delay:.17s;}.bd-llama:nth-of-type(3){animation-delay:.3s;}
.bd-apagado .bd-llama{opacity:0;}
.bd-pista{margin:4px 0 0;min-height:20px;font-size:.78rem;font-weight:700;color:rgba(255,255,255,.88);}
.bd-quitar{margin-top:14px;border:0;background:none;color:rgba(255,255,255,.75);font-size:.72rem;font-weight:700;text-decoration:underline;cursor:pointer;padding:8px;}
.bd-confeti{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:10051;}
@keyframes bdFade{from{opacity:0}}
@keyframes bdEntra{from{opacity:0;transform:scale(.7) translateY(40px)}}
@keyframes bdLlama{from{transform:scale(1,.88) rotate(-4deg)}to{transform:scale(.88,1.12) rotate(4deg)}}
@keyframes bdSube{to{transform:translateY(-820px) rotate(12deg)}}
@media (prefers-reduced-motion:reduce){.bd-fondo,.bd-tarjeta,.bd-llama{animation:none}.bd-tarjeta .bd-globo{display:none}}
`;

const PASTEL = `
<svg width="190" height="146" viewBox="0 0 190 146" aria-hidden="true">
  <ellipse cx="95" cy="134" rx="88" ry="10" fill="rgba(255,255,255,.35)"/>
  <rect x="22" y="86" width="146" height="46" rx="13" fill="#0d9488"/>
  <path d="M22 99a13 13 0 0 1 13-13h120a13 13 0 0 1 13 13v5c-8 13-17 13-24 0-8 15-17 15-25 0-7 12-17 12-24 0-8 15-17 15-25 0-7 13-17 13-24 0-8 13-16 13-24 0z" fill="#f0fdfa"/>
  <rect x="45" y="50" width="100" height="38" rx="12" fill="#84cc16"/>
  <path d="M45 61a11 11 0 0 1 11-11h78a11 11 0 0 1 11 11v4c-6 12-14 12-20 0-6 13-14 13-20 0-6 12-14 12-20 0-6 13-14 13-20 0-6 12-14 12-20 0z" fill="#fff"/>
  <g fill="#fff" opacity=".9"><circle cx="44" cy="121" r="3.5"/><circle cx="78" cy="123" r="3.5"/><circle cx="112" cy="123" r="3.5"/><circle cx="146" cy="121" r="3.5"/></g>
  <rect x="66" y="26" width="7" height="26" rx="3" fill="#00dfbf"/><rect x="92" y="22" width="7" height="30" rx="3" fill="#fbbf24"/><rect x="117" y="26" width="7" height="26" rx="3" fill="#00dfbf"/>
  <g><path class="bd-llama" d="M69.500 6c6 8 7 11 7 13a7 7 0 0 1-14 0c0-2 1-5 7-13z" fill="#fde047"/><path class="bd-llama" d="M95.500 2c6 8 7 11 7 13a7 7 0 0 1-14 0c0-2 1-5 7-13z" fill="#fde047"/><path class="bd-llama" d="M120.500 6c6 8 7 11 7 13a7 7 0 0 1-14 0c0-2 1-5 7-13z" fill="#fde047"/></g>
</svg>`;

// Confeti sobre un canvas; el bucle termina solo cuando cae la última pieza
function confeti(canvas, cantidad = 130) {
    if (sinMovimiento()) return;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const piezas = canvas._piezas || (canvas._piezas = []);
    for (let i = 0; i < cantidad; i++) {
        const izq = i % 2 === 0;
        piezas.push({
            x: izq ? 0 : canvas.width, y: canvas.height * 0.65,
            vx: (izq ? 1 : -1) * (2 + Math.random() * canvas.width / 95), vy: -(7 + Math.random() * 13),
            t: 6 + Math.random() * 7, g: Math.random() * 6, vg: (Math.random() - 0.5) * 0.3, c: COLORES[i % COLORES.length],
        });
    }
    if (canvas._activo) return;
    canvas._activo = true;
    let antes = performance.now();
    const paso = (ahora) => {
        const k = Math.min((ahora - antes) / 16.7, 3);
        antes = ahora;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        for (let i = piezas.length - 1; i >= 0; i--) {
            const p = piezas[i];
            p.vy += 0.3 * k; p.vx *= 0.985 ** k; p.x += p.vx * k; p.y += Math.min(p.vy, 5) * k; p.g += p.vg * k;
            if (p.y > canvas.height + 20) { piezas.splice(i, 1); continue; }
            ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.g); ctx.fillStyle = p.c;
            ctx.fillRect(-p.t / 2, -p.t / 4, p.t, p.t / 2); ctx.restore();
        }
        if (piezas.length && canvas.isConnected) requestAnimationFrame(paso);
        else canvas._activo = false;
    };
    requestAnimationFrame(paso);
}

/**
 * @param {object} o
 * @param {string} o.nombre
 * @param {string} [o.foto]
 * @param {Date}   o.fecha        Día del cumpleaños que se tocó en el calendario
 * @param {Function} [o.alQuitar] Solo si el usuario puede quitarlo del calendario
 */
export function mostrarCumpleanos({ nombre, foto, fecha, alQuitar }) {
    if (!document.getElementById('bd-estilos')) {
        const st = document.createElement('style');
        st.id = 'bd-estilos';
        st.textContent = CSS;
        document.head.appendChild(st);
    }
    document.getElementById('bd-modal')?.remove();

    const limpio = String(nombre || '').trim() || 'Nuestro compañero';
    const partes = limpio.split(/\s+/);
    const iniciales = (partes[0][0] + (partes[1]?.[0] || '')).toUpperCase();
    const hoy = new Date();
    const dias = Math.round((Date.UTC(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()) - Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / 86400000);
    const dia = fecha.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    const falta = dias === 0 ? '¡Es hoy!' : dias === 1 ? '¡Es mañana!' : dias > 1 ? `Faltan ${dias} días` : dias === -1 ? 'Fue ayer' : `Fue hace ${-dias} días`;

    const el = document.createElement('div');
    el.id = 'bd-modal';
    el.className = 'bd-fondo';
    el.innerHTML = `
        <div class="bd-tarjeta" role="dialog" aria-modal="true" aria-label="Cumpleaños de ${esc(limpio)}">
            ${[8, 24, 72, 88].map((x, i) => `<span class="bd-globo" style="left:${x}%;margin-left:-19px;background:${COLORES[i + 1]};animation-duration:${9 + i * 1.7}s;animation-delay:-${i * 3.1}s;"></span>`).join('')}
            <button type="button" class="bd-cerrar" aria-label="Cerrar">&times;</button>
            <div class="bd-foto">${esc(iniciales)}</div>
            <p class="bd-sup">${dias === 0 ? '¡Feliz cumpleaños!' : 'Cumpleaños de'}</p>
            <h2 class="bd-nombre">${esc(limpio)}</h2>
            <span class="bd-cuando">${esc(dia.charAt(0).toUpperCase() + dia.slice(1))} · ${falta}</span>
            <button type="button" class="bd-pastel" aria-label="Soplar las velas">${PASTEL}</button>
            <p class="bd-pista" aria-live="polite">Toca el pastel para soplar las velas</p>
            ${alQuitar ? '<button type="button" class="bd-quitar">Quitar este cumpleaños</button>' : ''}
        </div>
        <canvas class="bd-confeti"></canvas>`;
    if (foto) {
        // Si la foto no carga se quedan las iniciales
        const img = new Image();
        img.alt = '';
        img.onload = () => el.querySelector('.bd-foto').replaceChildren(img);
        img.src = foto;
    }
    document.body.appendChild(el);

    const previo = document.activeElement;
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    const cerrar = () => { el.remove(); document.removeEventListener('keydown', tecla); previo?.focus?.(); };
    document.addEventListener('keydown', tecla);
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('.bd-cerrar')) cerrar(); });
    el.querySelector('.bd-cerrar').focus({ preventScroll: true });

    const canvas = el.querySelector('.bd-confeti');
    const pastel = el.querySelector('.bd-pastel');
    pastel.addEventListener('click', () => {
        const apagado = pastel.classList.toggle('bd-apagado');
        pastel.setAttribute('aria-label', apagado ? 'Encender las velas' : 'Soplar las velas');
        el.querySelector('.bd-pista').textContent = apagado ? '¡Pide un deseo!' : 'Toca el pastel para soplar las velas';
        if (apagado) confeti(canvas, 170);
    });
    el.querySelector('.bd-quitar')?.addEventListener('click', () => { cerrar(); alQuitar(); });
    confeti(canvas);
}
