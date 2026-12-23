/* ============================================================
   RENEW OS – screens/misReferidos.js
   Referidos del vendedor: su enlace y QR para invitar a quien refiere, sus referidores,
   los referidos que atiende y el registro en nombre de otra persona.
   Todo pasa por /api/referidos (referidos.js en el servidor).
   ============================================================ */
import { encabezado, chipHead } from '../components/encabezado.js';
import { api, hoja, esc } from './servicios.js?v=12';
import { estilos, chip, tel, fecha, toast, qrSvg, copiar, conBoton, COLOR_REF } from '../components/referidos-ui.js?v=1';

const estado = { datos: null, tab: 'referidos' };
const cabecera = (n) => encabezado({ titulo: 'Referidos', subtitulo: 'Invita a recomendar y atiende a quien llega', icono: 'fa-user-group', color: COLOR_REF, derecha: n ? chipHead(`${n} por atender`, true) : '' });

export async function renderMisReferidos() {
    const screen = document.getElementById('screen-referidos');
    if (!screen) return;
    estilos();
    if (estado.datos) pintar(screen);
    else screen.innerHTML = cabecera(0) + '<div style="padding:60px 20px;text-align:center;color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin" style="font-size:1.6rem;"></i></div>';
    try {
        estado.datos = await api('/api/referidos/vendedor');
        estado.qr = await qrSvg(estado.datos.enlace);
        pintar(screen);
    } catch (e) {
        screen.innerHTML = cabecera(0) + `<div class="rfi"><div class="rfi-vacio">${esc(e.message)}<br><br><button class="rfi-btn" id="rfi-re">Reintentar</button></div></div>`;
        document.getElementById('rfi-re').onclick = renderMisReferidos;
    }
}

function pintar(screen) {
    const d = estado.datos, pend = d.referidos.filter(r => r.estado === 'Registrado').length;
    const wa = `https://wa.me/?text=${encodeURIComponent(`Hola, con Renew puedes ganar un premio por cada persona que recomiendes. Crea tu enlace aquí: ${d.enlace}`)}`;
    screen.innerHTML = `${cabecera(pend)}
        <div class="rs-body rfi" style="padding:16px 16px 110px;max-width:1100px;margin:0 auto;box-sizing:border-box;">
            <section class="rfi-caja" style="display:flex;flex-wrap:wrap;gap:18px;align-items:center;">
                <div class="rfi-qr" style="margin:0 auto;">${estado.qr || ''}</div>
                <div style="flex:1 1 260px;min-width:0;">
                    <h2>Tu enlace para invitar</h2>
                    <p class="rfi-nota">Quien entra con este enlace queda como tu referidor, y tú atiendes a las personas que recomiende.</p>
                    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;">
                        <a class="rfi-btn pri" style="flex:1 1 200px;" href="${esc(wa)}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> Enviar por WhatsApp</a>
                        <button class="rfi-btn" style="flex:1 1 120px;" id="rfi-copiar"><i class="fa-regular fa-copy"></i> Copiar enlace</button>
                    </div>
                </div>
            </section>
            <section class="rfi-caja">
                <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;">
                    <div class="rfi-tabs" role="tablist" style="margin:0;border:0;">
                        <button role="tab" data-tab="referidos" aria-selected="${estado.tab === 'referidos'}">Referidos (${d.referidos.length})</button>
                        <button role="tab" data-tab="referidores" aria-selected="${estado.tab === 'referidores'}">Referidores (${d.referidores.length})</button>
                    </div>
                    <button class="rfi-btn" id="rfi-nuevo"><i class="fa-solid fa-plus"></i> Registrar referido</button>
                </div>
                ${estado.tab === 'referidos' ? (d.referidos.length ? `<table class="rfi-tabla"><thead><tr><th>Referido</th><th>Teléfono</th><th>Lo refirió</th><th>Fecha</th><th>Etapa</th></tr></thead><tbody>${d.referidos.map(r => `
                    <tr><td><b>${esc(r.nombre)}</b>${r.motivo ? `<small>${esc(r.motivo)}</small>` : ''}</td><td data-l="Teléfono"><a href="tel:+1${esc(r.telefono)}">${tel(r.telefono)}</a></td><td data-l="Lo refirió">${esc(r.referidor)}</td><td data-l="Fecha">${fecha(r.created_at)}</td><td data-l="Etapa">${chip(r.estado)}</td></tr>`).join('')}</tbody></table>`
                    : '<p class="rfi-vacio">Aún no tienes referidos. Envía tu enlace a tus clientes para empezar.</p>')
                : (d.referidores.length ? `<table class="rfi-tabla"><thead><tr><th>Referidor</th><th>Teléfono</th><th class="num">Referidos</th><th></th></tr></thead><tbody>${d.referidores.map((r, i) => `
                    <tr><td><b>${esc(r.nombre)}</b></td><td data-l="Teléfono"><a href="tel:+1${esc(r.telefono)}">${tel(r.telefono)}</a></td><td data-l="Referidos" class="num">${r.referidos}</td><td><div class="rfi-acc"><button class="rfi-btn" data-enlace="${i}"><i class="fa-regular fa-copy"></i> Copiar su enlace</button></div></td></tr>`).join('')}</tbody></table>`
                    : '<p class="rfi-vacio">Nadie se ha unido todavía con tu enlace.</p>')}
            </section>
        </div>`;
    screen.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { estado.tab = b.dataset.tab; pintar(screen); }; });
    screen.querySelectorAll('[data-enlace]').forEach(b => { b.onclick = () => copiar(d.referidores[b.dataset.enlace].enlace); });
    screen.querySelector('#rfi-copiar').onclick = () => copiar(d.enlace);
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
    f.r_tel.oninput = () => { const t = f.r_tel.value.replace(/\D/g, '').slice(-10); h.el.querySelector('#rfi-datos-r').hidden = estado.datos.referidores.some(r => r.telefono === t); };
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
