// Kanban de Renew OS. La estructura se crea una vez; cada cambio repinta solo las tarjetas y
// conserva dónde estaba el usuario (posición, columna, búsqueda y filtros).
const CSS = `
.kb{--k-s:#fff;--k-col:#e6ebf1;--k-b:#dde4ec;--k-t:#0f172a;--k-t2:#475569;--k-m:#64748b;--k-ac:#0b8f7c;--k-r:#dc2626;--k-n:#b45309;height:100%;min-height:500px;display:flex;flex-direction:column;gap:14px;color:var(--k-t);font-family:inherit;}
html.dark .kb{--k-s:#141b28;--k-col:#0d1320;--k-b:rgba(255,255,255,.09);--k-t:#f1f5f9;--k-t2:#cbd5e1;--k-m:#94a3b8;--k-ac:#2ee6cb;--k-r:#f87171;--k-n:#fbbf24;}
.kb *,.kb-menu *,.kb-aviso *{box-sizing:border-box;}
.kb button,.kb-menu button,.kb-aviso button{font-family:inherit;cursor:pointer;}
.kb button:focus-visible,.kb-tarjeta:focus-visible,.kb-menu button:focus-visible{outline:2px solid #00dfbf;outline-offset:2px;}
.kb-barra{display:flex;flex-wrap:wrap;align-items:center;gap:10px;}
.kb-pips{display:flex;gap:4px;padding:4px;border-radius:14px;background:var(--k-col);overflow-x:auto;scrollbar-width:none;max-width:100%;}
.kb-pips button{height:36px;padding:0 15px;border:0;border-radius:11px;background:transparent;color:var(--k-m);font-size:.8rem;font-weight:800;white-space:nowrap;display:flex;align-items:center;gap:8px;}
.kb-pips button[aria-pressed=true]{background:var(--k-s);color:var(--k-t);box-shadow:0 1px 4px rgba(15,23,42,.13);}
.kb-pips i{width:9px;height:9px;border-radius:50%;background:var(--c);}
.kb-hueco{flex:1;}
.kb-buscar{position:relative;width:250px;max-width:100%;}
.kb-buscar i{position:absolute;left:13px;top:50%;transform:translateY(-50%);font-size:.78rem;color:var(--k-m);pointer-events:none;}
.kb-buscar input,.kb-resp{height:42px;width:100%;border:1.5px solid var(--k-b);border-radius:13px;background:var(--k-s);color:var(--k-t);font-family:inherit;font-size:.82rem;font-weight:600;outline:none;}
.kb-buscar input{padding:0 12px 0 35px;}
.kb-resp{width:auto;max-width:210px;padding:0 10px;}
.kb-buscar input:focus,.kb-resp:focus{border-color:#00dfbf;box-shadow:0 0 0 3px rgba(0,223,191,.17);}
.kb-prob{height:42px;padding:0 13px;border:1.5px solid var(--k-b);border-radius:13px;background:var(--k-s);color:var(--k-r);font-size:.8rem;font-weight:800;white-space:nowrap;}
.kb-prob[aria-pressed=true]{background:rgba(239,68,68,.13);border-color:var(--k-r);}
.kb-ruta{display:flex;gap:6px;overflow-x:auto;padding:2px;scrollbar-width:none;flex-shrink:0;}
.kb-ruta button{flex:1 0 116px;min-width:0;min-height:52px;padding:7px 10px;border:1.5px solid var(--k-b);border-radius:13px;background:var(--k-s);color:var(--k-t2);text-align:left;display:flex;align-items:center;gap:8px;transition:border-color .15s,background .15s,transform .15s;}
.kb-ruta b{min-width:24px;height:24px;padding:0 6px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:.74rem;font-weight:900;background:rgba(148,163,184,.2);color:var(--k-m);}
.kb-ruta .con b{background:color-mix(in srgb,var(--c) 18%,transparent);color:var(--k-t);}
.kb-ruta span{font-size:.7rem;font-weight:800;line-height:1.2;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;}
.kb-ruta .visible{border-color:color-mix(in srgb,var(--c) 60%,transparent);}
.kb-ruta .encima,.kb-ruta button:hover{border-color:var(--c);}
.kb-ruta .encima{background:color-mix(in srgb,var(--c) 22%,var(--k-s));transform:scale(1.04);}
.kb-tablero{flex:1;min-height:0;display:flex;gap:12px;overflow-x:auto;overflow-y:hidden;padding-bottom:6px;scrollbar-width:thin;scrollbar-color:rgba(100,116,139,.45) transparent;}
.kb-col{flex:0 0 286px;display:flex;flex-direction:column;min-height:0;border-radius:18px;background:var(--k-col);border:2px solid transparent;transition:border-color .12s,background .12s;}
.kb-col.encima{border-color:var(--c);background:color-mix(in srgb,var(--c) 11%,var(--k-col));}
.kb-col.destello{animation:kbDestello 1.2s;}
@keyframes kbDestello{30%{border-color:var(--c);}}
.kb-cab{min-height:48px;display:flex;align-items:center;gap:9px;padding:12px 12px 10px 14px;}
.kb-cab>i{width:10px;height:10px;border-radius:50%;background:var(--c);flex-shrink:0;}
.kb-cab h3{flex:1;min-width:0;margin:0;font-size:.86rem;font-weight:800;color:var(--k-t);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.kb-cab span{padding:2px 9px;border-radius:99px;background:var(--k-s);font-size:.74rem;font-weight:900;color:var(--k-t2);}
.kb-cab button{width:26px;height:26px;border:0;border-radius:8px;background:transparent;color:var(--k-m);font-size:.66rem;opacity:.55;}
.kb-cab button:hover,.kb-cab button:focus-visible{opacity:1;background:var(--k-s);}
.kb-lista{flex:1;min-height:0;overflow-y:auto;padding:2px 9px 12px;display:flex;flex-direction:column;gap:9px;scrollbar-width:thin;scrollbar-color:rgba(100,116,139,.35) transparent;}
.kb-vacio{border:2px dashed var(--k-b);border-radius:14px;padding:24px 12px;text-align:center;font-size:.76rem;font-weight:600;color:var(--k-m);}
.kb-tarjeta{flex-shrink:0;padding:12px 12px 10px;border:1px solid var(--k-b);border-left:4px solid var(--c);border-radius:14px;background:var(--k-s);cursor:grab;transition:box-shadow .15s,transform .15s;}
.kb-tarjeta:hover{box-shadow:0 8px 22px rgba(15,23,42,.14);transform:translateY(-1px);}
.kb-tarjeta.arrastrando{opacity:.35;}
.kb-tarjeta.movida{animation:kbMovida 1.8s;}
@keyframes kbMovida{0%,45%{box-shadow:0 0 0 3px var(--c);}}
.kb-arriba{display:flex;align-items:flex-start;gap:6px;}
.kb-arriba h4{flex:1;min-width:0;margin:0;font-size:.9rem;font-weight:800;line-height:1.25;color:var(--k-t);overflow-wrap:anywhere;}
.kb-mas{width:30px;height:28px;margin:-4px -5px 0 0;border:0;border-radius:9px;background:transparent;color:var(--k-m);font-size:.85rem;flex-shrink:0;}
.kb-mas:hover{background:rgba(148,163,184,.2);color:var(--k-t);}
.kb-dir{margin:4px 0 0;font-size:.74rem;font-weight:500;color:var(--k-m);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.kb-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;}
.kb-chips>*{padding:3px 8px;border:0;border-radius:7px;font-size:.68rem;font-weight:800;background:rgba(148,163,184,.17);color:var(--k-t2);}
.kb-chips .rojo{background:rgba(239,68,68,.13);color:var(--k-r);}
.kb-chips .ambar{background:rgba(245,158,11,.16);color:var(--k-n);}
.kb-chips .verde{background:rgba(5,213,100,.14);color:var(--k-ac);}
.kb-prog{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:.7rem;font-weight:700;color:var(--k-m);}
.kb-prog div{flex:1;height:5px;border-radius:9px;background:rgba(148,163,184,.27);overflow:hidden;}
.kb-prog div i{display:block;height:100%;border-radius:9px;background:var(--c);}
.kb-prog.lista{color:var(--k-ac);}
.kb-pie{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:.74rem;font-weight:700;color:var(--k-t2);}
.kb-av{width:25px;height:25px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:.64rem;font-weight:900;background:rgba(0,223,191,.17);color:var(--k-ac);}
.kb-pie>span:nth-child(2){flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.kb-pie time{font-size:.7rem;font-weight:600;color:var(--k-m);white-space:nowrap;}
.kb-ver{width:100%;height:36px;border:0;border-radius:11px;background:var(--k-s);color:var(--k-t2);font-size:.76rem;font-weight:800;flex-shrink:0;}
.kb-menu{position:fixed;z-index:2147483647;width:252px;max-height:min(430px,calc(100vh - 20px));overflow-y:auto;padding:7px;border-radius:16px;background:#fff;color:#0f172a;border:1px solid #dde4ec;box-shadow:0 20px 50px rgba(15,23,42,.28);}
html.dark .kb-menu{background:#1b2434;color:#f1f5f9;border-color:rgba(255,255,255,.12);}
.kb-menu p{margin:7px 9px 5px;font-size:.7rem;font-weight:800;color:#64748b;}
html.dark .kb-menu p{color:#94a3b8;}
.kb-menu button{width:100%;min-height:36px;padding:7px 9px;border:0;border-radius:10px;background:transparent;color:inherit;font-size:.8rem;font-weight:700;text-align:left;display:flex;align-items:center;gap:9px;}
.kb-menu button:hover:not(:disabled){background:rgba(148,163,184,.18);}
.kb-menu button:disabled{opacity:.5;cursor:default;}
.kb-menu button i{width:14px;text-align:center;font-size:.76rem;}
.kb-menu .punto{width:9px;height:9px;margin:0 2px;border-radius:50%;background:var(--c);}
.kb-menu hr{margin:6px 4px;border:0;border-top:1px solid rgba(148,163,184,.3);}
.kb-menu .rojo{color:#dc2626;}
html.dark .kb-menu .rojo{color:#f87171;}
.kb-aviso{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:2147483647;max-width:calc(100vw - 24px);display:flex;align-items:center;gap:14px;padding:11px 12px 11px 18px;border-radius:15px;background:#0f172a;color:#fff;font-size:.83rem;font-weight:700;box-shadow:0 16px 40px rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.12);}
.kb-aviso button{height:34px;padding:0 14px;border:0;border-radius:10px;background:#00dfbf;color:#04201c;font-size:.8rem;font-weight:900;}
@media (prefers-reduced-motion:reduce){.kb *{animation:none!important;transition:none!important;}}
@media (max-width:767px){.kb-hueco{display:none;}.kb-buscar{width:100%;}.kb-col{flex-basis:min(82vw,96%);}}
`;
const FIN = 'Completado';
const VERDE = '#05b46a';
const TOPE = 25; // finalizados visibles antes de "Ver más"
const LLAVE = 'rs_kanban_pipeline';

const vista = { busca: '', resp: '', problemas: false, todosFin: false, movidos: new Map(), arrastra: null, menu: null, x: {} };
let ctx = null; // { canvas, pipelines, fases, pipId, getDB, guardar, abrir, borrar, renombrar, verProblema, mover }
let raiz = null, avisoTimer = null, colas = new Map();

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ids = (v) => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
const lleno = (v) => !!v && v !== 'No subido' && v !== 'No provisto';
const persona = (u) => (u ? `${u.nombre || ''} ${u.apellido || ''}`.trim() : '');
const fecha = (v) => { const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? `${v}T12:00:00` : v); return v && !isNaN(d) ? d : null; };
const corta = (d) => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
const dias = (d) => Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
const proyecto = (id) => (ctx.getDB().Proyectos_Dinamicos || []).find(p => String(p.id) === String(id));

/** Pipeline que se vio la última vez, para volver a él al recargar la página. */
export const pipelineGuardado = () => localStorage.getItem(LLAVE);

/** Marca un proyecto para resaltarlo y llevarlo arriba de su columna la próxima vez que se pinte. */
export const marcarMovido = (id) => vista.movidos.set(String(id), { t: Date.now(), nuevo: true });

export function renderKanban(opciones) {
    ctx = opciones;
    localStorage.setItem(LLAVE, ctx.pipId);
    if (!document.getElementById('kb-estilos')) {
        const st = document.createElement('style');
        st.id = 'kb-estilos';
        st.textContent = CSS;
        document.head.appendChild(st);
        // Lo que cambien otras personas aparece solo, sin mover al usuario de lugar
        window.addEventListener('db_synced', () => { if (raiz?.isConnected && !vista.arrastra && !vista.menu) pintar(); });
    }
    const nuevo = !raiz?.isConnected || raiz.parentElement !== ctx.canvas;
    const x = vista.x[ctx.pipId] || 0;
    if (nuevo) montar();
    pintar();
    if (nuevo) raiz.querySelector('.kb-tablero').scrollLeft = x; // al volver de otra sección
}

function montar() {
    ctx.canvas.innerHTML = `<div class="kb">
        <div class="kb-barra">
            <div class="kb-pips" role="group" aria-label="Unidad"></div>
            <div class="kb-hueco"></div>
            <button type="button" class="kb-prob" hidden></button>
            <select class="kb-resp" aria-label="Filtrar por representante"></select>
            <div class="kb-buscar"><i class="fa-solid fa-magnifying-glass"></i><input type="search" id="kanban-search" placeholder="Buscar cliente, teléfono..." aria-label="Buscar proyecto" autocomplete="off"></div>
        </div>
        <div class="kb-ruta" role="group" aria-label="Ir a una fase"></div>
        <div class="kb-tablero" id="kanban-wrapper"></div>
    </div>`;
    raiz = ctx.canvas.firstElementChild;
    const $ = (s) => raiz.querySelector(s);
    const tablero = $('.kb-tablero');
    $('input').value = vista.busca;
    $('input').addEventListener('input', (e) => { vista.busca = e.target.value; pintar(); });
    $('.kb-resp').addEventListener('change', (e) => { vista.resp = e.target.value; pintar(); });
    $('.kb-prob').addEventListener('click', () => { vista.problemas = !vista.problemas; pintar(); });
    tablero.addEventListener('scroll', () => { vista.x[ctx.pipId] = tablero.scrollLeft; cerrarMenu(); marcarVisibles(); }, { passive: true });

    raiz.addEventListener('click', (e) => {
        const b = (s) => e.target.closest(s);
        const pip = b('[data-pip]'), ir = b('[data-ir]'), mas = b('.kb-mas'), card = b('.kb-tarjeta');
        if (pip) return cambiarPipeline(pip.dataset.pip);
        if (ir) return irA(ir.dataset.ir);
        if (b('[data-renombrar]')) return ctx.renombrar(b('[data-renombrar]').dataset.renombrar, e);
        if (b('.kb-ver')) { vista.todosFin = !vista.todosFin; return pintar(); }
        if (mas) return abrirMenu(mas, card.dataset.id);
        if (b('[data-problema]')) return ctx.verProblema(card.dataset.id);
        if (card) ctx.abrir(card.dataset.id);
    });
    raiz.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.classList.contains('kb-tarjeta')) ctx.abrir(e.target.dataset.id);
    });

    // Arrastrar: se puede soltar en la columna o en la barra de fases de arriba
    raiz.addEventListener('dragstart', (e) => {
        const card = e.target.closest?.('.kb-tarjeta');
        if (!card) return;
        cerrarMenu();
        vista.arrastra = card.dataset.id;
        e.dataTransfer.setData('text/plain', card.dataset.id);
        e.dataTransfer.effectAllowed = 'move';
        setTimeout(() => card.classList.add('arrastrando'));
    });
    let velocidad = 0, cuadro = 0;
    const desplazar = () => { tablero.scrollLeft += velocidad; cuadro = velocidad ? requestAnimationFrame(desplazar) : 0; };
    const soltarMarcas = (menos) => raiz.querySelectorAll('.encima').forEach(x => { if (x !== menos) x.classList.remove('encima'); });
    const zona = (e) => e.target.closest?.('.kb-col, [data-ir]');
    raiz.addEventListener('dragover', (e) => {
        if (!vista.arrastra) return;
        const z = zona(e);
        soltarMarcas(z);
        // Cerca de los bordes el tablero avanza solo
        const r = tablero.getBoundingClientRect(), borde = 110;
        const dentro = e.clientY >= r.top;
        velocidad = !dentro ? 0 : e.clientX < r.left + borde ? -(r.left + borde - e.clientX) / 5 : e.clientX > r.right - borde ? (e.clientX - r.right + borde) / 5 : 0;
        if (velocidad && !cuadro) cuadro = requestAnimationFrame(desplazar);
        if (!z) return;
        e.preventDefault();
        z.classList.add('encima');
    });
    const terminar = () => {
        velocidad = 0;
        soltarMarcas();
        raiz.querySelector('.arrastrando')?.classList.remove('arrastrando');
        vista.arrastra = null;
    };
    raiz.addEventListener('dragleave', (e) => { if (!raiz.contains(e.relatedTarget)) { velocidad = 0; soltarMarcas(); } });
    raiz.addEventListener('drop', (e) => {
        const id = vista.arrastra, z = zona(e);
        if (!id) return;
        e.preventDefault();
        terminar();
        if (z) moverA(id, z.dataset.fase || z.dataset.ir);
    });
    raiz.addEventListener('dragend', terminar);
}

function cambiarPipeline(id) {
    if (id === ctx.pipId) return;
    const t = raiz.querySelector('.kb-tablero'), x = vista.x[id] || 0;
    ctx.pipId = id;
    ctx.alCambiarPipeline(id);
    localStorage.setItem(LLAVE, id);
    vista.resp = '';
    vista.problemas = false;
    pintar();
    t.scrollLeft = x;
}

function fasesActuales() {
    return ctx.fases().filter(f => f.pipeline_id === ctx.pipId).sort((a, b) => a.orden - b.orden);
}

// Cada proyecto va en una sola columna: la de su fase; sin fase = Finalizados
function columnaDe(p, fases) {
    if (!p.fase_id || p.fase_id === FIN) return FIN;
    return fases.some(f => f.id === p.fase_id) ? p.fase_id : 'sin-fase';
}

function pintar() {
    const db = ctx.getDB();
    if (!db || !raiz?.isConnected) return;
    const $ = (s) => raiz.querySelector(s);
    const tablero = $('.kb-tablero');
    const x = tablero.scrollLeft;
    const alturas = {};
    raiz.querySelectorAll('.kb-col').forEach(c => { alturas[c.dataset.fase] = c.querySelector('.kb-lista').scrollTop; });
    const enfocada = document.activeElement?.closest?.('.kb-tarjeta')?.dataset.id;

    const pip = ctx.pipelines.find(p => p.id === ctx.pipId) || {};
    const color = pip.color || '#00bfa3';
    const fases = fasesActuales();
    const clientes = new Map((db.Clientes_Maestro || []).map(c => [String(c.id), c]));
    const usuarios = new Map((db.Usuarios || []).map(u => [String(u.id), u]));
    const respuestas = new Map();
    (db.Respuestas_Dinamicas || []).forEach(r => {
        if (!respuestas.has(r.proyecto_id)) respuestas.set(r.proyecto_id, new Map());
        respuestas.get(r.proyecto_id).set(String(r.campo_id), r.valor);
    });
    const campos = new Map();
    (db.Admin_Campos_Formulario || []).forEach(c => { if (!c.es_opcional) campos.set(c.fase_id, [...(campos.get(c.fase_id) || []), c]); });

    // Las aplicaciones declinadas (estado 'Declinado') salen del Kanban; el cliente queda en Declinado
    const todos = (db.Proyectos_Dinamicos || []).filter(p => p.pipeline_id === ctx.pipId && p.estado !== 'Declinado');
    const conProblema = todos.filter(p => p.tiene_problema).length;
    if (!conProblema) vista.problemas = false;
    const q = norm(vista.busca).trim(), tel = q.replace(/\D/g, '');
    const filtra = !!(q || vista.resp || vista.problemas);
    const visibles = todos.filter(p => {
        if (vista.problemas && !p.tiene_problema) return false;
        if (vista.resp && !ids(p.responsable_id).includes(vista.resp)) return false;
        if (!q) return true;
        const c = clientes.get(String(p.cliente_id)) || {};
        const texto = norm([c.nombre, c.direccion, c.email, p.id, ...ids(p.responsable_id).map(i => persona(usuarios.get(i)))].join(' '));
        return texto.includes(q) || (tel.length >= 3 && String(c.telefono || '').replace(/\D/g, '').includes(tel));
    });
    const orden = (p) => vista.movidos.get(String(p.id))?.t || fecha(p.ultima_actividad)?.getTime() || fecha(p.fecha)?.getTime() || 0;
    const cierre = (p) => vista.movidos.get(String(p.id))?.t || fecha(p.fecha_cierre)?.getTime() || orden(p);

    const columnas = [...fases.map(f => ({ id: f.id, nombre: f.nombre, editable: true })), { id: FIN, nombre: 'Finalizados', color: VERDE }];
    if (todos.some(p => columnaDe(p, fases) === 'sin-fase')) columnas.unshift({ id: 'sin-fase', nombre: 'Sin fase', color: '#f59e0b' });
    columnas.forEach(c => {
        c.color ||= color;
        c.items = visibles.filter(p => columnaDe(p, fases) === c.id).sort((a, b) => (c.id === FIN ? cierre(b) - cierre(a) : orden(b) - orden(a)));
    });

    const tarjeta = (p, col) => {
        const c = clientes.get(String(p.cliente_id)) || {};
        const reps = ids(p.responsable_id), rep = usuarios.get(reps[0]);
        const nombre = persona(rep) || 'Sin asignar';
        const chips = [];
        if (p.tiene_problema) chips.push('<button type="button" class="rojo" data-problema><i class="fa-solid fa-triangle-exclamation"></i> Problema</button>');
        const limite = fecha(p.fecha_finalizacion);
        if (limite && col.id !== FIN && dias(limite) <= 3) chips.push(`<span class="${dias(limite) < 0 ? 'rojo' : 'ambar'}">${dias(limite) < 0 ? 'Venció' : 'Vence'} ${dias(limite) === 0 ? 'hoy' : corta(limite)}</span>`);
        if (col.id !== FIN && p.estado === FIN) chips.push('<span class="verde">Venta cerrada</span>');
        const mias = respuestas.get(p.id);
        // En Cash no se piden la aplicación de crédito ni la aprobación
        const cash = [...(mias?.values() || [])].some(v => typeof v === 'string' && v.trim().toLowerCase() === 'cash');
        const cs = (campos.get(p.fase_id) || []).filter(x => !cash || !(x.tipo === 'Aplicación de Crédito' || norm(x.etiqueta).includes('aprobacion')));
        const listos = cs.filter(x => lleno(mias?.get(String(x.id)))).length;
        const prog = col.id === FIN || !cs.length ? '' : `<div class="kb-prog ${listos === cs.length ? 'lista' : ''}"><div><i style="width:${Math.round(listos / cs.length * 100)}%"></i></div>${listos === cs.length ? 'Datos completos' : `${listos} de ${cs.length} datos`}</div>`;
        const f = col.id === FIN ? fecha(p.fecha_cierre) : fecha(p.fecha);
        return `<article class="kb-tarjeta" draggable="true" tabindex="0" data-id="${esc(p.id)}" aria-label="${esc(c.nombre || 'Cliente')}">
            <div class="kb-arriba"><h4>${esc(c.nombre || 'Cliente no encontrado')}</h4><button type="button" class="kb-mas" aria-label="Mover u opciones" title="Mover u opciones"><i class="fa-solid fa-ellipsis"></i></button></div>
            ${c.direccion && c.direccion !== 'Pendiente' ? `<p class="kb-dir" title="${esc(c.direccion)}">${esc(c.direccion)}</p>` : ''}
            ${chips.length ? `<div class="kb-chips">${chips.join('')}</div>` : ''}
            ${prog}
            <div class="kb-pie"><span class="kb-av">${esc(nombre === 'Sin asignar' ? '?' : nombre.split(/\s+/).map(s => s[0]).slice(0, 2).join('').toUpperCase())}</span><span title="${esc(reps.map(i => persona(usuarios.get(i))).filter(Boolean).join(', '))}">${esc(nombre)}${reps.length > 1 ? ` +${reps.length - 1}` : ''}</span>${f ? `<time title="${col.id === FIN ? 'Cerrado' : 'Creado'} el ${corta(f)}">${corta(f)}</time>` : ''}</div>
        </article>`;
    };

    $('.kb-pips').innerHTML = ctx.pipelines.map(p => `<button type="button" data-pip="${esc(p.id)}" aria-pressed="${p.id === ctx.pipId}" style="--c:${esc(p.color || '#00bfa3')}"><i></i>${esc(p.nombre)}</button>`).join('');
    const prob = $('.kb-prob');
    prob.hidden = !conProblema;
    prob.setAttribute('aria-pressed', vista.problemas);
    prob.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Con problema · ${conProblema}`;
    const reps = [...new Set(todos.flatMap(p => ids(p.responsable_id)))].map(i => [i, persona(usuarios.get(i))]).filter(r => r[1]).sort((a, b) => a[1].localeCompare(b[1]));
    $('.kb-resp').innerHTML = `<option value="">Todos los representantes</option>` + reps.map(([i, n]) => `<option value="${esc(i)}" ${i === vista.resp ? 'selected' : ''}>${esc(n)}</option>`).join('');
    $('.kb-ruta').innerHTML = columnas.filter(c => c.id !== 'sin-fase').map(c => `<button type="button" data-ir="${esc(c.id)}" class="${c.items.length ? 'con' : ''}" style="--c:${esc(c.color)}" title="Ir a ${esc(c.nombre)}. También puedes soltar aquí una tarjeta."><b>${c.items.length}</b><span>${esc(c.nombre)}</span></button>`).join('');
    tablero.innerHTML = columnas.map(c => {
        const corte = c.id === FIN && !vista.todosFin && !filtra ? c.items.slice(0, TOPE) : c.items;
        return `<section class="kb-col" data-fase="${esc(c.id)}" style="--c:${esc(c.color)}" aria-label="${esc(c.nombre)}">
            <div class="kb-cab"><i></i><h3 title="${esc(c.nombre)}">${esc(c.nombre)}</h3>${c.editable ? `<button type="button" data-renombrar="${esc(c.id)}" title="Cambiar nombre" aria-label="Cambiar nombre de la fase"><i class="fa-solid fa-pen"></i></button>` : ''}<span>${c.items.length}</span></div>
            <div class="kb-lista">${corte.map(p => tarjeta(p, c)).join('') || `<div class="kb-vacio">${filtra ? 'Nada con este filtro' : 'Sin proyectos en esta fase'}</div>`}
            ${c.id === FIN && !filtra && c.items.length > TOPE ? `<button type="button" class="kb-ver">${vista.todosFin ? 'Ver menos' : `Ver los ${c.items.length}`}</button>` : ''}</div>
        </section>`;
    }).join('');

    // Todo vuelve a quedar donde estaba
    tablero.scrollLeft = x;
    raiz.querySelectorAll('.kb-col').forEach(c => { c.querySelector('.kb-lista').scrollTop = alturas[c.dataset.fase] || 0; });
    if (enfocada) raiz.querySelector(`.kb-tarjeta[data-id="${CSS_esc(enfocada)}"]`)?.focus({ preventScroll: true });
    vista.movidos.forEach((m, id) => {
        if (!m.nuevo) return;
        m.nuevo = false;
        const el = raiz.querySelector(`.kb-tarjeta[data-id="${CSS_esc(id)}"]`);
        if (!el) return;
        el.classList.add('movida');
        el.closest('.kb-lista').scrollTop = 0;
    });
    marcarVisibles();
}
const CSS_esc = (v) => window.CSS.escape(String(v));

function marcarVisibles() {
    const t = raiz.querySelector('.kb-tablero').getBoundingClientRect();
    raiz.querySelectorAll('.kb-col').forEach(c => {
        const r = c.getBoundingClientRect();
        raiz.querySelector(`[data-ir="${CSS_esc(c.dataset.fase)}"]`)?.classList.toggle('visible', r.left >= t.left - 60 && r.right <= t.right + 60);
    });
}

function irA(fase) {
    const t = raiz.querySelector('.kb-tablero'), col = raiz.querySelector(`.kb-col[data-fase="${CSS_esc(fase)}"]`);
    if (!col) return;
    const tr = t.getBoundingClientRect(), cr = col.getBoundingClientRect();
    t.scrollTo({ left: t.scrollLeft + cr.left - tr.left - (tr.width - cr.width) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    col.classList.remove('destello');
    void col.offsetWidth;
    col.classList.add('destello');
}

// Guarda en orden los cambios de un mismo proyecto (mover y deshacer rápido)
function guardar(p) {
    const cola = (colas.get(p.id) || Promise.resolve()).catch(() => {}).then(() => ctx.guardar(p));
    colas.set(p.id, cola);
    return cola;
}

function moverA(id, fase) {
    const p = proyecto(id);
    if (!p || !fase || fase === 'sin-fase') return;
    const fases = fasesActuales();
    if (columnaDe(p, fases) === fase) return;
    const antes = { fase_id: p.fase_id ?? null, estado: p.estado, fecha_cierre: p.fecha_cierre ?? null };
    ctx.mover(p, fase); // cambia fase, estado y fecha de cierre en memoria
    marcarMovido(id);
    pintar();
    const cliente = (ctx.getDB().Clientes_Maestro || []).find(c => String(c.id) === String(p.cliente_id))?.nombre || 'Proyecto';
    const nombre = fase === FIN ? 'Finalizados' : fases.find(f => f.id === fase)?.nombre;
    const volver = () => { Object.assign(proyecto(id) || p, antes); marcarMovido(id); if (raiz?.isConnected) pintar(); };
    const fallo = (e) => { console.error('[KANBAN]', e); aviso('No se guardó el cambio: ' + e.message); };
    guardar(p).catch(e => { quitarAviso(); volver(); fallo(e); });
    aviso(`${cliente} pasó a ${nombre}`, () => { volver(); guardar(proyecto(id) || p).catch(fallo); });
}

function quitarAviso() { clearTimeout(avisoTimer); document.querySelector('.kb-aviso')?.remove(); }
/** Aviso en pantalla (showToast en Renew OS solo llega a la campana). */
export function aviso(texto, deshacer) {
    quitarAviso();
    const el = document.createElement('div');
    el.className = 'kb-aviso';
    el.setAttribute('role', 'status');
    el.innerHTML = `<span>${esc(texto)}</span>${deshacer ? '<button type="button">Deshacer</button>' : ''}`;
    if (deshacer) el.querySelector('button').onclick = () => { quitarAviso(); deshacer(); };
    document.body.appendChild(el);
    avisoTimer = setTimeout(quitarAviso, 7000);
}

function cerrarMenu() {
    if (!vista.menu) return;
    vista.menu.remove();
    vista.menu = null;
    document.removeEventListener('pointerdown', fueraMenu, true);
    document.removeEventListener('keydown', teclaMenu, true);
}
const fueraMenu = (e) => { if (!vista.menu?.contains(e.target)) cerrarMenu(); };
const teclaMenu = (e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrarMenu(); } };

function abrirMenu(boton, id) {
    cerrarMenu();
    const p = proyecto(id);
    if (!p) return;
    const fases = fasesActuales(), actual = columnaDe(p, fases);
    const color = ctx.pipelines.find(x => x.id === ctx.pipId)?.color || '#00bfa3';
    const el = document.createElement('div');
    el.className = 'kb-menu';
    el.innerHTML = `<button type="button" data-abrir><i class="fa-solid fa-up-right-from-square"></i>Abrir proyecto</button><hr>
        <p>Mover a</p>
        ${[...fases, { id: FIN, nombre: 'Finalizados', c: VERDE }].map(f => `<button type="button" data-a="${esc(f.id)}" ${f.id === actual ? 'disabled' : ''}><span class="punto" style="--c:${esc(f.c || color)}"></span>${esc(f.nombre)}${f.id === actual ? ' (aquí está)' : ''}</button>`).join('')}
        <hr><button type="button" class="rojo" data-borrar><i class="fa-solid fa-trash-can"></i>Eliminar proyecto</button>`;
    document.body.appendChild(el);
    const r = boton.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(r.bottom + 4, innerHeight - el.offsetHeight - 8))}px`;
    vista.menu = el;
    el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        cerrarMenu();
        if (b.dataset.a) moverA(id, b.dataset.a);
        else if ('abrir' in b.dataset) ctx.abrir(id);
        else ctx.borrar(id, e);
    });
    document.addEventListener('pointerdown', fueraMenu, true);
    document.addEventListener('keydown', teclaMenu, true);
    el.querySelector('button').focus({ preventScroll: true });
}
