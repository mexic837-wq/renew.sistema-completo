/* Piezas compartidas del programa de referidos dentro del sistema:
   js/admin-referidos.js (Admin/CEO) y js/screens/misReferidos.js (vendedor). */
import { esc } from '../screens/servicios.js?v=12';

export const COLOR_REF = '#00a99d';
export const usd = (n) => '$' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const tel = (t) => String(t || '').replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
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
        @media (max-width: 760px) {
            .rfi-tabla thead { display: none; }
            .rfi-tabla tr { display: block; padding: 12px 0; border-top: 1px solid var(--border); }
            .rfi-tabla tbody tr:first-child { border-top: 0; }
            .rfi-tabla td { display: flex; justify-content: space-between; gap: 14px; border: 0; padding: 4px 0; text-align: right; }
            .rfi-tabla td:empty { display: none; }
            .rfi-tabla td[data-l]::before { content: attr(data-l); color: var(--text-muted); font-size: .82rem; font-weight: 600; text-align: left; flex: none; }
            .rfi-tabla td:first-child { display: block; text-align: left; font-size: 1rem; }
            .rfi-acc { width: 100%; margin-top: 6px; } .rfi-acc .rfi-btn { flex: 1; }
            .rfi-caja { padding: 16px; }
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
