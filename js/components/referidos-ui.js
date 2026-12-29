/* Piezas compartidas del programa de referidos dentro del sistema:
   js/admin-referidos.js (Admin/CEO) y js/screens/misReferidos.js (vendedor). */
import { api, esc, hoja } from '../screens/servicios.js?v=13';

export const COLOR_REF = '#00a99d';
export const usd = (n) => '$' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
/** Con código de país, para llamar o abrir WhatsApp (los de Venezuela se guardan como 58…). */
export const conPais = (t) => (String(t || '').length === 12 ? String(t) : '1' + (t || ''));
export const tel = (t) => String(t || '').replace(/^58(\d{3})(\d{3})(\d{4})$/, '+58 $1 $2 $3').replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
export const fecha = (f) => (f ? new Date(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/New_York' }) : '');
export const toast = (m, tipo) => import('./toast.js').then(x => x.showToast(m, tipo)).catch(() => {});
export const ESTADOS = { 'Registrado': '#0ea5e9', 'En proceso': '#6366f1', 'Instalado': '#0d9488', 'Premio ganado': '#ca8a04', 'Cancelado': '#dc2626', 'Vencido': '#64748b', 'No cuenta': '#64748b', 'Por aprobar': '#d97706', 'Aprobado': '#0ea5e9', 'Pagado': '#16a34a', 'Anulado': '#dc2626' };
export const chip = (e) => `<span class="rfi-chip" style="--c:${ESTADOS[e] || '#64748b'}">${esc(e)}</span>`;

export function estilos() {
    if (document.getElementById('rfi-css')) return;
    const st = document.createElement('style');
    st.id = 'rfi-css';
    st.textContent = `
        .rfi { color: var(--text-primary); font-size: .9rem; }
        .rfi [hidden] { display: none !important; }
        .rfi-caja { background: var(--surface); border: 1px solid var(--border); border-radius: 18px; padding: 18px; }
        .rfi-caja + .rfi-caja { margin-top: 14px; }
        .rfi h2 { margin: 0; font-size: 1.05rem; font-weight: 800; }
        .rfi-nota { margin: 4px 0 0; color: var(--text-muted); font-size: .82rem; line-height: 1.45; }
        .rfi-chip { display: inline-flex; align-items: center; gap: 6px; font-size: .78rem; font-weight: 700; white-space: nowrap; }
        .rfi-chip::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
        .rfi-btn { min-height: 44px; padding: 0 16px; border: 1.5px solid var(--border); border-radius: 12px; background: var(--surface); color: var(--text-primary); font: inherit; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; text-decoration: none; }
        .rfi-btn.pri { background: #00776f; border-color: #00776f; color: #fff; }
        .rfi-btn.mal { color: #dc2626; }
        .rfi-btn:disabled { opacity: .5; cursor: default; }
        .rfi-cifras { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1px; background: var(--border); border: 1px solid var(--border); border-radius: 18px; overflow: hidden; margin-bottom: 14px; }
        .rfi-cifras div:last-child { grid-column: auto / -1; }
        .rfi-cifras div { background: var(--surface); padding: 16px 18px; }
        .rfi-cifras dt { color: var(--text-muted); font-size: .82rem; font-weight: 600; }
        .rfi-cifras dd { margin: 2px 0 0; font-size: 1.55rem; font-weight: 800; font-variant-numeric: tabular-nums; }
        .rfi-cifras small { color: var(--text-muted); font-size: .78rem; font-weight: 600; }
        .rfi-tabs { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; border-bottom: 1px solid var(--border); margin-bottom: 14px; }
        .rfi-tabs button { min-height: 46px; padding: 0 14px; border: 0; border-bottom: 3px solid transparent; background: none; color: var(--text-muted); font: inherit; font-weight: 700; white-space: nowrap; cursor: pointer; }
        .rfi-tabs button[aria-selected="true"] { color: var(--text-primary); border-color: ${COLOR_REF}; }
        .rfi-filtros { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }
        .rfi-campo { min-height: 46px; padding: 10px 12px; border: 1.5px solid var(--border); border-radius: 12px; background: var(--bg, var(--surface)); color: var(--text-primary); font: inherit; font-size: 1rem; font-weight: 500; box-sizing: border-box; min-width: 0; }
        .rfi-filtros input { flex: 1 1 200px; }
        .rfi label { font-weight: 600; font-size: .85rem; }
        .rfi-form label { display: block; margin-top: 12px; }
        .rfi-form label .rfi-campo { display: block; width: 100%; margin-top: 5px; }
        .rfi-form label.rfi-casilla { display: flex; gap: 10px; align-items: flex-start; font-weight: 500; line-height: 1.45; }
        .rfi-casilla input { width: 20px; height: 20px; flex: none; margin: 0; accent-color: ${COLOR_REF}; }
        .rfi-error { color: #dc2626; font-weight: 700; font-size: .85rem; margin: 12px 0 0; }
        .rfi-error:empty { display: none; }
        .rfi-tabla { width: 100%; border-collapse: collapse; }
        .rfi-tabla th { text-align: left; font-size: .78rem; font-weight: 600; color: var(--text-muted); padding: 10px 12px 8px 0; white-space: nowrap; }
        .rfi-tabla td { padding: 12px 12px 12px 0; border-top: 1px solid var(--border); vertical-align: top; }
        .rfi-tabla td:last-child { padding-right: 0; }
        .rfi-tabla .num { text-align: right; font-variant-numeric: tabular-nums; }
        .rfi-tabla b { font-weight: 700; } .rfi-tabla small { display: block; color: var(--text-muted); font-size: .8rem; margin-top: 2px; }
        .rfi-tabla a { color: inherit; }
        .rfi-acc { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
        .rfi-vacio { padding: 34px 12px; text-align: center; color: var(--text-muted); font-weight: 600; }
        .rfi-qr { background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 8px; width: 150px; box-sizing: border-box; }
        .rfi-qr svg { display: block; width: 100%; height: auto; }
        .rfi-dos { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
        .rfi-nivel { display: grid; grid-template-columns: 1fr 1fr 44px; gap: 8px; margin-top: 8px; align-items: end; }
        .rfi-btn.solo { padding: 0; width: 46px; flex: none; }
        .rfi-wa { background: #25d36624; border-color: #25d36670; } .rfi-wa i { color: #128c4a; font-size: 1.2rem; } html.dark .rfi-wa i, .dark-theme .rfi-wa i { color: #4ade80; }
        .rfi-sigue.tarde b { color: #dc2626; } html.dark .rfi-sigue.tarde b { color: #f87171; }
        .rs-body.rfi-pantalla { padding: 16px 16px 110px; } .rfi-pantalla .srv-tema { margin-top: 0 !important; }
        .rfi-top { display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: center; justify-content: space-between; margin-bottom: 18px; } .rfi-top .btns { display: flex; gap: 8px; }
        .rfi-top .rfi-tabs { flex: 1 1 420px; margin: 0; }
        .rfi-camino { display: flex; gap: 8px; margin-bottom: 16px; overflow-x: auto; scrollbar-width: none; }
        .rfi-camino button { position: relative; flex: 1 1 0; min-width: 0; padding: 14px 14px 12px; border: 1.5px solid var(--border); border-radius: 16px; background: var(--surface); color: var(--text-muted); font: inherit; font-size: .84rem; font-weight: 600; text-align: left; cursor: pointer; white-space: nowrap; transition: border-color .15s, background-color .15s; }
        .rfi-camino .n { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; } .rfi-camino b { color: var(--text-primary); font-size: 1.7rem; font-weight: 800; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .rfi-camino i { width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; font-size: .95rem; color: var(--c); background: color-mix(in srgb, var(--c) 15%, transparent); }
        .rfi-camino button.cero b { color: var(--text-muted); font-weight: 600; } .rfi-camino button.cero i { color: var(--text-muted); background: rgba(148,163,184,.16); }
        .rfi-camino button:hover { border-color: var(--c); } .rfi-camino button[aria-pressed="true"] { border-color: var(--c); background: color-mix(in srgb, var(--c) 11%, var(--surface)); color: var(--text-primary); }
        .rfi-gente { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
        .rfi-gente > .rfi-vacio { grid-column: 1 / -1; }
        .rfi-persona { display: flex; flex-direction: column; gap: 14px; padding: 16px; border: 1px solid var(--border); border-radius: 18px; background: var(--surface); color: inherit; font: inherit; text-align: left; box-sizing: border-box; min-width: 0; }
        .rfi-cab { display: flex; align-items: center; gap: 12px; width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
        .rfi-cab .txt { flex: 1; min-width: 0; } .rfi-cab b { display: block; font-size: 1.05rem; font-weight: 700; overflow-wrap: anywhere; line-height: 1.3; } .rfi-cab .txt span { color: var(--text-muted); font-variant-numeric: tabular-nums; }
        .rfi-cab > i { color: var(--text-muted); font-size: .85rem; }
        .rfi-ini { flex: none; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: .95rem; color: #00776f; background: #00a99d24; } html.dark .rfi-ini { color: #5eead4; }
        .rfi-va { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; } .rfi-va span:last-of-type { color: var(--text-muted); font-size: .82rem; } .rfi-va .rfi-chip { font-size: .88rem; color: var(--text-primary); } .rfi-va .rfi-barra { flex: 1 0 100%; }
        .rfi-va.tarde span:last-of-type { color: #dc2626; font-weight: 700; } html.dark .rfi-va.tarde span:last-of-type { color: #f87171; }
        .rfi-barra { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; margin-top: 7px; } .rfi-barra i { height: 6px; border-radius: 3px; background: var(--border); } .rfi-barra .si { background: var(--c, #00a99d); }
        .rfi-persona .de { margin: 0; color: var(--text-muted); font-size: .84rem; line-height: 1.5; } .rfi-persona .de b { color: var(--text-primary); font-weight: 600; }
        .rfi-persona .hacer { display: flex; gap: 8px; margin-top: auto; } .rfi-persona .hacer .rfi-btn:not(.solo) { flex: 1; min-width: 0; }
        .rfi-btn.verde { background: #0f7a41; border-color: #0f7a41; color: #fff; }
        .rfi-cuantos { flex: none; text-align: center; min-width: 76px; } .rfi-cuantos strong { display: block; font-size: 1.8rem; font-weight: 800; line-height: 1.05; color: #00776f; font-variant-numeric: tabular-nums; } html.dark .rfi-cuantos strong { color: #5eead4; } .rfi-cuantos small { color: var(--text-muted); font-size: .78rem; font-weight: 600; }
        button.rfi-persona { cursor: pointer; transition: border-color .15s; } button.rfi-persona:hover { border-color: ${COLOR_REF}; }
        .rfi-suyos { list-style: none; margin: 10px 0 0; padding: 0; } .rfi-suyos li { border-top: 1px solid var(--border); }
        .rfi-suyos button, .rfi-suyos .fila { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 54px; padding: 8px 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; box-sizing: border-box; } .rfi-suyos button { cursor: pointer; }
        .rfi-suyos b { display: block; font-weight: 700; } .rfi-suyos small { color: var(--text-muted); font-size: .8rem; }
        .rfi-pie { display: flex; gap: 10px; width: 100%; } .rfi-pie .rfi-btn { flex: 1; min-width: 0; padding: 0 10px; }
        .rfi-inicio { padding: 34px 30px; } .rfi-inicio h2 { font-size: 1.35rem; } .rfi-inicio .btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 26px; }
        .rfi-pasos { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 26px; margin: 22px 0 0; padding: 0; } .rfi-pasos li { display: flex; gap: 12px; } .rfi-pasos b { display: block; font-size: 1rem; font-weight: 700; } .rfi-pasos p { margin: 3px 0 0; color: var(--text-muted); line-height: 1.5; }
        .rfi-btn:focus-visible, .rfi-cab:focus-visible, .rfi-persona:focus-visible, .rfi-camino button:focus-visible, .rfi-suyos button:focus-visible { outline: 3px solid ${COLOR_REF}; outline-offset: 2px; }
        .rfi-sigue { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; margin: 14px 0; padding: 12px 14px; border-radius: 12px; background: #00a99d1a; } .rfi-sigue span { color: var(--text-muted); }
        .rfi-abre { border: 0; background: none; padding: 0; color: inherit; font: inherit; font-weight: 700; text-align: left; cursor: pointer; text-decoration: underline; text-decoration-color: var(--border); text-underline-offset: 4px; }
        .rfi-datos { margin: 16px 0 0; } .rfi-datos div { display: flex; justify-content: space-between; gap: 16px; padding: 10px 0; border-top: 1px solid var(--border); }
        .rfi-datos dt { color: var(--text-muted); flex: none; } .rfi-datos dd { margin: 0; text-align: right; font-weight: 600; overflow-wrap: anywhere; }
        .rfi-linea { list-style: none; margin: 10px 0 0; padding: 0; }
        .rfi-linea li { position: relative; display: flex; justify-content: space-between; gap: 12px; padding: 0 0 16px 24px; color: var(--text-muted); }
        .rfi-linea li::before { content: ''; position: absolute; left: 0; top: 5px; width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--border); background: var(--surface); box-sizing: border-box; z-index: 1; }
        .rfi-linea li:not(:last-child)::after { content: ''; position: absolute; left: 5px; top: 10px; bottom: -6px; width: 2px; background: var(--border); }
        .rfi-linea li.si { color: var(--text-primary); font-weight: 600; } .rfi-linea li.si::before { background: ${COLOR_REF}; border-color: ${COLOR_REF}; }
        .rfi-linea span { font-weight: 500; color: var(--text-muted); text-align: right; }
        .rfi-mes { display: flex; gap: 16px; align-items: center; } .rfi-mes img { width: 132px; aspect-ratio: 4/3; object-fit: cover; border-radius: 12px; flex: none; }
        .rfi-mes > div { flex: 1; min-width: 0; }
        .rfi-aviso { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center; justify-content: space-between; background: #ffc40022; border: 1px solid #ffc400; border-radius: 18px; padding: 14px 18px; margin-bottom: 14px; font-weight: 600; }
        .rfi-meses { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; margin-top: 14px; }
        .rfi-meses button { display: flex; flex-direction: column; padding: 0; border: 1.5px solid var(--border); border-radius: 14px; overflow: hidden; background: var(--surface); color: var(--text-primary); font: inherit; text-align: left; cursor: pointer; }
        .rfi-meses button.hoy { border-color: ${COLOR_REF}; } .rfi-meses button:disabled { cursor: default; opacity: .7; }
        .rfi-meses .foto { height: 130px; display: grid; place-items: center; background: var(--bg, #f1f5f9); color: var(--text-muted); font-weight: 600; }
        .rfi-meses img { width: 100%; height: 130px; object-fit: cover; display: block; }
        .rfi-meses .pie { padding: 12px 14px; } .rfi-meses .pie b { display: block; font-weight: 700; } .rfi-meses .pie small { color: var(--text-muted); font-size: .82rem; }
        .rfi-previa { margin-top: 18px; background: #fff; color: #08222e; border: 1px solid var(--border); border-radius: 16px; overflow: hidden; } .rfi-previa img { width: 100%; aspect-ratio: 16/9; object-fit: cover; display: block; }
        .rfi-previa div { padding: 14px 16px; } .rfi-previa p { margin: 0; } .rfi-previa b { font-size: 1.2rem; }
        @media (max-width: 760px) {
            .rfi-cifras { grid-template-columns: 1fr 1fr; } .rfi-cifras div:last-child:nth-child(odd) { grid-column: 1 / -1; }
            .rfi-meses { grid-template-columns: 1fr 1fr; gap: 10px; } .rfi-meses .foto, .rfi-meses img { height: 96px; }
            .rfi-abre { min-height: 36px; }
            .rfi-mes { align-items: flex-start; } .rfi-mes img { width: 104px; }
            .rfi-tabla thead { display: none; }
            .rfi-tabla tr { display: block; padding: 12px 0; border-top: 1px solid var(--border); }
            .rfi-tabla tbody tr:first-child { border-top: 0; }
            .rfi-tabla td { display: flex; justify-content: space-between; gap: 14px; border: 0; padding: 4px 0; text-align: right; }
            .rfi-tabla td:empty { display: none; }
            .rfi-tabla td[data-l]::before { content: attr(data-l); color: var(--text-muted); font-size: .82rem; font-weight: 600; text-align: left; flex: none; }
            .rfi-tabla td:first-child { display: block; text-align: left; font-size: 1rem; }
            .rfi-acc { width: 100%; margin-top: 6px; } .rfi-acc .rfi-btn { flex: 1; }
            .rfi-caja { padding: 16px; }
            .rfi-top { margin-bottom: 14px; } .rfi-top .btns { width: 100%; order: -1; } .rfi-top .btns .rfi-btn { flex: 1 1 0; padding: 0 8px; } .rfi-top .rfi-tabs { flex-basis: 100%; }
            .rfi-camino { margin: 0 -16px 14px; padding: 0 16px 4px; } .rfi-camino button { flex: 0 0 116px; }
            .rfi-gente { grid-template-columns: minmax(0, 1fr); } .rfi-pasos { grid-template-columns: 1fr; gap: 18px; } .rfi-inicio { padding: 24px 18px; } .rfi-inicio .btns .rfi-btn { flex: 1 1 100%; }
            .rfi-filtros input, .rfi-filtros select { flex: 1 1 100%; } .rfi-filtros .rfi-btn { flex: 1 1 auto; }
        }`;
    document.head.appendChild(st);
}

export async function qrSvg(texto) {
    if (!window.qrcode) await new Promise((ok, mal) => { const s = document.createElement('script'); s.src = 'js/vendor/qrcode.js'; s.onload = ok; s.onerror = mal; document.head.appendChild(s); });
    const q = window.qrcode(0, 'M'); q.addData(texto); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}
export async function copiar(texto) {
    try { await navigator.clipboard.writeText(texto); toast('Enlace copiado', 'success'); } catch (e) { window.prompt('Copia el enlace:', texto); }
}
// Ejecuta una acción con su botón bloqueado y el error a la vista
export async function conBoton(b, error, fn) {
    b.disabled = true; if (error) error.textContent = '';
    try { await fn(); } catch (e) { if (error) error.textContent = e.message; else toast(e.message, 'error'); } finally { b.disabled = false; }
}

/** '2027-01' → 'enero de 2027' (o solo 'enero'). */
export const nombreMes = (mes, conAnio = true) => new Date(mes + '-15T12:00:00Z').toLocaleDateString('es-ES', { month: 'long', timeZone: 'UTC', ...(conAnio ? { year: 'numeric' } : {}) });
export async function subirFoto(archivo) {
    const fd = new FormData(); fd.append('type', 'referidos'); fd.append('file', archivo);
    const r = await fetch('/api/upload', { method: 'POST', body: fd }), j = await r.json().catch(() => ({}));
    if (!r.ok || !j.url) throw new Error('No se pudo subir la foto' + (j.error ? ': ' + j.error : ''));
    return j.url;
}

// ── Seguimiento de cada referido (lo usan el vendedor y Admin/CEO) ──────────
const yo = () => { try { return JSON.parse(localStorage.getItem('rs_user')) || {}; } catch (e) { return {}; } };
const CERRADOS = ['Cancelado', 'Vencido', 'No cuenta'];
// El camino de un referido, en orden
const ETAPAS = [
    ['contactar', 'Por contactar', 'fa-comment-dots', '#d97706', r => r.estado === 'Registrado' && !r.contactado],
    ['contactado', 'Contactado', 'fa-phone', '#0284c7', r => r.estado === 'Registrado' && r.contactado && !r.ficha],
    ['prospecto', 'Prospecto', 'fa-user-check', '#6366f1', r => r.estado === 'Registrado' && r.contactado && !!r.ficha],
    ['proceso', 'Con proyecto', 'fa-diagram-project', '#0891b2', r => r.estado === 'En proceso'],
    ['instalado', 'Instalado', 'fa-house-circle-check', '#0d9488', r => r.estado === 'Instalado'],
    ['premio', 'Premio ganado', 'fa-gift', '#b45309', r => r.estado === 'Premio ganado'],
];
const cerrado = (r) => CERRADOS.includes(r.estado);
export const porContactar = (refs) => refs.filter(ETAPAS[0][4]).length;
/** Etapa como texto de color, para listas cortas. */
export const etapa = (r) => { const e = ETAPAS.find(x => x[4](r)); return `<span class="rfi-chip" style="--c:${e ? e[3] : '#64748b'}">${e ? e[1] : esc(r.estado)}</span>`; };
const iniciales = (n) => esc(String(n || '').trim().split(/\s+/).filter((_, i, l) => i === 0 || i === l.length - 1).map(x => x[0] || '').join('').toUpperCase());
const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
function hace(f) {
    const h = Math.floor((Date.now() - new Date(f).getTime()) / 36e5);
    return h < 1 ? 'hace un momento' : h < 24 ? `hace ${h} h` : h < 48 ? 'hace 1 día' : h < 24 * 30 ? `hace ${Math.floor(h / 24)} días` : `el ${fecha(f)}`;
}
const waReferido = (r) => {
    const nombre = String(yo().nombre || '').trim().split(' ')[0];
    return `https://wa.me/${conPais(r.telefono)}?text=${encodeURIComponent(`Hola ${String(r.nombre).split(' ')[0]}, ${nombre ? `soy ${nombre} de Renew` : 'te escribimos de Renew'}. ${r.referidor ? `${String(r.referidor).split(' ')[0]} nos recomendó escribirte` : 'Te escribimos'} para ayudarte a tener agua de mejor calidad en tu casa. ¿Cuándo te queda bien que hablemos?`)}`;
};
const urlProyecto = (proyecto, cliente) => `index.html?deepProyecto=${encodeURIComponent(proyecto)}&deepCliente=${encodeURIComponent(cliente)}`;
const urlFicha = (cliente) => `index.html?deepCliente=${encodeURIComponent(cliente)}`;
const vigente = (r) => r.premios.find(p => p.estado !== 'Anulado');

/** En qué va, qué sigue y cuántos de los 6 pasos lleva. */
function avance(r) {
    if (cerrado(r)) return { paso: 0, color: '#64748b', titulo: r.estado, nota: esc(r.motivo || '') };
    const i = ETAPAS.findIndex(e => e[4](r)), [clave, titulo, , color] = ETAPAS[i], p = vigente(r), base = { paso: i + 1, clave, titulo, color };
    if (clave === 'premio') return { ...base, nota: p?.estado === 'Pagado' ? 'Ya se entregó' : 'Falta entregarlo' };
    if (clave === 'instalado') return { ...base, nota: 'Premio por aprobar' };
    if (clave === 'proceso') return { ...base, nota: r.proyecto ? `${esc(r.proyecto.fase)}, paso ${r.proyecto.paso} de ${r.proyecto.pasos}` : '' };
    if (clave === 'prospecto') return { ...base, nota: /^declinad/i.test(r.ficha) ? 'Su ficha está declinada' : 'Sigue crear su proyecto' };
    if (clave === 'contactado') return { ...base, nota: 'Sigue pasarlo a prospecto' };
    const tarde = Date.now() - new Date(r.created_at).getTime() > 864e5;
    return { ...base, nota: tarde ? 'Pasaron más de 24 horas' : 'Escríbele antes de 24 horas', tarde };
}
const botonWa = (r, corto, texto = 'Escribir por WhatsApp') => `<a class="rfi-btn ${corto ? 'rfi-wa solo' : 'verde'}" aria-label="WhatsApp a ${esc(r.nombre)}" data-toco="${esc(r.id)}" href="${esc(waReferido(r))}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i>${corto ? '' : ` ${texto}`}</a>`;
const botonTel = (r, texto = '') => `<a class="rfi-btn${texto ? '' : ' solo'}" data-toco="${esc(r.id)}" href="tel:+${esc(conPais(r.telefono))}" aria-label="Llamar a ${esc(r.nombre)}"><i class="fa-solid fa-phone"></i>${texto}</a>`;
function botonProyecto(r, clase = 'pri') {
    if (r.proyecto) return `<a class="rfi-btn ${clase}" href="${esc(urlProyecto(r.proyecto.id, r.cliente_id))}">Abrir proyecto</a>`;
    return ['No cuenta', 'Instalado', 'Premio ganado'].includes(r.estado) ? '' : `<button class="rfi-btn ${clase}" data-crear="proyecto" data-id="${esc(r.id)}">Crear proyecto</button>`;
}
const puedeProspecto = (r) => !r.ficha && ['Registrado', 'Vencido'].includes(r.estado);
const botonProspecto = (r) => `<button class="rfi-btn pri" data-crear="prospecto" data-id="${esc(r.id)}">Pasar a prospecto</button>`;
/** Un solo botón principal: lo que toca hacer ahora con esta persona. */
function siguiente(r, a, ctx) {
    if (ctx.verPremios && vigente(r)?.estado === 'Por aprobar') return '<button class="rfi-btn pri" data-premios>Revisar premio</button>';
    if (a.clave === 'contactar') return botonWa(r);
    return puedeProspecto(r) ? botonProspecto(r) : botonProyecto(r);
}
const post = (r, accion, body = {}) => api(`/api/referidos/caso/${encodeURIComponent(r.id)}/${accion}`, { method: 'POST', body: JSON.stringify(body) });
// Al abrir WhatsApp o llamar queda como contactado
function tocar(r, listo) {
    if (r.contactado || !r.con_notas) return;
    r.contactado = true; r.contactado_en = new Date().toISOString();
    post(r, 'seguimiento').catch(() => { r.contactado = false; toast('No se pudo anotar el contacto', 'warning'); }).finally(listo);
}

/** Pestañas de la sección y sus dos acciones, siempre a la vista. */
export const barra = (tabs, activa) => `<div class="rfi-top"><div class="rfi-tabs" role="tablist">${tabs.map(([k, t]) => `<button role="tab" data-tab="${k}" aria-selected="${activa === k}">${t}</button>`).join('')}</div>
    <div class="btns"><button class="rfi-btn" data-invitar><i class="fa-solid fa-paper-plane"></i> Invitar a referir</button><button class="rfi-btn pri" data-registrar><i class="fa-solid fa-plus"></i> Registrar referido</button></div></div>`;
/** `ctx`: { enlace, premioMes, referidores, recargar }. Vale para la barra y para la pantalla vacía. */
export function acciones(cont, ctx) {
    cont.querySelectorAll('[data-invitar]').forEach(b => { b.onclick = () => invitar(ctx); });
    cont.querySelectorAll('[data-registrar]').forEach(b => { b.onclick = () => registrar(ctx); });
    const tabs = cont.querySelector('.rfi-tabs'), a = tabs?.querySelector('[aria-selected="true"]');
    if (a) tabs.scrollLeft = a.offsetLeft - tabs.offsetLeft - 40; // que la pestaña abierta se vea completa en celular
}
const inicio = `<div class="rfi-caja rfi-inicio"><h2>Aquí verás a cada persona que te recomienden</h2>
    <ol class="rfi-pasos"><li><span class="rfi-ini">1</span><div><b>Invita a alguien a referir</b><p>A un cliente, desde su ficha o su proyecto. A cualquier otra persona, con tu enlace.</p></div></li>
        <li><span class="rfi-ini">2</span><div><b>Esa persona agrega a sus conocidos</b><p>Llegan aquí con su nombre, teléfono y dirección.</p></div></li>
        <li><span class="rfi-ini">3</span><div><b>Tú los atiendes</b><p>Escríbeles, pásalos a prospecto y crea su proyecto. Al terminar la instalación se gana el premio.</p></div></li></ol>
    <div class="btns"><button class="rfi-btn pri" data-invitar><i class="fa-solid fa-paper-plane"></i> Invitar a referir</button><button class="rfi-btn" data-registrar><i class="fa-solid fa-plus"></i> Registrar referido</button></div></div>`;

function invitar({ enlace, premioMes: m }) {
    const wa = `https://wa.me/?text=${encodeURIComponent(`Hola, con Renew puedes ganar un premio por cada persona que recomiendes. ${m ? `El premio de este mes es: ${m.nombre}. ` : ''}Entra aquí con tu teléfono: ${enlace}`)}`;
    const h = hoja('rfi-hoja', 'Invitar a referir', `<div class="rfi"><p style="margin:0;line-height:1.55;">Envía tu enlace a quien quiera ganar premios recomendando a Renew. Entra con su teléfono, agrega a sus conocidos y tú los atiendes.</p>
        <div class="rfi-dos" style="margin-top:16px;"><a class="rfi-btn verde" href="${esc(wa)}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a><button class="rfi-btn" data-copiar><i class="fa-regular fa-copy"></i> Copiar enlace</button></div>
        <div class="rfi-qr" data-qr style="width:min(220px,100%);min-height:200px;margin:20px auto 0;"></div><p class="rfi-nota" style="text-align:center;margin-top:10px;">O que escanee este código con la cámara.</p>
        <p class="rfi-nota" style="margin-top:18px;">Si ya es cliente, envíale el suyo desde su ficha o su proyecto: entra sin registrarse. A las personas recomendadas no se les envía ningún enlace.</p></div>`);
    h.el.querySelector('[data-copiar]').onclick = () => copiar(enlace);
    const q = h.el.querySelector('[data-qr]'); qrSvg(enlace).then(x => { q.innerHTML = x; }).catch(() => { q.hidden = true; });
}

function registrar({ referidores, recargar }) {
    const campo = (n, l, x = '') => `<label>${l}<input class="rfi-campo" name="${n}" autocomplete="off" ${x}></label>`;
    const h = hoja('rfi-hoja', 'Registrar referido', `<form class="rfi rfi-form" novalidate>
            <h2>Quién refiere</h2>${campo('r_tel', 'Teléfono', 'type="tel" inputmode="tel" list="rfi-lista"')}
            <datalist id="rfi-lista">${referidores.map(r => `<option value="${esc(r.telefono)}">${esc(r.nombre)}</option>`).join('')}</datalist>
            <div data-nombre-r>${campo('r_nombre', 'Nombre completo')}</div>
            <h2 style="margin-top:22px;">A quién refiere</h2>
            ${campo('nombre', 'Nombre completo')}${campo('telefono', 'Teléfono', 'type="tel" inputmode="tel"')}${campo('direccion', 'Dirección completa')}${campo('email', 'Correo (opcional)', 'type="email"')}
            <label class="rfi-casilla"><input type="checkbox" name="acepta"><span>Esta persona aceptó que Renew la contacte por llamada, mensaje de texto o WhatsApp.</span></label>
            <p class="rfi-error" role="alert"></p>
        </form>`, '<button class="rfi-btn pri" style="width:100%;">Registrar</button>', 'Queda guardado que lo registraste tú');
    const f = h.el.querySelector('form'), b = h.el.querySelector('.srv-pie .rfi-btn');
    // Si quien refiere ya está registrado, solo hace falta su teléfono
    f.r_tel.oninput = () => { const t = f.r_tel.value.replace(/\D/g, '').slice(-10); f.querySelector('[data-nombre-r]').hidden = referidores.some(r => t.length === 10 && r.telefono.endsWith(t)); };
    f.onsubmit = (e) => { e.preventDefault(); b.click(); };
    b.onclick = () => conBoton(b, f.querySelector('.rfi-error'), async () => {
        const r = await api('/api/referidos/vendedor/registrar', { method: 'POST', body: JSON.stringify({
            referidor: { telefono: f.r_tel.value, nombre: f.r_nombre.value },
            referido: { nombre: f.nombre.value, telefono: f.telefono.value, direccion: f.direccion.value, email: f.email.value, acepta: f.acepta.checked },
        }) });
        h.cerrar();
        toast(r.cuenta ? `Referido registrado a nombre de ${esc(r.referidor)}` : `Se guardó, pero no cuenta para premio: ${esc(r.motivo)}`, r.cuenta ? 'success' : 'warning');
        recargar();
    });
}

/** Referidos por etapa. `ctx`: { refs, estado, admin, vendedores, recargar, verPremios } más lo de `acciones`. */
export function tablero(cont, ctx) {
    const { refs, estado, admin } = ctx, mio = String(yo().id || '');
    const vend = [...new Map(refs.map(r => [r.vendedor_id || '', r.vendedor_nombre || 'Call Center']))].sort((a, b) => (b[0] === mio) - (a[0] === mio) || a[1].localeCompare(b[1]));
    if (!refs.length) { cont.innerHTML = inicio; acciones(cont, ctx); return; }
    cont.innerHTML = `<div class="rfi-camino" role="group" aria-label="Filtrar por etapa"></div>
        <div class="rfi-filtros"><input class="rfi-campo" type="search" data-q placeholder="Buscar por nombre o teléfono" aria-label="Buscar por nombre o teléfono" value="${esc(estado.q)}">
        ${admin && vend.length > 1 ? `<select class="rfi-campo" data-v aria-label="Vendedor"><option value="todos">Todos los vendedores</option>${vend.map(([k, t]) => `<option value="${esc(k)}" ${estado.vendedor === k ? 'selected' : ''}>${esc(t)}${k && k === mio ? ' (yo)' : ''}</option>`).join('')}</select>` : ''}
        <button class="rfi-btn" data-etapa="cerrado"></button><button class="rfi-btn" data-etapa="">Ver todos</button></div><div class="rfi-gente" data-l style="margin-top:12px;"></div>`;
    const camino = cont.querySelector('.rfi-camino'), lista = cont.querySelector('[data-l]'), cerrados = cont.querySelector('[data-etapa="cerrado"]'), todos = cont.querySelector('[data-etapa=""]');
    const pintar = () => {
        if (!cont.isConnected) return;
        const q = String(estado.q || '').trim().toLowerCase(), num = q.replace(/\D/g, '');
        const base = refs.filter(r => (!admin || !estado.vendedor || estado.vendedor === 'todos' || (r.vendedor_id || '') === estado.vendedor)
            && (!q || `${r.nombre} ${r.referidor} ${r.vendedor_nombre || ''}`.toLowerCase().includes(q) || (num && r.telefono.includes(num))));
        const activa = ETAPAS.find(e => e[0] === estado.etapa), ya = estado.etapa === 'cerrado';
        // Primero lo que hay que atender; los cerrados al final
        const l = base.filter(activa ? activa[4] : ya ? cerrado : () => true).sort((a, b) => cerrado(a) - cerrado(b) || (b.estado === 'Registrado' && !b.contactado) - (a.estado === 'Registrado' && !a.contactado));
        camino.innerHTML = ETAPAS.map(([k, t, ic, c, f]) => { const n = base.filter(f).length; return `<button data-etapa="${k}" class="${n ? '' : 'cero'}" style="--c:${c}" aria-pressed="${k === estado.etapa}"><span class="n"><b>${n}</b><i class="fa-solid ${ic}" aria-hidden="true"></i></span>${t}</button>`; }).join('');
        const nc = base.filter(cerrado).length;
        cerrados.textContent = `Cerrados (${nc})`; cerrados.hidden = !nc || ya; todos.hidden = !estado.etapa;
        lista.innerHTML = l.length ? l.map(r => {
            const a = avance(r), principal = siguiente(r, a, ctx);
            return `<article class="rfi-persona" style="--c:${a.color}"><button class="rfi-cab" data-ver="${esc(r.id)}"><span class="rfi-ini" aria-hidden="true">${iniciales(r.nombre)}</span><span class="txt"><b>${esc(r.nombre)}</b><span>${tel(r.telefono)}</span></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
                <div class="rfi-va${a.tarde ? ' tarde' : ''}"><span class="rfi-chip">${esc(a.titulo)}</span><span>${a.nota}</span>${a.paso ? `<div class="rfi-barra" aria-hidden="true">${ETAPAS.map((_, n) => `<i class="${n < a.paso ? 'si' : ''}"></i>`).join('')}</div>` : ''}</div>
                <p class="de">Lo refirió <b>${esc(r.referidor)}</b> ${hace(r.created_at)}${admin ? `<br>Lo atiende <b>${esc(r.atiende || 'Call Center')}</b>` : ''}</p>
                <div class="hacer">${principal}${a.clave === 'contactar' ? '' : botonWa(r, true)}${botonTel(r)}</div></article>`;
        }).join('') : '<p class="rfi-vacio">No hay referidos aquí</p>';
    };
    pintar();
    cont.querySelector('[data-q]').oninput = (e) => { estado.q = e.target.value; pintar(); };
    const v = cont.querySelector('[data-v]'); if (v) v.onchange = () => { estado.vendedor = v.value; pintar(); };
    cont.onclick = (e) => {
        const b = e.target.closest('[data-etapa]'); if (!b) return;
        const x = camino.scrollLeft, k = b.dataset.etapa;
        estado.etapa = estado.etapa === k ? '' : k; pintar(); camino.scrollLeft = x;
    };
    lista.onclick = (e) => {
        const b = e.target.closest('[data-ver],[data-toco],[data-crear],[data-premios]'); if (!b) return;
        const r = refs.find(x => x.id === (b.dataset.ver || b.dataset.toco || b.dataset.id));
        if ('premios' in b.dataset) ctx.verPremios();
        else if (b.dataset.ver) detalleReferido(r, { ...ctx, pintar });
        else if (b.dataset.crear) crear(r, ctx, b.dataset.crear);
        else setTimeout(() => tocar(r, pintar)); // después de que el enlace abra
    };
}

/** Quienes refieren, con cuántos referidos lleva cada uno. */
export function quienes(cont, ctx) {
    const { referidores, estado, admin } = ctx;
    if (!referidores.length) { cont.innerHTML = inicio; acciones(cont, ctx); return; }
    cont.innerHTML = `<div class="rfi-filtros"><input class="rfi-campo" type="search" data-q placeholder="Buscar por nombre o teléfono" aria-label="Buscar por nombre o teléfono" value="${esc(estado.q)}"></div><div class="rfi-gente" data-l style="margin-top:12px;"></div>`;
    const lista = cont.querySelector('[data-l]');
    const pintar = () => {
        const q = String(estado.q || '').trim().toLowerCase(), num = q.replace(/\D/g, '');
        const l = referidores.filter(r => !q || `${r.nombre} ${r.vendedor || ''}`.toLowerCase().includes(q) || (num && r.telefono.includes(num)));
        lista.innerHTML = l.length ? l.map(r => `<button class="rfi-persona" data-r="${esc(r.id)}"><span class="rfi-cab"><span class="rfi-ini" aria-hidden="true">${iniciales(r.nombre)}</span><span class="txt"><b>${esc(r.nombre)}</b><span>${tel(r.telefono)}</span></span>
            <span class="rfi-cuantos"><strong>${r.referidos}</strong><small>${r.referidos === 1 ? 'referido' : 'referidos'}</small></span></span>
            <span class="de">${[cuantos(r.ganados, 'instalación', 'instalaciones'), `Nivel ${r.nivel}`, admin && `${usd(r.total)} en premios`].filter(Boolean).join(' · ')}${admin ? `<br>Lo atiende <b>${esc(r.vendedor || 'Call Center')}</b>` : ''}</span></button>`).join('') : '<p class="rfi-vacio">Sin resultados</p>';
    };
    pintar();
    cont.querySelector('[data-q]').oninput = (e) => { estado.q = e.target.value; pintar(); };
    lista.onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) suyos(referidores.find(r => r.id === b.dataset.r), ctx); };
}
/** Lista corta de los referidos de una persona. `abre`: cada fila es un botón. */
export const listaSuyos = (refs, abre) => `<ul class="rfi-suyos">${refs.map(r => { const c = `<span><b>${esc(r.nombre)}</b><small>${fecha(r.created_at)}</small></span>${etapa(r)}`; return `<li>${abre ? `<button data-ref="${esc(r.id)}">${c}</button>` : `<div class="fila">${c}</div>`}</li>`; }).join('')}</ul>`;
export const notaOtros = (total, visibles) => (total > visibles ? `<p class="rfi-nota" style="margin-top:12px;">${cuantos(total - visibles, 'referido lo atiende', 'referidos los atiende')} otro vendedor.</p>` : '');
function suyos(q, ctx) {
    const l = ctx.refs.filter(r => r.referidor_id === q.id);
    const h = hoja('rfi-hoja', esc(q.nombre), `<div class="rfi">
        <div class="rfi-dos"><a class="rfi-btn verde" href="https://wa.me/${conPais(q.telefono)}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a><a class="rfi-btn" href="tel:+${conPais(q.telefono)}"><i class="fa-solid fa-phone"></i> Llamar</a></div>
        <h2 style="margin-top:22px;">${q.referidos ? `Lleva ${cuantos(q.referidos, 'referido', 'referidos')}` : 'Aún no ha agregado a nadie'}</h2>
        ${l.length ? listaSuyos(l, true) : ''}${notaOtros(q.referidos, l.filter(r => r.estado !== 'No cuenta').length)}</div>`, '', `${cuantos(q.ganados, 'instalación', 'instalaciones')} · Nivel ${q.nivel}`);
    h.el.addEventListener('click', (e) => { const b = e.target.closest('[data-ref]'); if (b) { h.cerrar(); detalleReferido(l.find(r => r.id === b.dataset.ref), ctx); } });
}

/** Pasar a prospecto (solo su ficha) o crear su proyecto. */
function crear(r, ctx, que) {
    const mio = String(yo().id || ''), elegido = r.vendedor_id || mio, pro = que === 'prospecto', titulo = pro ? 'Pasar a prospecto' : 'Crear proyecto';
    const h = hoja('rfi-hoja', titulo, `<div class="rfi rfi-form">
        <p class="rfi-nota" style="font-size:.92rem;margin:0;">${pro ? 'Se crea su ficha en Clientes como prospecto, con estos datos y sin proyecto todavía. Sale de Leads.' : `${r.ficha ? 'Se crea su proyecto' : 'Se crea su ficha de cliente y su proyecto'} en Renew Water con estos datos.`} Si llega a instalarse, el premio es para ${esc(r.referidor)}.</p>
        <dl class="rfi-datos"><div><dt>Nombre</dt><dd>${esc(r.nombre)}</dd></div><div><dt>Teléfono</dt><dd>${tel(r.telefono)}</dd></div><div><dt>Dirección</dt><dd>${esc(r.direccion)}</dd></div></dl>
        ${ctx.admin ? `<label>Quién lo atiende<select class="rfi-campo" data-resp>${ctx.vendedores.map(v => `<option value="${esc(v.id)}" ${v.id === elegido ? 'selected' : ''}>${esc(v.nombre)}${v.id === mio ? ' (yo)' : ''}</option>`).join('')}</select></label>` : ''}
        ${r.estado === 'Vencido' ? '<p class="rfi-nota">Este referido venció: lo puedes atender, pero ya no da premio.</p>' : ''}
        <p class="rfi-error" role="alert"></p></div>`, `<button class="rfi-btn pri" data-ok style="width:100%;">${titulo}</button>`, '');
    const b = h.el.querySelector('[data-ok]');
    b.onclick = () => conBoton(b, h.el.querySelector('.rfi-error'), async () => {
        const x = await post(r, que, { responsable_id: h.el.querySelector('[data-resp]')?.value }), n = esc(r.nombre);
        h.cerrar();
        const [t, m] = pro ? (x.nuevo ? ['Ya es prospecto', `${n} ya está en Clientes. Cuando esté de acuerdo, crea su proyecto desde aquí o desde su ficha.`] : ['Ya tenía ficha', `Se ligó este referido a la ficha que ${n} ya tenía en Clientes.`])
            : (x.nuevo ? ['Proyecto creado', `${n} ya está en Clientes y su proyecto empieza en la primera fase.`] : ['Ya tenía un proyecto', `Se ligó este referido al proyecto que ${n} ya tenía.`]);
        const fin = hoja('rfi-hoja', t, `<div class="rfi"><p style="margin:0;line-height:1.55;">${m} Aquí en Referidos verás cómo avanza.</p></div>`,
            `<div class="rfi rfi-dos"><button class="rfi-btn" data-cerrar>Seguir aquí</button><a class="rfi-btn pri" href="${esc(pro ? urlFicha(x.cliente_id) : urlProyecto(x.proyecto_id, x.cliente_id))}">${pro ? 'Ver su ficha' : 'Abrir proyecto'}</a></div>`, '');
        fin.el.querySelector('a').focus();
        if (ctx.estado.etapa) ctx.estado.etapa = pro ? 'prospecto' : 'proceso'; // la lista lo sigue
        ctx.recargar();
    });
}

/** Hoja con todo lo de un referido: contacto, notas, avance y premio. */
export function detalleReferido(r, ctx) {
    const p = vigente(r), a = avance(r), fuera = cerrado(r);
    const pasar = puedeProspecto(r), pie = `${pasar ? botonProspecto(r) : r.ficha && r.cliente_id ? `<a class="rfi-btn" href="${esc(urlFicha(r.cliente_id))}">Ver su ficha</a>` : ''}${botonProyecto(r, pasar ? '' : 'pri')}`;
    const paso = (t, f, si = !!f) => `<li class="${si ? 'si' : ''}">${t}<span>${fecha(f)}</span></li>`;
    const dato = (t, v) => (v ? `<div><dt>${t}</dt><dd>${v}</dd></div>` : '');
    const h = hoja('rfi-hoja', esc(r.nombre), `<div class="rfi">
        <div class="rfi-dos">${botonWa(r, false, 'WhatsApp')}${botonTel(r, ' Llamar')}</div>
        <p class="rfi-sigue${a.tarde ? ' tarde' : ''}"><b>${a.titulo}</b>${a.nota ? `<span>${a.nota}</span>` : ''}</p>
        ${r.con_notas && !r.proyecto ? `<label for="rfi-notas">Notas de seguimiento</label><textarea class="rfi-campo" id="rfi-notas" rows="3" style="width:100%;margin-top:5px;resize:vertical;" placeholder="Qué hablaron, cuándo volver a llamar…">${esc(r.notas)}</textarea>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px;"><p class="rfi-error" role="alert" style="margin:0;"></p><button class="rfi-btn" data-notas style="margin-left:auto;">Guardar notas</button></div>` : r.notas ? `<p class="rfi-nota" style="white-space:pre-line;">${esc(r.notas)}</p>` : ''}
        <dl class="rfi-datos">${dato('Teléfono', tel(r.telefono))}${dato('Dirección', esc(r.direccion))}${dato('Lo refirió', esc(r.referidor))}${dato('Lo atiende', esc(r.atiende))}${dato('Registrado por', esc(r.registrado_por_nombre))}${fuera || p ? '' : dato('Válido hasta', fecha(r.vence_en))}</dl>
        ${r.estado === 'No cuenta' ? '' : `<h2 style="margin-top:20px;">Avance</h2><ol class="rfi-linea">${paso('Registrado', r.created_at)}${paso('Contactado', r.contactado_en, r.contactado)}${paso('Prospecto', null, !!(r.ficha || p))}${paso('Con proyecto', r.en_proceso_en, !!(r.en_proceso_en || p))}${paso('Instalado', p?.created_at)}${paso('Premio aprobado', p?.aprobado_en, ['Aprobado', 'Pagado'].includes(p?.estado))}${paso('Premio entregado', p?.pagado_en, p?.estado === 'Pagado')}</ol>`}
        ${r.premios.length ? `<h2>${r.premios.length > 1 ? 'Premios' : 'Premio'}</h2><dl class="rfi-datos" style="margin-top:8px;">${r.premios.map(x => `<div><dt>${chip(x.estado)}</dt><dd>${x.opcion_nombre && x.opcion_nombre !== 'Dinero' ? esc(x.opcion_nombre) : usd(x.monto)}${x.opcion_nombre ? '' : ' · sin escoger'}</dd></div>`).join('')}</dl>` : ''}
    </div>`, pie && `<div class="rfi rfi-pie">${pie}</div>`, '');
    h.el.addEventListener('click', (e) => {
        if (e.target.closest('[data-crear]')) { h.cerrar(); crear(r, ctx, e.target.closest('[data-crear]').dataset.crear); }
        else if (e.target.closest('[data-toco]')) setTimeout(() => tocar(r, () => ctx.pintar?.()));
    });
    const b = h.el.querySelector('[data-notas]');
    if (b) b.onclick = () => conBoton(b, h.el.querySelector('.rfi-error'), async () => {
        const notas = h.el.querySelector('#rfi-notas').value;
        await post(r, 'seguimiento', { notas });
        Object.assign(r, { notas: notas.trim(), contactado: true, contactado_en: r.contactado_en || new Date().toISOString() });
        toast('Notas guardadas', 'success'); ctx.pintar?.();
    });
}
