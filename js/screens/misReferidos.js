/* ============================================================
   RENEW OS – screens/misReferidos.js
   Referidos del vendedor: su enlace y QR para invitar a quien refiere, sus referidores,
   los referidos que atiende (solo los de su enlace) y el registro en nombre de otra persona.
   Admin y CEO ven además "Administrar", el mismo panel de Renew OS.
   Todo pasa por /api/referidos (referidos.js en el servidor).
   ============================================================ */
import { encabezado, chipHead } from '../components/encabezado.js';
import { api, hoja, esc } from './servicios.js?v=12';
import { estilos, chip, tel, conPais, fecha, toast, qrSvg, copiar, conBoton, detalleReferido, nombreMes, ETAPAS, COLOR_REF } from '../components/referidos-ui.js?v=3';

const estado = { datos: null, tab: 'referidos', etapa: '', q: '', modo: 'mios' };
const cabecera = (n) => encabezado({ titulo: 'Referidos', subtitulo: 'Invita a recomendar y atiende a quien llega', icono: 'fa-user-group', color: COLOR_REF, derecha: n ? chipHead(`${n} por atender`, true) : '' });

export async function renderMisReferidos() {
    const screen = document.getElementById('screen-referidos');
    if (!screen) return;
    estilos();
    screen.querySelector('#rfi-admin')?.replaceChildren(); // al volver a entrar, datos frescos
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
    if (screen.querySelector('#rfi-admin')?.childElementCount && estado.modo === 'admin') return; // no reiniciar el panel abierto
    const d = estado.datos, m = d.premioMes, pend = d.referidos.filter(r => r.estado === 'Registrado').length;
    const wa = `https://wa.me/?text=${encodeURIComponent(`Hola, con Renew puedes ganar un premio por cada persona que recomiendes. ${m ? `El premio de este mes es: ${m.nombre}. ` : ''}Crea tu enlace aquí: ${d.enlace}`)}`;
    screen.innerHTML = `${cabecera(pend)}
        <div class="rs-body rfi" style="padding:16px 16px 110px;max-width:1100px;margin:0 auto;box-sizing:border-box;">
            ${d.admin ? `<div class="rfi-tabs" role="tablist"><button role="tab" data-modo="mios" aria-selected="${estado.modo === 'mios'}">Mis referidos</button><button role="tab" data-modo="admin" aria-selected="${estado.modo === 'admin'}">Administrar</button></div>` : ''}
            ${estado.modo === 'admin' && d.admin ? '<div id="rfi-admin"></div>' : `<section class="rfi-caja" style="display:flex;flex-wrap:wrap;gap:18px;align-items:center;">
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
            ${m ? `<section class="rfi-caja rfi-mes"><img src="${esc(m.foto)}" alt=""><div><p class="rfi-nota" style="margin:0;">Premio de ${nombreMes(m.mes, false)}</p><h2>${esc(m.nombre)}</h2><p class="rfi-nota">${esc(m.descripcion || 'Quien gane este mes lo puede escoger en lugar del dinero.')}</p>
                <a class="rfi-btn" style="margin-top:10px;" href="${esc(wa)}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> Compartir premio</a></div></section>` : ''}
            <section class="rfi-caja">
                <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;">
                    <div class="rfi-tabs" role="tablist" style="margin:0;border:0;">
                        <button role="tab" data-tab="referidos" aria-selected="${estado.tab === 'referidos'}">Referidos (${d.referidos.length})</button>
                        <button role="tab" data-tab="referidores" aria-selected="${estado.tab === 'referidores'}">Referidores (${d.referidores.length})</button>
                    </div>
                    <button class="rfi-btn" id="rfi-nuevo"><i class="fa-solid fa-plus"></i> Registrar referido</button>
                </div>
                ${estado.tab === 'referidos' ? (d.referidos.length ? `<div class="rfi-conteo" style="margin-top:12px;">${[['', 'Todos'], ...ETAPAS.map(e => [e, e])].map(([k, t]) => [k, t, d.referidos.filter(r => !k || r.estado === k).length]).filter(x => !x[0] || x[2]).map(([k, t, n]) => `<button data-etapa="${k}" aria-pressed="${estado.etapa === k}">${t}<b>${n}</b></button>`).join('')}</div>
                    <div class="rfi-filtros"><input class="rfi-campo" type="search" id="rfi-q" placeholder="Buscar por nombre o teléfono" aria-label="Buscar por nombre o teléfono" value="${esc(estado.q)}"></div><div id="rfi-l"></div>`
                    : '<p class="rfi-vacio">Aún no tienes referidos. Envía tu enlace a tus clientes para empezar.</p>')
                : (d.referidores.length ? `<table class="rfi-tabla"><thead><tr><th>Referidor</th><th>Teléfono</th><th class="num">Referidos</th><th></th></tr></thead><tbody>${d.referidores.map((r, i) => `
                    <tr><td><b>${esc(r.nombre)}</b></td><td data-l="Teléfono"><a href="tel:+${esc(conPais(r.telefono))}">${tel(r.telefono)}</a></td><td data-l="Referidos" class="num">${r.referidos}</td><td><div class="rfi-acc"><button class="rfi-btn" data-enlace="${i}"><i class="fa-regular fa-copy"></i> Copiar su enlace</button></div></td></tr>`).join('')}</tbody></table>`
                    : '<p class="rfi-vacio">Nadie se ha unido todavía con tu enlace.</p>')}
            </section>`}
        </div>`;
    screen.querySelectorAll('[data-modo]').forEach(b => { b.onclick = () => { estado.modo = b.dataset.modo; screen.querySelector('#rfi-admin')?.replaceChildren(); estado.modo === 'mios' ? renderMisReferidos() : pintar(screen); }; });
    const panel = screen.querySelector('#rfi-admin');
    if (panel) {
        import('../admin-referidos.js?v=3').then(x => x.renderReferidosAdmin(panel)).catch(() => { panel.innerHTML = '<p class="rfi-vacio">No se pudo abrir. Revisa tu conexión.</p>'; });
        return;
    }
    const lista = () => {
        const q = estado.q.trim().toLowerCase(), num = q.replace(/\D/g, '');
        const l = d.referidos.filter(r => (!estado.etapa || r.estado === estado.etapa) && (!q || `${r.nombre} ${r.referidor}`.toLowerCase().includes(q) || (num && r.telefono.includes(num))));
        screen.querySelector('#rfi-l').innerHTML = l.length ? `<table class="rfi-tabla"><thead><tr><th>Referido</th><th>Lo refirió</th><th>Fecha</th><th>Etapa</th><th>Premio</th></tr></thead><tbody>${l.map(r => {
            const p = r.premios.find(x => x.estado !== 'Anulado');
            return `<tr><td><button class="rfi-abre" data-ver="${esc(r.id)}">${esc(r.nombre)}</button><small>${tel(r.telefono)}</small></td><td data-l="Lo refirió">${esc(r.referidor)}</td><td data-l="Fecha">${fecha(r.created_at)}</td><td data-l="Etapa"><span>${chip(r.estado)}${r.motivo ? `<small>${esc(r.motivo)}</small>` : ''}</span></td>${p ? `<td data-l="Premio">${chip(p.estado)}</td>` : '<td></td>'}</tr>`;
        }).join('')}</tbody></table>` : '<p class="rfi-vacio">Sin resultados</p>';
    };
    if (screen.querySelector('#rfi-l')) {
        lista();
        screen.querySelector('#rfi-q').oninput = (e) => { estado.q = e.target.value; lista(); };
        screen.querySelectorAll('[data-etapa]').forEach(b => { b.onclick = () => { estado.etapa = b.dataset.etapa; screen.querySelectorAll('[data-etapa]').forEach(x => x.setAttribute('aria-pressed', x === b)); lista(); }; });
        screen.querySelector('#rfi-l').onclick = (e) => { const b = e.target.closest('[data-ver]'); if (b) detalleReferido(d.referidos.find(r => r.id === b.dataset.ver)); };
    }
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
