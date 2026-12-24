/* Piezas compartidas del programa de referidos dentro del sistema:
   js/admin-referidos.js (Admin/CEO) y js/screens/misReferidos.js (vendedor). */
import { api, esc, hoja } from '../screens/servicios.js?v=12';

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
        .rfi-btn.solo { padding: 0; width: 46px; flex: none; }
        .rfi-wa { background: #25d36624; border-color: #25d36670; } .rfi-wa i { color: #128c4a; font-size: 1.2rem; } html.dark .rfi-wa i, .dark-theme .rfi-wa i { color: #4ade80; }
        .rfi-etapas { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; margin: 0 -2px 12px; padding: 2px; }
        .rfi-etapas button { flex: 1 0 auto; min-width: 92px; padding: 10px 14px; border: 1.5px solid var(--border); border-radius: 14px; background: var(--surface); color: var(--text-muted); font: inherit; font-size: .82rem; font-weight: 600; text-align: left; cursor: pointer; white-space: nowrap; }
        .rfi-etapas b { display: block; color: var(--text-primary); font-size: 1.35rem; font-weight: 800; line-height: 1.2; font-variant-numeric: tabular-nums; }
        .rfi-etapas button[aria-pressed="true"] { background: #00776f; border-color: #00776f; color: #fff; } .rfi-etapas button[aria-pressed="true"] b { color: #fff; }
        .rfi-ficha { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(150px, .8fr) 346px; gap: 10px 24px; align-items: center; padding: 16px 0; border-top: 1px solid var(--border); }
        .rfi-ficha .quien > span { display: block; margin-top: 2px; font-variant-numeric: tabular-nums; } .rfi-ficha .rfi-abre { font-size: 1.05rem; }
        .rfi-ficha small { display: block; margin-top: 4px; color: var(--text-muted); font-size: .8rem; line-height: 1.4; } .rfi-ficha .va strong { font-weight: 700; }
        .rfi-ficha .hacer { display: flex; gap: 8px; justify-content: flex-end; } .rfi-ficha .hacer .pri { min-width: 158px; }
        .rfi-barra { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-top: 7px; } .rfi-barra i { height: 5px; border-radius: 3px; background: var(--border); } .rfi-barra .si { background: #00a99d; }
        .tarde strong, .tarde small, .rfi-sigue.tarde b { color: #dc2626; } html.dark .tarde strong, html.dark .tarde small, .dark-theme .tarde strong, .dark-theme .tarde small { color: #f87171; }
        .rfi-sigue { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; margin: 14px 0; padding: 12px 14px; border-radius: 12px; background: #00a99d1a; } .rfi-sigue span { color: var(--text-muted); }
        .rfi-link { display: flex; flex-wrap: wrap; gap: 12px 20px; align-items: center; justify-content: space-between; } .rfi-link > div:first-child { flex: 1 1 280px; } .rfi-link .btns { display: flex; flex-wrap: wrap; gap: 8px; }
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
            .rfi-ficha { grid-template-columns: minmax(0, 1fr); } .rfi-ficha .hacer .rfi-btn:not(.solo) { flex: 1 1 auto; min-width: 0; padding: 0 8px; white-space: nowrap; }
            .rfi-etapas button { flex: none; } .rfi-link .btns { width: 100%; } .rfi-link .btns .rfi-btn { flex: 1 1 auto; }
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
const GRUPOS = [
    ['', 'Todos', () => true],
    ['contactar', 'Por contactar', r => r.estado === 'Registrado' && !r.contactado],
    ['contactado', 'Contactados', r => r.estado === 'Registrado' && r.contactado],
    ['proceso', 'En proceso', r => r.estado === 'En proceso'],
    ['instalado', 'Instalados', r => r.estado === 'Instalado'],
    ['premio', 'Premio ganado', r => r.estado === 'Premio ganado'],
    ['cerrado', 'Cerrados', r => CERRADOS.includes(r.estado)],
];
export const porContactar = (refs) => refs.filter(GRUPOS[1][2]).length;
function hace(f) {
    const h = Math.floor((Date.now() - new Date(f).getTime()) / 36e5);
    return h < 1 ? 'hace un momento' : h < 24 ? `hace ${h} h` : h < 48 ? 'hace 1 día' : h < 24 * 30 ? `hace ${Math.floor(h / 24)} días` : `el ${fecha(f)}`;
}
const waReferido = (r) => {
    const nombre = String(yo().nombre || '').trim().split(' ')[0];
    return `https://wa.me/${conPais(r.telefono)}?text=${encodeURIComponent(`Hola ${String(r.nombre).split(' ')[0]}, ${nombre ? `soy ${nombre} de Renew` : 'te escribimos de Renew'}. ${r.referidor ? `${String(r.referidor).split(' ')[0]} nos recomendó escribirte` : 'Te escribimos'} para ayudarte a tener agua de mejor calidad en tu casa. ¿Cuándo te queda bien que hablemos?`)}`;
};
const urlProyecto = (proyecto, cliente) => `index.html?deepProyecto=${encodeURIComponent(proyecto)}&deepCliente=${encodeURIComponent(cliente)}`;
const vigente = (r) => r.premios.find(p => p.estado !== 'Anulado');

/** En qué va, qué sigue y cuántos de los 4 pasos lleva. */
function avance(r) {
    const p = vigente(r);
    if (CERRADOS.includes(r.estado)) return { paso: 0, titulo: r.estado, nota: esc(r.motivo || '') };
    if (r.estado === 'Premio ganado') return { paso: 4, titulo: 'Premio ganado', nota: p?.estado === 'Pagado' ? 'Ya se entregó' : 'Falta entregarlo' };
    if (r.estado === 'Instalado') return { paso: 3, titulo: 'Instalado', nota: 'Premio por aprobar' };
    if (r.estado === 'En proceso') return { paso: 2, titulo: r.proyecto ? esc(r.proyecto.fase) : 'En proceso', nota: r.proyecto ? `Proyecto en paso ${r.proyecto.paso} de ${r.proyecto.pasos}` : '' };
    if (r.contactado) return { paso: 1, titulo: 'Contactado', nota: 'Sigue: crear su proyecto' };
    const tarde = Date.now() - new Date(r.created_at).getTime() > 864e5;
    return { paso: 1, titulo: 'Por contactar', nota: tarde ? 'Pasó de 24 horas' : 'Escríbele antes de 24 horas', tarde };
}
const botonWa = (r, x = '') => `<a class="rfi-btn rfi-wa" data-toco="${esc(r.id)}" href="${esc(waReferido(r))}" target="_blank" rel="noopener" ${x}><i class="fa-brands fa-whatsapp"></i> WhatsApp</a>`;
const botonTel = (r, texto = '') => `<a class="rfi-btn${texto ? '' : ' solo'}" data-toco="${esc(r.id)}" href="tel:+${esc(conPais(r.telefono))}" aria-label="Llamar a ${esc(r.nombre)}"><i class="fa-solid fa-phone"></i>${texto}</a>`;
function botonProyecto(r, x = '') {
    if (r.proyecto) return `<a class="rfi-btn pri" href="${esc(urlProyecto(r.proyecto.id, r.cliente_id))}" ${x}>Abrir proyecto</a>`;
    return ['No cuenta', 'Instalado', 'Premio ganado'].includes(r.estado) ? '' : `<button class="rfi-btn pri" data-crear="${esc(r.id)}" ${x}>Crear proyecto</button>`;
}
const post = (r, accion, body = {}) => api(`/api/referidos/caso/${encodeURIComponent(r.id)}/${accion}`, { method: 'POST', body: JSON.stringify(body) });
// Al abrir WhatsApp o llamar queda como contactado
function tocar(r, listo) {
    if (r.contactado || !r.con_notas) return;
    r.contactado = true; r.contactado_en = new Date().toISOString();
    post(r, 'seguimiento').catch(() => { r.contactado = false; toast('No se pudo anotar el contacto', 'warning'); }).finally(listo);
}

/** Lista de referidos con filtros por etapa. `ctx`: { refs, estado, admin, vendedores, recargar, vacio }. */
export function tablero(cont, ctx) {
    const { refs, estado, admin } = ctx;
    const vend = [...new Map(refs.map(r => [r.vendedor_id || '', r.vendedor_nombre || 'Call Center']))].sort((a, b) => a[1].localeCompare(b[1]));
    if (!refs.length) { cont.innerHTML = `<p class="rfi-vacio">${ctx.vacio}</p>`; return; }
    cont.innerHTML = `<div class="rfi-etapas" role="group" aria-label="Filtrar por etapa"></div>
        <div class="rfi-filtros"><input class="rfi-campo" type="search" data-q placeholder="Buscar por nombre o teléfono" aria-label="Buscar por nombre o teléfono" value="${esc(estado.q)}">
        ${admin && vend.length > 1 ? `<select class="rfi-campo" data-v aria-label="Vendedor"><option value="todos">Todos los vendedores</option>${vend.map(([k, t]) => `<option value="${esc(k)}" ${estado.vendedor === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}</div><div data-l></div>`;
    const etapas = cont.querySelector('.rfi-etapas'), lista = cont.querySelector('[data-l]');
    const pintar = () => {
        if (!cont.isConnected) return;
        const q = String(estado.q || '').trim().toLowerCase(), num = q.replace(/\D/g, '');
        const base = refs.filter(r => (!admin || !estado.vendedor || estado.vendedor === 'todos' || (r.vendedor_id || '') === estado.vendedor)
            && (!q || `${r.nombre} ${r.referidor} ${r.vendedor_nombre || ''}`.toLowerCase().includes(q) || (num && r.telefono.includes(num))));
        const activo = GRUPOS.find(g => g[0] === (estado.etapa || '')) || GRUPOS[0], l = base.filter(activo[2]);
        etapas.innerHTML = GRUPOS.map(([k, t, f]) => `<button data-etapa="${k}" aria-pressed="${k === activo[0]}"><b>${base.filter(f).length}</b>${t}</button>`).join('');
        lista.innerHTML = l.length ? l.map(r => {
            const a = avance(r), p = vigente(r);
            return `<article class="rfi-ficha">
                <div class="quien"><button class="rfi-abre" data-ver="${esc(r.id)}">${esc(r.nombre)}</button><span>${tel(r.telefono)}</span>
                    <small>Lo refirió ${esc(r.referidor)} ${hace(r.created_at)}${admin ? ` · Atiende ${esc(r.vendedor_nombre || 'Call Center')}` : ''}</small></div>
                <div class="va${a.tarde ? ' tarde' : ''}"><strong>${a.titulo}</strong>${a.paso ? `<div class="rfi-barra" aria-hidden="true">${[1, 2, 3, 4].map(n => `<i class="${n <= a.paso ? 'si' : ''}"></i>`).join('')}</div>` : ''}<small>${a.nota}</small></div>
                <div class="hacer">${botonWa(r)}${botonTel(r)}${admin && p?.estado === 'Por aprobar' && ctx.verPremios ? '<button class="rfi-btn pri" data-premios>Revisar premio</button>' : botonProyecto(r)}</div></article>`;
        }).join('') : '<p class="rfi-vacio">No hay referidos aquí</p>';
    };
    pintar();
    cont.querySelector('[data-q]').oninput = (e) => { estado.q = e.target.value; pintar(); };
    const v = cont.querySelector('[data-v]'); if (v) v.onchange = () => { estado.vendedor = v.value; pintar(); };
    etapas.onclick = (e) => { const b = e.target.closest('[data-etapa]'); if (b) { const x = etapas.scrollLeft; estado.etapa = b.dataset.etapa; pintar(); etapas.scrollLeft = x; } };
    lista.onclick = (e) => {
        const b = e.target.closest('[data-ver],[data-toco],[data-crear],[data-premios]'); if (!b) return;
        const r = refs.find(x => x.id === (b.dataset.ver || b.dataset.toco || b.dataset.crear));
        if ('premios' in b.dataset) ctx.verPremios();
        else if (b.dataset.ver) detalleReferido(r, { ...ctx, pintar });
        else if (b.dataset.crear) crearProyecto(r, ctx);
        else setTimeout(() => tocar(r, pintar)); // después de que el enlace abra
    };
}

function crearProyecto(r, ctx) {
    const mio = String(yo().id || ''), elegido = r.vendedor_id || mio;
    const h = hoja('rfi-hoja', 'Crear proyecto', `<div class="rfi rfi-form">
        <p class="rfi-nota" style="font-size:.92rem;margin:0;">Se crea su ficha de cliente y su proyecto en Renew Water con estos datos. El premio de ${esc(r.referidor)} queda ligado a este proyecto.</p>
        <dl class="rfi-datos"><div><dt>Nombre</dt><dd>${esc(r.nombre)}</dd></div><div><dt>Teléfono</dt><dd>${tel(r.telefono)}</dd></div><div><dt>Dirección</dt><dd>${esc(r.direccion)}</dd></div></dl>
        ${ctx.admin ? `<label>Quién lo atiende<select class="rfi-campo" data-resp>${ctx.vendedores.map(v => `<option value="${esc(v.id)}" ${v.id === elegido ? 'selected' : ''}>${esc(v.nombre)}${v.id === mio ? ' (yo)' : ''}</option>`).join('')}</select></label>` : ''}
        ${r.estado === 'Vencido' ? '<p class="rfi-nota">Este referido venció: el proyecto se puede crear, pero ya no da premio.</p>' : ''}
        <p class="rfi-error" role="alert"></p></div>`, '<button class="rfi-btn pri" data-ok style="width:100%;">Crear proyecto</button>', '');
    const b = h.el.querySelector('[data-ok]');
    b.onclick = () => conBoton(b, h.el.querySelector('.rfi-error'), async () => {
        const x = await post(r, 'proyecto', { responsable_id: h.el.querySelector('[data-resp]')?.value });
        h.cerrar();
        const fin = hoja('rfi-hoja', x.nuevo ? 'Proyecto creado' : 'Ya tenía un proyecto', `<div class="rfi"><p style="margin:0;line-height:1.55;">${x.nuevo ? `${esc(r.nombre)} ya está en Clientes y su proyecto empieza en la primera fase.` : `Se ligó este referido al proyecto que ${esc(r.nombre)} ya tenía.`} Aquí en Referidos verás cómo avanza.</p></div>`,
            `<div class="rfi rfi-dos"><button class="rfi-btn" data-cerrar>Seguir aquí</button><a class="rfi-btn pri" href="${esc(urlProyecto(x.proyecto_id, x.cliente_id))}">Abrir proyecto</a></div>`, '');
        fin.el.querySelector('a').focus();
        ctx.recargar();
    });
}

/** Hoja con todo lo de un referido: contacto, notas, avance y premio. */
export function detalleReferido(r, ctx) {
    const p = vigente(r), a = avance(r), fuera = CERRADOS.includes(r.estado);
    const paso = (t, f, si = !!f) => `<li class="${si ? 'si' : ''}">${t}<span>${fecha(f)}</span></li>`;
    const dato = (t, v) => (v ? `<div><dt>${t}</dt><dd>${v}</dd></div>` : '');
    const h = hoja('rfi-hoja', esc(r.nombre), `<div class="rfi">
        <div class="rfi-dos">${botonWa(r)}${botonTel(r, ' Llamar')}</div>
        <p class="rfi-sigue${a.tarde ? ' tarde' : ''}"><b>${a.titulo}</b>${a.nota ? `<span>${a.nota}</span>` : ''}</p>
        ${r.con_notas && !r.proyecto ? `<label for="rfi-notas">Notas de seguimiento</label><textarea class="rfi-campo" id="rfi-notas" rows="3" style="width:100%;margin-top:5px;resize:vertical;" placeholder="Qué hablaron, cuándo volver a llamar…">${esc(r.notas)}</textarea>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px;"><p class="rfi-error" role="alert" style="margin:0;"></p><button class="rfi-btn" data-notas style="margin-left:auto;">Guardar notas</button></div>` : r.notas ? `<p class="rfi-nota" style="white-space:pre-line;">${esc(r.notas)}</p>` : ''}
        <dl class="rfi-datos">${dato('Teléfono', tel(r.telefono))}${dato('Dirección', esc(r.direccion))}${dato('Lo refirió', esc(r.referidor))}${dato('Vendedor', esc(r.vendedor_nombre))}${dato('Registrado por', esc(r.registrado_por_nombre))}${fuera || p ? '' : dato('Válido hasta', fecha(r.vence_en))}</dl>
        ${r.estado === 'No cuenta' ? '' : `<h2 style="margin-top:20px;">Avance</h2><ol class="rfi-linea">${paso('Registrado', r.created_at)}${paso('Contactado', r.contactado_en, r.contactado)}${paso('Proyecto creado', r.en_proceso_en, !!(r.en_proceso_en || p))}${paso('Instalado', p?.created_at)}${paso('Premio aprobado', p?.aprobado_en, ['Aprobado', 'Pagado'].includes(p?.estado))}${paso('Premio entregado', p?.pagado_en, p?.estado === 'Pagado')}</ol>`}
        ${r.premios.length ? `<h2>${r.premios.length > 1 ? 'Premios' : 'Premio'}</h2><dl class="rfi-datos" style="margin-top:8px;">${r.premios.map(x => `<div><dt>${chip(x.estado)}</dt><dd>${x.opcion_nombre && x.opcion_nombre !== 'Dinero' ? esc(x.opcion_nombre) : usd(x.monto)}${x.opcion_nombre ? '' : ' · sin escoger'}</dd></div>`).join('')}</dl>` : ''}
    </div>`, botonProyecto(r, 'style="width:100%;"'), '');
    h.el.addEventListener('click', (e) => {
        if (e.target.closest('[data-crear]')) { h.cerrar(); crearProyecto(r, ctx); }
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
