/* ============================================================
   RENEW OS – screens/servicios.js
   Servicios de mantenimiento (Renew Water y Renew Solar)
   - Pendiente / Realizado, en lista o calendario.
   - Admin/CEO: todos. Vendedores: sus clientes. Técnicos: los asignados.
   - Todo pasa por /api/servicios (el servidor valida permisos,
     sincroniza Google Calendar y avisa a los técnicos por WhatsApp).
   ============================================================ */
import { uploadFile } from '../api.js';
import { encabezado, chipHead } from '../components/encabezado.js';
import { estadoRespuesta, resumenRespuestas, preguntaRespuesta, activarRespuesta, tomarEnlace, estilosRespuesta } from '../components/respuesta.js?v=1';

const UNIDADES = {
    'Renew Water': { corto: 'Water', color: '#0ea5e9', icono: 'fa-droplet' },
    'Renew Solar': { corto: 'Solar', color: '#f59e0b', icono: 'fa-solar-panel' },
};
const VERDE = '#10b981';
const MORADO = '#8b5cf6'; // instalaciones (orden de trabajo)

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (msg, type) => import('../components/toast.js').then(m => m.showToast(msg, type)).catch(() => {});
const pad = (n) => String(n).padStart(2, '0');
const claveDia = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hora = (iso) => new Date(iso).toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit', hour12: true });
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const fechaLarga = (iso) => mayus(new Date(iso).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }));
const fechaCorta = (iso) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const telLimpio = (t) => String(t || '').replace(/\D/g, '');
const mapsUrl = (dir) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(dir || '')}`;

const estado = {
    tab: 'Pendiente', vista: 'lista', unidad: 'todas', q: '',
    mes: new Date(new Date().getFullYear(), new Date().getMonth(), 1), dia: null,
    datos: null, opciones: null,
};

export async function api(ruta, opciones = {}) {
    const r = await fetch(ruta, {
        ...opciones,
        headers: { 'Content-Type': 'application/json', ...(opciones.headers || {}) },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return j;
}

async function cargar() {
    estado.datos = await api('/api/servicios');
    return estado.datos;
}

export const reiniciarOpciones = () => { estado.opciones = null; };
export { UNIDADES, VERDE, esc, fechaLarga, fechaCorta, hora, claveDia };
export { hoja, avatar, CAMPO }; // también los usa tareas.js
const refrescador = (screen) => async () => { await cargar(); pintar(screen, 'quieto'); };

async function cargarOpciones() {
    if (!estado.opciones) estado.opciones = await api('/api/servicios/opciones');
    return estado.opciones;
}

/* ------------------------------------------------------------
   Pantalla
   ------------------------------------------------------------ */
export async function renderServicios() {
    const screen = document.getElementById('screen-servicios');
    if (!screen) return;
    estado.opciones = null; // clientes y técnicos frescos en cada visita
    const habiaDatos = !!estado.datos;
    if (!habiaDatos) {
        screen.innerHTML = cabecera(0) + `<div style="padding:60px 20px;text-align:center;color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin" style="font-size:1.6rem;"></i></div>`;
        enlazarAtras();
    } else {
        pintar(screen);
    }
    try {
        await cargar();
        pintar(screen, habiaDatos ? 'quieto' : false);
        const id = tomarEnlace('servicios'), s = id && estado.datos.servicios.find(x => x.id === id);
        if (s) (s.puede_realizar && faltantes(s).length ? abrirCompletar : abrirDetalle)(s, refrescador(screen)); // el recordatorio de WhatsApp lleva directo a lo que falta
        else if (id) toast('Ese servicio ya no existe o ya no está asignado a ti', 'warning');
    } catch (e) {
        console.error('[Servicios]', e);
        screen.innerHTML = cabecera(0) + `
            <div style="padding:50px 24px;text-align:center;color:var(--text-muted);">
                <i class="fa-solid fa-triangle-exclamation" style="font-size:2.4rem;color:#ef4444;margin-bottom:12px;"></i>
                <p style="font-weight:800;margin:0 0 6px;color:var(--text-primary);">No se pudieron cargar los servicios</p>
                <p style="font-size:0.8rem;margin:0 0 16px;">${esc(e.message)}</p>
                <button id="srv-reintentar" style="padding:12px 20px;border:none;border-radius:14px;background:#0d9488;color:#fff;font-weight:800;cursor:pointer;">Reintentar</button>
            </div>`;
        enlazarAtras();
        document.getElementById('srv-reintentar')?.addEventListener('click', renderServicios);
    }
}

function cabecera(n) {
    return encabezado({
        titulo: 'Servicios', subtitulo: 'Mantenimientos de Renew Water y Renew Solar',
        icono: 'fa-screwdriver-wrench', color: '#0d9488',
        derecha: chipHead(`${n} pendiente${n !== 1 ? 's' : ''}`, n > 0),
    });
}

function enlazarAtras() { /* la flecha la maneja components/encabezado.js */ }

function filtrados() {
    const todos = estado.datos?.servicios || [];
    const q = estado.q.trim().toLowerCase();
    return todos.filter(s => {
        if (s.estado !== estado.tab) return false;
        if (estado.unidad !== 'todas' && s.unidad !== estado.unidad) return false;
        if (q) {
            const txt = [s.cliente?.nombre, s.cliente?.direccion, s.cliente?.telefono, s.tipo, s.descripcion, ...(s.tecnicos || []).map(t => t.nombre)].join(' ').toLowerCase();
            if (!txt.includes(q)) return false;
        }
        return true;
    });
}

// Instalaciones de las órdenes de trabajo (solo en el calendario)
function instalacionesFiltradas() {
    const q = estado.q.trim().toLowerCase();
    return (estado.datos?.instalaciones || []).filter(i => {
        if (estado.unidad !== 'todas' && i.unidad !== estado.unidad) return false;
        if (q) {
            const txt = [i.cliente?.nombre, i.cliente?.direccion, i.cliente?.telefono, i.representante, 'instalación instalacion'].join(' ').toLowerCase();
            if (!txt.includes(q)) return false;
        }
        return true;
    });
}

function tarjetaInstalacion(i) {
    const u = UNIDADES[i.unidad] || UNIDADES['Renew Water'];
    const tel = telLimpio(i.cliente?.telefono);
    return `
        <div data-instalacion="${esc(i.id)}" style="background:var(--surface);border:1px solid var(--border);border-left:4px solid ${MORADO};border-radius:18px;padding:13px 14px;margin-bottom:10px;cursor:pointer;">
            <div style="display:flex;align-items:flex-start;gap:12px;">
                <div style="width:42px;height:42px;border-radius:13px;background:${MORADO}1f;color:${MORADO};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                    <i class="fa-solid fa-toolbox"></i>
                </div>
                <div style="flex:1;min-width:0;">
                    <p style="font-size:0.9rem;font-weight:800;color:var(--text-primary);margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(i.cliente?.nombre || 'Cliente')}</p>
                    <p style="font-size:0.72rem;color:var(--text-muted);margin:2px 0 0;font-weight:700;"><span style="color:${MORADO};">Instalación</span> · ${u.corto}${i.representante ? ' · ' + esc(i.representante) : ''}</p>
                </div>
                <div style="text-align:right;flex-shrink:0;">
                    <p style="font-size:0.78rem;font-weight:900;color:var(--text-primary);margin:0;">${esc(i.horario || '')}</p>
                    <p style="font-size:0.62rem;font-weight:800;color:var(--text-muted);margin:2px 0 0;">${fechaCorta(i.fecha + 'T12:00:00')}</p>
                </div>
            </div>
            ${i.cliente?.direccion ? `<p style="font-size:0.74rem;color:var(--text-muted);margin:10px 0 0;line-height:1.35;"><i class="fa-solid fa-location-dot" style="width:14px;color:${MORADO};"></i> ${esc(i.cliente.direccion)}</p>` : ''}
            ${i.instrucciones ? `<p style="font-size:0.72rem;color:var(--text-muted);margin:6px 0 0;line-height:1.35;"><i class="fa-solid fa-note-sticky" style="width:14px;"></i> ${esc(i.instrucciones)}</p>` : ''}
            <div style="display:flex;align-items:center;gap:8px;margin-top:10px;">
                <span style="flex:1;min-width:0;font-size:0.7rem;font-weight:800;color:${i.orden_url ? MORADO : 'var(--text-muted)'};">
                    <i class="fa-solid fa-file-pdf" style="width:14px;"></i> ${i.orden_url ? 'Ver orden de trabajo' : 'Orden de trabajo'}
                </span>
                ${tel ? `<a href="tel:${tel}" aria-label="Llamar" style="width:34px;height:34px;border-radius:10px;background:rgba(13,148,136,0.12);color:#0d9488;display:flex;align-items:center;justify-content:center;text-decoration:none;"><i class="fa-solid fa-phone"></i></a>` : ''}
                ${i.cliente?.direccion ? `<a href="${mapsUrl(i.cliente.direccion)}" target="_blank" rel="noopener" aria-label="Mapa" style="width:34px;height:34px;border-radius:10px;background:rgba(14,165,233,0.12);color:#0ea5e9;display:flex;align-items:center;justify-content:center;text-decoration:none;"><i class="fa-solid fa-map-location-dot"></i></a>` : ''}
            </div>
        </div>`;
}

function pintar(screen, transicion = false) {
    const todos = estado.datos?.servicios || [];
    const pendientes = todos.filter(s => s.estado === 'Pendiente');
    const hoy = claveDia(new Date());
    const lista = filtrados();

    const tab = (key, label, n, color) => {
        const on = estado.tab === key;
        return `<button data-tab="${key}" style="flex:1;padding:11px 6px;border-radius:14px;border:none;background:${on ? color : 'transparent'};color:${on ? '#fff' : 'var(--text-muted)'};font-size:0.8rem;font-weight:900;cursor:pointer;">${label} <span style="opacity:.75;">${n}</span></button>`;
    };
    const chip = (key, label) => {
        const on = estado.unidad === key;
        const c = UNIDADES[key]?.color || '#0d9488';
        return `<button data-unidad="${esc(key)}" style="padding:8px 12px;border-radius:99px;border:1.5px solid ${on ? c : 'var(--border)'};background:${on ? c + '1f' : 'var(--surface)'};color:${on ? c : 'var(--text-muted)'};font-size:0.72rem;font-weight:800;cursor:pointer;white-space:nowrap;">${label}</button>`;
    };
    const vistaBtn = (key, icono) => {
        const on = estado.vista === key;
        return `<button data-vista="${key}" aria-label="${key}" style="width:40px;height:36px;border:none;border-radius:10px;background:${on ? '#0d9488' : 'transparent'};color:${on ? '#fff' : 'var(--text-muted)'};cursor:pointer;"><i class="fa-solid ${icono}"></i></button>`;
    };
    screen.innerHTML = `
        ${cabecera(pendientes.length)}
        <div class="rs-body ${transicion ? '' : 'animate-fadeIn'}" style="padding:16px 16px 110px;width:100%;box-sizing:border-box;">
            ${estado.datos?.puedeCrear ? `
            <button id="srv-nuevo" style="width:100%;min-height:50px;margin-bottom:14px;border:none;border-radius:16px;background:linear-gradient(135deg,#14b8a6,#0f766e);color:#fff;font-weight:900;font-size:0.85rem;display:flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 8px 20px rgba(13,148,136,0.3);cursor:pointer;">
                <i class="fa-solid fa-plus"></i> Nuevo servicio
            </button>` : ''}

            <div style="display:flex;gap:4px;padding:4px;background:var(--surface);border:1px solid var(--border);border-radius:18px;margin-bottom:12px;">
                ${tab('Pendiente', 'Pendientes', pendientes.length, '#0d9488')}
                ${tab('Realizado', 'Realizados', todos.length - pendientes.length, VERDE)}
            </div>

            <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;">
                <div style="display:flex;gap:6px;flex:1;overflow-x:auto;scrollbar-width:none;">
                    ${chip('Renew Water', 'Water')}${chip('Renew Solar', 'Solar')}
                </div>
                <div style="display:flex;gap:2px;padding:2px;background:var(--surface);border:1px solid var(--border);border-radius:12px;flex-shrink:0;">
                    ${vistaBtn('lista', 'fa-list')}${vistaBtn('calendario', 'fa-calendar-days')}
                </div>
            </div>

            <div style="position:relative;margin-bottom:14px;">
                <i class="fa-solid fa-magnifying-glass" style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:0.85rem;"></i>
                <input id="srv-buscar" type="search" placeholder="Buscar cliente, dirección o técnico..." autocomplete="off" value="${esc(estado.q)}"
                    style="width:100%;padding:12px 14px 12px 40px;border-radius:14px;border:1.5px solid var(--border);background:var(--surface);color:var(--text-primary);font-size:0.85rem;font-weight:600;box-sizing:border-box;outline:none;">
            </div>

            <div id="srv-contenido">
                ${estado.vista === 'calendario' ? calendario(lista) : listaAgrupada(lista)}
            </div>
        </div>`;

    enlazarAtras();
    document.getElementById('srv-nuevo')?.addEventListener('click', () => abrirFormulario(refrescador(screen)));
    screen.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { if (estado.tab === b.dataset.tab) return; estado.tab = b.dataset.tab; estado.dia = null; pintar(screen, true); }));
    screen.querySelectorAll('[data-unidad]').forEach(b => b.addEventListener('click', () => { // Tocar el filtro activo lo quita (se ven todas las unidades)
        estado.unidad = estado.unidad === b.dataset.unidad ? 'todas' : b.dataset.unidad; pintar(screen, true); }));
    screen.querySelectorAll('[data-vista]').forEach(b => b.addEventListener('click', () => { if (estado.vista === b.dataset.vista) return; estado.vista = b.dataset.vista; pintar(screen, true); }));
    const buscar = document.getElementById('srv-buscar');
    buscar?.addEventListener('input', () => {
        estado.q = buscar.value;
        document.getElementById('srv-contenido').innerHTML = estado.vista === 'calendario' ? calendario(filtrados()) : listaAgrupada(filtrados());
        enlazarContenido(screen);
    });
    enlazarContenido(screen);

    // Al cambiar de pestaña, unidad o vista: skeleton solo sobre el contenido, sin recargar la pantalla
    const cont = document.getElementById('srv-contenido');
    if (transicion === true && cont && window.RenewSkeleton) {
        const clave = `servicios:${estado.tab}:${estado.vista}`;
        window.RenewSkeleton.show(cont, estado.vista === 'calendario' ? 'calendar' : 'list', {
            clave,
            revisar: () => `servicios:${estado.tab}:${estado.vista}` === clave && !!document.querySelector('#screen-servicios.active'),
        });
    }
}

function enlazarContenido(screen) {
    screen.querySelectorAll('[data-instalacion]').forEach(el => el.addEventListener('click', (e) => {
        if (e.target.closest('a')) return;
        const i = (estado.datos?.instalaciones || []).find(x => x.id === el.dataset.instalacion);
        if (i && i.orden_url) window.open(i.orden_url, '_blank', 'noopener');
        else toast('Esta orden de trabajo no tiene PDF guardado', 'info');
    }));
    screen.querySelectorAll('[data-servicio]').forEach(el => el.addEventListener('click', (e) => {
        if (e.target.closest('a')) return; // llamadas / mapa
        const s = (estado.datos?.servicios || []).find(x => x.id === el.dataset.servicio);
        if (s) abrirDetalle(s, refrescador(screen));
    }));
    screen.querySelectorAll('[data-mes]').forEach(b => b.addEventListener('click', () => {
        estado.mes = new Date(estado.mes.getFullYear(), estado.mes.getMonth() + Number(b.dataset.mes), 1);
        estado.dia = null;
        pintar(screen, 'quieto');
    }));
    screen.querySelectorAll('[data-dia]').forEach(b => b.addEventListener('click', () => {
        estado.dia = estado.dia === b.dataset.dia ? null : b.dataset.dia;
        pintar(screen, 'quieto');
    }));
}

/* ------------------------------------------------------------
   Lista agrupada por día
   ------------------------------------------------------------ */
function vacio(texto) {
    return `<div style="text-align:center;padding:50px 20px;color:var(--text-muted);opacity:0.6;">
        <i class="fa-solid fa-screwdriver-wrench" style="font-size:2.6rem;margin-bottom:14px;"></i>
        <p style="font-weight:900;text-transform:uppercase;font-size:0.75rem;letter-spacing:1px;">${texto}</p>
    </div>`;
}

function listaAgrupada(lista) {
    if (!lista.length) return vacio(estado.q ? 'Sin resultados' : estado.tab === 'Pendiente' ? 'No hay servicios pendientes' : 'Aún no hay servicios realizados');
    const hoy = claveDia(new Date());
    const manana = claveDia(new Date(Date.now() + 86400000));
    let orden;
    if (estado.tab === 'Pendiente') {
        orden = lista.slice().sort((a, b) => new Date(a.fecha_programada) - new Date(b.fecha_programada));
    } else {
        orden = lista.slice().sort((a, b) => new Date(b.fecha_realizado || b.fecha_programada) - new Date(a.fecha_realizado || a.fecha_programada));
    }
    const grupos = [];
    for (const s of orden) {
        const fRef = estado.tab === 'Pendiente' ? s.fecha_programada : (s.fecha_realizado || s.fecha_programada);
        const k = claveDia(new Date(fRef));
        let titulo;
        if (estado.tab === 'Pendiente' && k < hoy) titulo = 'Atrasados';
        else if (k === hoy) titulo = 'Hoy';
        else if (k === manana && estado.tab === 'Pendiente') titulo = 'Mañana';
        else titulo = fechaLarga(fRef);
        let g = grupos[grupos.length - 1];
        if (!g || g.titulo !== titulo) grupos.push(g = { titulo, items: [] });
        g.items.push(s);
    }
    return grupos.map(g => `
        <p style="font-size:0.66rem;font-weight:900;text-transform:uppercase;letter-spacing:1.2px;margin:16px 4px 8px;color:${g.titulo === 'Atrasados' ? '#ef4444' : 'var(--text-muted)'};">
            ${esc(g.titulo)} <span style="opacity:.6;">· ${g.items.length}</span>
        </p>
        ${g.items.map(tarjeta).join('')}`).join('');
}

function tarjeta(s) {
    const u = UNIDADES[s.unidad] || UNIDADES['Renew Water'];
    const hecho = s.estado === 'Realizado';
    const atrasado = !hecho && claveDia(new Date(s.fecha_programada)) < claveDia(new Date());
    const tel = telLimpio(s.cliente?.telefono);
    const tecnicos = (s.tecnicos || []).map(t => t.nombre.split(' ')[0]).join(', ');
    return `
        <div data-servicio="${esc(s.id)}" style="background:var(--surface);border:1px solid ${atrasado ? 'rgba(239,68,68,0.45)' : 'var(--border)'};border-left:4px solid ${hecho ? VERDE : u.color};border-radius:18px;padding:13px 14px;margin-bottom:10px;cursor:pointer;">
            <div style="display:flex;align-items:flex-start;gap:12px;">
                <div style="width:42px;height:42px;border-radius:13px;background:${u.color}1f;color:${u.color};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                    <i class="fa-solid ${u.icono}"></i>
                </div>
                <div style="flex:1;min-width:0;">
                    <p style="font-size:0.9rem;font-weight:800;color:var(--text-primary);margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(s.cliente?.nombre || 'Cliente')}</p>
                    <p style="font-size:0.72rem;color:var(--text-muted);margin:2px 0 0;font-weight:700;">${esc(s.tipo)} · ${u.corto}</p>
                </div>
                <div style="text-align:right;flex-shrink:0;">
                    <p style="font-size:0.8rem;font-weight:900;color:${atrasado ? '#ef4444' : hecho ? VERDE : 'var(--text-primary)'};margin:0;">${hora(s.fecha_programada)}</p>
                    <p style="font-size:0.62rem;font-weight:800;color:var(--text-muted);margin:2px 0 0;">${hecho ? '✓ ' + fechaCorta(s.fecha_realizado || s.fecha_programada) : atrasado ? fechaCorta(s.fecha_programada) : ''}</p>
                </div>
            </div>
            ${s.cliente?.direccion ? `<p style="font-size:0.74rem;color:var(--text-muted);margin:10px 0 0;line-height:1.35;"><i class="fa-solid fa-location-dot" style="width:14px;color:${u.color};"></i> ${esc(s.cliente.direccion)}</p>` : ''}
            <div style="display:flex;align-items:center;gap:8px;margin-top:10px;">
                <span style="flex:1;min-width:0;font-size:0.7rem;font-weight:700;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                    <i class="fa-solid fa-user-gear" style="width:14px;"></i> ${tecnicos ? esc(tecnicos) : '<span style="color:#f59e0b;">Sin técnico</span>'}
                </span>
                ${tel ? `<a href="tel:${tel}" aria-label="Llamar" style="width:34px;height:34px;border-radius:10px;background:rgba(13,148,136,0.12);color:#0d9488;display:flex;align-items:center;justify-content:center;text-decoration:none;"><i class="fa-solid fa-phone"></i></a>` : ''}
                ${s.cliente?.direccion ? `<a href="${mapsUrl(s.cliente.direccion)}" target="_blank" rel="noopener" aria-label="Mapa" style="width:34px;height:34px;border-radius:10px;background:rgba(14,165,233,0.12);color:#0ea5e9;display:flex;align-items:center;justify-content:center;text-decoration:none;"><i class="fa-solid fa-map-location-dot"></i></a>` : ''}
            </div>
            ${hecho ? '' : resumenRespuestas(s.tecnicos, s.por_responder)}
        </div>`;
}

/* ------------------------------------------------------------
   Calendario mensual
   ------------------------------------------------------------ */
function calendario(lista) {
    const mes = estado.mes;
    const porDia = new Map();
    for (const s of lista) {
        const k = claveDia(new Date(estado.tab === 'Realizado' ? (s.fecha_realizado || s.fecha_programada) : s.fecha_programada));
        if (!porDia.has(k)) porDia.set(k, []);
        porDia.get(k).push(s);
    }
    // Instalaciones (orden de trabajo) por día
    const instPorDia = new Map();
    for (const i of instalacionesFiltradas()) {
        if (!instPorDia.has(i.fecha)) instPorDia.set(i.fecha, []);
        instPorDia.get(i.fecha).push(i);
    }
    const primero = new Date(mes.getFullYear(), mes.getMonth(), 1);
    const offset = (primero.getDay() + 6) % 7; // lunes primero
    const diasMes = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
    const hoy = claveDia(new Date());
    const celdas = [];
    for (let i = 0; i < offset; i++) celdas.push('<div></div>');
    for (let d = 1; d <= diasMes; d++) {
        const k = claveDia(new Date(mes.getFullYear(), mes.getMonth(), d));
        const servDia = porDia.get(k) || [];
        const instDia = instPorDia.get(k) || [];
        const items = [...instDia, ...servDia];
        const sel = estado.dia === k;
        const esHoy = k === hoy;
        const puntos = items.slice(0, 3).map(s => `<span style="width:6px;height:6px;border-radius:50%;background:${s.fecha && !s.estado ? MORADO : s.estado === 'Realizado' ? VERDE : (UNIDADES[s.unidad]?.color || '#0d9488')};"></span>`).join('');
        celdas.push(`
            <button data-dia="${k}" style="aspect-ratio:1;max-height:64px;width:100%;border:${sel ? '2px solid #0d9488' : '1px solid transparent'};border-radius:12px;background:${sel ? 'rgba(13,148,136,0.15)' : esHoy ? 'rgba(13,148,136,0.07)' : 'transparent'};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;cursor:pointer;padding:0;">
                <span style="font-size:0.8rem;font-weight:${esHoy || items.length ? 900 : 600};color:${esHoy ? '#0d9488' : 'var(--text-primary)'};">${d}</span>
                <span style="display:flex;gap:2px;height:6px;">${puntos}${items.length > 3 ? `<span style="font-size:0.5rem;font-weight:900;color:var(--text-muted);line-height:6px;">+</span>` : ''}</span>
            </button>`);
    }
    const titulo = mayus(mes.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }).replace(' de ', ' '));
    const delMes = lista.filter(s => {
        const f = new Date(estado.tab === 'Realizado' ? (s.fecha_realizado || s.fecha_programada) : s.fecha_programada);
        return f.getFullYear() === mes.getFullYear() && f.getMonth() === mes.getMonth();
    });
    const delDia = estado.dia ? (porDia.get(estado.dia) || []) : null;
    const instDelDia = estado.dia ? (instPorDia.get(estado.dia) || []) : [];
    const claveMes = `${mes.getFullYear()}-${pad(mes.getMonth() + 1)}`;
    const instDelMes = [...instPorDia.values()].flat().filter(i => i.fecha.startsWith(claveMes)).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const tituloSec = (t, n, color = 'var(--text-muted)') => `<p style="font-size:0.66rem;font-weight:900;text-transform:uppercase;letter-spacing:1.2px;margin:16px 4px 8px;color:${color};">${esc(t)} <span style="opacity:.6;">· ${n}</span></p>`;
    const abajo = delDia
        ? ((delDia.length || instDelDia.length)
            ? `<p style="font-size:0.66rem;font-weight:900;text-transform:uppercase;letter-spacing:1.2px;margin:16px 4px 8px;color:var(--text-muted);">${esc(fechaLarga(estado.dia + 'T12:00:00'))}</p>${instDelDia.map(tarjetaInstalacion).join('')}${delDia.sort((a, b) => new Date(a.fecha_programada) - new Date(b.fecha_programada)).map(tarjeta).join('')}`
            : vacio('Sin servicios ni instalaciones este día'))
        : (instDelMes.length ? tituloSec('Instalaciones del mes', instDelMes.length, MORADO) + instDelMes.map(tarjetaInstalacion).join('') : '') +
          (delMes.length || !instDelMes.length ? listaAgrupada(delMes) : '');

    return `
        <div style="background:var(--surface);border:1px solid var(--border);border-radius:20px;padding:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
                <button data-mes="-1" aria-label="Mes anterior" style="width:36px;height:36px;border:none;border-radius:10px;background:rgba(148,163,184,0.12);color:var(--text-primary);cursor:pointer;"><i class="fa-solid fa-chevron-left"></i></button>
                <span style="font-size:0.9rem;font-weight:900;color:var(--text-primary);">${esc(titulo)}</span>
                <button data-mes="1" aria-label="Mes siguiente" style="width:36px;height:36px;border:none;border-radius:10px;background:rgba(148,163,184,0.12);color:var(--text-primary);cursor:pointer;"><i class="fa-solid fa-chevron-right"></i></button>
            </div>
            <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center;margin-bottom:4px;">
                ${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(d => `<span style="font-size:0.6rem;font-weight:900;color:var(--text-muted);">${d}</span>`).join('')}
            </div>
            <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;">${celdas.join('')}</div>
            <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:14px;margin-top:8px;font-size:0.62rem;font-weight:800;color:var(--text-muted);">
                <span style="display:flex;align-items:center;gap:5px;"><span style="width:7px;height:7px;border-radius:50%;background:${MORADO};"></span>Instalación</span>
                <span style="display:flex;align-items:center;gap:5px;"><span style="width:7px;height:7px;border-radius:50%;background:${UNIDADES['Renew Water'].color};"></span>Servicio Water</span>
                <span style="display:flex;align-items:center;gap:5px;"><span style="width:7px;height:7px;border-radius:50%;background:${UNIDADES['Renew Solar'].color};"></span>Servicio Solar</span>
                <span style="display:flex;align-items:center;gap:5px;"><span style="width:7px;height:7px;border-radius:50%;background:${VERDE};"></span>Realizado</span>
            </div>
        </div>
        ${abajo}`;
}

/* ------------------------------------------------------------
   Hoja / ventana: hoja inferior en el teléfono, ventana centrada en escritorio
   ------------------------------------------------------------ */
function estilosHoja() {
    if (document.getElementById('srv-estilos')) return;
    const st = document.createElement('style');
    st.id = 'srv-estilos';
    st.textContent = `
        .srv-overlay { position:fixed; inset:0; z-index:10000; background:rgba(15,23,42,0.55); display:flex; align-items:flex-end; justify-content:center; animation: srvFade .18s ease; }
        .srv-panel { width:100%; max-width:560px; max-height:92vh; display:flex; flex-direction:column; overflow:hidden; background:var(--surface); border-radius:26px 26px 0 0; box-shadow:0 -10px 40px rgba(0,0,0,0.25); animation: srvSube .26s cubic-bezier(.2,.8,.2,1); }
        .srv-cabeza { padding:10px 18px 12px; flex-shrink:0; border-bottom:1px solid var(--border); }
        .srv-asa { width:42px; height:5px; border-radius:99px; background:var(--border); margin:0 auto 12px; }
        .srv-scroll { flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; padding:16px 18px 18px; scrollbar-width:thin; scrollbar-color: rgba(148,163,184,0.45) transparent; }
        .srv-scroll::-webkit-scrollbar { width:6px; }
        .srv-scroll::-webkit-scrollbar-track { background:transparent; margin:8px 0; }
        .srv-scroll::-webkit-scrollbar-thumb { background:rgba(148,163,184,0.45); border-radius:99px; }
        .srv-pie { flex-shrink:0; padding:12px 18px calc(14px + env(safe-area-inset-bottom,0px)); border-top:1px solid var(--border); background:var(--surface); }
        .srv-lista-cli { max-height:236px; overflow-y:auto; scrollbar-width:thin; border:1.5px solid var(--border); border-radius:16px; margin-top:8px; }
        .srv-lista-cli::-webkit-scrollbar { width:5px; }
        .srv-lista-cli::-webkit-scrollbar-thumb { background:rgba(148,163,184,0.45); border-radius:99px; }
        .srv-opc { transition: all .15s ease; }
        .srv-opc:active { transform: scale(.97); }
        .srv-cli-fila:hover { background: rgba(13,148,136,0.06) !important; }
        @keyframes srvFade { from { opacity:0 } to { opacity:1 } }
        @keyframes srvSube { from { transform:translateY(40px); opacity:.6 } to { transform:none; opacity:1 } }
        @media (min-width: 768px) {
            .srv-overlay { align-items:center; padding:24px; }
            .srv-panel { max-width:640px; max-height:88vh; border-radius:24px; box-shadow:0 25px 60px rgba(0,0,0,0.3); }
            .srv-asa { display:none; }
            .srv-cabeza { padding:18px 22px 14px; }
            .srv-scroll { padding:18px 22px 20px; }
            .srv-pie { padding:14px 22px 18px; }
        }
    `;
    document.head.appendChild(st);
}

function hoja(id, titulo, cuerpo, pie = '', subtitulo = '') {
    estilosHoja();
    document.getElementById(id)?.remove();
    const el = document.createElement('div');
    el.id = id;
    el.className = 'srv-tema srv-overlay';
    el.innerHTML = `
        <div class="srv-panel" role="dialog" aria-label="${esc(titulo)}">
            <div class="srv-cabeza">
                <div class="srv-asa"></div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                    <div style="min-width:0;">
                        <h3 style="margin:0;font-size:1.1rem;font-weight:900;color:var(--text-primary);">${titulo}</h3>
                        ${subtitulo ? `<p style="margin:2px 0 0;font-size:0.75rem;font-weight:700;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${subtitulo}</p>` : ''}
                    </div>
                    <button data-cerrar aria-label="Cerrar" style="width:36px;height:36px;border:none;border-radius:12px;background:rgba(148,163,184,0.15);color:var(--text-muted);font-size:1.2rem;cursor:pointer;flex-shrink:0;">&times;</button>
                </div>
            </div>
            <div class="srv-scroll">${cuerpo}</div>
            ${pie ? `<div class="srv-pie">${pie}</div>` : ''}
        </div>`;
    document.body.appendChild(el);
    const cerrar = () => { el.remove(); document.removeEventListener('keydown', tecla); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', tecla);
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-cerrar]')) cerrar(); });
    return { el, cerrar };
}

const CAMPO = 'width:100%;padding:13px 14px;border-radius:14px;border:1.5px solid var(--border);background:var(--bg, var(--surface));color:var(--text-primary);font-size:0.9rem;font-weight:600;font-family:inherit;box-sizing:border-box;outline:none;';
const etiqueta = (t) => `<label style="display:block;font-size:0.62rem;font-weight:900;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin:0 0 6px;">${t}</label>`;
const botonPrincipal = (id, html, fondo = 'linear-gradient(135deg,#14b8a6,#0f766e)') =>
    `<button id="${id}" style="width:100%;min-height:52px;border:none;border-radius:16px;background:${fondo};color:#fff;font-size:0.9rem;font-weight:900;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;">${html}</button>`;

// Avatar con iniciales y color estable según el nombre
const COLORES_AVATAR = ['#0d9488', '#0ea5e9', '#6366f1', '#a855f7', '#ec4899', '#f97316', '#10b981', '#0891b2'];
function avatar(nombre, tam = 38) {
    const limpio = String(nombre || '').trim();
    const partes = limpio.split(/\s+/).filter(Boolean);
    const ini = ((partes[0]?.[0] || '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
    let h = 0;
    for (const ch of limpio) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const c = COLORES_AVATAR[h % COLORES_AVATAR.length];
    return `<div style="width:${tam}px;height:${tam}px;border-radius:50%;background:${c}1f;color:${c};display:flex;align-items:center;justify-content:center;font-weight:900;font-size:${Math.round(tam * 0.36)}px;flex-shrink:0;">${ini ? esc(ini) : '<i class="fa-solid fa-user"></i>'}</div>`;
}

// Título de cada paso del formulario
const paso = (n, icono, titulo, extra = '') => `
    <div style="display:flex;align-items:center;gap:10px;margin:0 0 10px;">
        <span style="width:26px;height:26px;border-radius:9px;background:rgba(13,148,136,0.12);color:#0d9488;display:flex;align-items:center;justify-content:center;font-size:0.72rem;flex-shrink:0;"><i class="fa-solid ${icono}"></i></span>
        <span style="font-size:0.78rem;font-weight:900;color:var(--text-primary);">${n}. ${titulo}</span>
        ${extra}
    </div>`;

// Botón-opción (chip) que se marca al elegirlo
const opcion = (attrs, html, extraEstilo = '') =>
    `<button type="button" class="srv-opc" ${attrs} style="padding:9px 13px;border-radius:12px;border:1.5px solid var(--border);background:var(--surface);color:var(--text-muted);font-size:0.78rem;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:6px;font-family:inherit;${extraEstilo}">${html}</button>`;
function marcar(btn, on, color = '#0d9488') {
    btn.style.borderColor = on ? color : 'var(--border)';
    btn.style.background = on ? color + '1a' : 'var(--surface)';
    btn.style.color = on ? color : 'var(--text-muted)';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
}

/* ------------------------------------------------------------
   Detalle
   ------------------------------------------------------------ */
export function abrirDetalle(s, alCambiar) {
    estilosRespuesta();
    const u = UNIDADES[s.unidad] || UNIDADES['Renew Water'];
    const hecho = s.estado === 'Realizado';
    const falta = faltantes(s), completar = s.puede_realizar && falta.length > 0;
    const tel = telLimpio(s.cliente?.telefono);
    const fila = (icono, texto) => texto ? `<div style="display:flex;gap:10px;font-size:0.82rem;color:var(--text-primary);margin-bottom:8px;line-height:1.35;"><i class="fa-solid ${icono}" style="width:16px;color:var(--text-muted);margin-top:2px;"></i><span style="flex:1;min-width:0;">${texto}</span></div>` : '';
    const bloque = (titulo, html) => `<div style="background:rgba(148,163,184,0.08);border-radius:16px;padding:14px;margin-bottom:12px;"><p style="font-size:0.6rem;font-weight:900;text-transform:uppercase;letter-spacing:1px;color:var(--text-muted);margin:0 0 10px;">${titulo}</p>${html}</div>`;
    const accion = (attr, fondo, color, icono, texto) => `<button ${attr} style="flex:1;min-height:46px;border:none;border-radius:14px;background:${fondo};color:${color};font-size:0.78rem;font-weight:900;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;"><i class="fa-solid ${icono}"></i>${texto}</button>`;

    const cuerpo = `
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
            <div style="width:48px;height:48px;border-radius:15px;background:${u.color}1f;color:${u.color};display:flex;align-items:center;justify-content:center;font-size:1.2rem;flex-shrink:0;"><i class="fa-solid ${u.icono}"></i></div>
            <div style="flex:1;min-width:0;">
                <p style="font-size:1rem;font-weight:900;color:var(--text-primary);margin:0;">${esc(s.cliente?.nombre || 'Cliente')}</p>
                <p style="font-size:0.75rem;font-weight:700;color:var(--text-muted);margin:2px 0 0;">${esc(s.tipo)} · ${esc(s.unidad)}</p>
            </div>
            <span style="font-size:0.6rem;font-weight:900;text-transform:uppercase;letter-spacing:.5px;padding:4px 9px;border-radius:99px;color:${hecho ? VERDE : '#f59e0b'};background:${hecho ? 'rgba(16,185,129,0.12)' : 'rgba(245,158,11,0.12)'};">${s.estado}</span>
        </div>

        ${s.por_responder ? `<div style="margin-bottom:12px;">${preguntaRespuesta('¿Aceptas este servicio?', `${s.por_responder.por || 'Administración'} te lo asignó`)}</div>` : ''}

        ${falta.length ? `<div style="border-radius:16px;padding:12px 14px;margin-bottom:12px;background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.3);font-size:0.8rem;line-height:1.4;color:var(--text-primary);"><b style="color:#f59e0b;">Falta por llenar:</b> ${falta.map(([, t]) => t.toLowerCase()).join(', ')}</div>` : ''}

        ${bloque('Servicio', `
            ${fila('fa-calendar', `${esc(fechaLarga(s.fecha_programada))}, ${hora(s.fecha_programada)}`)}
            ${fila('fa-user-gear', (s.tecnicos || []).length ? s.tecnicos.map(t => `<span style="display:block;">${esc(t.nombre)}</span>${estadoRespuesta(t.respuesta)}`).join('') : '<span style="color:#f59e0b;">Sin técnico asignado</span>')}
            ${s.monto_cobrar != null || s.puede_monto ? `<div style="display:flex;gap:10px;align-items:center;font-size:0.82rem;color:var(--text-primary);margin-bottom:8px;"><i class="fa-solid fa-dollar-sign" style="width:16px;color:var(--text-muted);"></i>
                <span style="flex:1;min-width:0;">Monto a cobrar: <b id="srv-d-monto-txt">${s.monto_cobrar != null ? '$' + Number(s.monto_cobrar).toFixed(2) : '<span style="color:var(--text-muted);font-weight:700;">sin monto</span>'}</b></span>
                ${s.puede_monto ? `<button id="srv-d-monto" style="border:none;background:rgba(13,148,136,0.12);color:#0d9488;font-weight:900;font-size:0.72rem;padding:6px 10px;border-radius:9px;cursor:pointer;"><i class="fa-solid fa-pen"></i> Cambiar</button>` : ''}</div>` : ''}
            ${s.descripcion ? fila('fa-align-left', '<span style="font-size:0.62rem;font-weight:900;text-transform:uppercase;letter-spacing:.8px;color:var(--text-muted);display:block;margin-bottom:2px;">Notas del técnico</span>' + esc(s.descripcion).replace(/\n/g, '<br>')) : ''}
            ${fila('fa-user-pen', s.creado_por_nombre ? 'Creado por ' + esc(s.creado_por_nombre) : '')}
        `)}

        ${bloque('Cliente', `
            ${fila('fa-location-dot', s.cliente?.direccion ? `<a href="${mapsUrl(s.cliente.direccion)}" target="_blank" rel="noopener" style="color:#0ea5e9;text-decoration:none;">${esc(s.cliente.direccion)}</a>` : '')}
            ${fila('fa-phone', tel ? `<a href="tel:${tel}" style="color:#0d9488;text-decoration:none;">${esc(s.cliente.telefono)}</a> · <a href="https://wa.me/${tel.length === 10 ? '1' + tel : tel}" target="_blank" rel="noopener" style="color:#22c55e;text-decoration:none;">WhatsApp</a>` : '')}
            ${fila('fa-envelope', esc(s.cliente?.email || ''))}
            ${fila('fa-handshake', s.cliente?.vendedor ? 'Vendedor: ' + esc(s.cliente.vendedor) : '')}
        `)}

        ${hecho ? bloque('Trabajo realizado', `
            ${fila('fa-check', esc(s.trabajo_realizado || '').replace(/\n/g, '<br>'))}
            ${s.notas_realizado ? fila('fa-note-sticky', esc(s.notas_realizado).replace(/\n/g, '<br>')) : ''}
            ${fila('fa-clock', s.fecha_realizado ? `${esc(fechaCorta(s.fecha_realizado))} ${hora(s.fecha_realizado)}${s.realizado_por_nombre ? ' · ' + esc(s.realizado_por_nombre) : ''}` : '')}
            ${(s.fotos || []).length ? `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px;">${s.fotos.map(f => `<a href="${esc(f)}" target="_blank" rel="noopener"><img src="${esc(f)}" alt="" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;"></a>`).join('')}</div>` : ''}
            ${s.firma_url ? `<p style="font-size:0.6rem;font-weight:900;text-transform:uppercase;color:var(--text-muted);margin:12px 0 6px;">Firma del cliente</p><img src="${esc(s.firma_url)}" alt="Firma" style="width:100%;max-height:120px;object-fit:contain;background:#fff;border-radius:10px;">` : ''}
        `) : ''}`;

    const pie = `
        <div style="display:flex;flex-direction:column;gap:8px;">
            ${!hecho && s.puede_realizar ? botonPrincipal('srv-d-realizar', '<i class="fa-solid fa-circle-check"></i> Marcar como realizado', `linear-gradient(135deg,${VERDE},#059669)`) : ''}
            ${completar ? botonPrincipal('srv-d-completar', '<i class="fa-solid fa-list-check"></i> Completar datos') : ''}
            ${s.puede_gestionar ? `<div style="display:flex;gap:8px;">
                ${!hecho ? accion('id="srv-d-editar"', 'rgba(13,148,136,0.12)', '#0d9488', 'fa-pen', 'Editar') : accion('id="srv-d-reabrir"', 'rgba(245,158,11,0.12)', '#f59e0b', 'fa-rotate-left', 'Volver a pendiente')}
                ${accion('id="srv-d-eliminar"', 'rgba(239,68,68,0.1)', '#ef4444', 'fa-trash', 'Eliminar')}
            </div>` : ''}
        </div>`;

    const { el, cerrar } = hoja('srv-detalle', 'Detalle del servicio', cuerpo, (s.puede_realizar && !hecho) || completar || s.puede_gestionar ? pie : '');
    activarRespuesta(el, `/api/servicios/${encodeURIComponent(s.id)}/responder`, () => { cerrar(); return alCambiar(); });
    el.querySelector('#srv-d-realizar')?.addEventListener('click', () => { cerrar(); abrirRealizar(s, alCambiar); });
    el.querySelector('#srv-d-completar')?.addEventListener('click', () => { cerrar(); abrirCompletar(s, alCambiar); });
    el.querySelector('#srv-d-monto')?.addEventListener('click', async () => {
        const v = prompt('Monto a cobrar (USD). Déjalo vacío para quitarlo:', s.monto_cobrar != null ? String(s.monto_cobrar) : '');
        if (v === null) return;
        const limpio = v.replace(/[$,\s]/g, '');
        if (limpio && !(Number(limpio) >= 0)) return toast('El monto no es válido', 'error');
        try {
            const r = await api(`/api/servicios/${encodeURIComponent(s.id)}/monto`, { method: 'PUT', body: JSON.stringify({ monto_cobrar: limpio === '' ? null : Number(limpio) }) });
            s.monto_cobrar = r.servicio?.monto_cobrar ?? null;
            el.querySelector('#srv-d-monto-txt').innerHTML = s.monto_cobrar != null ? '$' + Number(s.monto_cobrar).toFixed(2) : 'sin monto';
            toast('Monto actualizado', 'success');
            alCambiar();
        } catch (e) { toast(e.message, 'error'); }
    });
    el.querySelector('#srv-d-editar')?.addEventListener('click', () => { cerrar(); abrirFormulario(alCambiar, s); });
    el.querySelector('#srv-d-reabrir')?.addEventListener('click', async () => {
        if (!confirm('¿Volver a poner este servicio como pendiente?')) return;
        try {
            await api(`/api/servicios/${encodeURIComponent(s.id)}/reabrir`, { method: 'POST' });
            toast('El servicio volvió a Pendiente', 'success');
            cerrar(); estado.tab = 'Pendiente';
            await alCambiar();
        } catch (e) { toast(e.message, 'error'); }
    });
    el.querySelector('#srv-d-eliminar')?.addEventListener('click', async () => {
        if (!confirm('¿Eliminar este servicio? Se quitará del calendario y se avisará a los técnicos.')) return;
        try {
            await api(`/api/servicios/${encodeURIComponent(s.id)}`, { method: 'DELETE' });
            toast('Servicio eliminado', 'success');
            cerrar();
            await alCambiar();
        } catch (e) { toast(e.message, 'error'); }
    });
}

/* ------------------------------------------------------------
   Nuevo / Editar
   ------------------------------------------------------------ */
const TIPOS_POR_UNIDAD = {
    'Renew Water': [['Mantenimiento preventivo', 'fa-shield-halved'], ['Cambio de filtros', 'fa-filter'], ['Revisión / inspección', 'fa-magnifying-glass'], ['Mantenimiento correctivo', 'fa-screwdriver-wrench'], ['Garantía', 'fa-certificate']],
    'Renew Solar': [['Mantenimiento preventivo', 'fa-shield-halved'], ['Limpieza de paneles', 'fa-spray-can-sparkles'], ['Revisión / inspección', 'fa-magnifying-glass'], ['Mantenimiento correctivo', 'fa-screwdriver-wrench'], ['Garantía', 'fa-certificate']],
};

export async function abrirFormulario(alCambiar, servicio = null) {
    let opc;
    try {
        opc = await cargarOpciones();
    } catch (e) {
        toast('No se pudieron cargar los clientes: ' + e.message, 'error');
        return;
    }
    const editando = !!servicio;
    // Vendedores: solo cliente (suyo o uno nuevo a mano), tipo y fecha. El resto lo maneja administración.
    const admin = !!opc.esAdmin;
    const f = servicio ? new Date(servicio.fecha_programada) : new Date(Date.now() + 86400000);
    const sel = {
        cliente: servicio?.cliente_id || '',
        unidad: servicio?.unidad || '',
        tipo: servicio?.tipo || 'Mantenimiento preventivo',
        fecha: claveDia(f),
        hora: servicio ? `${pad(f.getHours())}:${pad(f.getMinutes())}` : '09:00',
        tecnicos: new Set((servicio?.tecnico_ids || []).map(String)),
        nuevo: null,          // cliente agregado a mano: { nombre, telefono, direccion }
        unidadAuto: editando, // la unidad salió del cliente elegido (al vendedor no se le pregunta)
    };
    const clienteEditando = editando ? { id: servicio.cliente_id, nombre: servicio.cliente?.nombre, telefono: servicio.cliente?.telefono, direccion: servicio.cliente?.direccion } : null;
    const buscarCliente = (id) => id === '__nuevo' ? sel.nuevo : opc.clientes.find(c => String(c.id) === String(id)) || (clienteEditando && String(clienteEditando.id) === String(id) ? clienteEditando : null);

    let n = 0;
    const cuerpo = `
        <section style="margin-bottom:22px;">
            ${paso(++n, 'fa-user', 'Cliente', `<span id="srv-f-cli-n" style="margin-left:auto;font-size:0.68rem;font-weight:800;color:var(--text-muted);"></span>`)}
            <div id="srv-f-cli-zona"></div>
        </section>

        <section id="srv-f-sec-unidad" style="margin-bottom:22px;">
            ${paso('<span data-num></span>', 'fa-layer-group', 'Unidad')}
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                ${Object.entries(UNIDADES).map(([k, u]) => `
                <button type="button" class="srv-opc" data-f-unidad="${k}" style="padding:14px;border-radius:16px;border:1.5px solid var(--border);background:var(--surface);cursor:pointer;display:flex;align-items:center;gap:12px;text-align:left;font-family:inherit;">
                    <span style="width:40px;height:40px;border-radius:12px;background:${u.color}1a;color:${u.color};display:flex;align-items:center;justify-content:center;font-size:1.05rem;flex-shrink:0;"><i class="fa-solid ${u.icono}"></i></span>
                    <span style="min-width:0;"><span style="display:block;font-weight:900;font-size:0.88rem;color:var(--text-primary);">${u.corto}</span>
                    <span style="display:block;font-size:0.68rem;font-weight:700;color:var(--text-muted);">${k === 'Renew Water' ? 'Sistemas de agua' : 'Paneles solares'}</span></span>
                </button>`).join('')}
            </div>
        </section>

        <section style="margin-bottom:22px;">
            ${paso('<span data-num></span>', 'fa-wrench', 'Tipo de servicio')}
            <div id="srv-f-tipos" style="display:flex;flex-wrap:wrap;gap:8px;"></div>
            <textarea id="srv-f-tipo-otro" rows="3" placeholder="Describe el tipo de servicio" style="${CAMPO}margin-top:8px;display:none;resize:vertical;min-height:84px;"></textarea>
        </section>

        <section style="margin-bottom:22px;">
            ${paso('<span data-num></span>', 'fa-calendar-day', 'Fecha y hora')}
            <div style="display:flex;gap:10px;">
                <div style="flex:1.3;min-width:0;"><input id="srv-f-fecha" type="date" value="${sel.fecha}" aria-label="Fecha" style="${CAMPO}"></div>
                <div style="flex:1;min-width:0;"><input id="srv-f-hora" type="time" value="${sel.hora}" aria-label="Hora" style="${CAMPO}"></div>
            </div>
            <p id="srv-f-fecha-txt" style="font-size:0.74rem;font-weight:700;color:#0d9488;margin:8px 2px 0;"></p>
        </section>

        ${admin ? `
        <section style="margin-bottom:22px;">
            ${paso('<span data-num></span>', 'fa-user-gear', 'Técnicos', `<span style="margin-left:auto;font-size:0.66rem;font-weight:700;color:var(--text-muted);"><i class="fa-brands fa-whatsapp" style="color:#22c55e;"></i> + <i class="fa-regular fa-calendar"></i> aviso</span>`)}
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
                ${(opc.tecnicos || []).map(t => opcion(`data-f-tec="${esc(t.id)}"`, `${avatar(t.nombre, 24)}<span>${esc(t.nombre)}</span><i class="fa-solid fa-check" data-check style="display:none;"></i>`, 'padding:5px 12px 5px 5px;border-radius:99px;')).join('')
                    || '<span style="font-size:0.8rem;color:var(--text-muted);">No hay técnicos registrados</span>'}
            </div>
        </section>

        <section style="margin-bottom:22px;">
            ${paso('<span data-num></span>', 'fa-dollar-sign', 'Monto a cobrar')}
            <div style="position:relative;">
                <span style="position:absolute;left:14px;top:50%;transform:translateY(-50%);font-weight:900;color:var(--text-muted);">$</span>
                <input id="srv-f-monto" type="text" inputmode="decimal" placeholder="0.00" value="${servicio?.monto_cobrar != null ? esc(servicio.monto_cobrar) : ''}" style="${CAMPO}padding-left:30px;">
            </div>
            <p style="font-size:0.7rem;font-weight:700;color:var(--text-muted);margin:6px 2px 0;">Después solo lo pueden cambiar el técnico o administración.</p>
        </section>

        <section>
            ${paso('<span data-num></span>', 'fa-align-left', 'Notas del técnico')}
            <textarea id="srv-f-desc" rows="3" placeholder="Qué hay que hacer, equipo del cliente, indicaciones de acceso..." style="${CAMPO}resize:vertical;">${esc(servicio?.descripcion || '')}</textarea>
        </section>` : ''}`;

    const pie = `
        <div id="srv-f-resumen" style="display:flex;align-items:center;gap:8px;font-size:0.74rem;font-weight:700;color:var(--text-muted);margin-bottom:10px;min-height:18px;"></div>
        ${botonPrincipal('srv-f-guardar', `<i class="fa-solid fa-check"></i> ${editando ? 'Guardar cambios' : 'Crear servicio'}`)}`;

    const { el, cerrar } = hoja('srv-form', editando ? 'Editar servicio' : 'Nuevo servicio', cuerpo, pie,
        editando ? esc(servicio.cliente?.nombre || '') : (admin ? 'Los técnicos reciben WhatsApp e invitación de calendario' : 'Administración asigna el técnico y los detalles'));
    const $ = (q) => el.querySelector(q);
    // Numera los pasos visibles (la unidad puede estar oculta)
    const numerar = () => { let k = 1; el.querySelectorAll('[data-num]').forEach(x => { const sec = x.closest('section'); if (sec && sec.style.display !== 'none') x.textContent = ++k; }); };
    const pintarSeccionUnidad = () => {
        $('#srv-f-sec-unidad').style.display = admin || !sel.unidadAuto ? '' : 'none';
        numerar();
    };

    // ── Resumen y botón ──
    const actualizarResumen = () => {
        const c = buscarCliente(sel.cliente);
        const faltan = [];
        if (!c) faltan.push('cliente');
        if (!sel.unidad) faltan.push('unidad');
        if (!sel.fecha || !sel.hora) faltan.push('fecha');
        const r = $('#srv-f-resumen');
        if (faltan.length) {
            r.innerHTML = `<i class="fa-solid fa-circle-info"></i> Falta: ${faltan.join(', ')}`;
        } else {
            const n = sel.tecnicos.size;
            r.innerHTML = `<i class="fa-solid fa-circle-check" style="color:#0d9488;"></i><span style="color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(c.nombre)} · ${esc(fechaLarga(sel.fecha + 'T12:00:00'))}, ${esc(hora(sel.fecha + 'T' + sel.hora))}</span>
                ${admin ? `<span style="margin-left:auto;flex-shrink:0;color:${n ? '#0d9488' : '#f59e0b'};">${n ? n + ' técnico' + (n > 1 ? 's' : '') : 'Sin técnico'}</span>` : ''}`;
        }
        $('#srv-f-guardar').style.opacity = faltan.length ? '0.55' : '1';
        const ft = $('#srv-f-fecha-txt');
        if (sel.fecha) {
            const dias = Math.round((new Date(sel.fecha + 'T12:00:00') - new Date(claveDia(new Date()) + 'T12:00:00')) / 86400000);
            ft.textContent = `${fechaLarga(sel.fecha + 'T12:00:00')} · ${dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : dias > 0 ? 'en ' + dias + ' días' : 'hace ' + (-dias) + ' días'}`;
            ft.style.color = dias < 0 ? '#ef4444' : '#0d9488';
        } else ft.textContent = '';
    };

    // ── 1. Cliente ──
    const zona = $('#srv-f-cli-zona');
    let consulta = '';
    let manual = false; // mostrando el mini formulario de cliente nuevo
    const pintarManual = () => {
        const d = sel.nuevo || {};
        zona.innerHTML = `
            <div style="padding:14px;border-radius:16px;border:1.5px dashed #0d9488;background:rgba(13,148,136,0.05);">
                <p style="margin:0 0 10px;font-size:0.78rem;font-weight:900;color:var(--text-primary);"><i class="fa-solid fa-user-plus" style="color:#0d9488;"></i> Cliente nuevo</p>
                <input id="srv-m-nombre" placeholder="Nombre completo" value="${esc(d.nombre || '')}" autocomplete="off" style="${CAMPO}margin-bottom:8px;">
                <input id="srv-m-tel" type="tel" placeholder="Teléfono (opcional)" value="${esc(d.telefono || '')}" autocomplete="off" style="${CAMPO}margin-bottom:8px;">
                <input id="srv-m-dir" placeholder="Dirección" value="${esc(d.direccion || '')}" autocomplete="off" style="${CAMPO}">
                <div style="display:flex;gap:8px;margin-top:10px;">
                    <button type="button" id="srv-m-volver" style="flex:1;padding:11px;border-radius:12px;border:1.5px solid var(--border);background:transparent;color:var(--text-muted);font-weight:800;font-size:0.78rem;cursor:pointer;font-family:inherit;">Buscar en el sistema</button>
                    <button type="button" id="srv-m-usar" style="flex:1;padding:11px;border-radius:12px;border:none;background:#0d9488;color:#fff;font-weight:900;font-size:0.78rem;cursor:pointer;font-family:inherit;"><i class="fa-solid fa-check"></i> Usar este cliente</button>
                </div>
            </div>`;
        const dir = $('#srv-m-dir');
        try {
            if (window.google?.maps?.places?.Autocomplete) {
                const ac = new window.google.maps.places.Autocomplete(dir, { types: ['address'] });
                ac.addListener('place_changed', () => { const pl = ac.getPlace(); if (pl?.formatted_address) dir.value = pl.formatted_address; });
            }
        } catch (e) { /* sin autocompletado: se escribe a mano */ }
        $('#srv-m-nombre').focus();
        $('#srv-m-volver').addEventListener('click', () => { manual = false; pintarClientes(); });
        $('#srv-m-usar').addEventListener('click', () => {
            const nuevo = { nombre: $('#srv-m-nombre').value.trim(), telefono: $('#srv-m-tel').value.trim(), direccion: dir.value.trim() };
            if (!nuevo.nombre) return toast('Escribe el nombre del cliente', 'error');
            if (nuevo.telefono && telLimpio(nuevo.telefono).length < 7) return toast('El teléfono no es válido (o déjalo vacío)', 'error');
            if (!nuevo.direccion) return toast('Escribe la dirección del cliente', 'error');
            sel.nuevo = nuevo; sel.cliente = '__nuevo'; sel.unidadAuto = false; manual = false;
            pintarClientes(); pintarSeccionUnidad(); actualizarResumen();
        });
    };
    const pintarClientes = () => {
        if (manual) { $('#srv-f-cli-n').textContent = ''; return pintarManual(); }
        const c = buscarCliente(sel.cliente);
        $('#srv-f-cli-n').textContent = editando || c ? '' : `${opc.clientes.length} cliente${opc.clientes.length !== 1 ? 's' : ''}`;
        if (c) {
            zona.innerHTML = `
                <div style="display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:rgba(13,148,136,0.08);border:1.5px solid #0d9488;">
                    ${avatar(c.nombre, 42)}
                    <div style="flex:1;min-width:0;">
                        <p style="margin:0;font-weight:900;font-size:0.9rem;color:var(--text-primary);">${esc(c.nombre)}${sel.cliente === '__nuevo' ? ' <span style="font-size:0.6rem;font-weight:900;text-transform:uppercase;padding:2px 7px;border-radius:99px;background:rgba(13,148,136,0.15);color:#0d9488;vertical-align:middle;">Nuevo</span>' : ''}</p>
                        ${c.telefono ? `<p style="margin:2px 0 0;font-size:0.72rem;color:var(--text-muted);"><i class="fa-solid fa-phone" style="width:14px;"></i>${esc(c.telefono)}</p>` : ''}
                        ${c.direccion ? `<p style="margin:2px 0 0;font-size:0.72rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"><i class="fa-solid fa-location-dot" style="width:14px;"></i>${esc(c.direccion)}</p>` : ''}
                    </div>
                    ${editando ? '' : `<div style="display:flex;flex-direction:column;gap:6px;flex-shrink:0;align-items:flex-end;">
                        ${sel.cliente === '__nuevo' ? `<button type="button" id="srv-f-editar-nuevo" style="border:none;background:none;color:#0d9488;font-weight:900;font-size:0.75rem;cursor:pointer;font-family:inherit;">Editar</button>` : ''}
                        <button type="button" id="srv-f-cambiar" style="border:none;background:none;color:#0d9488;font-weight:900;font-size:0.75rem;cursor:pointer;font-family:inherit;">Cambiar</button></div>`}
                </div>`;
            $('#srv-f-cambiar')?.addEventListener('click', () => { sel.cliente = ''; sel.nuevo = null; sel.unidadAuto = false; pintarClientes(); pintarSeccionUnidad(); actualizarResumen(); $('#srv-f-buscar')?.focus(); });
            $('#srv-f-editar-nuevo')?.addEventListener('click', () => { manual = true; pintarClientes(); });
            return;
        }
        zona.innerHTML = `
            <div style="position:relative;">
                <i class="fa-solid fa-magnifying-glass" style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:0.85rem;"></i>
                <input id="srv-f-buscar" type="search" value="${esc(consulta)}" placeholder="Buscar por nombre, teléfono o dirección..." autocomplete="off" style="${CAMPO}padding-left:40px;">
            </div>
            <div id="srv-f-clientes" class="srv-lista-cli"></div>
            <button type="button" id="srv-f-manual" style="width:100%;margin-top:8px;padding:12px;border-radius:14px;border:1.5px dashed var(--border);background:transparent;color:#0d9488;font-weight:900;font-size:0.8rem;cursor:pointer;font-family:inherit;display:flex;align-items:center;justify-content:center;gap:8px;"><i class="fa-solid fa-user-plus"></i> Agregar cliente manualmente</button>`;
        $('#srv-f-manual').addEventListener('click', () => {
            manual = true;
            // Si lo que buscó parece un nombre, se lo dejamos escrito
            if (consulta.trim() && !/\d/.test(consulta)) sel.nuevo = { ...(sel.nuevo || {}), nombre: consulta.trim() };
            pintarClientes();
        });
        const inp = $('#srv-f-buscar');
        const pintarLista = () => {
            const q = consulta.trim().toLowerCase();
            const qTel = q.replace(/\D/g, '');
            const res = opc.clientes.filter(c => !q
                || String(c.nombre || '').toLowerCase().includes(q)
                || String(c.direccion || '').toLowerCase().includes(q)
                || (qTel.length >= 3 && telLimpio(c.telefono).includes(qTel))).slice(0, 40);
            const lista = $('#srv-f-clientes');
            lista.innerHTML = res.length ? res.map((c, i) => `
                <button type="button" class="srv-cli-fila" data-f-cli="${esc(c.id)}" style="width:100%;text-align:left;display:flex;align-items:center;gap:12px;padding:10px 12px;border:none;${i < res.length - 1 ? 'border-bottom:1px solid var(--border);' : ''}background:transparent;cursor:pointer;font-family:inherit;">
                    ${avatar(c.nombre)}
                    <span style="flex:1;min-width:0;">
                        <span style="display:block;font-weight:800;font-size:0.85rem;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(c.nombre || 'Sin nombre')}</span>
                        <span style="display:block;font-size:0.7rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                            ${c.telefono ? `<i class="fa-solid fa-phone" style="font-size:0.6rem;"></i> ${esc(c.telefono)}` : ''}${c.telefono && c.direccion ? ' · ' : ''}${c.direccion ? `<i class="fa-solid fa-location-dot" style="font-size:0.6rem;"></i> ${esc(c.direccion)}` : ''}
                        </span>
                    </span>
                    <i class="fa-solid fa-chevron-right" style="color:var(--text-muted);font-size:0.7rem;opacity:.5;"></i>
                </button>`).join('')
                : `<div style="padding:22px 12px;text-align:center;color:var(--text-muted);font-size:0.8rem;font-weight:700;"><i class="fa-solid fa-user-slash" style="display:block;font-size:1.4rem;margin-bottom:8px;opacity:.5;"></i>${opc.clientes.length ? 'Ningún cliente coincide' : 'No tienes clientes asignados'}</div>`;
            lista.querySelectorAll('[data-f-cli]').forEach(b => b.addEventListener('click', () => {
                sel.cliente = b.dataset.fCli;
                const c = buscarCliente(sel.cliente);
                const dep = String(c?.departamento || '').toLowerCase();
                const deDepto = dep.includes('solar') ? 'Renew Solar' : (dep.includes('water') || dep.includes('agua')) ? 'Renew Water' : '';
                if (deDepto && (!sel.unidad || !admin)) { sel.unidad = deDepto; pintarUnidad(); pintarTipos(); }
                sel.unidadAuto = !!deDepto;
                pintarSeccionUnidad();
                consulta = '';
                pintarClientes(); actualizarResumen();
            }));
        };
        inp.addEventListener('input', () => { consulta = inp.value; pintarLista(); });
        pintarLista();
    };

    // ── 2. Unidad ──
    const pintarUnidad = () => el.querySelectorAll('[data-f-unidad]').forEach(b => {
        const on = b.dataset.fUnidad === sel.unidad;
        const c = UNIDADES[b.dataset.fUnidad].color;
        b.style.borderColor = on ? c : 'var(--border)';
        b.style.background = on ? c + '12' : 'var(--surface)';
        b.style.boxShadow = on ? `0 0 0 3px ${c}22` : 'none';
    });
    el.querySelectorAll('[data-f-unidad]').forEach(b => b.addEventListener('click', () => {
        sel.unidad = b.dataset.fUnidad; pintarUnidad(); pintarTipos(); actualizarResumen();
    }));

    // ── 3. Tipo ──
    const pintarTipos = () => {
        const lista = TIPOS_POR_UNIDAD[sel.unidad] || TIPOS_POR_UNIDAD['Renew Water'];
        const conocido = lista.some(([t]) => t === sel.tipo);
        const otro = !conocido;
        $('#srv-f-tipos').innerHTML = lista.map(([t, ic]) => opcion(`data-f-tipo="${esc(t)}"`, `<i class="fa-solid ${ic}"></i>${esc(t)}`)).join('')
            + opcion('data-f-tipo="__otro"', '<i class="fa-solid fa-pen"></i>Otro');
        el.querySelectorAll('[data-f-tipo]').forEach(b => {
            marcar(b, b.dataset.fTipo === '__otro' ? otro : b.dataset.fTipo === sel.tipo);
            b.addEventListener('click', () => {
                if (b.dataset.fTipo === '__otro') {
                    sel.tipo = $('#srv-f-tipo-otro').value.trim() || '';
                    pintarTipos();
                    $('#srv-f-tipo-otro').focus();
                } else {
                    sel.tipo = b.dataset.fTipo; pintarTipos();
                }
            });
        });
        const inpOtro = $('#srv-f-tipo-otro');
        inpOtro.style.display = otro ? 'block' : 'none';
        if (otro && document.activeElement !== inpOtro) inpOtro.value = sel.tipo;
    };
    $('#srv-f-tipo-otro').addEventListener('input', (e) => { sel.tipo = e.target.value; });

    // ── 4. Fecha, hora y duración ──
    $('#srv-f-fecha').addEventListener('input', (e) => { sel.fecha = e.target.value; actualizarResumen(); });
    $('#srv-f-hora').addEventListener('input', (e) => { sel.hora = e.target.value; actualizarResumen(); });

    // ── 5. Técnicos ──
    const pintarTecnicos = () => el.querySelectorAll('[data-f-tec]').forEach(b => {
        const on = sel.tecnicos.has(b.dataset.fTec);
        marcar(b, on);
        b.querySelector('[data-check]').style.display = on ? 'inline' : 'none';
    });
    el.querySelectorAll('[data-f-tec]').forEach(b => b.addEventListener('click', () => {
        sel.tecnicos.has(b.dataset.fTec) ? sel.tecnicos.delete(b.dataset.fTec) : sel.tecnicos.add(b.dataset.fTec);
        pintarTecnicos(); actualizarResumen();
    }));

    pintarClientes(); pintarUnidad(); pintarTipos(); pintarTecnicos(); pintarSeccionUnidad(); actualizarResumen();

    // ── Guardar ──
    $('#srv-f-guardar').addEventListener('click', async () => {
        if (!sel.cliente) return toast('Elige el cliente', 'error');
        if (!sel.unidad) return toast('Elige la unidad: Water o Solar', 'error');
        if (!sel.fecha || !sel.hora) return toast('Pon la fecha y la hora', 'error');
        if (!sel.tipo.trim()) return toast('Escribe el tipo de servicio', 'error');
        if (admin && !sel.tecnicos.size && !confirm('No elegiste técnicos, así que nadie recibirá aviso. ¿Guardar de todos modos?')) return;
        const datos = {
            unidad: sel.unidad,
            tipo: sel.tipo.trim(),
            fecha_programada: new Date(`${sel.fecha}T${sel.hora}`).toISOString(),
        };
        if (sel.cliente === '__nuevo') datos.cliente_nuevo = sel.nuevo; else datos.cliente_id = sel.cliente;
        if (admin) {
            datos.tecnico_ids = [...sel.tecnicos];
            datos.descripcion = $('#srv-f-desc').value.trim();
            const m = $('#srv-f-monto').value.replace(/[$,\s]/g, '');
            if (m && !(Number(m) >= 0)) return toast('El monto a cobrar no es válido', 'error');
            datos.monto_cobrar = m === '' ? null : Number(m);
        }
        const btn = $('#srv-f-guardar');
        const textoBtn = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
        try {
            if (editando) {
                delete datos.cliente_id; delete datos.cliente_nuevo;
                if (!admin) delete datos.unidad;
                await api(`/api/servicios/${encodeURIComponent(servicio.id)}`, { method: 'PUT', body: JSON.stringify(datos) });
                toast('Servicio actualizado', 'success');
            } else {
                await api('/api/servicios', { method: 'POST', body: JSON.stringify(datos) });
                toast(sel.tecnicos.size ? 'Servicio creado. Se avisó a los técnicos.' : 'Servicio creado', 'success');
                if (sel.cliente === '__nuevo') reiniciarOpciones(); // el cliente nuevo ya está en el sistema
            }
            cerrar();
            estado.tab = 'Pendiente';
            await alCambiar();
        } catch (e) {
            toast(e.message, 'error');
            btn.disabled = false;
            btn.innerHTML = textoBtn;
        }
    });
}

/* ------------------------------------------------------------
   Fotos y firma (al marcar como realizado y al completar datos)
   ------------------------------------------------------------ */
const campoFotos = () => `
        <div style="margin-bottom:14px;">
            ${etiqueta('Fotos')}
            <label for="srv-r-fotos" style="display:flex;align-items:center;gap:10px;padding:14px;border-radius:14px;border:1.5px dashed var(--border);color:var(--text-muted);font-size:0.8rem;font-weight:700;cursor:pointer;">
                <i class="fa-solid fa-camera" style="color:#0d9488;"></i><span id="srv-r-fotos-lbl">Tomar o subir fotos</span>
            </label>
            <input id="srv-r-fotos" type="file" accept="image/*" multiple style="display:none;">
            <div id="srv-r-prev" style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px;"></div>
        </div>`;
const campoFirma = () => `
        <div style="margin-bottom:18px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">${etiqueta('Firma del cliente (opcional)')}<button type="button" id="srv-r-limpiar" style="border:none;background:none;color:#0d9488;font-size:0.72rem;font-weight:800;cursor:pointer;margin-bottom:6px;">Borrar</button></div>
            <canvas id="srv-r-firma" style="width:100%;height:150px;background:#fff;border-radius:14px;border:1.5px solid var(--border);touch-action:none;display:block;"></canvas>
        </div>`;

function activarFotos(el) {
    const inp = el.querySelector('#srv-r-fotos');
    let fotos = [];
    inp.addEventListener('change', () => {
        fotos = fotos.concat([...inp.files]).slice(0, 12);
        inp.value = '';
        el.querySelector('#srv-r-fotos-lbl').textContent = fotos.length ? `${fotos.length} foto${fotos.length > 1 ? 's' : ''} · agregar más` : 'Tomar o subir fotos';
        el.querySelector('#srv-r-prev').innerHTML = fotos.map((f, i) => `<div style="position:relative;"><img src="${URL.createObjectURL(f)}" alt="" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;"><button type="button" data-quitar="${i}" aria-label="Quitar" style="position:absolute;top:2px;right:2px;width:22px;height:22px;border:none;border-radius:50%;background:rgba(0,0,0,0.6);color:#fff;font-size:0.7rem;cursor:pointer;">✕</button></div>`).join('');
        el.querySelectorAll('[data-quitar]').forEach(b => b.addEventListener('click', () => {
            fotos.splice(Number(b.dataset.quitar), 1);
            inp.dispatchEvent(new Event('change'));
        }));
    });
    return {
        hay: () => fotos.length > 0,
        subir: async () => {
            const urls = [];
            for (const f of fotos) {
                const u = await uploadFile(f, 'servicios');
                if (u) urls.push(u);
            }
            return urls;
        },
    };
}

function activarFirma(el, s) {
    const canvas = el.querySelector('#srv-r-firma');
    const ctx = canvas.getContext('2d');
    let firmado = false;
    const ajustar = () => {
        const r = canvas.getBoundingClientRect();
        canvas.width = r.width * 2; canvas.height = r.height * 2;
        ctx.scale(2, 2); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.strokeStyle = '#0f172a';
    };
    requestAnimationFrame(ajustar);
    let dibujando = false;
    const punto = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', (e) => { dibujando = true; canvas.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...punto(e)); });
    canvas.addEventListener('pointermove', (e) => { if (!dibujando) return; ctx.lineTo(...punto(e)); ctx.stroke(); firmado = true; });
    canvas.addEventListener('pointerup', () => { dibujando = false; });
    el.querySelector('#srv-r-limpiar').addEventListener('click', () => { ctx.clearRect(0, 0, canvas.width, canvas.height); firmado = false; });
    return {
        hay: () => firmado,
        subir: async () => {
            if (!firmado) return null;
            const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
            return uploadFile(new File([blob], `firma_${s.id}.png`, { type: 'image/png' }), 'servicios');
        },
    };
}

/* ------------------------------------------------------------
   Completar lo que quedó vacío en un servicio ya realizado
   ------------------------------------------------------------ */
// Mismas reglas que el recordatorio de WhatsApp (supabase_servicios_recordatorios.sql y n8n/servicios-incompletos.json)
export function faltantes(s) {
    if (s.estado !== 'Realizado') return [];
    const f = [];
    if (!(s.fotos || []).length) f.push(['fotos', 'Fotos del trabajo']);
    if (!s.firma_url) f.push(['firma', 'Firma del cliente']);
    if (s.monto_cobrar == null && !/garant/i.test(s.tipo || '')) f.push(['monto', 'Monto a cobrar']);
    if (!String(s.notas_realizado || '').trim()) f.push(['notas', 'Notas y próximas recomendaciones']);
    return f;
}

export function abrirCompletar(s, alCambiar) {
    const falta = new Set(faltantes(s).map(([k]) => k));
    const cuerpo = `
        <p style="margin:0 0 14px;font-size:0.8rem;font-weight:700;color:var(--text-muted);line-height:1.4;">Llena lo que tengas. Lo que ya estaba guardado no cambia.</p>
        ${falta.has('monto') ? `<div style="margin-bottom:14px;">${etiqueta('Monto a cobrar (USD)')}<input id="srv-r-monto" type="text" inputmode="decimal" placeholder="Si no se cobró, escribe 0" style="${CAMPO}"></div>` : ''}
        ${falta.has('fotos') ? campoFotos() : ''}
        ${falta.has('firma') ? campoFirma() : ''}
        ${falta.has('notas') ? `<div style="margin-bottom:14px;">${etiqueta('Notas / próximas recomendaciones')}<textarea id="srv-r-notas" rows="2" placeholder="Opcional" style="${CAMPO}resize:vertical;"></textarea></div>` : ''}`;
    const pie = botonPrincipal('srv-c-guardar', '<i class="fa-solid fa-floppy-disk"></i> Guardar');
    const { el, cerrar } = hoja('srv-completar', 'Completar datos', cuerpo, pie, `${esc(s.cliente?.nombre || '')} · ${esc(s.tipo)}`);
    const fotos = falta.has('fotos') ? activarFotos(el) : null, firma = falta.has('firma') ? activarFirma(el, s) : null;

    el.querySelector('#srv-c-guardar').addEventListener('click', async () => {
        const monto = (el.querySelector('#srv-r-monto')?.value || '').replace(/[$,\s]/g, ''), notas = (el.querySelector('#srv-r-notas')?.value || '').trim();
        if (monto && !(Number(monto) >= 0)) return toast('El monto no es válido', 'error');
        if (!monto && !notas && !fotos?.hay() && !firma?.hay()) return toast('Todavía no has llenado nada', 'warning');
        const btn = el.querySelector('#srv-c-guardar'), antes = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
        try {
            const cambios = {};
            if (monto) cambios.monto_cobrar = Number(monto);
            if (notas) cambios.notas_realizado = notas;
            if (fotos?.hay()) cambios.fotos = await fotos.subir();
            if (firma?.hay()) cambios.firma_url = await firma.subir();
            const r = await api(`/api/servicios/${encodeURIComponent(s.id)}/completar`, { method: 'POST', body: JSON.stringify(cambios) });
            const queda = faltantes(r.servicio);
            toast(queda.length ? `Guardado. Todavía falta: ${queda.map(([, t]) => t.toLowerCase()).join(', ')}` : 'Listo, el servicio quedó completo', 'success');
            cerrar();
            await alCambiar();
        } catch (e) {
            toast(e.message || 'Error al guardar', 'error');
            btn.disabled = false;
            btn.innerHTML = antes;
        }
    });
}

/* ------------------------------------------------------------
   Marcar como realizado (trabajo, notas, fotos, firma)
   ------------------------------------------------------------ */
export function abrirRealizar(s, alCambiar) {
    const cuerpo = `
        <div style="margin-bottom:14px;">
            ${etiqueta('Trabajo realizado *')}
            <textarea id="srv-r-trabajo" rows="3" placeholder="Ej: Cambio de filtros de sedimento y carbón, revisión de presión..." style="${CAMPO}resize:vertical;"></textarea>
        </div>
        <div style="margin-bottom:14px;">
            ${etiqueta('Notas / próximas recomendaciones')}
            <textarea id="srv-r-notas" rows="2" placeholder="Opcional" style="${CAMPO}resize:vertical;"></textarea>
        </div>
        <div style="margin-bottom:16px;padding:14px;border-radius:16px;background:rgba(13,148,136,0.07);border:1.5px solid rgba(13,148,136,0.2);">
            <p style="margin:0 0 4px;font-size:0.8rem;font-weight:900;color:var(--text-primary);"><i class="fa-solid fa-rotate" style="color:#0d9488;margin-right:6px;"></i>Próximo mantenimiento</p>
            <p style="margin:0 0 10px;font-size:0.72rem;font-weight:700;color:var(--text-muted);">Se crea solo, con el mismo cliente, tipo y técnicos.</p>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
                ${[[0, 'No programar'], [3, '3 meses'], [6, '6 meses'], [12, '1 año']].map(([m, t]) => opcion(`data-r-prox="${m}"`, t, 'padding:7px 11px;font-size:0.74rem;')).join('')}
            </div>
            <p id="srv-r-prox-txt" style="margin:8px 2px 0;font-size:0.74rem;font-weight:800;color:#0d9488;min-height:1em;"></p>
        </div>
        ${campoFotos()}
        ${campoFirma()}
`;
    const pie = botonPrincipal('srv-r-guardar', '<i class="fa-solid fa-circle-check"></i> Marcar como realizado', `linear-gradient(135deg,${VERDE},#059669)`);

    const { el, cerrar } = hoja('srv-realizar', 'Servicio realizado', cuerpo, pie, `${esc(s.cliente?.nombre || '')} · ${esc(s.tipo)}`);

    // Próximo mantenimiento
    let proxMeses = 0;
    const pintarProx = () => {
        el.querySelectorAll('[data-r-prox]').forEach(b => marcar(b, Number(b.dataset.rProx) === proxMeses));
        const txt = el.querySelector('#srv-r-prox-txt');
        if (!proxMeses) { txt.textContent = ''; return; }
        const f = new Date(s.fecha_programada);
        const base = f < new Date(Date.now() - 30 * 86400000) ? new Date() : new Date(f);
        base.setHours(f.getHours(), f.getMinutes(), 0, 0);
        base.setMonth(base.getMonth() + proxMeses);
        txt.textContent = `Quedará para el ${fechaLarga(base.toISOString())}, ${hora(base.toISOString())}`;
    };
    el.querySelectorAll('[data-r-prox]').forEach(b => b.addEventListener('click', () => { proxMeses = Number(b.dataset.rProx); pintarProx(); }));
    pintarProx();

    const fotos = activarFotos(el);
    const firma = activarFirma(el, s);

    el.querySelector('#srv-r-guardar').addEventListener('click', async () => {
        const trabajo = el.querySelector('#srv-r-trabajo').value.trim();
        if (!trabajo) return toast('Describe el trabajo realizado', 'error');
        const btn = el.querySelector('#srv-r-guardar');
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Subiendo...';
        try {
            const urls = await fotos.subir();
            const firmaUrl = await firma.subir();
            const r = await api(`/api/servicios/${encodeURIComponent(s.id)}/realizar`, {
                method: 'POST',
                body: JSON.stringify({ trabajo_realizado: trabajo, notas_realizado: el.querySelector('#srv-r-notas').value.trim(), fotos: urls, firma_url: firmaUrl, proximo_meses: proxMeses }),
            });
            toast(r.proximo ? `Servicio realizado. Próximo: ${fechaCorta(r.proximo.fecha_programada)}` : 'Servicio marcado como realizado', 'success');
            cerrar();
            estado.tab = 'Realizado';
            await alCambiar();
        } catch (e) {
            toast(e.message || 'Error al guardar', 'error');
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-circle-check"></i> Marcar como realizado';
        }
    });
}
