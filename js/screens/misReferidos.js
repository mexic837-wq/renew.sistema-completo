/* ============================================================
   RENEW OS – screens/misReferidos.js
   Referidos del vendedor: su enlace y QR para invitar a quien refiere, sus referidores,
   los referidos que atiende (solo los de su enlace) y el registro en nombre de otra persona.
   Admin y CEO ven primero "Todos los referidos", el mismo panel de Renew OS.
   Todo pasa por /api/referidos (referidos.js en el servidor).
   ============================================================ */
import { encabezado, chipHead } from '../components/encabezado.js';
import { api, hoja, esc } from './servicios.js?v=13';
import { estilos, tel, conPais, toast, qrSvg, copiar, conBoton, tablero, detalleReferido, porContactar, nombreMes, COLOR_REF } from '../components/referidos-ui.js?v=5';

const estado = { datos: null, tab: 'referidos', etapa: '', q: '', modo: '' };
let abrir = {}; // referido que pide un enlace de WhatsApp
const cabecera = (n) => encabezado({ titulo: 'Referidos', subtitulo: 'Escríbeles, crea su proyecto y sigue su avance', icono: 'fa-user-group', color: COLOR_REF, derecha: n ? chipHead(`${n} por atender`, true) : '' });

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
        if (!estado.modo || abrir.referido || abrir.ver) estado.modo = estado.datos.admin ? 'admin' : 'mios';
        pintar(screen);
    } catch (e) {
        screen.innerHTML = cabecera(0) + `<div class="rfi"><div class="rfi-vacio">${esc(e.message)}<br><br><button class="rfi-btn" id="rfi-re">Reintentar</button></div></div>`;
        document.getElementById('rfi-re').onclick = renderMisReferidos;
    }
}

function pintar(screen) {
    if (screen.querySelector('#rfi-admin')?.childElementCount && estado.modo === 'admin') return; // no reiniciar el panel abierto
    const d = estado.datos, m = d.premioMes, pend = estado.modo === 'admin' ? 0 : porContactar(d.referidos);
    const wa = `https://wa.me/?text=${encodeURIComponent(`Hola, con Renew puedes ganar un premio por cada persona que recomiendes. ${m ? `El premio de este mes es: ${m.nombre}. ` : ''}Crea tu enlace aquí: ${d.enlace}`)}`;
    screen.innerHTML = `${cabecera(pend)}
        <div class="rs-body rfi" style="padding:16px 16px 110px;max-width:1100px;margin:0 auto;box-sizing:border-box;">
            ${d.admin ? `<div class="rfi-tabs" role="tablist"><button role="tab" data-modo="admin" aria-selected="${estado.modo === 'admin'}">Todos los referidos</button><button role="tab" data-modo="mios" aria-selected="${estado.modo === 'mios'}">Mi enlace</button></div>` : ''}
            ${estado.modo === 'admin' && d.admin ? '<div id="rfi-admin"></div>' : `<section class="rfi-caja rfi-link">
                <div><h2>Enlace para quien no es cliente</h2>
                    <p class="rfi-nota">Se registra con su teléfono, queda como tu referidor y tú atiendes a las personas que recomiende. A tus clientes envíales el suyo desde su ficha o su proyecto: entran sin registrarse.${m ? ` Premio de ${nombreMes(m.mes, false)}: <b>${esc(m.nombre)}</b>.` : ''}</p></div>
                <div class="btns"><a class="rfi-btn rfi-wa" href="${esc(wa)}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> Enviar</a>
                    <button class="rfi-btn" id="rfi-copiar"><i class="fa-regular fa-copy"></i> Copiar</button>
                    <button class="rfi-btn" id="rfi-qr"><i class="fa-solid fa-qrcode"></i> Ver QR</button></div>
            </section>
            <section class="rfi-caja">
                <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;">
                    <div class="rfi-tabs" role="tablist" style="margin:0;border:0;">
                        <button role="tab" data-tab="referidos" aria-selected="${estado.tab === 'referidos'}">Referidos (${d.referidos.length})</button>
                        <button role="tab" data-tab="referidores" aria-selected="${estado.tab === 'referidores'}">Referidores (${d.referidores.length})</button>
                    </div>
                    <button class="rfi-btn" id="rfi-nuevo"><i class="fa-solid fa-plus"></i> Registrar referido</button>
                </div>
                ${estado.tab === 'referidos' ? '<div id="rfi-l" style="margin-top:14px;"></div>'
                : (d.referidores.length ? `<table class="rfi-tabla"><thead><tr><th>Referidor</th><th>Teléfono</th><th class="num">Referidos</th><th></th></tr></thead><tbody>${d.referidores.map((r, i) => `
                    <tr><td><b>${esc(r.nombre)}</b></td><td data-l="Teléfono"><a href="tel:+${esc(conPais(r.telefono))}">${tel(r.telefono)}</a></td><td data-l="Referidos" class="num">${r.referidos}</td><td><div class="rfi-acc"><button class="rfi-btn" data-enlace="${i}"><i class="fa-regular fa-copy"></i> Copiar su enlace</button></div></td></tr>`).join('')}</tbody></table>`
                    : '<p class="rfi-vacio">Nadie se ha unido todavía con tu enlace.</p>')}
            </section>`}
        </div>`;
    screen.querySelectorAll('[data-modo]').forEach(b => { b.onclick = () => { estado.modo = b.dataset.modo; screen.querySelector('#rfi-admin')?.replaceChildren(); estado.modo === 'mios' ? renderMisReferidos() : pintar(screen); }; });
    const panel = screen.querySelector('#rfi-admin');
    if (panel) {
        import('../admin-referidos.js?v=5').then(x => x.renderReferidosAdmin(panel, abrir)).catch(() => { panel.innerHTML = '<p class="rfi-vacio">No se pudo abrir. Revisa tu conexión.</p>'; });
        return;
    }
    const l = screen.querySelector('#rfi-l'), ctx = { refs: d.referidos, estado, recargar: renderMisReferidos, vacio: 'Aún no tienes referidos. Envía tu enlace a tus clientes para empezar.' };
    if (l) tablero(l, ctx);
    if (abrir.referido) {
        const r = d.referidos.find(x => x.id === abrir.referido); abrir = {};
        if (r) detalleReferido(r, { ...ctx, pintar: () => pintar(screen) }); else toast('Ese referido no está en tu lista', 'warning');
    }
    screen.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { estado.tab = b.dataset.tab; pintar(screen); }; });
    screen.querySelectorAll('[data-enlace]').forEach(b => { b.onclick = () => copiar(d.referidores[b.dataset.enlace].enlace); });
    screen.querySelector('#rfi-copiar').onclick = () => copiar(d.enlace);
    screen.querySelector('#rfi-qr').onclick = async () => { const h = hoja('rfi-hoja', 'Tu código QR', `<div class="rfi" style="text-align:center;"><div class="rfi-qr" style="width:min(280px,100%);margin:0 auto;">${await qrSvg(d.enlace)}</div><p class="rfi-nota" style="margin-top:12px;">Que lo escaneen con la cámara del teléfono para unirse.</p></div>`); h.el.querySelector('[data-cerrar]').focus(); };
    screen.querySelector('#rfi-nuevo').onclick = registrar;
}

function registrar() {
    const campo = (n, l, x = '') => `<label>${l}<input class="rfi-campo" name="${n}" autocomplete="off" ${x}></label>`;
    const h = hoja('rfi-hoja', 'Registrar referido', `<form class="rfi rfi-form" id="rfi-form" novalidate>
            <h2>Quién refiere</h2>
            ${campo('r_tel', 'Teléfono', 'type="tel" inputmode="tel" list="rfi-lista"')}
            <datalist id="rfi-lista">${estado.datos.referidores.map(r => `<option value="${esc(r.telefono)}">${esc(r.nombre)}</option>`).join('')}</datalist>
            <div id="rfi-datos-r">${campo('r_nombre', 'Nombre completo')}${campo('r_dir', 'Dirección completa')}</div>
            <h2 style="margin-top:22px;">A quién refiere</h2>
            ${campo('nombre', 'Nombre completo')}${campo('telefono', 'Teléfono', 'type="tel" inputmode="tel"')}${campo('direccion', 'Dirección completa')}${campo('email', 'Correo (opcional)', 'type="email"')}
            <label class="rfi-casilla"><input type="checkbox" name="acepta"><span>Esta persona aceptó que Renew la contacte por llamada, mensaje de texto o WhatsApp.</span></label>
            <p class="rfi-error" role="alert"></p>
        </form>`, '<button class="rfi-btn pri" id="rfi-ok" style="width:100%;">Registrar</button>', 'Queda guardado que lo registraste tú');
    const f = h.el.querySelector('#rfi-form'), b = h.el.querySelector('#rfi-ok');
    // Si quien refiere ya está registrado, solo hace falta su teléfono
    f.r_tel.oninput = () => { const t = f.r_tel.value.replace(/\D/g, '').slice(-10); h.el.querySelector('#rfi-datos-r').hidden = estado.datos.referidores.some(r => t.length === 10 && r.telefono.endsWith(t)); };
    f.onsubmit = (e) => { e.preventDefault(); b.click(); };
    b.onclick = () => conBoton(b, f.querySelector('.rfi-error'), async () => {
        const r = await api('/api/referidos/vendedor/registrar', { method: 'POST', body: JSON.stringify({
            referidor: { telefono: f.r_tel.value, nombre: f.r_nombre.value, direccion: f.r_dir.value },
            referido: { nombre: f.nombre.value, telefono: f.telefono.value, direccion: f.direccion.value, email: f.email.value, acepta: f.acepta.checked },
        }) });
        h.cerrar();
        toast(r.cuenta ? `Referido registrado a nombre de ${esc(r.referidor)}` : `Se guardó, pero no cuenta para premio: ${esc(r.motivo)}`, r.cuenta ? 'success' : 'warning');
        renderMisReferidos();
    });
}
