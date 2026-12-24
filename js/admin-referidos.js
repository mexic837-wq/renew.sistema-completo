/* ============================================================
   RENEW OS – admin-referidos.js
   Sección "Referidos" del panel (solo Admin y CEO): premios por aprobar y pagar,
   referidos por etapa, premio sorpresa del mes, mejores referidores y montos.
   También se abre dentro de la app, en Referidos → Administrar (screens/misReferidos.js).
   ============================================================ */
import { api, hoja, esc } from './screens/servicios.js?v=12';
import { estilos, chip, tel, conPais, fecha, usd, toast, copiar, conBoton, detalleReferido, nombreMes, subirFoto, ETAPAS } from './components/referidos-ui.js?v=3';

const estado = { datos: null, tab: 'premios', premio: 'Por aprobar', etapa: 'todas', vendedor: 'todos', q: '' };
const EQUIPOS = { sistema: 'Sistema de agua', osmosis: 'Solo ósmosis inversa' };
const enviar = (ruta, body, method = 'POST') => api('/api/referidos' + ruta, { method, body: JSON.stringify(body) });

function tema() {
    estilos();
    if (document.getElementById('srv-tema-admin')) return; // el mismo que usa Servicios
    const st = document.createElement('style');
    st.id = 'srv-tema-admin';
    st.textContent = `.srv-tema { --surface:#ffffff; --bg:#f8fafc; --border:#e2e8f0; --text-primary:#0f172a; --text-muted:#64748b; font-family: inherit; }
        html.dark .srv-tema { --surface:#151b26; --bg:#0b0f17; --border:rgba(255,255,255,0.08); --text-primary:#f1f5f9; --text-muted:#94a3b8; }`;
    document.head.appendChild(st);
}

export async function renderReferidosAdmin(canvas) {
    tema();
    if (estado.datos) pintar(canvas);
    else canvas.innerHTML = '<div class="mt-6 p-16 text-center text-gray-400"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>';
    try {
        estado.datos = await api('/api/referidos/admin');
        if (canvas.isConnected) pintar(canvas);
    } catch (e) { canvas.innerHTML = `<div class="srv-tema rfi" style="margin-top:24px;"><div class="rfi-caja rfi-vacio">${esc(e.message)}</div></div>`; }
}

function pintar(canvas) {
    const d = estado.datos, vivos = d.premios.filter(p => p.estado !== 'Anulado');
    const de = (e) => d.premios.filter(p => p.estado === e), suma = (l, k = 'monto') => l.reduce((s, p) => s + Number(p[k] || 0), 0);
    const cifra = (t, v, s = '') => `<div><dt>${t}</dt><dd>${v}</dd><small>${s}</small></div>`;
    const cuentan = d.referidos.filter(r => r.estado !== 'No cuenta').length;
    const tab = (k, t) => `<button role="tab" data-tab="${k}" aria-selected="${estado.tab === k}">${t}</button>`;
    const hoy = d.premiosMes.find(m => m.mes === d.mesActual);
    canvas.innerHTML = `<div class="srv-tema rfi" style="margin-top:24px;">
        ${hoy ? '' : `<div class="rfi-aviso"><span>Falta el premio sorpresa de ${nombreMes(d.mesActual)}. Mientras tanto, solo se ofrece dinero.</span><button class="rfi-btn" id="rfi-poner">Poner premio</button></div>`}
        <dl class="rfi-cifras">
            ${cifra('Por aprobar', de('Por aprobar').length, usd(suma(de('Por aprobar'))))}
            ${cifra('Aprobados, sin pagar', de('Aprobado').length, usd(suma(de('Aprobado'))))}
            ${cifra('Pagado', usd(suma(de('Pagado'))), `${de('Pagado').length} premios`)}
            ${cifra('Ventas por referidos', vivos.length, `${usd(suma(vivos, 'venta'))} según Orden de Trabajo`)}
            ${cifra('Referidos que cuentan', cuentan, `${d.referidores.length} referidores`)}
        </dl>
        <div class="rfi-caja">
            <div class="rfi-tabs" role="tablist">${tab('premios', 'Premios')}${tab('referidos', 'Referidos')}${tab('mes', 'Premio del mes')}${tab('referidores', 'Mejores referidores')}${tab('config', 'Configuración')}</div>
            <div id="rfi-cont"></div>
        </div></div>`;
    canvas.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { estado.tab = b.dataset.tab; estado.q = ''; pintar(canvas); }; });
    const tabs = canvas.querySelector('.rfi-tabs'), activa = tabs.querySelector('[aria-selected="true"]');
    tabs.scrollLeft = activa.offsetLeft - tabs.offsetLeft - 40; // que la pestaña abierta se vea completa en celular
    const poner = canvas.querySelector('#rfi-poner'); if (poner) poner.onclick = () => editarMes(d.mesActual, canvas);
    ({ premios, referidos, mes, referidores, config })[estado.tab](canvas.querySelector('#rfi-cont'), canvas);
}

const contacto = (r, t) => `<b>${esc(r)}</b><small><a href="tel:+${esc(conPais(t))}">${tel(t)}</a></small>`;
const busca = (q, ...campos) => !q || campos.join(' ').toLowerCase().includes(q.toLowerCase());
const buscador = (ph) => `<input class="rfi-campo" type="search" id="rfi-q" placeholder="${ph}" aria-label="${ph}" value="${esc(estado.q)}">`;
const selector = (id, ops, v) => `<select class="rfi-campo" id="${id}" aria-label="Filtrar">${ops.map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;

function premios(cont, canvas) {
    const todos = estado.datos.premios, n = (e) => todos.filter(p => p.estado === e).length;
    cont.innerHTML = `<div class="rfi-filtros">${buscador('Buscar por nombre')}${selector('rfi-f', [...['Por aprobar', 'Aprobado', 'Pagado', 'Anulado'].map(e => [e, `${e} (${n(e)})`]), ['todos', 'Todos']], estado.premio)}</div><div id="rfi-l"></div>`;
    const lista = () => {
        const l = todos.filter(p => (estado.premio === 'todos' || p.estado === estado.premio) && busca(estado.q, p.referidor, p.referido, p.vendedor));
        cont.querySelector('#rfi-l').innerHTML = l.length ? `<table class="rfi-tabla"><thead><tr><th>Quién gana</th><th>Por referir a</th><th>Equipo instalado</th><th>Cómo lo quiere</th><th class="num">Premio</th><th>Estado</th><th></th></tr></thead><tbody>${l.map(p => `<tr>
            <td>${contacto(p.referidor, p.referidor_tel)}</td>
            <td data-l="Por referir a"><span><b>${esc(p.referido)}</b><small>${esc(p.vendedor || 'Call Center')}</small></span></td>
            <td data-l="Equipo">${EQUIPOS[p.equipo]}</td>
            <td data-l="Cómo lo quiere">${p.opcion ? esc(p.opcion === 'dinero' ? 'Dinero' : p.opcion_nombre) : 'Sin escoger'}</td>
            <td data-l="Premio" class="num"><span><b>${usd(p.monto)}</b><small>Número ${p.numero}</small></span></td>
            <td data-l="Estado"><span>${chip(p.estado)}<small>${p.estado === 'Pagado' ? `${fecha(p.pagado_en)}${p.referencia_pago ? ` · ${esc(p.referencia_pago)}` : ''}` : p.estado === 'Anulado' ? esc(p.motivo) : fecha(p.created_at)}</small></span></td>
            <td>${['Por aprobar', 'Aprobado'].includes(p.estado) ? `<div class="rfi-acc"><button class="rfi-btn mal" data-ac="anular" data-id="${esc(p.id)}">Anular</button><button class="rfi-btn pri" data-ac="${p.estado === 'Aprobado' ? 'pagar' : 'aprobar'}" data-id="${esc(p.id)}">${p.estado === 'Aprobado' ? 'Marcar pagado' : 'Aprobar'}</button></div>` : ''}</td>
        </tr>`).join('')}</tbody></table>` : `<p class="rfi-vacio">${estado.q ? 'Sin resultados' : 'No hay premios en este estado'}</p>`;
    };
    lista();
    cont.querySelector('#rfi-q').oninput = (e) => { estado.q = e.target.value; lista(); };
    cont.querySelector('#rfi-f').onchange = (e) => { estado.premio = e.target.value; lista(); };
    cont.querySelector('#rfi-l').onclick = (e) => {
        const b = e.target.closest('[data-ac]'), p = b && todos.find(x => x.id === b.dataset.id);
        if (p) accion(b.dataset.ac, p, canvas);
    };
}

function accion(tipo, p, canvas) {
    const D = {
        aprobar: ['Aprobar premio', 'Aprobar', `<label>Equipo que se instaló<select class="rfi-campo" name="equipo">${Object.entries(EQUIPOS).map(([k, t]) => `<option value="${k}" ${p.equipo === k ? 'selected' : ''}>${t}: ${usd(k === 'osmosis' ? p.monto_osmosis : p.monto_sistema)}</option>`).join('')}</select></label>
            <p class="rfi-nota">Se tomó de la Orden de Trabajo. Confírmalo, porque cambia el monto.</p>
            <label>Cómo se entrega<select class="rfi-campo" name="opcion"><option value="">Escoge una opción</option>${[...p.disponibles.filter(o => o.clave !== p.opcion), ...(p.opcion ? [{ clave: p.opcion, nombre: p.opcion_nombre }] : [])].map(o => `<option value="${o.clave}" ${p.opcion === o.clave ? 'selected' : ''}>${esc(o.nombre)}${o.clave === 'especial' ? ' (premio del mes)' : ''}</option>`).join('')}</select></label>
            <p class="rfi-nota">${p.opcion ? 'Es lo que escogió esta persona.' : 'Esta persona aún no ha escogido.'}</p>`],
        pagar: ['Marcar como pagado', 'Marcar pagado', `<p class="rfi-nota" style="font-size:.95rem;">Entregas ${esc(p.opcion === 'dinero' ? usd(p.monto) : p.opcion_nombre)} a ${esc(p.referidor)}. Le llegará un aviso por WhatsApp.</p><label>Referencia (opcional)<input class="rfi-campo" name="referencia" placeholder="Ej.: Zelle, cheque 1042"></label>`],
        anular: ['Anular premio', 'Anular premio', '<label>Motivo<input class="rfi-campo" name="motivo" required></label><p class="rfi-nota">Solo lo ve el equipo. Este premio deja de contar para subir de nivel.</p>'],
    }[tipo];
    const h = hoja('rfi-hoja', D[0], `<form class="rfi rfi-form" novalidate>${D[2]}<p class="rfi-error" role="alert"></p></form>`, `<button class="rfi-btn pri" style="width:100%;">${D[1]}</button>`, `${esc(p.referidor)} · por ${esc(p.referido)}`);
    const f = h.el.querySelector('form'), b = h.el.querySelector('.srv-pie .rfi-btn');
    f.onsubmit = (e) => { e.preventDefault(); b.click(); };
    b.onclick = () => conBoton(b, f.querySelector('.rfi-error'), async () => {
        const r = await enviar(`/premios/${p.id}/${tipo}`, Object.fromEntries(new FormData(f)));
        h.cerrar();
        if (tipo === 'pagar' && !r.enviado) toast('Quedó pagado, pero el aviso de WhatsApp no salió', 'warning');
        else toast({ aprobar: 'Premio aprobado', pagar: 'Premio pagado y avisado', anular: 'Premio anulado' }[tipo], 'success');
        await renderReferidosAdmin(canvas);
    });
}

function referidos(cont) {
    const todos = estado.datos.referidos, vend = [...new Map(todos.map(r => [r.vendedor_id || '', r.vendedor_nombre || 'Call Center']))].sort((a, b) => a[1].localeCompare(b[1]));
    cont.innerHTML = `<div class="rfi-filtros">${buscador('Buscar por nombre o teléfono')}${selector('rfi-f', [['todas', `Todas las etapas (${todos.length})`], ...ETAPAS.map(e => [e, `${e} (${todos.filter(r => r.estado === e).length})`])], estado.etapa)}${selector('rfi-v', [['todos', 'Todos los vendedores'], ...vend.map(([k, t]) => [esc(k), esc(t)])], estado.vendedor)}</div><div id="rfi-l"></div>`;
    const lista = () => {
        const l = todos.filter(r => (estado.etapa === 'todas' || r.estado === estado.etapa) && (estado.vendedor === 'todos' || (r.vendedor_id || '') === estado.vendedor) && busca(estado.q, r.nombre, r.telefono, r.referidor, r.vendedor_nombre));
        cont.querySelector('#rfi-l').innerHTML = l.length ? `<table class="rfi-tabla"><thead><tr><th>Referido</th><th>Lo refirió</th><th>Vendedor</th><th>Registrado</th><th>Etapa</th></tr></thead><tbody>${l.map(r => `<tr>
            <td><button class="rfi-abre" data-ver="${esc(r.id)}">${esc(r.nombre)}</button><small>${tel(r.telefono)}</small></td><td data-l="Lo refirió">${esc(r.referidor)}</td><td data-l="Vendedor">${esc(r.vendedor_nombre || 'Call Center')}</td>
            <td data-l="Registrado"><span>${fecha(r.created_at)}${r.registrado_por_nombre ? `<small>por ${esc(r.registrado_por_nombre)}</small>` : ''}</span></td>
            <td data-l="Etapa"><span>${chip(r.estado)}${r.motivo ? `<small>${esc(r.motivo)}</small>` : ''}</span></td></tr>`).join('')}</tbody></table>` : `<p class="rfi-vacio">${estado.q || estado.etapa !== 'todas' || estado.vendedor !== 'todos' ? 'Sin resultados' : 'Aún no hay referidos'}</p>`;
    };
    lista();
    cont.querySelector('#rfi-q').oninput = (e) => { estado.q = e.target.value; lista(); };
    cont.querySelector('#rfi-f').onchange = (e) => { estado.etapa = e.target.value; lista(); };
    cont.querySelector('#rfi-v').onchange = (e) => { estado.vendedor = e.target.value; lista(); };
    cont.querySelector('#rfi-l').onclick = (e) => {
        const b = e.target.closest('[data-ver]'), r = b && todos.find(x => x.id === b.dataset.ver);
        if (r) detalleReferido({ ...r, premios: estado.datos.premios.filter(p => p.referido_id === r.id) });
    };
}

// Premio sorpresa: el mes actual y los próximos, más los ya pasados como historial
function mes(cont, canvas) {
    const d = estado.datos, [a, m] = d.mesActual.split('-').map(Number);
    const proximos = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(a, m - 1 + i, 15)).toISOString().slice(0, 7));
    const extra = d.premiosMes.map(x => x.mes).filter(x => !proximos.includes(x)), futuros = extra.filter(x => x > d.mesActual), pasados = extra.filter(x => x < d.mesActual).sort().reverse();
    const tarjeta = (k) => {
        const p = d.premiosMes.find(x => x.mes === k), pasado = k < d.mesActual;
        return `<button type="button" data-mes="${k}" class="${k === d.mesActual ? 'hoy' : ''}" ${pasado ? 'disabled' : ''}>${p ? `<img src="${esc(p.foto)}" alt="">` : '<span class="foto">Sin premio</span>'}<span class="pie"><b>${p ? esc(p.nombre) : 'Poner premio'}</b><small>${nombreMes(k)}${k === d.mesActual ? ' · ahora' : ''}</small></span></button>`;
    };
    cont.innerHTML = `<h2>Premio sorpresa de cada mes</h2><p class="rfi-nota">Tus clientes lo ven en su página. Quien gana ese mes escoge entre el dinero de su nivel o este premio.</p>
        <div class="rfi-meses">${[...proximos, ...futuros].map(tarjeta).join('')}</div>
        ${pasados.length ? `<h2 style="margin-top:24px;">Meses anteriores</h2><div class="rfi-meses">${pasados.map(tarjeta).join('')}</div>` : ''}`;
    cont.querySelectorAll('[data-mes]').forEach(b => { b.onclick = () => editarMes(b.dataset.mes, canvas); });
}

function editarMes(k, canvas) {
    const actual = estado.datos.premiosMes.find(x => x.mes === k), p = { nombre: '', nombre_en: '', descripcion: '', descripcion_en: '', foto: '', ...actual };
    const campo = (n, l, x = '') => `<label>${l}<input class="rfi-campo" name="${n}" value="${esc(p[n])}" autocomplete="off" ${x}></label>`;
    const h = hoja('rfi-hoja', 'Premio del mes', `<form class="rfi rfi-form" novalidate>
        <label>Foto<input class="rfi-campo" type="file" accept="image/*" data-foto></label>
        ${campo('nombre', 'Nombre del premio', 'maxlength="80" placeholder="Ej.: TV de 65 pulgadas"')}${campo('descripcion', 'Descripción (opcional)', 'maxlength="240"')}
        ${campo('nombre_en', 'Nombre en inglés (opcional)', 'maxlength="80"')}${campo('descripcion_en', 'Descripción en inglés (opcional)', 'maxlength="240"')}
        <p class="rfi-error" role="alert"></p><p class="rfi-nota" style="margin-top:18px;">Así lo ve tu cliente:</p><div class="rfi-previa" style="margin-top:6px;"></div></form>`,
        `<div class="rfi" style="display:flex;gap:8px;width:100%;">${actual ? '<button class="rfi-btn mal" data-quitar>Quitar</button>' : ''}<button class="rfi-btn pri" data-ok style="flex:1;">Guardar premio</button></div>`, nombreMes(k));
    const f = h.el.querySelector('form'), er = f.querySelector('.rfi-error'), b = h.el.querySelector('[data-ok]'), q = h.el.querySelector('[data-quitar]');
    const previa = () => { f.querySelector('.rfi-previa').innerHTML = `${p.foto ? `<img src="${esc(p.foto)}" alt="">` : ''}<div><p>Premio de este mes</p><b>${esc(f.nombre.value || 'Nombre del premio')}</b><p>${esc(f.descripcion.value)}</p></div>`; };
    previa(); f.oninput = previa;
    f.querySelector('[data-foto]').onchange = (e) => { if (e.target.files[0]) { const a = e.target.files[0]; conBoton(b, er, async () => { p.foto = await subirFoto(a); previa(); }); } };
    const listo = async (m) => { h.cerrar(); toast(m, 'success'); estado.tab = 'mes'; await renderReferidosAdmin(canvas); };
    f.onsubmit = (e) => { e.preventDefault(); if (!b.disabled) b.click(); };
    b.onclick = () => conBoton(b, er, async () => {
        await enviar('/premio-mes/' + k, { nombre: f.nombre.value, nombre_en: f.nombre_en.value, descripcion: f.descripcion.value, descripcion_en: f.descripcion_en.value, foto: p.foto }, 'PUT');
        await listo('Premio guardado');
    });
    if (q) q.onclick = () => {
        if (!q.dataset.seguro) { q.dataset.seguro = 1; q.textContent = 'Sí, quitar'; er.textContent = 'Quien ganó este mes y aún no escogió ya no lo podrá pedir.'; return; }
        conBoton(q, er, async () => { await enviar('/premio-mes/' + k, {}, 'DELETE'); await listo('Premio quitado'); });
    };
}

function referidores(cont) {
    const l = estado.datos.referidores;
    cont.innerHTML = l.length ? `<table class="rfi-tabla"><thead><tr><th>Referidor</th><th>Vendedor</th><th class="num">Referidos</th><th class="num">Instalaciones</th><th class="num">Nivel</th><th class="num">Premios</th><th class="num">Ventas</th><th></th></tr></thead><tbody>${l.map((r, i) => `<tr>
        <td>${contacto(r.nombre, r.telefono)}</td><td data-l="Vendedor">${esc(r.vendedor || 'Sin vendedor')}</td><td data-l="Referidos" class="num">${r.referidos}</td><td data-l="Instalaciones" class="num">${r.ganados}</td>
        <td data-l="Nivel" class="num">${r.nivel}</td><td data-l="Premios" class="num"><b>${usd(r.total)}</b></td><td data-l="Ventas" class="num">${usd(r.ventas)}</td>
        <td><div class="rfi-acc"><button class="rfi-btn" data-i="${i}"><i class="fa-regular fa-copy"></i> Enlace</button></div></td></tr>`).join('')}</tbody></table>` : '<p class="rfi-vacio">Aún no hay referidores</p>';
    cont.querySelectorAll('[data-i]').forEach(b => { b.onclick = () => copiar(l[b.dataset.i].enlace); });
}

function config(cont, canvas) {
    const c = structuredClone(estado.datos.config);
    const nivel = (n) => `<div class="rfi-nivel"><label>Desde el referido<input class="rfi-campo" type="number" min="1" data-n="desde" value="${esc(n.desde)}"></label><label>Paga ($)<input class="rfi-campo" type="number" min="0" step="0.01" data-n="monto" value="${esc(n.monto)}"></label><button type="button" class="rfi-btn mal" data-quitar aria-label="Quitar nivel" style="padding:0;height:46px;"><i class="fa-solid fa-trash"></i></button></div>`;
    const opcion = (k, titulo, nota) => {
        const o = c.opciones[k], t = (n, l, x = '') => `<label>${l}<input class="rfi-campo" data-o="${n}" value="${esc(o[n])}" ${x}></label>`;
        return `<fieldset data-op="${k}" style="border:0;border-top:1px solid var(--border);margin:22px 0 0;padding:18px 0 0;"><h2>${titulo}</h2><p class="rfi-nota">${nota}</p>
            <label class="rfi-casilla"><input type="checkbox" data-o="activo" ${o.activo ? 'checked' : ''}><span>Mostrarlo como opción de premio</span></label>
            <div class="rfi-dos">${t('nombre', 'Nombre')}${t('nombre_en', 'Nombre en inglés')}${t('descripcion', 'Descripción')}${t('descripcion_en', 'Descripción en inglés')}${t('desde', 'Disponible desde el premio número', 'type="number" min="1"')}
            <label>Foto<input class="rfi-campo" type="file" accept="image/*" data-foto></label></div>
            <div data-vista>${o.foto ? `<img src="${esc(o.foto)}" alt="" style="height:90px;border-radius:10px;margin-top:10px;">` : ''}</div></fieldset>`;
    };
    cont.innerHTML = `<form class="rfi-form" style="max-width:680px;" novalidate>
        <h2>Cuánto se paga por cada referido</h2><p class="rfi-nota">Los cambios aplican a los premios nuevos. Los que ya se ganaron conservan su monto.</p>
        <div id="rfi-niv">${c.niveles.map(nivel).join('')}</div><button type="button" class="rfi-btn" id="rfi-mas" style="margin-top:10px;"><i class="fa-solid fa-plus"></i> Agregar nivel</button>
        <label>Solo ósmosis inversa ($)<input class="rfi-campo" type="number" min="0" step="0.01" id="rfi-osm" value="${esc(c.osmosis)}"></label>
        ${opcion('equipo', 'Equipo', 'Un equipo Renew que la persona puede escoger en lugar del dinero.')}
        <p class="rfi-error" role="alert"></p><button class="rfi-btn pri" style="margin-top:18px;min-width:200px;">Guardar cambios</button></form>`;
    const f = cont.querySelector('form'), er = f.querySelector('.rfi-error');
    f.querySelector('#rfi-mas').onclick = () => f.querySelector('#rfi-niv').insertAdjacentHTML('beforeend', nivel({ desde: '', monto: '' }));
    f.querySelector('#rfi-niv').onclick = (e) => { if (e.target.closest('[data-quitar]') && f.querySelectorAll('.rfi-nivel').length > 1) e.target.closest('.rfi-nivel').remove(); };
    f.querySelectorAll('[data-foto]').forEach(i => {
        i.onchange = async () => {
            if (!i.files[0]) return;
            const caja = i.closest('[data-op]');
            i.disabled = true; er.textContent = '';
            try {
                const url = c.opciones[caja.dataset.op].foto = await subirFoto(i.files[0]);
                caja.querySelector('[data-vista]').innerHTML = `<img src="${esc(url)}" alt="" style="height:90px;border-radius:10px;margin-top:10px;">`;
            } catch (e) { er.textContent = e.message; }
            i.disabled = false;
        };
    });
    f.onsubmit = (e) => {
        e.preventDefault();
        conBoton(f.querySelector('.rfi-btn.pri'), er, async () => {
            const niveles = [...f.querySelectorAll('.rfi-nivel')].map(n => Object.fromEntries([...n.querySelectorAll('[data-n]')].map(i => [i.dataset.n, i.value === '' ? NaN : Number(i.value)])));
            f.querySelectorAll('[data-op]').forEach(o => o.querySelectorAll('[data-o]').forEach(i => { c.opciones[o.dataset.op][i.dataset.o] = i.type === 'checkbox' ? i.checked : i.value; }));
            await enviar('/config', { niveles, osmosis: f.querySelector('#rfi-osm').value === '' ? -1 : f.querySelector('#rfi-osm').value, opciones: c.opciones }, 'PUT');
            toast('Configuración guardada', 'success');
            await renderReferidosAdmin(canvas);
        });
    };
}
