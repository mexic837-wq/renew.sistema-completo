/* ============================================================
   RENEW OS – admin-servicios.js
   Sección "Servicios" (mantenimientos) del panel admin.
   Usa la misma API (/api/servicios) y los mismos formularios que la app
   (js/screens/servicios.js), así que permisos, Google Calendar y
   WhatsApp funcionan igual en los dos lados.
   ============================================================ */
import {
    api, abrirDetalle, abrirFormulario, reiniciarOpciones,
    UNIDADES, VERDE, esc, fechaCorta, hora, claveDia,
} from './screens/servicios.js?v=13';
import { resumenRespuestas } from './components/respuesta.js?v=1';

const estado = { filtro: 'Pendiente', unidad: 'todas', tecnico: 'todos', q: '', vista: 'tabla', datos: null };
let calendario = null;

// Las hojas de la app usan variables de color de la app: aquí se definen para el panel
function asegurarTema() {
    if (document.getElementById('srv-tema-admin')) return;
    const st = document.createElement('style');
    st.id = 'srv-tema-admin';
    st.textContent = `
        .srv-tema { --surface:#ffffff; --bg:#f8fafc; --border:#e2e8f0; --text-primary:#0f172a; --text-muted:#64748b; font-family: inherit; }
        html.dark .srv-tema { --surface:#151b26; --bg:#0b0f17; --border:rgba(255,255,255,0.08); --text-primary:#f1f5f9; --text-muted:#94a3b8; }
    `;
    document.head.appendChild(st);
}

export async function renderServiciosAdmin(canvas) {
    asegurarTema();
    reiniciarOpciones();
    const habiaDatos = !!estado.datos;
    if (!habiaDatos) {
        canvas.innerHTML = `<div class="mt-6 p-16 text-center text-gray-400"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>`;
    } else {
        pintar(canvas);
    }
    try {
        estado.datos = await api('/api/servicios');
        pintar(canvas, habiaDatos ? 'quieto' : false);
    } catch (e) {
        canvas.innerHTML = `
            <div class="mt-6 bg-white dark:bg-darkCard border border-gray-100 dark:border-white/5 rounded-3xl p-12 text-center">
                <i class="fa-solid fa-triangle-exclamation text-4xl text-red-500 mb-3"></i>
                <p class="font-bold text-gray-800 dark:text-gray-100">No se pudieron cargar los servicios</p>
                <p class="text-xs text-gray-500 mt-1">${esc(e.message)}</p>
                <p class="text-xs text-gray-400 mt-3">Si es la primera vez, revisa que se haya ejecutado <b>supabase_servicios.sql</b> en Supabase.</p>
            </div>`;
    }
}

export function nuevoServicioAdmin(canvas) {
    asegurarTema();
    abrirFormulario(refrescar(canvas));
}

const refrescar = (canvas) => async () => {
    estado.datos = await api('/api/servicios');
    if (canvas && document.body.contains(canvas)) pintar(canvas, 'quieto');
    else if (window.renderView) window.renderView();
};

function filtrados() {
    const q = estado.q.trim().toLowerCase();
    return (estado.datos?.servicios || []).filter(s => {
        if (estado.filtro !== 'todos' && s.estado !== estado.filtro) return false;
        if (estado.unidad !== 'todas' && s.unidad !== estado.unidad) return false;
        if (estado.tecnico === 'sin' && (s.tecnico_ids || []).length) return false;
        if (estado.tecnico !== 'todos' && estado.tecnico !== 'sin' && !(s.tecnico_ids || []).map(String).includes(estado.tecnico)) return false;
        if (q) {
            const t = [s.cliente?.nombre, s.cliente?.telefono, s.cliente?.direccion, s.cliente?.vendedor, s.tipo, s.descripcion, ...(s.tecnicos || []).map(x => x.nombre)].join(' ').toLowerCase();
            if (!t.includes(q)) return false;
        }
        return true;
    });
}

function pintar(canvas, transicion = false) {
    const todos = estado.datos?.servicios || [];
    const hoy = claveDia(new Date());
    const pend = todos.filter(s => s.estado === 'Pendiente');
    const atrasados = pend.filter(s => claveDia(new Date(s.fecha_programada)) < hoy).length;
    const deHoy = pend.filter(s => claveDia(new Date(s.fecha_programada)) === hoy).length;
    const ahora = new Date();
    const hechosMes = todos.filter(s => s.estado === 'Realizado' && s.fecha_realizado
        && new Date(s.fecha_realizado).getMonth() === ahora.getMonth() && new Date(s.fecha_realizado).getFullYear() === ahora.getFullYear()).length;

    const tecnicos = new Map();
    todos.forEach(s => (s.tecnicos || []).forEach(t => tecnicos.set(String(t.id), t.nombre)));

    const stat = (label, valor, icono, color) => `
        <div class="bg-white dark:bg-darkCard border border-gray-100 dark:border-white/5 rounded-2xl p-4 flex items-center gap-3 shadow-sm">
            <div class="w-11 h-11 rounded-xl flex items-center justify-center" style="background:${color}1a;color:${color}"><i class="fa-solid ${icono}"></i></div>
            <div><p class="text-[10px] font-black uppercase tracking-wider text-gray-400">${label}</p><p class="text-2xl font-black" style="color:${color}">${valor}</p></div>
        </div>`;
    const tab = (key, label, n) => `<button data-srv-filtro="${key}" class="px-4 py-2 rounded-xl text-xs font-bold transition-all ${estado.filtro === key ? 'bg-tealAccent text-white shadow' : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-white/5'}">${label} <span class="opacity-70">${n}</span></button>`;
    const sel = 'px-3 py-2 rounded-xl text-xs font-semibold bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-200 outline-none';
    const vistaBtn = (key, icono, label) => `<button data-srv-vista="${key}" class="px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 ${estado.vista === key ? 'bg-tealAccent text-white' : 'text-gray-500'}"><i class="fa-solid ${icono}"></i>${label}</button>`;

    canvas.innerHTML = `
        <div class="mt-6 space-y-5 ${transicion ? '' : 'animate-fadeIn'}">
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
                ${stat('Pendientes', pend.length, 'fa-clock', '#0d9488')}
                ${stat('Hoy', deHoy, 'fa-calendar-day', '#0ea5e9')}
                ${stat('Atrasados', atrasados, 'fa-triangle-exclamation', atrasados ? '#ef4444' : '#94a3b8')}
                ${stat('Realizados este mes', hechosMes, 'fa-circle-check', VERDE)}
            </div>

            <div class="bg-white dark:bg-darkCard border border-gray-100 dark:border-white/5 rounded-3xl p-4 shadow-premium">
                <div class="flex flex-wrap items-center gap-2 mb-4">
                    <div class="flex gap-1 p-1 bg-gray-50 dark:bg-white/5 rounded-2xl">
                        ${tab('Pendiente', 'Pendientes', pend.length)}
                        ${tab('Realizado', 'Realizados', todos.length - pend.length)}
                        ${tab('todos', 'Todos', todos.length)}
                    </div>
                    <select id="srv-a-unidad" class="${sel}">
                        <option value="todas">Todas las unidades</option>
                        ${Object.keys(UNIDADES).map(u => `<option value="${u}" ${estado.unidad === u ? 'selected' : ''}>${u}</option>`).join('')}
                    </select>
                    <select id="srv-a-tecnico" class="${sel}">
                        <option value="todos">Todos los técnicos</option>
                        <option value="sin" ${estado.tecnico === 'sin' ? 'selected' : ''}>Sin técnico</option>
                        ${[...tecnicos].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => `<option value="${esc(id)}" ${estado.tecnico === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}
                    </select>
                    <div class="relative flex-1 min-w-[200px]">
                        <i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs"></i>
                        <input id="srv-a-buscar" type="search" value="${esc(estado.q)}" placeholder="Buscar cliente, dirección, técnico o vendedor..." class="${sel} w-full pl-8">
                    </div>
                    <div class="flex gap-1 p-1 bg-gray-50 dark:bg-white/5 rounded-xl">
                        ${vistaBtn('tabla', 'fa-table-list', 'Tabla')}${vistaBtn('calendario', 'fa-calendar-days', 'Calendario')}
                    </div>
                </div>
                <div id="srv-a-contenido"></div>
            </div>
        </div>`;

    pintarContenido(canvas, transicion === true);

    canvas.querySelectorAll('[data-srv-filtro]').forEach(b => b.addEventListener('click', () => { if (estado.filtro === b.dataset.srvFiltro) return; estado.filtro = b.dataset.srvFiltro; pintar(canvas, true); }));
    canvas.querySelectorAll('[data-srv-vista]').forEach(b => b.addEventListener('click', () => { if (estado.vista === b.dataset.srvVista) return; estado.vista = b.dataset.srvVista; pintar(canvas, true); }));
    canvas.querySelector('#srv-a-unidad').addEventListener('change', (e) => { estado.unidad = e.target.value; pintarContenido(canvas, true); });
    canvas.querySelector('#srv-a-tecnico').addEventListener('change', (e) => { estado.tecnico = e.target.value; pintarContenido(canvas, true); });
    canvas.querySelector('#srv-a-buscar').addEventListener('input', (e) => { estado.q = e.target.value; pintarContenido(canvas); });
}

function pintarContenido(canvas, conSkeleton = false) {
    const cont = canvas.querySelector('#srv-a-contenido');
    if (!cont) return;
    if (conSkeleton && window.RenewSkeleton) {
        const clave = `admin-servicios:${estado.filtro}:${estado.vista}`;
        window.RenewSkeleton.show(cont, estado.vista === 'calendario' ? 'calendar' : 'table', {
            zIndex: 45, clave,
            revisar: () => `admin-servicios:${estado.filtro}:${estado.vista}` === clave && document.body.contains(cont),
        });
    }
    if (calendario) { try { calendario.destroy(); } catch (e) { /* ya destruido */ } calendario = null; }
    const lista = filtrados();
    if (estado.vista === 'calendario') return pintarCalendario(cont, lista, canvas);

    if (!lista.length) {
        cont.innerHTML = `<div class="py-16 text-center text-gray-400"><i class="fa-solid fa-screwdriver-wrench text-4xl mb-3 opacity-40"></i><p class="text-sm font-semibold">No hay servicios en esta vista</p></div>`;
        return;
    }
    const hoy = claveDia(new Date());
    const orden = lista.slice().sort((a, b) => estado.filtro === 'Realizado'
        ? new Date(b.fecha_realizado || b.fecha_programada) - new Date(a.fecha_realizado || a.fecha_programada)
        : new Date(a.fecha_programada) - new Date(b.fecha_programada));

    cont.innerHTML = `
        <div class="overflow-x-auto">
            <table class="w-full text-sm">
                <thead>
                    <tr class="text-left text-[10px] font-black uppercase tracking-wider text-gray-400 border-b border-gray-100 dark:border-white/5">
                        <th class="py-3 px-3">Fecha</th><th class="py-3 px-3">Cliente</th><th class="py-3 px-3">Servicio</th>
                        <th class="py-3 px-3">Técnicos</th><th class="py-3 px-3">Vendedor</th><th class="py-3 px-3">Estado</th>
                        <th class="py-3 px-3 text-center" title="Google Calendar"><i class="fa-brands fa-google"></i></th>
                    </tr>
                </thead>
                <tbody>
                    ${orden.map(s => {
                        const u = UNIDADES[s.unidad] || UNIDADES['Renew Water'];
                        const hecho = s.estado === 'Realizado';
                        const atrasado = !hecho && claveDia(new Date(s.fecha_programada)) < hoy;
                        return `
                        <tr data-srv-id="${esc(s.id)}" class="border-b border-gray-50 dark:border-white/5 hover:bg-gray-50 dark:hover:bg-white/5 cursor-pointer transition-colors">
                            <td class="py-3 px-3 whitespace-nowrap">
                                <p class="font-bold ${atrasado ? 'text-red-500' : 'text-gray-800 dark:text-gray-100'}">${esc(fechaCorta(s.fecha_programada))}</p>
                                <p class="text-xs text-gray-400">${hora(s.fecha_programada)}${atrasado ? ' · Atrasado' : ''}</p>
                            </td>
                            <td class="py-3 px-3 max-w-[260px]">
                                <p class="font-bold text-gray-800 dark:text-gray-100 truncate">${esc(s.cliente?.nombre || '—')}</p>
                                <p class="text-xs text-gray-400 truncate">${esc(s.cliente?.direccion || s.cliente?.telefono || '')}</p>
                            </td>
                            <td class="py-3 px-3 whitespace-nowrap">
                                <span class="inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-lg" style="background:${u.color}1a;color:${u.color}"><i class="fa-solid ${u.icono}"></i>${u.corto}</span>
                                <span class="text-xs text-gray-500 ml-1">${esc(s.tipo)}</span>
                            </td>
                            <td class="py-3 px-3 text-xs ${s.tecnicos?.length ? 'text-gray-600 dark:text-gray-300' : 'text-amber-500 font-bold'}">${s.tecnicos?.length ? s.tecnicos.map(t => esc(t.nombre)).join(', ') : 'Sin técnico'}${hecho ? '' : resumenRespuestas(s.tecnicos, s.por_responder)}</td>
                            <td class="py-3 px-3 text-xs text-gray-500">${esc(s.cliente?.vendedor || '—')}</td>
                            <td class="py-3 px-3">
                                <span class="text-[10px] font-black uppercase px-2 py-1 rounded-full ${hecho ? 'bg-emerald-500/10 text-emerald-500' : 'bg-amber-500/10 text-amber-500'}">${s.estado}</span>
                                ${hecho && s.fecha_realizado ? `<p class="text-[10px] text-gray-400 mt-1">${esc(fechaCorta(s.fecha_realizado))}</p>` : ''}
                            </td>
                            <td class="py-3 px-3 text-center">${s.google_event_id ? '<i class="fa-solid fa-circle-check text-emerald-500" title="En Google Calendar"></i>' : '<i class="fa-regular fa-circle text-gray-300" title="Aún no está en Google Calendar"></i>'}</td>
                        </tr>`;
                    }).join('')}
                </tbody>
            </table>
        </div>`;

    cont.querySelectorAll('[data-srv-id]').forEach(tr => tr.addEventListener('click', () => {
        const s = (estado.datos?.servicios || []).find(x => x.id === tr.dataset.srvId);
        if (s) abrirDetalle(s, refrescar(canvas));
    }));
}

function pintarCalendario(cont, lista, canvas) {
    cont.innerHTML = `<div id="srv-a-cal" class="srv-cal"></div>`;
    if (!window.FullCalendar) {
        cont.innerHTML = '<p class="text-sm text-gray-400 p-6">No se pudo cargar el calendario.</p>';
        return;
    }
    const eventos = lista.map(s => {
        const u = UNIDADES[s.unidad] || UNIDADES['Renew Water'];
        const inicio = new Date(s.fecha_programada);
        const hecho = s.estado === 'Realizado';
        return {
            id: s.id,
            title: `${hecho ? '✓ ' : ''}${s.cliente?.nombre || 'Cliente'} · ${u.corto}`,
            start: inicio,
            end: new Date(inicio.getTime() + (Number(s.duracion_min) || 60) * 60000),
            backgroundColor: hecho ? VERDE : u.color,
            borderColor: hecho ? VERDE : u.color,
        };
    });
    // Instalaciones según la orden de trabajo de cada cliente (todo el día, en morado)
    const q = (estado.q || '').trim().toLowerCase();
    (estado.datos?.instalaciones || [])
        .filter(i => estado.unidad === 'todas' || i.unidad === estado.unidad)
        .filter(i => !q || [i.cliente?.nombre, i.cliente?.direccion, i.representante].join(' ').toLowerCase().includes(q))
        .forEach(i => eventos.push({
            id: i.id,
            title: `🔧 Instalación · ${i.cliente?.nombre || 'Cliente'}${i.horario ? ' (' + i.horario + ')' : ''}`,
            start: i.fecha,
            allDay: true,
            backgroundColor: '#8b5cf6',
            borderColor: '#8b5cf6',
            extendedProps: { orden_url: i.orden_url || '' },
        }));
    calendario = new window.FullCalendar.Calendar(cont.querySelector('#srv-a-cal'), {
        initialView: 'dayGridMonth',
        locale: 'es',
        height: 'auto',
        firstDay: 1,
        headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,listWeek' },
        buttonText: { today: 'Hoy', month: 'Mes', week: 'Semana', list: 'Lista' },
        events: eventos,
        eventClick: (info) => {
            info.jsEvent.preventDefault();
            if (String(info.event.id).startsWith('inst_')) {
                const url = info.event.extendedProps.orden_url;
                if (url) window.open(url, '_blank', 'noopener');
                return;
            }
            const s = (estado.datos?.servicios || []).find(x => x.id === info.event.id);
            if (s) abrirDetalle(s, refrescar(canvas));
        },
    });
    calendario.render();
}
