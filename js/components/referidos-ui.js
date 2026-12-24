/* Piezas compartidas del programa de referidos dentro del sistema:
   js/admin-referidos.js (Admin/CEO) y js/screens/misReferidos.js (vendedor). */
import { esc, hoja } from '../screens/servicios.js?v=12';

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
        .rfi-conteo { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; margin: 0 -2px 12px; padding: 2px; }
        .rfi-conteo button { flex: none; min-height: 44px; padding: 0 14px; border: 1.5px solid var(--border); border-radius: 12px; background: var(--surface); color: var(--text-primary); font: inherit; font-size: .88rem; font-weight: 600; cursor: pointer; }
        .rfi-conteo b { font-weight: 800; margin-left: 6px; font-variant-numeric: tabular-nums; }
        .rfi-conteo button[aria-pressed="true"] { border-color: #00776f; background: #00776f; color: #fff; }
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

export const ETAPAS = ['Registrado', 'En proceso', 'Instalado', 'Premio ganado', 'Cancelado', 'Vencido', 'No cuenta'];
/** '2027-01' → 'enero de 2027' (o solo 'enero'). */
export const nombreMes = (mes, conAnio = true) => new Date(mes + '-15T12:00:00Z').toLocaleDateString('es-ES', { month: 'long', timeZone: 'UTC', ...(conAnio ? { year: 'numeric' } : {}) });
export async function subirFoto(archivo) {
    const fd = new FormData(); fd.append('type', 'referidos'); fd.append('file', archivo);
    const r = await fetch('/api/upload', { method: 'POST', body: fd }), j = await r.json().catch(() => ({}));
    if (!r.ok || !j.url) throw new Error('No se pudo subir la foto' + (j.error ? ': ' + j.error : ''));
    return j.url;
}

/** Hoja con todo lo de un referido. `r.premios` son sus premios; la usan el vendedor y Admin/CEO. */
export function detalleReferido(r) {
    const vivos = r.premios.filter(p => p.estado !== 'Anulado').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const p = vivos[0], fuera = ['Cancelado', 'Vencido', 'No cuenta'].includes(r.estado);
    const paso = (t, f, si = !!f) => `<li class="${si ? 'si' : ''}">${t}<span>${fecha(f)}</span></li>`;
    const dato = (t, v) => (v ? `<div><dt>${t}</dt><dd>${v}</dd></div>` : '');
    const h = hoja('rfi-hoja', esc(r.nombre), `<div class="rfi">
        ${chip(r.estado)}${r.motivo ? `<p class="rfi-nota">${esc(r.motivo)}</p>` : ''}
        <div class="rfi-dos" style="margin-top:14px;"><a class="rfi-btn pri" href="tel:+${esc(conPais(r.telefono))}"><i class="fa-solid fa-phone"></i> Llamar</a><a class="rfi-btn" href="https://wa.me/${esc(conPais(r.telefono))}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a></div>
        <dl class="rfi-datos">${dato('Teléfono', tel(r.telefono))}${dato('Dirección', esc(r.direccion))}${dato('Lo refirió', esc(r.referidor))}${dato('Vendedor', esc(r.vendedor_nombre))}${dato('Registrado por', esc(r.registrado_por_nombre))}${fuera || p ? '' : dato('Válido hasta', fecha(r.vence_en))}</dl>
        ${r.estado === 'No cuenta' ? '' : `<h2 style="margin-top:20px;">Avance</h2><ol class="rfi-linea">${paso('Registrado', r.created_at)}${paso('En proceso', r.en_proceso_en, !!(r.en_proceso_en || p))}${paso('Instalado', p?.created_at)}${paso('Premio aprobado', p?.aprobado_en, ['Aprobado', 'Pagado'].includes(p?.estado))}${paso('Premio entregado', p?.pagado_en, p?.estado === 'Pagado')}</ol>`}
        ${r.premios.length ? `<h2>${r.premios.length > 1 ? 'Premios' : 'Premio'}</h2><dl class="rfi-datos" style="margin-top:8px;">${r.premios.map(x => `<div><dt>${chip(x.estado)}</dt><dd>${x.opcion_nombre && x.opcion_nombre !== 'Dinero' ? esc(x.opcion_nombre) : usd(x.monto)}${x.opcion_nombre ? '' : ' · sin escoger'}</dd></div>`).join('')}</dl>` : ''}
    </div>`, '<button class="rfi-btn" id="rfi-cerrar" style="width:100%;">Cerrar</button>', '');
    h.el.querySelector('#rfi-cerrar').onclick = h.cerrar;
}
