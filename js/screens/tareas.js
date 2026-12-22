/* ============================================================
   RENEW OS – screens/tareas.js
   Tareas: quién la asigna, quién la recibe, colaboradores, nota, fecha y hora.
   - Admin/CEO crean, editan y eliminan. Completa quien la recibe, quien la asignó o Admin/CEO.
   - Todo pasa por /api/tareas (permisos, WhatsApp y Google Calendar en el servidor).
   - Fechas y horas siempre en hora de Florida.
   ============================================================ */
import { encabezado, chipHead } from '../components/encabezado.js';
import { api, hoja, avatar, CAMPO, esc } from './servicios.js?v=12';
import { estadoRespuesta, resumenRespuestas, preguntaRespuesta, activarRespuesta, tomarEnlace, estilosRespuesta } from '../components/respuesta.js?v=1';

export const COLOR_TAREA = '#6366f1';
const VERDE = '#10b981', ROJO = '#ef4444';
const ZONA = 'America/New_York';
const toast = (msg, type) => import('../components/toast.js').then(m => m.showToast(msg, type)).catch(() => {});
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const hoyFlorida = () => new Date().toLocaleDateString('en-CA', { timeZone: ZONA });
const diaLargo = (dia) => mayus(new Date(dia + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }));
export const horaTarea = (hm) => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`; };
const atrasada = (t) => t.estado === 'Pendiente' && new Date(t.fecha) < new Date();
const colorDe = (t) => (t.estado === 'Completada' ? VERDE : atrasada(t) ? ROJO : COLOR_TAREA);

const estado = { tab: 'Pendiente', papel: 'todas', q: '', datos: null };
const PAPELES = {
    recibo: ['Para mí', (t, yo) => t.para.id === yo],
    asigne: ['Asigné yo', (t, yo) => t.por.id === yo],
    colaboro: ['Colaboro', (t, yo) => t.colaboradores.some(c => c.id === yo)],
};

export async function cargarTareas() {
    estado.datos = await api('/api/tareas');
    return estado.datos.tareas;
}

/* ---------------- Pantalla ---------------- */
export async function renderTareas() {
    const screen = document.getElementById('screen-tareas');
    if (!screen) return;
    if (estado.datos) pintar(screen);
    else screen.innerHTML = cabecera(0) + `<div style="padding:60px 20px;text-align:center;color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin" style="font-size:1.6rem;"></i></div>`;
    try {
        await cargarTareas();
        pintar(screen);
        const id = tomarEnlace('tareas'), t = id && estado.datos.tareas.find(x => x.id === id);
        if (t) abrirDetalleTarea(t, renderTareas);
        else if (id) toast('Esa tarea ya no existe o ya no participas en ella', 'warning');
    } catch (e) {
        console.error('[Tareas]', e);
        screen.innerHTML = cabecera(0) + `
            <div style="padding:50px 24px;text-align:center;color:var(--text-muted);">
                <i class="fa-solid fa-triangle-exclamation" style="font-size:2.4rem;color:${ROJO};margin-bottom:12px;"></i>
                <p style="font-weight:800;margin:0 0 6px;color:var(--text-primary);">No se pudieron cargar las tareas</p>
                <p style="font-size:0.8rem;margin:0 0 16px;">${esc(e.message)}</p>
                <button id="tar-reintentar" style="padding:12px 20px;border:none;border-radius:14px;background:${COLOR_TAREA};color:#fff;font-weight:800;cursor:pointer;">Reintentar</button>
            </div>`;
        document.getElementById('tar-reintentar')?.addEventListener('click', renderTareas);
    }
}

const cabecera = (n) => encabezado({
    titulo: 'Tareas', subtitulo: 'Lo que hay que hacer, quién y cuándo',
    icono: 'fa-list-check', color: COLOR_TAREA, derecha: chipHead(`${n} pendiente${n !== 1 ? 's' : ''}`, n > 0),
});

function filtradas() {
    const q = estado.q.trim().toLowerCase(), yo = estado.datos.yo;
    return estado.datos.tareas.filter(t => t.estado === estado.tab
        && (estado.papel === 'todas' || PAPELES[estado.papel][1](t, yo))
        && (!q || [t.nota, t.cliente?.nombre, t.por.nombre, t.para.nombre, ...t.colaboradores.map(c => c.nombre)].join(' ').toLowerCase().includes(q)));
}

function pintar(screen) {
    const todas = estado.datos.tareas;
    const pend = todas.filter(t => t.estado === 'Pendiente').length;
    const tab = (key, label, n, color) => {
        const on = estado.tab === key;
        return `<button data-tab="${key}" style="flex:1;padding:11px 6px;border-radius:14px;border:none;background:${on ? color : 'transparent'};color:${on ? '#fff' : 'var(--text-muted)'};font-size:0.8rem;font-weight:900;cursor:pointer;">${label} <span style="opacity:.75;">${n}</span></button>`;
    };
    screen.innerHTML = `
        ${cabecera(pend)}
        <div class="rs-body" style="padding:16px 16px 110px;width:100%;box-sizing:border-box;">
            ${estado.datos.puedeCrear ? `
            <button id="tar-nueva" style="width:100%;min-height:50px;margin-bottom:14px;border:none;border-radius:16px;background:linear-gradient(135deg,#818cf8,#4f46e5);color:#fff;font-weight:900;font-size:0.85rem;display:flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 8px 20px rgba(79,70,229,0.3);cursor:pointer;">
                <i class="fa-solid fa-plus"></i> Nueva tarea
            </button>` : ''}
            <div style="display:flex;gap:4px;padding:4px;background:var(--surface);border:1px solid var(--border);border-radius:18px;margin-bottom:12px;">
                ${tab('Pendiente', 'Pendientes', pend, COLOR_TAREA)}${tab('Completada', 'Completadas', todas.length - pend, VERDE)}
            </div>
            <div style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin-bottom:12px;">
                ${Object.entries(PAPELES).map(([k, [label]]) => {
                    const on = estado.papel === k;
                    return `<button data-papel="${k}" style="padding:8px 12px;border-radius:99px;border:1.5px solid ${on ? COLOR_TAREA : 'var(--border)'};background:${on ? COLOR_TAREA + '1f' : 'var(--surface)'};color:${on ? COLOR_TAREA : 'var(--text-muted)'};font-size:0.72rem;font-weight:800;cursor:pointer;white-space:nowrap;">${label}</button>`;
                }).join('')}
            </div>
            <div style="position:relative;margin-bottom:14px;">
                <i class="fa-solid fa-magnifying-glass" style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:0.85rem;"></i>
                <input id="tar-buscar" type="search" placeholder="Buscar nota o persona..." autocomplete="off" value="${esc(estado.q)}"
                    style="width:100%;padding:12px 14px 12px 40px;border-radius:14px;border:1.5px solid var(--border);background:var(--surface);color:var(--text-primary);font-size:0.85rem;font-weight:600;box-sizing:border-box;outline:none;">
            </div>
            <div id="tar-lista"></div>
        </div>`;
    const lista = document.getElementById('tar-lista');
    const pintarLista = () => { lista.innerHTML = htmlLista(filtradas()); };
    pintarLista();
    document.getElementById('tar-nueva')?.addEventListener('click', () => abrirFormularioTarea(renderTareas));
    screen.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { estado.tab = b.dataset.tab; pintar(screen); }));
    screen.querySelectorAll('[data-papel]').forEach(b => b.addEventListener('click', () => { // tocar el activo lo quita
        estado.papel = estado.papel === b.dataset.papel ? 'todas' : b.dataset.papel; pintar(screen);
    }));
    document.getElementById('tar-buscar').addEventListener('input', (e) => { estado.q = e.target.value; pintarLista(); });
    lista.addEventListener('click', (e) => {
        const t = estado.datos.tareas.find(x => x.id === e.target.closest('[data-tarea]')?.dataset.tarea);
        if (t) abrirDetalleTarea(t, renderTareas);
    });
}

function htmlLista(lista) {
    if (!lista.length) return `<div style="text-align:center;padding:50px 20px;color:var(--text-muted);opacity:0.6;">
        <i class="fa-solid fa-list-check" style="font-size:2.6rem;margin-bottom:14px;"></i>
        <p style="font-weight:900;text-transform:uppercase;font-size:0.75rem;letter-spacing:1px;">${estado.q || estado.papel !== 'todas' ? 'Sin resultados' : estado.tab === 'Pendiente' ? 'No hay tareas pendientes' : 'Aún no hay tareas completadas'}</p></div>`;
    const hoy = hoyFlorida();
    const grupos = new Map();
    const orden = estado.tab === 'Pendiente' ? lista : [...lista].sort((a, b) => String(b.fecha_completada).localeCompare(String(a.fecha_completada)));
    for (const t of orden) {
        const g = estado.tab === 'Completada' ? 'Completadas' : atrasada(t) ? 'Atrasadas' : t.dia === hoy ? 'Hoy' : diaLargo(t.dia);
        if (!grupos.has(g)) grupos.set(g, []);
        grupos.get(g).push(t);
    }
    return [...grupos].map(([g, ts]) => `<p style="font-size:0.66rem;font-weight:900;text-transform:uppercase;letter-spacing:1.2px;margin:16px 4px 8px;color:${g === 'Atrasadas' ? ROJO : 'var(--text-muted)'};">${esc(g)} <span style="opacity:.6;">· ${ts.length}</span></p>${ts.map(t => tarjeta(t)).join('')}`).join('');
}

function tarjeta(t, enCliente = false) {
    const c = colorDe(t);
    return `
        <div data-tarea="${esc(t.id)}" style="background:var(--surface);border:1px solid var(--border);border-left:4px solid ${c};border-radius:18px;padding:13px 14px;margin-bottom:10px;cursor:pointer;">
            <div style="display:flex;align-items:flex-start;gap:12px;">
                <p style="flex:1;min-width:0;font-size:0.9rem;font-weight:800;color:var(--text-primary);margin:0;line-height:1.4;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">${esc(t.nota)}</p>
                <div style="text-align:right;flex-shrink:0;">
                    <p style="font-size:0.8rem;font-weight:900;color:${c};margin:0;">${horaTarea(t.hora)}</p>
                    <p style="font-size:0.64rem;font-weight:800;color:var(--text-muted);margin:2px 0 0;">${new Date(t.dia + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</p>
                </div>
            </div>
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-top:10px;font-size:0.72rem;font-weight:700;color:var(--text-muted);">
                ${avatar(t.para.nombre, 24)}<span style="color:var(--text-primary);">${esc(t.para.nombre)}</span>
                <span>· asignó ${esc(t.por.nombre)}</span>
                ${t.cliente && !enCliente ? `<span><i class="fa-solid fa-address-card"></i> ${esc(t.cliente.nombre)}</span>` : ''}
                ${t.colaboradores.length ? `<span title="${esc(t.colaboradores.map(x => x.nombre).join(', '))}"><i class="fa-solid fa-user-group"></i> ${t.colaboradores.length}</span>` : ''}
            </div>
            ${t.estado === 'Pendiente' ? resumenRespuestas([t.para, ...t.colaboradores], t.por_responder) : ''}
        </div>`;
}

/* ---------------- Detalle ---------------- */
const boton = (id, html, estilo) => `<button id="${id}" type="button" style="flex:1;min-width:120px;min-height:48px;border-radius:14px;border:none;font-size:0.84rem;font-weight:900;font-family:inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;${estilo}">${html}</button>`;

function avisarFaltantes(out) {
    if (out.sin_vinculo) toast('La tarea se asignó, pero no quedó vinculada al cliente: falta ejecutar supabase_tareas_cliente.sql en Supabase.', 'warning');
    if (out.whatsapp === false) toast('Se guardó, pero no se pudo enviar el WhatsApp. Revisa el flujo de Tareas en n8n.', 'warning');
    if (out.sin_telefono?.length) toast(`Sin teléfono, no recibe WhatsApp: ${out.sin_telefono.map(esc).join(', ')}`, 'warning');
    if (out.sin_correo?.length) toast(`Sin correo, no recibe la invitación: ${out.sin_correo.map(esc).join(', ')}`, 'warning');
}

export function abrirDetalleTarea(t, alCambiar) {
    estilosRespuesta();
    const c = colorDe(t);
    const persona = (rol, p) => `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;">${avatar(p.nombre, 34)}<div style="min-width:0;"><p style="margin:0;font-size:0.86rem;font-weight:800;color:var(--text-primary);">${esc(p.nombre)}</p><p style="margin:1px 0 0;font-size:0.7rem;font-weight:700;color:var(--text-muted);">${rol}</p>${estadoRespuesta(p.respuesta)}</div></div>`;
    const hecha = t.estado === 'Completada';
    const cuerpo = `
        ${t.por_responder ? `<div style="margin-bottom:14px;">${preguntaRespuesta('¿Aceptas esta tarea?', `${t.por_responder.por || t.por.nombre} te la asignó`)}</div>` : ''}
        <span style="display:inline-block;padding:5px 11px;border-radius:99px;background:${c}1f;color:${c};font-size:0.7rem;font-weight:900;margin-bottom:12px;">${hecha ? 'Completada' : atrasada(t) ? 'Atrasada' : 'Pendiente'}</span>
        <p style="margin:0 0 16px;font-size:1rem;font-weight:700;line-height:1.5;color:var(--text-primary);white-space:pre-wrap;overflow-wrap:anywhere;">${esc(t.nota)}</p>
        <p style="margin:0 0 14px;font-size:0.86rem;font-weight:800;color:var(--text-primary);"><i class="fa-regular fa-calendar" style="color:${c};width:20px;"></i> ${esc(diaLargo(t.dia))}, ${horaTarea(t.hora)} <span style="font-weight:600;font-size:0.72rem;color:var(--text-muted);">hora de Florida</span></p>
        ${t.cliente ? `<p style="margin:0 0 14px;font-size:0.86rem;font-weight:800;color:var(--text-primary);"><i class="fa-solid fa-address-card" style="color:${c};width:20px;"></i> ${esc(t.cliente.nombre)}</p>` : ''}
        <div style="border-top:1px solid var(--border);padding-top:8px;">
            ${persona('Recibe la tarea', t.para)}${persona('La asignó', t.por)}${t.colaboradores.map(p => persona('Colaborador', p)).join('')}
        </div>
        ${hecha ? `<p style="margin:12px 0 0;font-size:0.78rem;font-weight:700;color:${VERDE};"><i class="fa-solid fa-circle-check"></i> La completó ${esc(t.completada_por)} el ${new Date(t.fecha_completada).toLocaleString('es-ES', { timeZone: ZONA, day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true })}</p>` : ''}`;
    const suave = 'background:rgba(148,163,184,0.15);color:var(--text-primary);';
    const botones = [
        t.puede_completar ? (hecha ? boton('tar-d-reabrir', '<i class="fa-solid fa-rotate-left"></i> Reabrir', suave) : boton('tar-d-completar', '<i class="fa-solid fa-check"></i> Completar', `background:${VERDE};color:#fff;`)) : '',
        t.puede_gestionar && !hecha ? boton('tar-d-editar', '<i class="fa-solid fa-pen"></i> Editar', suave) : '',
        t.puede_gestionar ? boton('tar-d-eliminar', '<i class="fa-solid fa-trash"></i> Eliminar', `background:${ROJO}1a;color:${ROJO};`) : '',
    ].join('');
    const { el, cerrar } = hoja('tar-detalle', 'Tarea', cuerpo, botones ? `<div style="display:flex;flex-wrap:wrap;gap:8px;">${botones}</div>` : '');
    const accion = async (metodo, ruta, ok) => {
        el.querySelectorAll('.srv-pie button').forEach(b => { b.disabled = true; b.style.opacity = '.6'; });
        try {
            const out = await api(ruta, { method: metodo });
            cerrar();
            toast(ok, 'success');
            avisarFaltantes(out);
            await alCambiar?.();
        } catch (e) {
            toast(e.message, 'error');
            el.querySelectorAll('.srv-pie button').forEach(b => { b.disabled = false; b.style.opacity = '1'; });
        }
    };
    const url = `/api/tareas/${encodeURIComponent(t.id)}`;
    activarRespuesta(el, url + '/responder', () => { cerrar(); return alCambiar?.(); });
    el.querySelector('#tar-d-completar')?.addEventListener('click', () => accion('POST', url + '/completar', 'Tarea completada'));
    el.querySelector('#tar-d-reabrir')?.addEventListener('click', () => accion('POST', url + '/reabrir', 'Tarea reabierta'));
    el.querySelector('#tar-d-editar')?.addEventListener('click', () => { cerrar(); abrirFormularioTarea(alCambiar, t); });
    el.querySelector('#tar-d-eliminar')?.addEventListener('click', () => {
        if (window.confirm('¿Eliminar esta tarea? Se quita del calendario y se avisa a los participantes.')) accion('DELETE', url, 'Tarea eliminada');
    });
}

/* ---------------- Tareas de un cliente (en su ficha) ---------------- */
export async function pintarTareasCliente(cont, cliente) {
    let datos;
    try { datos = await api(`/api/tareas?cliente=${encodeURIComponent(cliente.id)}`); } catch (e) {
        cont.innerHTML = `<p style="margin:0;font-size:0.8rem;color:var(--text-muted);">No se pudieron cargar las tareas: ${esc(e.message)}</p>`;
        return;
    }
    const recargar = () => (cont.isConnected ? pintarTareasCliente(cont, cliente) : null);
    // Quien no puede asignar y no participa en ninguna no ve el campo
    cont.closest('[data-tareas-cliente]').style.display = datos.puedeCrear || datos.tareas.length ? '' : 'none';
    const pendientes = datos.tareas.filter(t => t.estado === 'Pendiente'), hechas = datos.tareas.filter(t => t.estado !== 'Pendiente').reverse();
    cont.innerHTML = `
        ${[...pendientes, ...hechas].map(t => tarjeta(t, true)).join('')}
        ${datos.puedeCrear ? `<button type="button" data-nueva-tarea style="width:100%;min-height:48px;border:1.5px dashed ${COLOR_TAREA};border-radius:14px;background:${COLOR_TAREA}14;color:${COLOR_TAREA};font-size:0.86rem;font-weight:800;font-family:inherit;cursor:pointer;"><i class="fa-solid fa-plus"></i> Asignar tarea</button>` : ''}`;
    cont.onclick = (e) => {
        if (e.target.closest('[data-nueva-tarea]')) return abrirFormularioTarea(recargar, null, cliente);
        const t = datos.tareas.find(x => x.id === e.target.closest('[data-tarea]')?.dataset.tarea);
        if (t) abrirDetalleTarea(t, recargar);
    };
}

/* ---------------- Formulario ---------------- */
// cliente: { id, nombre } cuando se crea desde su ficha
export async function abrirFormularioTarea(alCambiar, tarea = null, cliente = tarea?.cliente || null) {
    let personas, yo;
    try { ({ personas, yo } = await api('/api/tareas/personas')); } catch (e) { toast('No se pudo cargar el equipo: ' + e.message, 'error'); return; }
    // Si alguien que ya participa fue desactivado, se conserva en la lista
    for (const p of tarea ? [tarea.para, ...tarea.colaboradores] : []) if (!personas.some(x => x.id === p.id)) personas.push({ ...p, rol: 'Inactivo', tel: true, email: true });
    const por = tarea ? tarea.por.id : yo;
    const sel = { para: tarea?.para.id || '', colabs: new Set((tarea?.colaboradores || []).map(c => c.id)) };
    const titulo = (n, icono, t, extra = '') => `<div style="display:flex;align-items:center;gap:10px;margin:0 0 10px;"><span style="width:26px;height:26px;border-radius:9px;background:${COLOR_TAREA}1f;color:${COLOR_TAREA};display:flex;align-items:center;justify-content:center;font-size:0.72rem;flex-shrink:0;"><i class="fa-solid ${icono}"></i></span><span style="font-size:0.78rem;font-weight:900;color:var(--text-primary);">${n}. ${t}</span>${extra}</div>`;
    const selector = (k, ph) => `<div data-elegidos="${k}" style="display:flex;flex-wrap:wrap;gap:6px;"></div><input data-buscar="${k}" type="search" autocomplete="off" placeholder="${ph}" style="${CAMPO}margin-top:6px;"><div data-lista="${k}" class="srv-lista-cli" style="max-height:176px;"></div>`;
    const cuerpo = `
        <section style="margin-bottom:22px;">${titulo(1, 'fa-user', '¿Quién la recibe?')}${selector('para', 'Buscar persona...')}</section>
        <section style="margin-bottom:22px;">${titulo(2, 'fa-user-group', 'Colaboradores', '<span style="margin-left:auto;font-size:0.68rem;font-weight:700;color:var(--text-muted);">Opcional</span>')}${selector('colabs', 'Buscar colaboradores...')}</section>
        <section style="margin-bottom:22px;">${titulo(3, 'fa-align-left', 'Nota')}<textarea id="tar-f-nota" rows="4" maxlength="2000" placeholder="Qué hay que hacer..." style="${CAMPO}resize:vertical;">${esc(tarea?.nota || '')}</textarea></section>
        <section>${titulo(4, 'fa-calendar-day', 'Fecha y hora')}
            <div style="display:flex;gap:10px;">
                <input id="tar-f-fecha" type="date" aria-label="Fecha" value="${tarea?.dia || ''}" style="${CAMPO}flex:1.3;min-width:0;">
                <input id="tar-f-hora" type="time" aria-label="Hora" value="${tarea?.hora || ''}" style="${CAMPO}flex:1;min-width:0;">
            </div>
            <p id="tar-f-fecha-txt" style="font-size:0.74rem;font-weight:700;color:${COLOR_TAREA};margin:8px 2px 0;">Hora de Florida</p>
        </section>`;
    const { el, cerrar } = hoja('tar-form', tarea ? 'Editar tarea' : 'Nueva tarea', cuerpo,
        `<div style="display:flex;">${boton('tar-f-guardar', `<i class="fa-solid fa-check"></i> ${tarea ? 'Guardar cambios' : 'Asignar tarea'}`, 'min-height:52px;background:linear-gradient(135deg,#818cf8,#4f46e5);color:#fff;')}</div>`,
        cliente ? `Cliente: ${esc(cliente.nombre || 'Sin nombre')}` : 'Los participantes reciben WhatsApp e invitación de calendario');
    const $ = (q) => el.querySelector(q);

    const pintarSelector = (k) => {
        const q = $(`[data-buscar="${k}"]`).value.trim().toLowerCase();
        const esta = (id) => (k === 'para' ? sel.para === id : sel.colabs.has(id));
        const excluida = (id) => k === 'colabs' && (id === sel.para || id === por); // ya participan
        const elegidas = personas.filter(p => esta(p.id));
        $(`[data-elegidos="${k}"]`).innerHTML = elegidas.map(p => `<button type="button" data-quitar="${esc(p.id)}" aria-label="Quitar a ${esc(p.nombre)}" style="display:inline-flex;align-items:center;gap:7px;padding:5px 11px 5px 5px;border-radius:99px;border:1.5px solid ${COLOR_TAREA};background:${COLOR_TAREA}1a;color:${COLOR_TAREA};font-size:0.78rem;font-weight:800;font-family:inherit;cursor:pointer;">${avatar(p.nombre, 24)}${esc(p.nombre)} <i class="fa-solid fa-xmark"></i></button>`).join('');
        // La lista se cierra al elegir quién recibe
        const ver = k === 'para' && sel.para ? [] : personas.filter(p => !esta(p.id) && !excluida(p.id) && (!q || `${p.nombre} ${p.rol}`.toLowerCase().includes(q)));
        $(`[data-buscar="${k}"]`).style.display = k === 'para' && sel.para ? 'none' : '';
        const lista = $(`[data-lista="${k}"]`);
        lista.style.display = k === 'para' && sel.para ? 'none' : '';
        lista.innerHTML = ver.map(p => `<button type="button" data-elegir="${esc(p.id)}" style="width:100%;display:flex;align-items:center;gap:10px;padding:9px 12px;border:none;border-bottom:1px solid var(--border);background:transparent;cursor:pointer;text-align:left;font-family:inherit;">${avatar(p.nombre, 30)}<span style="flex:1;min-width:0;"><span style="display:block;font-size:0.84rem;font-weight:800;color:var(--text-primary);">${esc(p.nombre)}${p.id === yo ? ' (yo)' : ''}</span><span style="display:block;font-size:0.68rem;font-weight:700;color:var(--text-muted);">${esc(p.rol)}${p.tel ? '' : ' · sin teléfono'}${p.email ? '' : ' · sin correo'}</span></span></button>`).join('')
            || '<p style="margin:0;padding:14px;font-size:0.8rem;color:var(--text-muted);text-align:center;">Nadie más con ese nombre</p>';
    };
    ['para', 'colabs'].forEach(k => {
        pintarSelector(k);
        $(`[data-buscar="${k}"]`).addEventListener('input', () => pintarSelector(k));
        const cambiar = (id, on) => {
            if (k === 'para') { sel.para = on ? id : ''; sel.colabs.delete(id); } else if (on) sel.colabs.add(id); else sel.colabs.delete(id);
            $(`[data-buscar="${k}"]`).value = '';
            pintarSelector('para'); pintarSelector('colabs');
        };
        $(`[data-lista="${k}"]`).addEventListener('click', (e) => { const b = e.target.closest('[data-elegir]'); if (b) cambiar(b.dataset.elegir, true); });
        $(`[data-elegidos="${k}"]`).addEventListener('click', (e) => { const b = e.target.closest('[data-quitar]'); if (b) cambiar(b.dataset.quitar, false); });
    });
    const textoFecha = () => {
        const d = $('#tar-f-fecha').value, h = $('#tar-f-hora').value;
        $('#tar-f-fecha-txt').textContent = d && h ? `${diaLargo(d)}, ${horaTarea(h)} · hora de Florida` : 'Hora de Florida';
    };
    $('#tar-f-fecha').addEventListener('input', textoFecha);
    $('#tar-f-hora').addEventListener('input', textoFecha);
    textoFecha();

    $('#tar-f-guardar').addEventListener('click', async () => {
        const datos = { nota: $('#tar-f-nota').value.trim(), fecha: $('#tar-f-fecha').value, hora: $('#tar-f-hora').value, asignada_a: sel.para, colaborador_ids: [...sel.colabs], ...(!tarea && cliente ? { cliente_id: cliente.id } : {}) };
        if (!datos.asignada_a) return toast('Elige quién recibe la tarea', 'error');
        if (!datos.nota) return toast('Escribe la nota de la tarea', 'error');
        if (!datos.fecha || !datos.hora) return toast('Elige la fecha y la hora', 'error');
        const b = $('#tar-f-guardar'), html = b.innerHTML;
        b.disabled = true; b.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
        try {
            const out = await api(tarea ? `/api/tareas/${encodeURIComponent(tarea.id)}` : '/api/tareas', { method: tarea ? 'PUT' : 'POST', body: JSON.stringify(datos) });
            cerrar();
            toast(tarea ? 'Tarea actualizada' : 'Tarea asignada', 'success');
            avisarFaltantes(out);
            await alCambiar?.();
        } catch (e) { toast(e.message, 'error'); b.disabled = false; b.innerHTML = html; }
    });
}
