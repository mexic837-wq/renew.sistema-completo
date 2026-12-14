/* ============================================================
   RENEW OS – screens/servicios.js
   Servicios de mantenimiento (Renew Water y Renew Solar)
   - Pendiente / Realizado, en lista o calendario.
   - Admin/CEO: todos. Vendedores: sus clientes. Técnicos: los asignados.
   - Todo pasa por /api/servicios (el servidor valida permisos,
     sincroniza Google Calendar y avisa a los técnicos por WhatsApp).
   ============================================================ */
import { uploadFile } from '../api.js';

const UNIDADES = {
    'Renew Water': { corto: 'Water', color: '#0ea5e9', icono: 'fa-droplet' },
    'Renew Solar': { corto: 'Solar', color: '#f59e0b', icono: 'fa-solar-panel' },
};
const TIPOS = ['Mantenimiento preventivo', 'Mantenimiento correctivo', 'Cambio de filtros', 'Revisión / inspección', 'Limpieza de paneles', 'Garantía'];
const DURACIONES = [[30, '30 min'], [60, '1 hora'], [90, '1 h 30'], [120, '2 horas'], [180, '3 horas'], [240, '4 horas'], [480, 'Todo el día']];
const VERDE = '#10b981';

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
const refrescador = (screen) => async () => { await cargar(); pintar(screen); };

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
    if (!estado.datos) {
        screen.innerHTML = cabecera(0) + `<div style="padding:60px 20px;text-align:center;color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin" style="font-size:1.6rem;"></i></div>`;
        enlazarAtras();
    } else {
        pintar(screen);
    }
    try {
        await cargar();
        pintar(screen);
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
    return `
        <div class="screen-header slide-in-left" style="background:linear-gradient(135deg,#14b8a6,#0f766e);border:none;">
            <button class="back-btn" id="srv-back" style="color:#fff;background:rgba(255,255,255,0.15);">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <h2 style="color:#fff;">Servicios</h2>
            <span style="background:rgba(255,255,255,0.2);color:#fff;border:1px solid rgba(255,255,255,0.3);padding:4px 10px;border-radius:10px;font-size:0.7rem;font-weight:800;">
                ${n} pendiente${n !== 1 ? 's' : ''}
            </span>
        </div>`;
}

function enlazarAtras() {
    document.getElementById('srv-back')?.addEventListener('click', () => window.appNavigate('dashboard'));
}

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

function pintar(screen) {
    const todos = estado.datos?.servicios || [];
    const pendientes = todos.filter(s => s.estado === 'Pendiente');
    const hoy = claveDia(new Date());
    const atrasados = pendientes.filter(s => claveDia(new Date(s.fecha_programada)) < hoy).length;
    const deHoy = pendientes.filter(s => claveDia(new Date(s.fecha_programada)) === hoy).length;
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
    const stat = (label, valor, color) => `
        <div style="flex:1;min-width:0;background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:12px;">
            <p style="font-size:0.58rem;font-weight:900;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">${label}</p>
            <p style="font-size:1.2rem;font-weight:900;color:${color};margin:0;">${valor}</p>
        </div>`;

    screen.innerHTML = `
        ${cabecera(pendientes.length)}
        <div style="padding:16px 16px 110px;" class="animate-fadeIn">
            <div style="display:flex;gap:8px;margin-bottom:14px;">
                ${stat('Hoy', deHoy, '#0d9488')}
                ${stat('Atrasados', atrasados, atrasados ? '#ef4444' : 'var(--text-muted)')}
                ${stat('Realizados', todos.length - pendientes.length, VERDE)}
            </div>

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
                    ${chip('todas', 'Todas')}${chip('Renew Water', 'Water')}${chip('Renew Solar', 'Solar')}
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
    screen.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { estado.tab = b.dataset.tab; pintar(screen); }));
    screen.querySelectorAll('[data-unidad]').forEach(b => b.addEventListener('click', () => { estado.unidad = b.dataset.unidad; pintar(screen); }));
    screen.querySelectorAll('[data-vista]').forEach(b => b.addEventListener('click', () => { estado.vista = b.dataset.vista; pintar(screen); }));
    const buscar = document.getElementById('srv-buscar');
    buscar?.addEventListener('input', () => {
        estado.q = buscar.value;
        document.getElementById('srv-contenido').innerHTML = estado.vista === 'calendario' ? calendario(filtrados()) : listaAgrupada(filtrados());
        enlazarContenido(screen);
    });
    enlazarContenido(screen);
}

function enlazarContenido(screen) {
    screen.querySelectorAll('[data-servicio]').forEach(el => el.addEventListener('click', (e) => {
        if (e.target.closest('a')) return; // llamadas / mapa
        const s = (estado.datos?.servicios || []).find(x => x.id === el.dataset.servicio);
        if (s) abrirDetalle(s, refrescador(screen));
    }));
    screen.querySelectorAll('[data-mes]').forEach(b => b.addEventListener('click', () => {
        estado.mes = new Date(estado.mes.getFullYear(), estado.mes.getMonth() + Number(b.dataset.mes), 1);
        estado.dia = null;
        pintar(screen);
    }));
    screen.querySelectorAll('[data-dia]').forEach(b => b.addEventListener('click', () => {
        estado.dia = estado.dia === b.dataset.dia ? null : b.dataset.dia;
        pintar(screen);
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
    const primero = new Date(mes.getFullYear(), mes.getMonth(), 1);
    const offset = (primero.getDay() + 6) % 7; // lunes primero
    const diasMes = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
    const hoy = claveDia(new Date());
    const celdas = [];
    for (let i = 0; i < offset; i++) celdas.push('<div></div>');
    for (let d = 1; d <= diasMes; d++) {
        const k = claveDia(new Date(mes.getFullYear(), mes.getMonth(), d));
        const items = porDia.get(k) || [];
        const sel = estado.dia === k;
        const esHoy = k === hoy;
        const puntos = items.slice(0, 3).map(s => `<span style="width:6px;height:6px;border-radius:50%;background:${s.estado === 'Realizado' ? VERDE : (UNIDADES[s.unidad]?.color || '#0d9488')};"></span>`).join('');
        celdas.push(`
            <button data-dia="${k}" style="aspect-ratio:1;border:${sel ? '2px solid #0d9488' : '1px solid transparent'};border-radius:12px;background:${sel ? 'rgba(13,148,136,0.15)' : esHoy ? 'rgba(13,148,136,0.07)' : 'transparent'};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;cursor:pointer;padding:0;">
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
    const abajo = delDia
        ? (delDia.length
            ? `<p style="font-size:0.66rem;font-weight:900;text-transform:uppercase;letter-spacing:1.2px;margin:16px 4px 8px;color:var(--text-muted);">${esc(fechaLarga(estado.dia + 'T12:00:00'))}</p>${delDia.sort((a, b) => new Date(a.fecha_programada) - new Date(b.fecha_programada)).map(tarjeta).join('')}`
            : vacio('Sin servicios este día'))
        : listaAgrupada(delMes);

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
        </div>
        ${abajo}`;
}

/* ------------------------------------------------------------
   Hoja inferior genérica
   ------------------------------------------------------------ */
function hoja(id, titulo, cuerpo) {
    document.getElementById(id)?.remove();
    const el = document.createElement('div');
    el.id = id;
    el.className = 'srv-tema';
    el.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(15,23,42,0.55);display:flex;align-items:flex-end;justify-content:center;';
    el.innerHTML = `
        <div style="width:100%;max-width:560px;max-height:92vh;overflow-y:auto;background:var(--surface);border-radius:26px 26px 0 0;padding:10px 18px calc(20px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 40px rgba(0,0,0,0.25);">
            <div style="width:42px;height:5px;border-radius:99px;background:var(--border);margin:0 auto 14px;"></div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:16px;">
                <h3 style="margin:0;font-size:1.1rem;font-weight:900;color:var(--text-primary);">${titulo}</h3>
                <button data-cerrar aria-label="Cerrar" style="width:36px;height:36px;border:none;border-radius:12px;background:rgba(148,163,184,0.15);color:var(--text-muted);font-size:1.2rem;cursor:pointer;flex-shrink:0;">&times;</button>
            </div>
            ${cuerpo}
        </div>`;
    document.body.appendChild(el);
    const cerrar = () => el.remove();
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-cerrar]')) cerrar(); });
    return { el, cerrar };
}

const CAMPO = 'width:100%;padding:13px 14px;border-radius:14px;border:1.5px solid var(--border);background:var(--bg, var(--surface));color:var(--text-primary);font-size:0.9rem;font-weight:600;font-family:inherit;box-sizing:border-box;outline:none;';
const etiqueta = (t) => `<label style="display:block;font-size:0.62rem;font-weight:900;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin:0 0 6px;">${t}</label>`;
const botonPrincipal = (id, html, fondo = 'linear-gradient(135deg,#14b8a6,#0f766e)') =>
    `<button id="${id}" style="width:100%;min-height:52px;border:none;border-radius:16px;background:${fondo};color:#fff;font-size:0.9rem;font-weight:900;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;">${html}</button>`;

/* ------------------------------------------------------------
   Detalle
   ------------------------------------------------------------ */
export function abrirDetalle(s, alCambiar) {
    const u = UNIDADES[s.unidad] || UNIDADES['Renew Water'];
    const hecho = s.estado === 'Realizado';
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

        ${bloque('Servicio', `
            ${fila('fa-calendar', `${esc(fechaLarga(s.fecha_programada))}, ${hora(s.fecha_programada)} · ${s.duracion_min >= 480 ? 'todo el día' : s.duracion_min + ' min'}`)}
            ${fila('fa-user-gear', (s.tecnicos || []).length ? s.tecnicos.map(t => esc(t.nombre)).join(', ') : '<span style="color:#f59e0b;">Sin técnico asignado</span>')}
            ${s.descripcion ? fila('fa-align-left', esc(s.descripcion).replace(/\n/g, '<br>')) : ''}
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
        `) : ''}

        <div style="display:flex;flex-direction:column;gap:8px;">
            ${!hecho && s.puede_realizar ? botonPrincipal('srv-d-realizar', '<i class="fa-solid fa-circle-check"></i> Marcar como realizado', `linear-gradient(135deg,${VERDE},#059669)`) : ''}
            ${s.puede_gestionar ? `<div style="display:flex;gap:8px;">
                ${!hecho ? accion('id="srv-d-editar"', 'rgba(13,148,136,0.12)', '#0d9488', 'fa-pen', 'Editar') : accion('id="srv-d-reabrir"', 'rgba(245,158,11,0.12)', '#f59e0b', 'fa-rotate-left', 'Volver a pendiente')}
                ${accion('id="srv-d-eliminar"', 'rgba(239,68,68,0.1)', '#ef4444', 'fa-trash', 'Eliminar')}
            </div>` : ''}
        </div>`;

    const { el, cerrar } = hoja('srv-detalle', 'Detalle del servicio', cuerpo);
    el.querySelector('#srv-d-realizar')?.addEventListener('click', () => { cerrar(); abrirRealizar(s, alCambiar); });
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
export async function abrirFormulario(alCambiar, servicio = null) {
    let opc;
    try {
        opc = await cargarOpciones();
    } catch (e) {
        toast('No se pudieron cargar los clientes: ' + e.message, 'error');
        return;
    }
    const editando = !!servicio;
    const f = servicio ? new Date(servicio.fecha_programada) : new Date(Date.now() + 86400000);
    const fechaVal = claveDia(f);
    const horaVal = servicio ? `${pad(f.getHours())}:${pad(f.getMinutes())}` : '09:00';
    const sel = { cliente: servicio?.cliente_id || '', unidad: servicio?.unidad || '', tecnicos: new Set((servicio?.tecnico_ids || []).map(String)) };

    const cuerpo = `
        <div style="margin-bottom:14px;">
            ${etiqueta('Cliente *')}
            ${editando
                ? `<div style="${CAMPO}opacity:.8;">${esc(servicio.cliente?.nombre || '')}</div>`
                : `<input id="srv-f-buscar" type="search" placeholder="Buscar cliente por nombre o teléfono..." autocomplete="off" style="${CAMPO}">
                   <div id="srv-f-clientes" style="max-height:190px;overflow-y:auto;margin-top:6px;border-radius:14px;"></div>`}
        </div>
        <div style="margin-bottom:14px;">
            ${etiqueta('Unidad *')}
            <div style="display:flex;gap:8px;">
                ${Object.entries(UNIDADES).map(([k, u]) => `<button type="button" data-f-unidad="${k}" style="flex:1;min-height:46px;border-radius:14px;border:1.5px solid var(--border);background:var(--surface);color:var(--text-muted);font-weight:900;font-size:0.82rem;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;"><i class="fa-solid ${u.icono}"></i>${u.corto}</button>`).join('')}
            </div>
        </div>
        <div style="margin-bottom:14px;">
            ${etiqueta('Tipo de servicio')}
            <input id="srv-f-tipo" list="srv-f-tipos" value="${esc(servicio?.tipo || 'Mantenimiento preventivo')}" style="${CAMPO}">
            <datalist id="srv-f-tipos">${TIPOS.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
        </div>
        <div style="display:flex;gap:10px;margin-bottom:14px;">
            <div style="flex:1.3;min-width:0;">${etiqueta('Fecha *')}<input id="srv-f-fecha" type="date" value="${fechaVal}" style="${CAMPO}"></div>
            <div style="flex:1;min-width:0;">${etiqueta('Hora *')}<input id="srv-f-hora" type="time" value="${horaVal}" style="${CAMPO}"></div>
        </div>
        <div style="margin-bottom:14px;">
            ${etiqueta('Duración')}
            <select id="srv-f-duracion" style="${CAMPO}">${DURACIONES.map(([v, t]) => `<option value="${v}" ${Number(servicio?.duracion_min || 60) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        </div>
        <div style="margin-bottom:14px;">
            ${etiqueta('Técnicos (reciben WhatsApp e invitación de calendario)')}
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
                ${(opc.tecnicos || []).map(t => `<button type="button" data-f-tec="${esc(t.id)}" style="padding:9px 12px;border-radius:99px;border:1.5px solid var(--border);background:var(--surface);color:var(--text-muted);font-size:0.76rem;font-weight:800;cursor:pointer;">${esc(t.nombre)}</button>`).join('') || '<span style="font-size:0.8rem;color:var(--text-muted);">No hay técnicos registrados</span>'}
            </div>
        </div>
        <div style="margin-bottom:18px;">
            ${etiqueta('Detalles del mantenimiento')}
            <textarea id="srv-f-desc" rows="3" placeholder="Qué hay que hacer, equipo del cliente, indicaciones..." style="${CAMPO}resize:vertical;">${esc(servicio?.descripcion || '')}</textarea>
        </div>
        ${botonPrincipal('srv-f-guardar', `<i class="fa-solid fa-check"></i> ${editando ? 'Guardar cambios' : 'Crear y avisar a técnicos'}`)}`;

    const { el, cerrar } = hoja('srv-form', editando ? 'Editar servicio' : 'Nuevo servicio', cuerpo);

    const pintarUnidad = () => el.querySelectorAll('[data-f-unidad]').forEach(b => {
        const on = b.dataset.fUnidad === sel.unidad;
        const c = UNIDADES[b.dataset.fUnidad].color;
        b.style.borderColor = on ? c : 'var(--border)';
        b.style.background = on ? c + '1f' : 'var(--surface)';
        b.style.color = on ? c : 'var(--text-muted)';
    });
    const pintarTecnicos = () => el.querySelectorAll('[data-f-tec]').forEach(b => {
        const on = sel.tecnicos.has(b.dataset.fTec);
        b.style.borderColor = on ? '#0d9488' : 'var(--border)';
        b.style.background = on ? 'rgba(13,148,136,0.14)' : 'var(--surface)';
        b.style.color = on ? '#0d9488' : 'var(--text-muted)';
    });
    el.querySelectorAll('[data-f-unidad]').forEach(b => b.addEventListener('click', () => { sel.unidad = b.dataset.fUnidad; pintarUnidad(); }));
    el.querySelectorAll('[data-f-tec]').forEach(b => b.addEventListener('click', () => {
        sel.tecnicos.has(b.dataset.fTec) ? sel.tecnicos.delete(b.dataset.fTec) : sel.tecnicos.add(b.dataset.fTec);
        pintarTecnicos();
    }));
    pintarUnidad(); pintarTecnicos();

    // Selector de cliente con búsqueda
    if (!editando) {
        const buscar = el.querySelector('#srv-f-buscar');
        const cont = el.querySelector('#srv-f-clientes');
        const pintarClientes = () => {
            const q = buscar.value.trim().toLowerCase();
            const qTel = q.replace(/\D/g, '');
            const elegido = opc.clientes.find(c => String(c.id) === String(sel.cliente));
            if (elegido && !q) {
                cont.innerHTML = `<div style="display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:14px;background:rgba(13,148,136,0.12);border:1.5px solid #0d9488;">
                    <i class="fa-solid fa-circle-check" style="color:#0d9488;"></i>
                    <div style="flex:1;min-width:0;"><p style="margin:0;font-weight:800;font-size:0.85rem;color:var(--text-primary);">${esc(elegido.nombre)}</p>
                    <p style="margin:2px 0 0;font-size:0.72rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(elegido.direccion || elegido.telefono || '')}</p></div></div>`;
                return;
            }
            const res = opc.clientes.filter(c => !q
                || String(c.nombre || '').toLowerCase().includes(q)
                || (qTel.length >= 3 && telLimpio(c.telefono).includes(qTel))).slice(0, 30);
            cont.innerHTML = res.length ? res.map(c => `
                <button type="button" data-f-cli="${esc(c.id)}" style="width:100%;text-align:left;display:block;padding:10px 12px;border:none;border-bottom:1px solid var(--border);background:transparent;cursor:pointer;">
                    <span style="display:block;font-weight:800;font-size:0.84rem;color:var(--text-primary);">${esc(c.nombre || 'Sin nombre')}</span>
                    <span style="display:block;font-size:0.7rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc([c.telefono, c.direccion].filter(Boolean).join(' · '))}</span>
                </button>`).join('')
                : `<p style="font-size:0.8rem;color:var(--text-muted);padding:10px;margin:0;">${opc.clientes.length ? 'Sin resultados' : 'No tienes clientes asignados'}</p>`;
            cont.querySelectorAll('[data-f-cli]').forEach(b => b.addEventListener('click', () => {
                sel.cliente = b.dataset.fCli;
                const c = opc.clientes.find(x => String(x.id) === String(sel.cliente));
                const dep = String(c?.departamento || '').toLowerCase();
                if (!sel.unidad) sel.unidad = dep.includes('solar') ? 'Renew Solar' : dep.includes('water') || dep.includes('agua') ? 'Renew Water' : '';
                buscar.value = '';
                pintarUnidad(); pintarClientes();
            }));
        };
        buscar.addEventListener('input', pintarClientes);
        pintarClientes();
    }

    el.querySelector('#srv-f-guardar').addEventListener('click', async () => {
        const fecha = el.querySelector('#srv-f-fecha').value;
        const horaTxt = el.querySelector('#srv-f-hora').value;
        if (!sel.cliente) return toast('Elige el cliente', 'error');
        if (!sel.unidad) return toast('Elige la unidad: Water o Solar', 'error');
        if (!fecha || !horaTxt) return toast('Pon la fecha y la hora', 'error');
        const datos = {
            cliente_id: sel.cliente,
            unidad: sel.unidad,
            tipo: el.querySelector('#srv-f-tipo').value.trim() || 'Mantenimiento',
            fecha_programada: new Date(`${fecha}T${horaTxt}`).toISOString(),
            duracion_min: Number(el.querySelector('#srv-f-duracion').value),
            tecnico_ids: [...sel.tecnicos],
            descripcion: el.querySelector('#srv-f-desc').value.trim(),
        };
        if (!sel.tecnicos.size && !confirm('No elegiste técnicos, así que nadie recibirá aviso. ¿Guardar de todos modos?')) return;
        const btn = el.querySelector('#srv-f-guardar');
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
        try {
            if (editando) {
                delete datos.cliente_id;
                await api(`/api/servicios/${encodeURIComponent(servicio.id)}`, { method: 'PUT', body: JSON.stringify(datos) });
                toast('Servicio actualizado', 'success');
            } else {
                await api('/api/servicios', { method: 'POST', body: JSON.stringify(datos) });
                toast(sel.tecnicos.size ? 'Servicio creado. Se avisó a los técnicos.' : 'Servicio creado', 'success');
            }
            cerrar();
            estado.tab = 'Pendiente';
            await alCambiar();
        } catch (e) {
            toast(e.message, 'error');
            btn.disabled = false;
            btn.innerHTML = `<i class="fa-solid fa-check"></i> ${editando ? 'Guardar cambios' : 'Crear y avisar a técnicos'}`;
        }
    });
}

/* ------------------------------------------------------------
   Marcar como realizado (trabajo, notas, fotos, firma)
   ------------------------------------------------------------ */
export function abrirRealizar(s, alCambiar) {
    const cuerpo = `
        <p style="font-size:0.82rem;color:var(--text-muted);margin:-6px 0 14px;font-weight:700;">${esc(s.cliente?.nombre || '')} · ${esc(s.tipo)}</p>
        <div style="margin-bottom:14px;">
            ${etiqueta('Trabajo realizado *')}
            <textarea id="srv-r-trabajo" rows="3" placeholder="Ej: Cambio de filtros de sedimento y carbón, revisión de presión..." style="${CAMPO}resize:vertical;"></textarea>
        </div>
        <div style="margin-bottom:14px;">
            ${etiqueta('Notas / próximas recomendaciones')}
            <textarea id="srv-r-notas" rows="2" placeholder="Opcional" style="${CAMPO}resize:vertical;"></textarea>
        </div>
        <div style="margin-bottom:14px;">
            ${etiqueta('Fotos')}
            <label for="srv-r-fotos" style="display:flex;align-items:center;gap:10px;padding:14px;border-radius:14px;border:1.5px dashed var(--border);color:var(--text-muted);font-size:0.8rem;font-weight:700;cursor:pointer;">
                <i class="fa-solid fa-camera" style="color:#0d9488;"></i><span id="srv-r-fotos-lbl">Tomar o subir fotos</span>
            </label>
            <input id="srv-r-fotos" type="file" accept="image/*" multiple style="display:none;">
            <div id="srv-r-prev" style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px;"></div>
        </div>
        <div style="margin-bottom:18px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">${etiqueta('Firma del cliente (opcional)')}<button type="button" id="srv-r-limpiar" style="border:none;background:none;color:#0d9488;font-size:0.72rem;font-weight:800;cursor:pointer;margin-bottom:6px;">Borrar</button></div>
            <canvas id="srv-r-firma" style="width:100%;height:150px;background:#fff;border-radius:14px;border:1.5px solid var(--border);touch-action:none;display:block;"></canvas>
        </div>
        ${botonPrincipal('srv-r-guardar', '<i class="fa-solid fa-circle-check"></i> Marcar como realizado', `linear-gradient(135deg,${VERDE},#059669)`)}`;

    const { el, cerrar } = hoja('srv-realizar', 'Servicio realizado', cuerpo);

    // Fotos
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

    // Firma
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

    el.querySelector('#srv-r-guardar').addEventListener('click', async () => {
        const trabajo = el.querySelector('#srv-r-trabajo').value.trim();
        if (!trabajo) return toast('Describe el trabajo realizado', 'error');
        const btn = el.querySelector('#srv-r-guardar');
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Subiendo...';
        try {
            const urls = [];
            for (const f of fotos) {
                const u = await uploadFile(f, 'servicios');
                if (u) urls.push(u);
            }
            let firmaUrl = null;
            if (firmado) {
                const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
                firmaUrl = await uploadFile(new File([blob], `firma_${s.id}.png`, { type: 'image/png' }), 'servicios');
            }
            await api(`/api/servicios/${encodeURIComponent(s.id)}/realizar`, {
                method: 'POST',
                body: JSON.stringify({ trabajo_realizado: trabajo, notas_realizado: el.querySelector('#srv-r-notas').value.trim(), fotos: urls, firma_url: firmaUrl }),
            });
            toast('Servicio marcado como realizado', 'success');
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
