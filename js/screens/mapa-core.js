/* ============================================================
   RENEW OS – screens/mapa-core.js
   Mapa compartido (Mi Mapa del portal de ventas y Mapa Clientes de Renew OS):
   lista de clientes + mapa con marcadores agrupados,
   ficha con acciones (llamar, WhatsApp, cómo llegar, abrir ficha),
   contadores que filtran y cambio de vista Mapa / Satélite.
   ============================================================ */
// No importa app.js ni api.js: cada pantalla le pasa sus datos y funciones (opts),
// porque el portal de ventas y Renew OS cargan cada uno su propia copia de api.js.
import { encabezado } from '../components/encabezado.js';
import { geocodeCached } from '../geocache.js?v=2';

// ID de mapa de Google Cloud (mapa vectorial: permite inclinación y rotación)
const MAP_ID = '4d20c475c2e1f5f6dfab894b';
const CLUSTER_JS = 'https://cdn.jsdelivr.net/npm/@googlemaps/markerclusterer@2.5.3/dist/index.min.js';

const DEPTS = [
  { key: 'solar', label: 'Solar', color: '#f59e0b' },
  { key: 'water', label: 'Water', color: '#0ea5e9' },
  { key: 'home',  label: 'Home',  color: '#8b5cf6' },
];
const COLOR_OTRO = '#ef4444';
const STATUSES = [
  // Mismas etapas que la sección Clientes
  { key: 'prospecto', label: 'Prospecto', color: '#f97316' },
  { key: 'aplicado',  label: 'Aplicado',  color: '#eab308' },
  { key: 'cliente',   label: 'Cliente',   color: '#22c55e' },
  { key: 'declinado', label: 'Declinado', color: '#ef4444' },
];
const PIN = 'M12 0C6.9 0 3 3.9 3 8.9c0 6.6 9 15.1 9 15.1s9-8.5 9-15.1C21 3.9 17.1 0 12 0z';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const soloDigitos = (t) => String(t || '').replace(/\D/g, '');
const telWhatsApp = (t) => { const d = soloDigitos(t); return d.length === 10 ? '1' + d : d; };
// Rumbo (grados) desde un punto hacia otro, para que Street View mire hacia la casa
const rumbo = (desde, hacia) => {
  const r = Math.PI / 180;
  const f1 = desde.lat() * r, f2 = hacia.lat * r, dl = (hacia.lng - desde.lng()) * r;
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return (Math.atan2(y, x) / r + 360) % 360;
};
const iniciales = (c) => (((c.nombre || '?')[0] || '') + ((c.apellido || '')[0] || '')).toUpperCase();

let _clusterPromesa = null;
function cargarClusterer() {
  if (window.markerClusterer) return Promise.resolve(true);
  if (_clusterPromesa) return _clusterPromesa;
  _clusterPromesa = new Promise(res => {
    const s = document.createElement('script');
    s.src = CLUSTER_JS; s.async = true;
    s.onload = () => res(!!window.markerClusterer);
    s.onerror = () => { _clusterPromesa = null; res(false); };
    document.head.appendChild(s);
    setTimeout(() => res(!!window.markerClusterer), 6000);
  });
  return _clusterPromesa;
}

function asegurarEstilos() {
  if (document.getElementById('mm-estilos')) return;
  const st = document.createElement('style');
  st.id = 'mm-estilos';
  st.textContent = `
  /* Renew OS (admin.html) no carga styles.css: le damos aquí los colores y la barra de filtros */
  .mm-tema-admin{--primary:#00dfbf;--bg:#f8fafc;--surface:#ffffff;--surface-alt:#f1f5f9;--border:#e2e8f0;--text-primary:#0b1120;--text-secondary:#475569;--text-muted:#94a3b8;font-family:Inter,sans-serif;}
  html.dark .mm-tema-admin{--bg:#050505;--surface:#111827;--surface-alt:#1f2937;--border:#273244;--text-primary:#f8fafc;--text-secondary:#94a3b8;--text-muted:#64748b;}
  .mm-tema-admin .rs-barra{display:flex;flex-direction:column;gap:10px;width:100%;}
  .mm-tema-admin .rs-barra-izq{display:flex;flex-direction:column;gap:8px;min-width:0;}
  .mm-tema-admin .rs-barra-der{display:flex;gap:8px;align-items:stretch;width:100%;}
  .mm-tema-admin .rs-barra-der > :first-child{flex:1;min-width:0;}
  .mm-tema-admin .mm-mapa-caja{height:calc(100vh - 300px);}
  @media(min-width:768px){
    .mm-tema-admin .rs-barra{flex-direction:row;align-items:center;justify-content:space-between;gap:16px;}
    .mm-tema-admin .rs-barra-izq{flex:1 1 auto;}
    .mm-tema-admin .rs-barra-der{flex:0 0 auto;width:440px;max-width:50%;margin-left:auto;}
  }
  .mm-solo-barra{margin-bottom:14px;}
  .mm-chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;}
  .mm-chips::-webkit-scrollbar{display:none;}
  .mm-chip{display:inline-flex;align-items:center;gap:7px;white-space:nowrap;padding:7px 13px;border-radius:99px;border:1.5px solid var(--border);background:var(--surface);color:var(--text-secondary,var(--text-muted));font-size:.74rem;font-weight:800;cursor:pointer;transition:.15s;}
  .mm-chip b{font-weight:900;opacity:.75;}
  .mm-chip .mm-dot{width:8px;height:8px;border-radius:50%;background:var(--c);}
  .mm-chip.on{border-color:var(--c);color:var(--c);background:color-mix(in srgb,var(--c) 12%,transparent);}
  .mm-buscar{position:relative;}
  .mm-buscar i{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:.85rem;pointer-events:none;}
  .mm-buscar input{width:100%;box-sizing:border-box;padding:11px 14px 11px 40px;border-radius:14px;border:1.5px solid var(--border);background:var(--surface);color:var(--text-primary);font-size:.82rem;font-weight:600;outline:none;}
  .mm-buscar input:focus{border-color:var(--primary);}
  /* Lista flotante sobre el mapa: en celular es un panel que sube desde abajo; en escritorio, un panel a la izquierda */
  .mm-lista{position:absolute;left:0;right:0;bottom:0;z-index:6;height:46%;background:var(--surface);border-top:1px solid var(--border);border-radius:20px 20px 0 0;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 -8px 30px rgba(0,0,0,.18);transition:height .22s ease,transform .22s ease;}
  .mm-asa{display:none;}
  .mm-lista-cab{padding:8px 10px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:6px;}
  .mm-plegar{flex-shrink:0;width:34px;height:34px;border-radius:10px;border:1px solid var(--border);background:var(--surface-alt);color:var(--text-muted);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:transform .2s;}
  .mm-plegar i{transform:rotate(90deg);}
  .lista-off .mm-lista{height:52px;}
  .lista-off .mm-plegar i{transform:rotate(-90deg);}
  .mm-abrir-lista{display:none;}
  .mm-lista-items{overflow-y:auto;flex:1;}
  .mm-item{display:flex;align-items:center;gap:10px;padding:8px 14px;border-bottom:1px solid var(--border);cursor:pointer;transition:background .12s;}
  .mm-item:last-child{border-bottom:0;}
  .mm-item:hover{background:var(--surface-alt);}
  .mm-item.sel{background:color-mix(in srgb,var(--primary) 10%,transparent);}
  .mm-av{width:32px;height:32px;border-radius:10px;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:.72rem;color:#fff;background:var(--c);}
  .mm-txt{flex:1;min-width:0;}
  .mm-txt b{display:block;font-size:.8rem;font-weight:800;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .mm-txt span{display:block;font-size:.68rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;}
  .mm-est{font-size:.58rem;font-weight:900;text-transform:uppercase;letter-spacing:.5px;padding:3px 8px;border-radius:99px;color:var(--c);background:color-mix(in srgb,var(--c) 13%,transparent);flex-shrink:0;}
  .mm-vacio{padding:40px 20px;text-align:center;color:var(--text-muted);font-size:.8rem;}
  .mm-mapa-caja{position:relative;border-radius:20px;overflow:hidden;border:1px solid var(--border);background:var(--surface);height:calc(100vh - 240px);min-height:460px;}
  #mi-mapa-container{position:absolute;inset:0;}
  .mm-vista{position:absolute;top:12px;left:12px;z-index:5;display:flex;padding:4px;gap:2px;background:var(--surface);border:1px solid var(--border);border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,.15);}
  .mm-vista button{border:0;background:transparent;color:var(--text-muted);font-weight:800;font-size:.74rem;padding:7px 12px;border-radius:9px;cursor:pointer;}
  .mm-vista button.on{background:var(--primary);color:#04201b;}
  .mm-aviso{position:absolute;left:12px;bottom:14px;z-index:5;background:rgba(15,23,42,.85);color:#fff;font-size:12px;font-weight:600;padding:6px 12px;border-radius:999px;pointer-events:none;max-width:calc(100% - 24px);}
  .mm-ficha{display:none;position:absolute;left:12px;right:12px;bottom:12px;z-index:8;max-width:400px;background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:16px;box-shadow:0 12px 40px rgba(0,0,0,.35);box-sizing:border-box;animation:mmIn .18s ease both;max-height:calc(100% - 24px);overflow-y:auto;}
  @keyframes mmIn{from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:none;}}
  .mm-acciones{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0;}
  .mm-acc{display:flex;flex-direction:column;align-items:center;gap:5px;padding:10px 4px;border-radius:12px;background:var(--surface-alt);border:1px solid var(--border);color:var(--text-primary);font-size:.66rem;font-weight:800;text-decoration:none;cursor:pointer;}
  .mm-acc i{font-size:1rem;color:var(--c);}
  .mm-acc.off{opacity:.4;pointer-events:none;}
  .mm-extra{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin:-4px 0 12px;}
  .mm-extra button span{white-space:nowrap;}
  @media(max-width:420px){.mm-extra button{flex-direction:column;gap:4px;font-size:.68rem !important;}}
  .mm-tabs{display:flex;gap:4px;padding:4px;background:var(--surface-alt);border-radius:12px;width:100%;}
  .mm-tabs button{flex:1;border:0;background:transparent;color:var(--text-muted);font-weight:800;font-size:.74rem;padding:7px 8px;border-radius:9px;cursor:pointer;text-transform:none;letter-spacing:0;}
  .mm-tabs button b{opacity:.7;margin-left:3px;}
  .mm-tabs button.on{background:var(--surface);color:var(--text-primary);box-shadow:0 1px 3px rgba(0,0,0,.1);}
  .mm-num{width:30px;height:30px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:.8rem;color:#fff;background:var(--c);}
  .mm-ruta-btn{display:flex;align-items:center;justify-content:center;gap:8px;margin:12px 16px;padding:11px;border-radius:12px;background:#0d9488;color:#fff;font-weight:800;font-size:.8rem;text-decoration:none;}
  .mm-vend{border-radius:14px;border:1.5px solid var(--border);background:var(--surface);color:var(--text-primary);font-size:.8rem;font-weight:700;padding:0 10px;max-width:190px;outline:none;cursor:pointer;}
  .mm-solar{position:absolute;inset:0;overflow-y:auto;background:var(--bg);padding:20px 16px 40px;box-sizing:border-box;}
  .mm-solar-in{max-width:760px;margin:0 auto;}
  .mm-solar-kpis{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:14px 0;}
  .mm-kpi{background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:14px;}
  .mm-kpi small{display:block;font-size:.64rem;font-weight:900;letter-spacing:1px;text-transform:uppercase;color:var(--text-muted);}
  .mm-kpi b{display:block;font-size:1.35rem;font-weight:900;color:var(--text-primary);margin-top:4px;}
  .mm-kpi span{font-size:.72rem;color:var(--text-muted);}
  .mm-tabla{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--border);border-radius:16px;overflow:hidden;font-size:.8rem;}
  .mm-tabla th,.mm-tabla td{padding:10px 12px;text-align:right;border-bottom:1px solid var(--border);color:var(--text-primary);}
  .mm-tabla th{font-size:.64rem;text-transform:uppercase;letter-spacing:.8px;color:var(--text-muted);}
  .mm-tabla th:first-child,.mm-tabla td:first-child{text-align:left;}
  @media(min-width:768px){.mm-solar-kpis{grid-template-columns:repeat(4,1fr);}}
  .mm-extra button{display:flex;align-items:center;justify-content:center;gap:8px;padding:10px;border-radius:12px;border:1.5px solid color-mix(in srgb,var(--c) 40%,transparent);background:color-mix(in srgb,var(--c) 10%,transparent);color:var(--c);font-size:.76rem;font-weight:800;cursor:pointer;}
  .mm-modal{position:fixed;inset:0;z-index:10050;background:#000;display:flex;flex-direction:column;}
  .mm-modal-cab{display:flex;align-items:center;gap:12px;padding:12px 16px;background:rgba(15,23,42,.92);color:#fff;}
  .mm-modal-cab b{flex:1;min-width:0;font-size:.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .mm-modal-cab small{display:block;font-weight:600;font-size:.72rem;opacity:.7;}
  .mm-modal-cab button{border:0;border-radius:10px;padding:8px 12px;font-weight:800;font-size:.78rem;cursor:pointer;background:rgba(255,255,255,.12);color:#fff;}
  .mm-modal-cuerpo{flex:1;position:relative;}
  .mm-modal-cuerpo > *{position:absolute;inset:0;width:100%;height:100%;}
  .mm-modal-msg{display:flex;align-items:center;justify-content:center;text-align:center;padding:30px;color:#cbd5e1;font-size:.9rem;line-height:1.5;}
  @media(min-width:768px){
    .mm-mapa-caja{height:calc(100vh - 250px);min-height:520px;}
    .mm-lista{left:12px;top:12px;bottom:12px;right:auto;width:300px;height:auto;border:1px solid var(--border);border-radius:18px;box-shadow:0 10px 30px rgba(0,0,0,.18);}
    .mm-plegar i{transform:none;}
    .lista-off .mm-lista{height:auto;transform:translateX(calc(-100% - 24px));}
    .mm-abrir-lista{display:flex;align-items:center;gap:7px;position:absolute;top:12px;left:12px;z-index:5;border:1px solid var(--border);background:var(--surface);color:var(--text-primary);font-weight:800;font-size:.74rem;padding:9px 13px;border-radius:12px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.15);}
    .mm-abrir-lista b{opacity:.65;}
    .mm-mapa-caja:not(.lista-off) .mm-abrir-lista{display:none;}
    .mm-vista,.mm-aviso,.mm-ficha{transition:left .22s ease;}
    .mm-mapa-caja:not(.lista-off) .mm-vista,.mm-mapa-caja:not(.lista-off) .mm-aviso,.mm-mapa-caja:not(.lista-off) .mm-ficha{left:324px;}
    .lista-off .mm-vista{left:130px;}
    .mm-ficha{right:auto;width:380px;}
  }`;
  document.head.appendChild(st);
}

/**
 * opts:
 *  user, db, getDeptArray, saveGranular, isProjectFinished
 *  esAdmin, esSupervisor          → ve todos los clientes / filtro por vendedor
 *  filtrarClientes(clientes, proyectos) → (opcional) reglas propias de quién ve qué
 *  encabezado                     → {titulo, subtitulo, icono, color} o null (Renew OS ya tiene su título)
 *  conRuta                        → muestra la pestaña "Ruta de hoy"
 *  abrirCliente(c, proyecto)      → botón "Ver ficha"
 *  irAServicios()                 → botón "Servicio" de la ruta
 */
export async function renderMapa(screen, opts) {
  const user = opts.user;
  if (!screen || !user) return;
  asegurarEstilos();
  const { getDeptArray, saveGranular, isProjectFinished } = opts;

  const barra = `<div class="rs-barra">
        <div class="rs-barra-izq">
          <div class="mm-chips" id="mm-estados"></div>
          <div class="mm-chips" id="mm-deptos"></div>
        </div>
        <div class="rs-barra-der">
          <label class="mm-buscar"><i class="fa-solid fa-magnifying-glass"></i>
            <input id="mm-q" type="search" placeholder="Buscar cliente, dirección o teléfono..." autocomplete="off"></label>
        </div>
      </div>`;
  screen.innerHTML = `
    ${opts.encabezado ? encabezado({ ...opts.encabezado, debajo: barra }) : `<div class="rs-head-debajo mm-solo-barra">${barra}</div>`}
    <div class="${opts.encabezado ? 'rs-body' : ''}" style="${opts.encabezado ? 'padding:16px 16px 100px;' : ''}">
      <div class="mm-mapa-caja ${localStorage.getItem('mm_lista_off') === '1' ? 'lista-off' : ''}" id="mm-caja">
          <div id="mi-mapa-container"></div>
          <div class="mm-lista">
            <div class="mm-lista-cab"><div class="mm-tabs">
              <button data-modo="clientes" class="on"><i class="fa-solid fa-users"></i> Clientes <b id="mm-n">…</b></button>
              <button data-modo="ruta" id="mm-tab-ruta" style="display:none"><i class="fa-solid fa-route"></i> Ruta de hoy <b id="mm-nr"></b></button>
            </div><button class="mm-plegar" id="mm-plegar" title="Ocultar / mostrar lista"><i class="fa-solid fa-chevron-left"></i></button></div>
            <div class="mm-lista-items" id="mm-items"><div class="mm-vacio"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</div></div>
          </div>
          <button class="mm-abrir-lista" id="mm-abrir-lista"><i class="fa-solid fa-list"></i> Lista <b id="mm-n2"></b></button>
          <div class="mm-vista" id="mm-vista">
            <button data-vista="roadmap" class="on"><i class="fa-solid fa-map"></i> Mapa</button>
            <button data-vista="hybrid"><i class="fa-solid fa-satellite"></i> Satélite</button>
          </div>
          <div class="mm-aviso" id="mm-aviso" style="display:none"></div>
          <div class="mm-ficha" id="mm-ficha"></div>
      </div>
    </div>`;

  // Mostrar / ocultar la lista (se recuerda la preferencia)
  const caja = document.getElementById('mm-caja');
  const plegar = (off) => { caja.classList.toggle('lista-off', off); localStorage.setItem('mm_lista_off', off ? '1' : '0'); };
  document.getElementById('mm-plegar').onclick = () => plegar(!caja.classList.contains('lista-off'));
  document.getElementById('mm-abrir-lista').onclick = () => plegar(false);

  const mapEl = document.getElementById('mi-mapa-container');
  const itemsEl = document.getElementById('mm-items');
  if (!(window.google && window.google.maps)) {
    mapEl.innerHTML = '<div class="mm-vacio" style="color:#ef4444">Error: Google Maps no está cargado.</div>';
    itemsEl.innerHTML = '';
    return;
  }

  // ── Datos: qué clientes ve este usuario (mismas reglas que "Mis Clientes") ──
  const db = opts.db;
  const allClients = db.Clientes_Maestro || [];
  const allProys = db.Proyectos_Dinamicos || [];
  const userProjects = allProys.filter(p => p.responsable_id === user.id || p.vendedor_id === user.id);
  const userClientIds = new Set(userProjects.map(p => p.cliente_id));
  const isAdmin = !!opts.esAdmin;
  const isSupervisor = !!opts.esSupervisor;
  const teamIds = isSupervisor && window.getTeamIds ? window.getTeamIds(user) : [];
  const uid = String(user.id);
  const myClients = opts.filtrarClientes ? opts.filtrarClientes(allClients, allProys) : isAdmin ? allClients : allClients.filter(c => {
    const proysCli = allProys.filter(p => String(p.cliente_id) === String(c.id));
    const isUnassignedLead = (!c.vendedor_asignado_id && !c.creador_id && !c.responsable_id) || c.origen_tipo === 'sitio_web';
    return isUnassignedLead ||
      [c.vendedor_asignado_id, c.creador_id, c.responsable_id, c.origen_id, c.tecnico_id].some(v => String(v || '').split(',').map(x => x.trim()).includes(uid)) ||
      userClientIds.has(c.id) ||
      proysCli.some(p => String(p.responsable_id) === uid || String(p.creador_id) === uid || String(p.tecnico_id) === uid ||
        (Array.isArray(p.colaboradores) && p.colaboradores.some(col => String(col && col.id) === uid))) ||
      (isSupervisor && !!window.clientBelongsTo && window.clientBelongsTo(c, teamIds, proysCli));
  });

  const pipelines = db.Admin_Pipelines || [];
  const getDeptFromProject = (p) => {
    const pip = pipelines.find(pl => pl.id === p.pipeline_id);
    const name = (pip ? pip.nombre : '').toLowerCase();
    if (name.includes('solar')) return 'solar';
    if (name.includes('water')) return 'water';
    if (name.includes('home'))  return 'home';
    return 'otro';
  };
  const getAddress = (c) => {
    let addr = c.direccion || '';
    if (addr.includes('@')) addr = '';
    if (!addr && c.ciudad) addr = c.ciudad;
    return addr;
  };

  // c.id -> { c, address, combos:Set("depto::estado"), depts:Set, proyecto }
  const porCliente = {};
  const myIds = new Set(myClients.map(c => String(c.id)));
  const byId = new Map(myClients.map(c => [String(c.id), c]));
  allProys.forEach(p => {
    if (!myIds.has(String(p.cliente_id))) return;
    const c = byId.get(String(p.cliente_id));
    const addr = getAddress(c);
    if (!addr) return;
    const d = getDeptFromProject(p);
    const e = porCliente[c.id] || (porCliente[c.id] = { c, address: addr, combos: new Set(), depts: new Set(), proyecto: null, porDepto: {} });
    (e.porDepto[d] = e.porDepto[d] || []).push(p);
    e.depts.add(d);
    if (!e.proyecto || new Date(p.created_at || 0) > new Date(e.proyecto.created_at || 0)) e.proyecto = p;
  });
  // Etapa por unidad (igual que en Clientes): Declinado; Cliente si todos sus proyectos
  // de esa unidad ya terminaron la venta; si no, Aplicado
  Object.values(porCliente).forEach(e => {
    Object.entries(e.porDepto || {}).forEach(([d, ps]) => {
      const etapa = e.c.macro_estado === 'Declinado' ? 'declinado'
        : (ps.length && ps.every(p => isProjectFinished(p, db)) ? 'cliente' : 'aplicado');
      e.combos.add(`${d}::${etapa}`);
    });
  });
  const tieneProyecto = (e, d) => e.combos.has(`${d}::cliente`) || e.combos.has(`${d}::aplicado`) || e.combos.has(`${d}::declinado`);
  myClients.forEach(c => {
    const addr = getAddress(c);
    if (!addr) return;
    let deptsList = [];
    try { deptsList = getDeptArray(c) || []; } catch (e) { /* sin departamentos */ }
    let deptStr = deptsList.join(' ').toLowerCase();
    if (!deptStr) deptStr = String(c.empresa || c.departamento || '').toLowerCase();
    const ds = ['solar', 'water', 'home'].filter(k => deptStr.includes(k));
    if (!ds.length) ds.push('otro');
    const e = porCliente[c.id] || (porCliente[c.id] = { c, address: addr, combos: new Set(), depts: new Set(), proyecto: null, porDepto: {} });
    ds.forEach(d => {
      e.depts.add(d);
      if (!tieneProyecto(e, d)) {
        e.combos.add(`${d}::${c.macro_estado === 'Declinado' ? 'declinado' : 'prospecto'}`);
      }
    });
  });

  const entradas = Object.values(porCliente);
  const sinDireccion = myClients.length - entradas.length;
  if (!entradas.length) {
    itemsEl.innerHTML = '<div class="mm-vacio"><i class="fa-solid fa-map-location-dot" style="font-size:2rem;opacity:.4;display:block;margin-bottom:10px;"></i>No tienes clientes con dirección registrada aún.</div>';
    document.getElementById('mm-n').textContent = '0'; document.getElementById('mm-n2').textContent = '0';
  }

  // ── Estado de la pantalla ──
  const estado = { depto: 'todos', estatus: 'todos', q: '', sel: null, vend: 'todos', modo: 'clientes' };
  const vendedoresDe = (c) => String(c.vendedor_asignado_id || '').split(',').map(x => x.trim()).filter(Boolean);
  const nombresUsuario = new Map((db.Usuarios || []).map(u => [String(u.id), `${u.nombre || ''} ${u.apellido || ''}`.trim()]));
  // Representante encargado: el vendedor asignado; si no hay, el responsable
  const representanteDe = (c) => {
    const ids = vendedoresDe(c);
    if (!ids.length && c.responsable_id) ids.push(String(c.responsable_id));
    return ids.map(id => nombresUsuario.get(id)).filter(Boolean).join(', ');
  };

  // Filtro por vendedor (administración y supervisores)
  if ((isAdmin || isSupervisor) && entradas.length) {
    const usuarios = new Map((db.Usuarios || []).map(u => [String(u.id), `${u.nombre || ''} ${u.apellido || ''}`.trim()]));
    const ids = new Set();
    entradas.forEach(e => vendedoresDe(e.c).forEach(id => ids.add(id)));
    const opciones = [...ids].map(id => [id, usuarios.get(id) || '']).filter(([, n]) => n).sort((a, b) => a[1].localeCompare(b[1]));
    if (opciones.length > 1) {
      screen.querySelector('.rs-barra-der').insertAdjacentHTML('beforeend',
        `<select class="mm-vend" id="mm-vend" title="Filtrar por vendedor"><option value="todos">Todos los vendedores</option>${opciones.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('')}<option value="sin">Sin vendedor</option></select>`);
      document.getElementById('mm-vend').addEventListener('change', (ev) => { estado.vend = ev.target.value; refrescar(true); });
    }
  }

  const coincide = (e) => {
    const okCombo = [...e.combos].some(k => {
      const [d, s] = k.split('::');
      return (estado.depto === 'todos' || estado.depto === d) && (estado.estatus === 'todos' || estado.estatus === s);
    });
    if (!okCombo) return false;
    if (estado.vend !== 'todos') {
      const vs = vendedoresDe(e.c);
      if (estado.vend === 'sin' ? vs.length : !vs.includes(estado.vend)) return false;
    }
    if (!estado.q) return true;
    const t = `${e.c.nombre || ''} ${e.c.apellido || ''} ${e.address} ${e.c.telefono || ''} ${soloDigitos(e.c.telefono)}`.toLowerCase();
    return t.includes(estado.q);
  };
  const estatusDe = (e) => {
    const ss = [...e.combos].filter(k => estado.depto === 'todos' || k.startsWith(estado.depto + '::')).map(k => k.split('::')[1]);
    if (estado.estatus !== 'todos' && ss.includes(estado.estatus)) return estado.estatus;
    return ['cliente', 'aplicado', 'prospecto', 'declinado'].find(k => ss.includes(k)) || 'prospecto';
  };
  const colorDe = (e) => {
    const d = estado.depto !== 'todos' ? estado.depto : [...e.depts].find(x => x !== 'otro');
    return (DEPTS.find(x => x.key === d) || {}).color || COLOR_OTRO;
  };

  // ── Contadores (se pueden tocar para filtrar) ──
  const pintarChips = () => {
    const okVend = (e) => { if (estado.vend === 'todos') return true; const vs = vendedoresDe(e.c); return estado.vend === 'sin' ? !vs.length : vs.includes(estado.vend); };
    const base = entradas.filter(okVend);
    const enDepto = base.filter(e => estado.depto === 'todos' || e.depts.has(estado.depto));
    const nEst = (k) => enDepto.filter(e => [...e.combos].some(x => x.endsWith('::' + k) && (estado.depto === 'todos' || x.startsWith(estado.depto + '::')))).length;
    document.getElementById('mm-estados').innerHTML = STATUSES.map(s => `
      <button class="mm-chip ${estado.estatus === s.key ? 'on' : ''}" data-est="${s.key}" style="--c:${s.color}">
        <span class="mm-dot"></span>${s.label} <b>${nEst(s.key)}</b></button>`).join('');
    const nDep = (k) => base.filter(e => e.depts.has(k)).length;
    document.getElementById('mm-deptos').innerHTML = DEPTS.map(d => `
      <button class="mm-chip ${estado.depto === d.key ? 'on' : ''}" data-dep="${d.key}" style="--c:${d.color}">
        <span class="mm-dot"></span>${d.label} <b>${nDep(d.key)}</b></button>`).join('');
  };
  document.getElementById('mm-estados').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-est]'); if (!b) return;
    estado.estatus = estado.estatus === b.dataset.est ? 'todos' : b.dataset.est; refrescar(true);
  });
  document.getElementById('mm-deptos').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-dep]'); if (!b) return;
    estado.depto = estado.depto === b.dataset.dep ? 'todos' : b.dataset.dep; refrescar(true);
  });
  let tQ = null;
  document.getElementById('mm-q').addEventListener('input', (ev) => {
    clearTimeout(tQ);
    tQ = setTimeout(() => { estado.q = ev.target.value.trim().toLowerCase(); refrescar(true); }, 150);
  });

  // ── Mapa ──
  const map = new google.maps.Map(mapEl, {
    center: { lat: 27.9, lng: -82.5 }, zoom: 6,
    mapTypeControl: false, streetViewControl: false, fullscreenControl: true,
    fullscreenControlOptions: { position: google.maps.ControlPosition.RIGHT_TOP },
    mapId: MAP_ID,
  });
  document.getElementById('mm-vista').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-vista]'); if (!b) return;
    map.setMapTypeId(b.dataset.vista);
    document.querySelectorAll('#mm-vista button').forEach(x => x.classList.toggle('on', x === b));
  });
  map.addListener('click', () => cerrarFicha());

  const icono = (color, grande) => ({
    path: PIN, fillColor: color, fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 2,
    scale: grande ? 1.9 : 1.4, anchor: new google.maps.Point(12, 24), labelOrigin: new google.maps.Point(12, 9),
  });

  let clusterer = null;
  const hayCluster = await cargarClusterer();
  if (hayCluster) {
    const { MarkerClusterer } = window.markerClusterer;
    clusterer = new MarkerClusterer({
      map, markers: [],
      renderer: {
        render: ({ count, position }) => new google.maps.Marker({
          position, zIndex: 1000 + count,
          label: { text: String(count), color: '#ffffff', fontWeight: '800', fontSize: '12px' },
          icon: { path: google.maps.SymbolPath.CIRCLE, scale: Math.min(15 + Math.sqrt(count) * 2.2, 34), fillColor: '#0d9488', fillOpacity: 0.92, strokeColor: '#ffffff', strokeWeight: 3 },
        }),
      },
      onClusterClick: (_e, cluster, m) => { m.fitBounds(cluster.bounds, 60); },
    });
  }

  const ubicadas = []; // entradas con marcador
  const offsets = {};
  let ubicados = 0, noHalladas = 0, usuarioMovio = false;
  map.addListener('dragstart', () => { usuarioMovio = true; });

  const aviso = document.getElementById('mm-aviso');
  const pintarAviso = () => {
    const listos = ubicados + noHalladas;
    const extra = [noHalladas ? `${noHalladas} dirección(es) no encontradas` : '', sinDireccion > 0 ? `${sinDireccion} sin dirección` : ''].filter(Boolean).join(' · ');
    aviso.style.display = entradas.length ? '' : 'none';
    aviso.textContent = listos < entradas.length
      ? `Ubicando clientes… ${listos} de ${entradas.length}`
      : `${ubicados} en el mapa${extra ? ' · ' + extra : ''}`;
  };
  pintarAviso();

  // ── Lista + marcadores visibles ──
  const pintarLista = () => {
    const vis = ubicadas.filter(coincide).sort((a, b) => `${a.c.nombre} ${a.c.apellido || ''}`.localeCompare(`${b.c.nombre} ${b.c.apellido || ''}`));
    document.getElementById('mm-n').textContent = vis.length; document.getElementById('mm-n2').textContent = vis.length;
    if (!vis.length) {
      itemsEl.innerHTML = `<div class="mm-vacio">${ubicadas.length ? 'Ningún cliente coincide con el filtro.' : '<i class="fa-solid fa-spinner fa-spin"></i> Ubicando clientes…'}</div>`;
      return;
    }
    itemsEl.innerHTML = vis.slice(0, 400).map(e => {
      const st = STATUSES.find(s => s.key === estatusDe(e));
      return `<div class="mm-item ${estado.sel === e ? 'sel' : ''}" data-id="${esc(e.c.id)}">
        <div class="mm-av" style="--c:${colorDe(e)}">${esc(iniciales(e.c))}</div>
        <div class="mm-txt"><b>${esc(`${e.c.nombre || 'Cliente'} ${e.c.apellido || ''}`.trim())}</b><span>${esc(e.address)}</span></div>
        <span class="mm-est" style="--c:${st.color}">${st.label}</span>
      </div>`;
    }).join('') + (vis.length > 400 ? `<div class="mm-vacio">Mostrando 400 de ${vis.length}. Usa el buscador para encontrar más.</div>` : '');
  };
  itemsEl.addEventListener('click', (ev) => {
    const it = ev.target.closest('.mm-item'); if (!it) return;
    if (estado.modo === 'ruta') { const p = ruta.paradas.find(x => String(x.s.id) === it.dataset.id); if (p) seleccionarParada(p, true); return; }
    const e = ubicadas.find(x => String(x.c.id) === it.dataset.id);
    if (e) seleccionar(e, true);
  });

  const aplicarMarcadores = () => {
    const vis = ubicadas.filter(coincide);
    ubicadas.forEach(e => e.marker.setIcon(icono(colorDe(e), estado.sel === e)));
    if (clusterer) {
      clusterer.clearMarkers(true);
      clusterer.addMarkers(vis.map(e => e.marker), true);
      clusterer.render();
    } else {
      const set = new Set(vis);
      ubicadas.forEach(e => e.marker.setMap(set.has(e) ? map : null));
    }
    return vis;
  };

  const ajustarVista = (vis) => {
    if (!vis.length) return;
    const b = new google.maps.LatLngBounds();
    vis.forEach(e => b.extend(e.marker.getPosition()));
    map.fitBounds(b, 50);
    if (vis.length === 1) google.maps.event.addListenerOnce(map, 'idle', () => map.setZoom(15));
  };

  function refrescar(reencuadrar) {
    pintarChips();
    if (estado.modo === 'ruta') return;
    const vis = aplicarMarcadores();
    pintarLista();
    if (estado.sel && !coincide(estado.sel)) cerrarFicha();
    if (reencuadrar) ajustarVista(vis);
  }

  let tRef = null;
  const refrescarPronto = () => {
    clearTimeout(tRef);
    tRef = setTimeout(() => { refrescar(false); if (!usuarioMovio && estado.modo === 'clientes') ajustarVista(ubicadas.filter(coincide)); }, 250);
  };

  // ── Ficha del cliente ──
  const ficha = document.getElementById('mm-ficha');
  function cerrarFicha() {
    const antes = estado.sel;
    estado.sel = null;
    ficha.style.display = 'none';
    if (antes) { antes.marker.setIcon(icono(colorDe(antes), false)); antes.marker.setZIndex(undefined); }
    itemsEl.querySelectorAll('.mm-item.sel').forEach(x => x.classList.remove('sel'));
  }

  function seleccionar(e, volar) {
    if (estado.sel && estado.sel !== e) { estado.sel.marker.setIcon(icono(colorDe(estado.sel), false)); estado.sel.marker.setZIndex(undefined); }
    estado.sel = e;
    usuarioMovio = true;
    e.marker.setIcon(icono(colorDe(e), true));
    e.marker.setZIndex(9999);
    if (volar) { map.panTo(e.marker.getPosition()); if (map.getZoom() < 16) map.setZoom(16); }
    itemsEl.querySelectorAll('.mm-item').forEach(x => x.classList.toggle('sel', x.dataset.id === String(e.c.id)));
    itemsEl.querySelector('.mm-item.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    abrirFicha(e);
  }

  function abrirFicha(e) {
    const c = e.c;
    const st = STATUSES.find(s => s.key === estatusDe(e));
    const deptBadges = [...e.depts].map(dk => {
      const cfg = DEPTS.find(d => d.key === dk);
      const color = cfg ? cfg.color : COLOR_OTRO;
      return `<span class="mm-est" style="--c:${color}">${esc(cfg ? cfg.label : 'Otro')}</span>`;
    }).join('');
    const tel = soloDigitos(c.telefono);
    const ruta = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(e.address)}`;
    ficha.innerHTML = `
      <div style="display:flex;gap:12px;align-items:flex-start;">
        <div class="mm-av" style="--c:${colorDe(e)};width:44px;height:44px;">${esc(iniciales(c))}</div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:.98rem;font-weight:900;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(`${c.nombre || 'Cliente'} ${c.apellido || ''}`.trim())}</div>
          <div style="display:flex;gap:5px;margin-top:5px;flex-wrap:wrap;">${deptBadges}<span class="mm-est" style="--c:${st.color}">${st.label}</span></div>
        </div>
        <button id="mm-cerrar" aria-label="Cerrar" style="background:var(--surface-alt);border:none;border-radius:50%;width:30px;height:30px;min-width:30px;cursor:pointer;color:var(--text-muted);font-size:1.1rem;">&times;</button>
      </div>
      <div style="font-size:.78rem;color:var(--text-secondary,var(--text-muted));margin-top:10px;display:flex;flex-direction:column;gap:4px;">
        <span><i class="fa-solid fa-location-dot" style="width:16px;color:var(--text-muted)"></i> ${esc(e.address)}</span>
        <span><i class="fa-solid fa-phone" style="width:16px;color:var(--text-muted)"></i> ${esc(c.telefono || 'Sin teléfono')}</span>
        <span><i class="fa-solid fa-user-tie" style="width:16px;color:var(--text-muted)"></i> ${representanteDe(c) ? `Representante: <b style="color:var(--text-primary)">${esc(representanteDe(c))}</b>` : 'Sin representante asignado'}</span>
      </div>
      <div class="mm-acciones">
        <a class="mm-acc ${tel ? '' : 'off'}" style="--c:#25d366" href="https://wa.me/${telWhatsApp(c.telefono)}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i>WhatsApp</a>
        <a class="mm-acc" style="--c:#0ea5e9" href="${ruta}" target="_blank" rel="noopener"><i class="fa-solid fa-route"></i>Cómo llegar</a>
        <button class="mm-acc" style="--c:#a855f7" id="mm-abrir"><i class="fa-solid fa-id-card"></i>Ver ficha</button>
      </div>
      <div class="mm-extra">
        <button id="mm-fachada" style="--c:#f59e0b"><i class="fa-solid fa-street-view"></i> <span>Ver fachada</span></button>
        <button id="mm-solar" style="--c:#eab308"><i class="fa-solid fa-solar-panel"></i> <span>Potencial solar</span></button>
      </div>
      <label style="font-size:.66rem;font-weight:800;text-transform:uppercase;letter-spacing:.8px;color:var(--text-muted);display:block;margin-bottom:5px;"><i class="fa-solid fa-file-pen"></i> Nota de campo</label>
      <textarea id="mm-nota" rows="2" placeholder="Escribe una nota sobre esta visita o cliente..." style="width:100%;padding:9px 11px;border:1.5px solid var(--border);border-radius:10px;font-family:inherit;font-size:.82rem;color:var(--text-primary);background:var(--surface-alt);resize:vertical;outline:none;box-sizing:border-box;">${esc(c.nota_mapa || '')}</textarea>
      <button id="mm-guardar" style="width:100%;margin-top:8px;padding:10px;background:var(--primary);color:#04201b;font-weight:800;font-size:.84rem;border:none;border-radius:11px;cursor:pointer;"><i class="fa-solid fa-floppy-disk"></i> Guardar nota</button>
      <div id="mm-estado" style="text-align:center;font-size:.74rem;margin-top:6px;min-height:16px;color:var(--text-muted);"></div>`;
    ficha.style.display = 'block';
    ficha.style.animation = 'none'; void ficha.offsetHeight; ficha.style.animation = '';

    ficha.querySelector('#mm-cerrar').onclick = cerrarFicha;
    ficha.querySelector('#mm-fachada').onclick = () => abrirFachada(e);
    ficha.querySelector('#mm-solar').onclick = () => abrirSolar(e);
    ficha.querySelector('#mm-abrir').onclick = () => {
      if (opts.abrirCliente) opts.abrirCliente(c, e.proyecto);
    };
    const btn = ficha.querySelector('#mm-guardar');
    btn.onclick = async () => {
      const nota = ficha.querySelector('#mm-nota').value.trim();
      const est = ficha.querySelector('#mm-estado');
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
      try {
        c.nota_mapa = nota;
        await saveGranular('clientes_maestro', [{ ...c, nota_mapa: nota }]);
        est.style.color = '#22c55e'; est.textContent = 'Nota guardada';
        setTimeout(() => { est.textContent = ''; }, 3000);
      } catch (err) {
        est.style.color = '#ef4444'; est.textContent = 'No se pudo guardar. Intenta de nuevo.';
      }
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar nota';
    };
  }

  // ── Ventana a pantalla completa (fachada y potencial solar) ──
  // Street View y el potencial solar solo se cargan al pulsar el botón y se destruyen al cerrar (no generan costo después).
  function abrirModal(titulo, sub) {
    cerrarModal();
    const m = document.createElement('div');
    m.className = 'mm-modal'; m.id = 'mm-modal';
    m.innerHTML = `<div class="mm-modal-cab"><b>${esc(titulo)}<small>${esc(sub)}</small></b><button id="mm-modal-x"><i class="fa-solid fa-xmark"></i> Cerrar</button></div>
      <div class="mm-modal-cuerpo" id="mm-modal-cuerpo"><div class="mm-modal-msg"><span><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</span></div></div>`;
    document.body.appendChild(m);
    m.querySelector('#mm-modal-x').onclick = cerrarModal;
    document.addEventListener('keydown', escModal);
    return m.querySelector('#mm-modal-cuerpo');
  }
  function escModal(ev) { if (ev.key === 'Escape') cerrarModal(); }
  function cerrarModal() {
    const m = document.getElementById('mm-modal');
    if (m) m.remove();
    document.removeEventListener('keydown', escModal);
  }
  const mensaje = (cuerpo, html) => { cuerpo.innerHTML = `<div class="mm-modal-msg"><span>${html}</span></div>`; };
  const nombreDe = (c) => `${c.nombre || 'Cliente'} ${c.apellido || ''}`.trim();

  function abrirFachada(e) {
    const cuerpo = abrirModal(nombreDe(e.c), 'Fachada · ' + e.address);
    const casa = { lat: e.lat, lng: e.lng };
    const sv = new google.maps.StreetViewService();
    const pedido = { location: casa, radius: 80 };
    if (google.maps.StreetViewSource) pedido.source = google.maps.StreetViewSource.OUTDOOR;
    if (google.maps.StreetViewPreference) pedido.preference = google.maps.StreetViewPreference.NEAREST;
    sv.getPanorama(pedido, (data, status) => {
      if (!document.getElementById('mm-modal')) return;
      if (status !== 'OK' || !data || !data.location) {
        mensaje(cuerpo, 'No hay imágenes de Street View cerca de esta dirección.');
        return;
      }
      cuerpo.innerHTML = '<div></div>';
      new google.maps.StreetViewPanorama(cuerpo.firstChild, {
        pano: data.location.pano,
        pov: { heading: rumbo(data.location.latLng, casa), pitch: 4 },
        zoom: 1, addressControl: false, fullscreenControl: false, motionTracking: false, motionTrackingControl: false,
      });
    });
  }

  // ── Potencial solar del techo (Google Solar API) ──
  // Solo se consulta al pulsar el botón y el resultado se guarda 90 días en el navegador.
  const claveMaps = () => {
    const sc = document.querySelector('script[src*="maps.googleapis.com/maps/api/js"]');
    try { return new URL(sc.src).searchParams.get('key') || ''; } catch (err) { return ''; }
  };
  async function datosSolares(lat, lng) {
    const k = `rs_solar_${lat.toFixed(5)},${lng.toFixed(5)}`;
    try {
      const g = JSON.parse(localStorage.getItem(k) || 'null');
      if (g && Date.now() - g.t < 90 * 864e5) return g.d;
    } catch (err) { /* sin caché */ }
    const url = `https://solar.googleapis.com/v1/buildingInsights:findClosest?location.latitude=${lat}&location.longitude=${lng}&requiredQuality=MEDIUM&key=${encodeURIComponent(claveMaps())}`;
    const r = await fetch(url);
    const j = await r.json().catch(() => ({}));
    const d = r.ok ? j : { error: (j.error && j.error.status) || r.status };
    if (r.ok || r.status === 404) { try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), d })); } catch (err) { /* lleno */ } }
    return d;
  }
  const num = (n, dec = 0) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: dec, minimumFractionDigits: dec });

  async function abrirSolar(e) {
    const cuerpo = abrirModal(nombreDe(e.c), 'Potencial solar · ' + e.address);
    try {
      const d = await datosSolares(e.lat, e.lng);
      if (!document.getElementById('mm-modal')) return;
      if (d.error) {
        const sinDatos = d.error === 'NOT_FOUND' || d.error === 404;
        mensaje(cuerpo, sinDatos
          ? 'Google no tiene datos solares de este techo.<br><small>Pasa en algunas zonas rurales o casas muy nuevas.</small>'
          : 'No se pudo consultar el potencial solar.<br><small>Revisa que la Solar API esté activada y permitida en la clave de Google.</small>');
        return;
      }
      const sp = d.solarPotential || {};
      const cap = sp.panelCapacityWatts || 400;
      const cfgs = (sp.solarPanelConfigs || []).filter(c => c.panelsCount > 0);
      const max = cfgs[cfgs.length - 1] || {};
      const maxPaneles = sp.maxArrayPanelsCount || max.panelsCount || 0;
      const kwhMax = max.yearlyEnergyDcKwh || 0;
      // Hasta 6 tamaños de sistema repartidos entre el más chico y el más grande
      const pasos = [];
      if (cfgs.length) {
        const n = Math.min(6, cfgs.length);
        for (let i = 0; i < n; i++) pasos.push(cfgs[Math.round(i * (cfgs.length - 1) / Math.max(1, n - 1))]);
      }
      const fecha = d.imageryDate ? `${d.imageryDate.month}/${d.imageryDate.year}` : '';
      const ft2 = (m2) => num((m2 || 0) * 10.7639);
      cuerpo.innerHTML = `<div class="mm-solar"><div class="mm-solar-in">
        <div style="font-size:.78rem;color:var(--text-muted);">Estimación de Google con imágenes satelitales${fecha ? ' de ' + fecha : ''}. Úsala como referencia para la visita; el diseño final lo define el técnico.</div>
        <div class="mm-solar-kpis">
          <div class="mm-kpi"><small>Paneles máximos</small><b>${num(maxPaneles)}</b><span>de ${num(cap)} W cada uno</span></div>
          <div class="mm-kpi"><small>Sistema máximo</small><b>${num(maxPaneles * cap / 1000, 1)} kW</b><span>potencia instalada</span></div>
          <div class="mm-kpi"><small>Energía al año</small><b>${num(kwhMax)} kWh</b><span>≈ ${num(kwhMax / 12)} kWh al mes</span></div>
          <div class="mm-kpi"><small>Sol al año</small><b>${num(sp.maxSunshineHoursPerYear)} h</b><span>en la mejor zona del techo</span></div>
          <div class="mm-kpi"><small>Área del techo</small><b>${ft2(sp.wholeRoofStats && sp.wholeRoofStats.areaMeters2)} ft²</b><span>${(sp.roofSegmentStats || []).length} caras del techo</span></div>
          <div class="mm-kpi"><small>Área útil para paneles</small><b>${ft2(sp.maxArrayAreaMeters2)} ft²</b><span>sin sombras ni bordes</span></div>
        </div>
        ${pasos.length ? `<table class="mm-tabla"><thead><tr><th>Paneles</th><th>Sistema</th><th>kWh al año</th><th>kWh al mes</th></tr></thead><tbody>
          ${pasos.map(c => `<tr><td>${num(c.panelsCount)}</td><td>${num(c.panelsCount * cap / 1000, 1)} kW</td><td>${num(c.yearlyEnergyDcKwh)}</td><td>${num(c.yearlyEnergyDcKwh / 12)}</td></tr>`).join('')}
        </tbody></table>` : ''}
        <div style="font-size:.7rem;color:var(--text-muted);margin-top:10px;">La energía es en corriente directa (DC): a la casa llega aproximadamente un 85%, después del inversor.</div>
      </div></div>`;
    } catch (err) {
      console.warn('[Mi Mapa] Solar:', err);
      if (document.getElementById('mm-modal')) mensaje(cuerpo, 'No se pudo consultar el potencial solar. Intenta de nuevo.');
    }
  }

  // ── Ruta de hoy (servicios pendientes de hoy y atrasados) ──
  const ruta = { paradas: [], marcadores: [], linea: null, cargada: false };
  const pad2 = (n) => String(n).padStart(2, '0');
  const diaDe = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const horaDe = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  (async () => {
    if (!opts.conRuta) return;
    try {
      const r = await fetch('/api/servicios');
      if (!r.ok) return;
      const j = await r.json();
      const hoy = diaDe(new Date());
      const lista = (j.servicios || [])
        .filter(sv => sv.estado === 'Pendiente' && sv.fecha_programada && diaDe(new Date(sv.fecha_programada)) <= hoy && sv.cliente && sv.cliente.direccion)
        .sort((a, b) => new Date(a.fecha_programada) - new Date(b.fecha_programada));
      if (!(j.servicios || []).length) return; // sin servicios: no se muestra la pestaña
      ruta.paradas = lista.map((sv, i) => ({ s: sv, n: i + 1, atrasado: diaDe(new Date(sv.fecha_programada)) < hoy }));
      ruta.cargada = true;
      const tab = document.getElementById('mm-tab-ruta');
      if (tab) { tab.style.display = ''; document.getElementById('mm-nr').textContent = ruta.paradas.length; }
    } catch (err) { /* la ruta es opcional */ }
  })();

  screen.querySelector('.mm-tabs').addEventListener('click', (ev) => {
    if (caja.classList.contains('lista-off')) plegar(false);
    const b = ev.target.closest('[data-modo]'); if (!b || b.dataset.modo === estado.modo) return;
    screen.querySelectorAll('.mm-tabs button').forEach(x => x.classList.toggle('on', x === b));
    if (b.dataset.modo === 'ruta') entrarRuta(); else salirRuta();
  });

  function quitarRuta() {
    ruta.marcadores.forEach(m => m.setMap(null));
    ruta.marcadores = [];
    if (ruta.linea) { ruta.linea.setMap(null); ruta.linea = null; }
  }
  function salirRuta() {
    estado.modo = 'clientes';
    quitarRuta();
    cerrarFicha();
    screen.querySelector('.rs-head-debajo').style.opacity = '';
    screen.querySelector('.rs-head-debajo').style.pointerEvents = '';
    refrescar(true);
  }
  function entrarRuta() {
    estado.modo = 'ruta';
    cerrarFicha();
    // Ocultar los clientes mientras se ve la ruta
    if (clusterer) clusterer.clearMarkers(); else ubicadas.forEach(e => e.marker.setMap(null));
    const deb = screen.querySelector('.rs-head-debajo');
    deb.style.opacity = '.4'; deb.style.pointerEvents = 'none';
    pintarRuta();
    const pendientes = ruta.paradas.filter(p => p.lat == null && !p.fallo);
    let quedan = pendientes.length;
    if (!quedan) dibujarRuta();
    pendientes.forEach(p => {
      geocodeCached(geocoder, { address: p.s.cliente.direccion }, (res, st) => {
        if (st === 'OK' && res && res[0]) { p.lat = res[0].geometry.location.lat(); p.lng = res[0].geometry.location.lng(); }
        else p.fallo = true;
        if (--quedan === 0 && estado.modo === 'ruta') dibujarRuta();
      });
    });
  }
  const colorParada = (p) => p.atrasado ? '#ef4444' : '#0d9488';
  function dibujarRuta() {
    quitarRuta();
    const conPos = ruta.paradas.filter(p => p.lat != null);
    const b = new google.maps.LatLngBounds();
    conPos.forEach(p => {
      const pos = { lat: p.lat, lng: p.lng };
      const m = new google.maps.Marker({
        map, position: pos, zIndex: 2000 - p.n, title: `${p.n}. ${p.s.cliente.nombre || ''}`,
        label: { text: String(p.n), color: '#ffffff', fontWeight: '900', fontSize: '12px' },
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 14, fillColor: colorParada(p), fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 3 },
      });
      m.addListener('click', () => seleccionarParada(p, false));
      p.marker = m;
      ruta.marcadores.push(m);
      b.extend(pos);
    });
    if (conPos.length > 1) {
      ruta.linea = new google.maps.Polyline({ map, path: conPos.map(p => ({ lat: p.lat, lng: p.lng })), strokeColor: '#0d9488', strokeOpacity: 0.8, strokeWeight: 4 });
    }
    if (conPos.length) { map.fitBounds(b, 70); if (conPos.length === 1) google.maps.event.addListenerOnce(map, 'idle', () => map.setZoom(15)); }
    pintarRuta();
  }
  function enlaceRuta() {
    const ps = ruta.paradas.filter(p => p.lat != null);
    if (!ps.length) return '';
    const punto = (p) => `${p.lat},${p.lng}`;
    const ult = ps[ps.length - 1];
    const medio = ps.slice(0, -1).slice(0, 9).map(punto).join('|');
    return `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(punto(ult))}${medio ? '&waypoints=' + encodeURIComponent(medio) : ''}`;
  }
  function pintarRuta() {
    if (estado.modo !== 'ruta') return;
    if (!ruta.paradas.length) {
      itemsEl.innerHTML = '<div class="mm-vacio"><i class="fa-solid fa-mug-hot" style="font-size:1.8rem;opacity:.4;display:block;margin-bottom:10px;"></i>No tienes servicios pendientes para hoy.</div>';
      return;
    }
    const link = enlaceRuta();
    itemsEl.innerHTML = (link ? `<a class="mm-ruta-btn" href="${link}" target="_blank" rel="noopener"><i class="fa-solid fa-diamond-turn-right"></i> Abrir ruta en Google Maps</a>` : '')
      + ruta.paradas.map(p => {
        const f = new Date(p.s.fecha_programada);
        return `<div class="mm-item ${estado.selParada === p ? 'sel' : ''}" data-id="${esc(p.s.id)}">
          <div class="mm-num" style="--c:${colorParada(p)}">${p.n}</div>
          <div class="mm-txt"><b>${esc(p.s.cliente.nombre || 'Cliente')}</b><span>${p.atrasado ? 'Atrasado · ' + esc(f.toLocaleDateString('es', { day: 'numeric', month: 'short' })) : esc(horaDe(f))} · ${esc(p.s.tipo || 'Servicio')}</span></div>
          ${p.fallo ? '<span class="mm-est" style="--c:#94a3b8">Sin ubicar</span>' : `<span class="mm-est" style="--c:${p.s.unidad === 'Renew Solar' ? '#f59e0b' : '#0ea5e9'}">${esc((p.s.unidad || '').replace('Renew ', ''))}</span>`}
        </div>`;
      }).join('');
  }
  function seleccionarParada(p, volar) {
    estado.selParada = p;
    if (volar && p.lat != null) { map.panTo({ lat: p.lat, lng: p.lng }); if (map.getZoom() < 15) map.setZoom(15); }
    itemsEl.querySelectorAll('.mm-item').forEach(x => x.classList.toggle('sel', x.dataset.id === String(p.s.id)));
    const sv = p.s, c = sv.cliente;
    const tel = soloDigitos(c.telefono);
    const f = new Date(sv.fecha_programada);
    ficha.innerHTML = `
      <div style="display:flex;gap:12px;align-items:flex-start;">
        <div class="mm-num" style="--c:${colorParada(p)};width:44px;height:44px;font-size:1rem;">${p.n}</div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:.98rem;font-weight:900;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(c.nombre || 'Cliente')}</div>
          <div style="font-size:.76rem;color:var(--text-muted);margin-top:3px;">${p.atrasado ? '<b style="color:#ef4444">Atrasado</b> · ' + esc(f.toLocaleDateString('es', { day: 'numeric', month: 'short' })) : esc(horaDe(f))} · ${esc(sv.tipo || 'Servicio')} · ${esc(sv.unidad || '')}</div>
        </div>
        <button id="mm-cerrar" aria-label="Cerrar" style="background:var(--surface-alt);border:none;border-radius:50%;width:30px;height:30px;min-width:30px;cursor:pointer;color:var(--text-muted);font-size:1.1rem;">&times;</button>
      </div>
      <div style="font-size:.78rem;color:var(--text-secondary,var(--text-muted));margin-top:10px;display:flex;flex-direction:column;gap:4px;">
        <span><i class="fa-solid fa-location-dot" style="width:16px;color:var(--text-muted)"></i> ${esc(c.direccion)}</span>
        ${sv.descripcion ? `<span><i class="fa-solid fa-note-sticky" style="width:16px;color:var(--text-muted)"></i> ${esc(sv.descripcion)}</span>` : ''}
      </div>
      <div class="mm-acciones">
        <a class="mm-acc ${tel ? '' : 'off'}" style="--c:#25d366" href="https://wa.me/${telWhatsApp(c.telefono)}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i>WhatsApp</a>
        <a class="mm-acc" style="--c:#0ea5e9" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(c.direccion)}" target="_blank" rel="noopener"><i class="fa-solid fa-route"></i>Cómo llegar</a>
        <button class="mm-acc" style="--c:#0d9488" id="mm-ir-serv"><i class="fa-solid fa-screwdriver-wrench"></i>Servicio</button>
      </div>
      ${p.lat != null ? '<div class="mm-extra" style="grid-template-columns:1fr;margin:0;"><button id="mm-fachada" style="--c:#f59e0b"><i class="fa-solid fa-street-view"></i> <span>Ver fachada</span></button></div>' : ''}`;
    ficha.style.display = 'block';
    ficha.querySelector('#mm-cerrar').onclick = () => { ficha.style.display = 'none'; estado.selParada = null; itemsEl.querySelectorAll('.mm-item.sel').forEach(x => x.classList.remove('sel')); };
    ficha.querySelector('#mm-ir-serv').onclick = () => opts.irAServicios && opts.irAServicios();
    const fb = ficha.querySelector('#mm-fachada');
    if (fb) fb.onclick = () => abrirFachada({ c: { nombre: c.nombre }, lat: p.lat, lng: p.lng, address: c.direccion });
  }

  // ── Ubicar direcciones y crear un marcador por cliente ──
  pintarChips();
  pintarLista();
  const geocoder = new google.maps.Geocoder();
  entradas.forEach(e => {
    geocodeCached(geocoder, { address: e.address }, (results, status) => {
      if (status !== 'OK' || !results || !results[0]) { noHalladas++; pintarAviso(); return; }
      ubicados++; pintarAviso();
      const lat = results[0].geometry.location.lat();
      const lng = results[0].geometry.location.lng();
      e.lat = lat; e.lng = lng;
      // Clientes en la misma dirección: se separan un poco para poder tocarlos
      const k = `${lat.toFixed(4)},${lng.toFixed(4)}`;
      const n = offsets[k] = (offsets[k] || 0) + 1;
      const r = (n - 1) * 0.00035, a = (n - 1) * Math.PI / 3;
      e.marker = new google.maps.Marker({
        position: new google.maps.LatLng(lat + Math.sin(a) * r, lng + Math.cos(a) * r),
        title: `${e.c.nombre || 'Cliente'} ${e.c.apellido || ''}`.trim(),
        icon: icono(colorDe(e), false),
        map: clusterer ? null : map,
      });
      e.marker.addListener('click', () => seleccionar(e, false));
      ubicadas.push(e);
      refrescarPronto();
    });
  });
}
