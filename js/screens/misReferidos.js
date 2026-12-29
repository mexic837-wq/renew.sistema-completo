/* ============================================================
   RENEW OS – screens/misReferidos.js
   Referidos del vendedor: los que atiende (solo los de su enlace) por etapa y quienes se los
   envían. Admin y CEO ven aquí el mismo panel de Renew OS, con todos.
   Todo pasa por /api/referidos (referidos.js en el servidor).
   ============================================================ */
import { encabezado, chipHead } from '../components/encabezado.js';
import { api, esc } from './servicios.js?v=13';
import { estilos, toast, barra, acciones, tablero, quienes, detalleReferido, porContactar, COLOR_REF } from '../components/referidos-ui.js?v=6';

const estado = { datos: null, tab: 'referidos', etapa: '', q: '' };
let abrir = {}; // referido que pide un enlace de WhatsApp
const cabecera = (n) => encabezado({ titulo: 'Referidos', subtitulo: 'En qué va cada persona', icono: 'fa-user-group', color: COLOR_REF, derecha: n ? chipHead(`${n} por atender`, true) : '' });

export async function renderMisReferidos() {
    const screen = document.getElementById('screen-referidos');
    if (!screen) return;
    estilos();
    const url = new URLSearchParams(location.search);
    if (url.get('deepScreen') === 'referidos') { // se usa una sola vez: al recargar no se vuelve a abrir
        abrir = { referido: url.get('referido') || '', ver: url.get('ver') || '' };
        history.replaceState(history.state, '', location.pathname + location.hash);
    }
    screen.querySelector('#rfi-admin')?.replaceChildren(); // al volver a entrar, datos frescos
    if (estado.datos) pintar(screen);
    else screen.innerHTML = cabecera(0) + '<div style="padding:60px 20px;text-align:center;color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin" style="font-size:1.6rem;"></i></div>';
    try {
        estado.datos = await api('/api/referidos/vendedor');
        pintar(screen);
    } catch (e) {
        screen.innerHTML = cabecera(0) + `<div class="rfi"><div class="rfi-vacio">${esc(e.message)}<br><br><button class="rfi-btn" id="rfi-re">Reintentar</button></div></div>`;
        document.getElementById('rfi-re').onclick = renderMisReferidos;
    }
}

function pintar(screen) {
    const d = estado.datos;
    if (d.admin) {
        if (screen.querySelector('#rfi-admin')?.childElementCount) return; // no reiniciar el panel abierto
        screen.innerHTML = `${cabecera(0)}<div class="rs-body rfi rfi-pantalla"><div id="rfi-admin"></div></div>`;
        const panel = screen.querySelector('#rfi-admin');
        import('../admin-referidos.js?v=7').then(x => x.renderReferidosAdmin(panel, abrir)).catch(() => { panel.innerHTML = '<p class="rfi-vacio">No se pudo abrir. Revisa tu conexión.</p>'; });
        return;
    }
    screen.innerHTML = `${cabecera(porContactar(d.referidos))}<div class="rs-body rfi rfi-pantalla">${barra([['referidos', `Referidos (${d.referidos.length})`], ['referidores', `Quienes refieren (${d.referidores.length})`]], estado.tab)}<div id="rfi-l"></div></div>`;
    const ctx = { refs: d.referidos, referidores: d.referidores, estado, enlace: d.enlace, premioMes: d.premioMes, recargar: renderMisReferidos, pintar: () => pintar(screen) };
    acciones(screen, ctx);
    (estado.tab === 'referidos' ? tablero : quienes)(screen.querySelector('#rfi-l'), ctx);
    if (abrir.referido) {
        const r = d.referidos.find(x => x.id === abrir.referido); abrir = {};
        if (r) detalleReferido(r, ctx); else toast('Ese referido no está en tu lista', 'warning');
    }
    screen.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { estado.tab = b.dataset.tab; estado.q = ''; pintar(screen); }; });
}
