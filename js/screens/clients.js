import { getClientesMaestro, createDynamicDeal, updateClientMaestro, getDB, getDeptArray, uploadFile, getAdminWorkers, getCurrentUser, isProjectFinished } from '../api.js';
// Removed import from ../app.js to break circular dependency
import { showToast } from '../components/toast.js';
import { estilosRespuesta, estadoRespuesta, preguntaRespuesta, activarRespuesta } from '../components/respuesta.js?v=1';
import { asignacionesDe, buscarAsignaciones, pintarAsignaciones } from '../components/historial-asignaciones.js?v=1';
import { t } from '../i18n.js';


let editingClientId = null;
let currentClientsTab = 'prospectos'; // 'prospectos' | 'clientes' (en proceso) | 'cerrados' | 'declinados' | 'kanban' | 'asignaciones'

// Vista de "Citas" solo para quien es únicamente técnico (si además es Admin, Vendedor, etc. ve sus clientes)
function esTecnicoPuro(user) {
  const roles = user ? window.getUserRoles(user) : [];
  return roles.some(r => /t[eé]cn[io]co/i.test(r)) && roles.every(r => /t[eé]cn[io]co/i.test(r));
}
let activeDeptFilter = null;
const _veAsignaciones = (user) => !!user && window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo'].includes(r));

// ── Helpers ──────────────────────────────────────────────────
function cleanDisplay(val) {
  if (!val) return '';
  let s = String(val).trim();
  while (s.startsWith('=')) s = s.substring(1).trim();
  return s.replace(/,\s*=/g, ', ').trim();
}

// Ciudad del cliente: campo ciudad o, si no existe, se saca de la dirección.
// Entiende direcciones con o sin comas:
//   "123 Main St, Miami, FL 33101, USA"      → Miami
//   "2111 Pennington dr Arlington tx 76014"  → Arlington
//   "500 Ocean Dr Apt 4B Miami Beach FL"     → Miami Beach
const US_STATES = {
  al: 'alabama', ak: 'alaska', az: 'arizona', ar: 'arkansas', ca: 'california', co: 'colorado', ct: 'connecticut',
  de: 'delaware', dc: 'district of columbia', fl: 'florida', ga: 'georgia', hi: 'hawaii', id: 'idaho', il: 'illinois',
  in: 'indiana', ia: 'iowa', ks: 'kansas', ky: 'kentucky', la: 'louisiana', me: 'maine', md: 'maryland',
  ma: 'massachusetts', mi: 'michigan', mn: 'minnesota', ms: 'mississippi', mo: 'missouri', mt: 'montana',
  ne: 'nebraska', nv: 'nevada', nh: 'new hampshire', nj: 'new jersey', nm: 'new mexico', ny: 'new york',
  nc: 'north carolina', nd: 'north dakota', oh: 'ohio', ok: 'oklahoma', or: 'oregon', pa: 'pennsylvania',
  pr: 'puerto rico', ri: 'rhode island', sc: 'south carolina', sd: 'south dakota', tn: 'tennessee', tx: 'texas',
  ut: 'utah', vt: 'vermont', va: 'virginia', wa: 'washington', wv: 'west virginia', wi: 'wisconsin', wy: 'wyoming'
};
const STATE_NAMES = Object.values(US_STATES).sort((a, b) => b.split(' ').length - a.split(' ').length);
const STREET_SUFFIX = new Set(['st', 'street', 'str', 'ave', 'av', 'avenue', 'rd', 'road', 'dr', 'drive', 'blvd', 'boulevard',
  'ln', 'lane', 'ct', 'court', 'cir', 'circle', 'way', 'pl', 'place', 'pkwy', 'parkway', 'hwy', 'highway', 'ter', 'terrace',
  'trl', 'trail', 'loop', 'run', 'path', 'cv', 'cove', 'pt', 'point', 'sq', 'square', 'xing', 'crossing', 'row', 'walk',
  'aly', 'alley', 'bnd', 'bend', 'pass', 'pike', 'expy', 'fwy', 'tpke', 'plz', 'plaza', 'cres', 'crescent', 'grv', 'grove',
  'hl', 'hill', 'hts', 'heights', 'pt', 'blf', 'cswy', 'mnr', 'manor', 'ovl', 'oval', 'rdg', 'ridge', 'vw', 'view', 'trce', 'trace']);
const SAINT_NEXT = new Set(['lucie', 'cloud', 'petersburg', 'augustine', 'johns', 'louis', 'paul', 'charles', 'george']);
const DIRECTIONALS = new Set(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw', 'north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest']);
const UNIT_WORDS = new Set(['apt', 'apartment', 'unit', 'ste', 'suite', 'lot', 'bldg', 'building', 'floor', 'rm', 'room', 'spc', 'space', 'trlr']);
const COUNTRY_RE = /\s*,?\s*(usa|u\.s\.a\.?|u\.s\.|us|united states( of america)?|ee\.?\s?uu\.?|estados unidos)\s*$/i;

function _titleCity(str) {
  return str.toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()).replace(/\bSt\b\.?/g, 'St.').trim();
}

function getClientCity(c) {
  if (!c) return '';
  const direct = cleanDisplay(c.ciudad || c.city || '');
  if (direct) return _titleCity(direct);

  let addr = cleanDisplay(c.direccion || '').replace(/\s+/g, ' ').trim();
  if (!addr) return '';
  addr = addr.replace(COUNTRY_RE, '').trim();

  // Partes separadas por comas: si alguna es "solo ciudad" (sin números ni estado), úsala
  const parts = addr.split(',').map(x => x.trim()).filter(Boolean);

  // Trabajamos con palabras para soportar direcciones sin comas
  let words = addr.replace(/,/g, ' , ').split(' ').filter(Boolean);
  const low = () => words.map(w => w.toLowerCase().replace(/\.$/, ''));
  const popComma = () => { while (words.length && words[words.length - 1] === ',') words.pop(); };

  // 1) Quitar ZIP del final (33101 o 33101-1234)
  popComma();
  if (words.length && /^\d{5}(-\d{4})?$/.test(words[words.length - 1])) words.pop();
  popComma();

  // 2) Quitar estado del final (código "TX" o nombre "Texas", "New York")
  let removedState = false;
  if (words.length) {
    const last = low()[words.length - 1];
    if (last.length === 2 && US_STATES[last]) { words.pop(); removedState = true; }
    else {
      for (const name of STATE_NAMES) {
        const n = name.split(' ').length;
        if (words.length > n && low().slice(-n).join(' ') === name) { words.splice(-n, n); removedState = true; break; }
      }
    }
  }
  popComma();
  // ZIP antes del estado ("Miami 33101 FL")
  if (words.length && /^\d{5}(-\d{4})?$/.test(words[words.length - 1])) { words.pop(); popComma(); }
  if (!words.length) return '';

  // 3) Si quedan comas, la última parte suele ser la ciudad
  const lastComma = words.lastIndexOf(',');
  if (lastComma >= 0) {
    const tail = words.slice(lastComma + 1);
    if (tail.length && !tail.some(w => /\d/.test(w))) return _titleCity(tail.join(' '));
    words = tail.length ? tail : words.slice(0, lastComma);
  }

  // 4) Sin comas: la ciudad son las palabras después del tipo de calle / número de apartamento
  const lw = low();
  let start = -1;
  for (let i = 0; i < lw.length; i++) {
    if (STREET_SUFFIX.has(lw[i]) && i > 0 && !(lw[i] === 'st' && SAINT_NEXT.has(lw[i + 1]))) start = i + 1;
    else if (UNIT_WORDS.has(lw[i]) || lw[i].startsWith('#')) {
      start = i + 1;
      if (!lw[i].startsWith('#') || lw[i] === '#') {
        // saltar el valor del apartamento ("Apt 4B", "# 12")
        if (start < lw.length && /\d/.test(lw[start])) start++;
      }
    }
  }
  if (start >= 0) {
    while (start < lw.length && DIRECTIONALS.has(lw[start]) && start < lw.length - 1) start++;
    const city = words.slice(start).filter(w => !/\d/.test(w));
    if (city.length && city.length <= 4) return _titleCity(city.join(' '));
  }

  // 5) Último recurso: palabras finales sin números (solo si había estado o comas)
  if (removedState || parts.length > 1 || (!/\d/.test(addr) && words.length <= 3)) {
    const tail = [];
    for (let i = words.length - 1; i >= 0 && tail.length < 2; i--) {
      if (/\d/.test(words[i]) || STREET_SUFFIX.has(lw[i])) break;
      tail.unshift(words[i]);
    }
    if (tail.length) return _titleCity(tail.join(' '));
  }
  return '';
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Buenos días ☀️';
  if (h < 18) return 'Buenas tardes 🌤️';
  return 'Buenas noches <i class="fa-solid fa-moon"></i>';
}

// ── Main render ──────────────────────────────────────────────
export async function renderClients() {
  try {
    const container = document.getElementById('lista-clientes-movil');
    const user = getCurrentUser();
    const isTecnico = esTecnicoPuro(user);
    if (!container) return;

    // ── Populate header greeting & avatar ───────────────────
    const greetEl = document.getElementById('clients-greeting-time');
    const nameEl = document.getElementById('clients-greeting-name');
    const avatarEl = document.getElementById('clients-avatar-btn');
    const badgeEl = document.getElementById('clients-pipeline-badge');

    if (greetEl) greetEl.style.display = 'none';
    
    if (badgeEl) {
      const activeUnit = (localStorage.getItem('active_unit') || 'Solar').toLowerCase();
      badgeEl.style.display = 'flex';
      
      let bgColor = 'rgba(245, 158, 11, 0.1)';
      let borderColor = 'rgba(245, 158, 11, 0.2)';
      let textColor = '#f59e0b';
      let icon = '<i class="fas fa-sun"></i>';
      let text = 'Solar';
      
      if (activeUnit.includes('water')) {
        bgColor = 'rgba(14, 165, 233, 0.1)';
        borderColor = 'rgba(14, 165, 233, 0.2)';
        textColor = '#0ea5e9';
        icon = '<i class="fas fa-water"></i>';
        text = 'Water';
      } else if (activeUnit.includes('home')) {
        bgColor = 'rgba(168, 85, 247, 0.1)';
        borderColor = 'rgba(168, 85, 247, 0.2)';
        textColor = '#a855f7';
        icon = '<i class="fas fa-home"></i>';
        text = 'Home';
      }
      
      badgeEl.style.background = bgColor;
      badgeEl.style.borderColor = borderColor;
      badgeEl.style.color = textColor;
      badgeEl.innerHTML = `${icon} <span>${text}</span>`;
    }
    if (nameEl) {
      const fullUserName = user && user.nombre ? user.nombre : (user && user.email ? user.email.split('@')[0] : 'Usuario');
      const firstName = fullUserName.split(' ')[0];
      const titleBase = isTecnico ? (t('clients_title_tech') || 'Mis Citas') : 'Mis Clientes';
      nameEl.textContent = isTecnico ? `${titleBase} - ${firstName}` : titleBase;
      console.log('Title updated to:', nameEl.textContent);
    }
    if (avatarEl) {
      if (user.foto) {
        avatarEl.style.backgroundImage = `url(${user.foto})`;
        avatarEl.style.backgroundSize = 'cover';
        avatarEl.style.backgroundPosition = 'center';
        avatarEl.style.color = 'transparent';
        avatarEl.style.border = '2px solid rgba(255,255,255,0.2)';
      } else {
        avatarEl.textContent = ((user.nombre ? user.nombre[0] : '') + (user.apellido ? user.apellido[0] : '')).toUpperCase();
      }
    }

    // ── Skeleton ─────────────────────────────────────────────
    container.innerHTML = `
    <div class="skeleton" style="height:120px; border-radius:16px; margin-bottom:12px"></div>
    <div class="skeleton" style="height:120px; border-radius:16px; margin-bottom:12px"></div>
    <div class="skeleton" style="height:120px; border-radius:16px; margin-bottom:12px"></div>
  `;

    if (activeDeptFilter === null) activeDeptFilter = localStorage.getItem('active_unit') || 'Todos';

    // ── Render Department Pills ──────────────────────────────
    const deptContainer = document.getElementById('clients-dept-filter');
    if (deptContainer) {
      const isHighRole = window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo'].includes(r));
      const units = isHighRole ? ['Renew Solar', 'Renew Water', 'Renew Home'] : (user.unidades || ['Renew Solar']);
      
      const depts = ['Todos', ...units.map(u => u.replace('Renew ', ''))];
      
      deptContainer.innerHTML = depts.map(dept => {
        const isActive = activeDeptFilter.toLowerCase().includes(dept.toLowerCase()) || (activeDeptFilter === 'Todos' && dept === 'Todos');
        let color = 'var(--text-secondary)';
        let bg = 'transparent';
        let border = 'var(--border)';
        if (isActive) {
          if (dept === 'Todos') { color = 'var(--primary)'; bg = 'rgba(0, 223, 191, 0.1)'; border = 'var(--primary)'; }
          else if (dept === 'Solar') { color = '#f59e0b'; bg = 'rgba(245, 158, 11, 0.1)'; border = '#f59e0b'; }
          else if (dept === 'Water') { color = '#0ea5e9'; bg = 'rgba(14, 165, 233, 0.1)'; border = '#0ea5e9'; }
          else if (dept === 'Home') { color = '#a855f7'; bg = 'rgba(168, 85, 247, 0.1)'; border = '#a855f7'; }
        }
        return `<button class="dept-filter-pill" data-dept="${dept}" style="padding: 6px 16px; border-radius: 20px; font-size: 0.75rem; font-weight: 700; cursor: pointer; white-space: nowrap; transition: all 0.2s; color: ${color}; background: ${bg}; border: 1px solid ${border}; flex-shrink: 0;">${dept.toUpperCase()}</button>`;
      }).join('');

      deptContainer.querySelectorAll('.dept-filter-pill').forEach(pill => {
        pill.addEventListener('click', () => {
          activeDeptFilter = pill.dataset.dept === 'Todos' ? 'Todos' : 'Renew ' + pill.dataset.dept;
          _skeletonLista(document.getElementById('lista-clientes-movil'), currentClientsTab);
          renderClients(); 
        });
      });
    }

    // ── Search Bar ───────────────────────────────────────────
    let searchHTML = '';
    searchHTML = `
      <div>
        <div style="position:relative;">
          <i class="fa-solid fa-magnifying-glass" style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:0.85rem;"></i>
          <input id="clients-app-search" type="text" placeholder="Buscar por nombre, teléfono o correo..." autocomplete="off"
            style="width:100%;padding:11px 14px 11px 40px;border-radius:14px;border:1.5px solid var(--border);background:var(--surface);color:var(--text-primary);font-size:0.82rem;font-weight:600;box-sizing:border-box;outline:none;"
            onfocus="this.style.borderColor='var(--primary)'" onblur="this.style.borderColor='var(--border)'">
        </div>
      </div>
    `;

    // ── Wire up tab switching ─────────────────────────────────
    const tabCerrados = document.querySelector('[data-clients-tab="cerrados"]');
    if (tabCerrados) tabCerrados.style.display = isTecnico ? 'none' : '';
    if (isTecnico && currentClientsTab === 'cerrados') currentClientsTab = 'clientes';
    // Historial de asignaciones de representante: solo Admin y CEO
    const tabAsig = document.querySelector('[data-clients-tab="asignaciones"]');
    const veAsignaciones = _veAsignaciones(user);
    if (tabAsig) tabAsig.style.display = veAsignaciones ? '' : 'none';
    if (!veAsignaciones && currentClientsTab === 'asignaciones') {
      currentClientsTab = 'prospectos';
      document.querySelectorAll('[data-clients-tab]').forEach(b => b.classList.toggle('active', b.dataset.clientsTab === 'prospectos'));
    }
    document.querySelectorAll('[data-clients-tab]').forEach(btn => {
      // Update tab labels
      if (isTecnico) {
        const tabKey = btn.dataset.clientsTab;
        if (tabKey === 'kanban') {
          btn.innerHTML = '<i class="fa-solid fa-grip-vertical"></i>Vista Kanban';
          btn.style.cssText += ';display:inline-flex;align-items:center;justify-content:center;gap:5px;';
        } else btn.textContent = tabKey === 'prospectos' ? t('clients_tab_prospects_tech') : t('clients_tab_clients_tech');
      } else {
        const tabKey = btn.dataset.clientsTab;
        if (tabKey === 'kanban') {
          btn.innerHTML = '<i class="fa-solid fa-grip-vertical"></i>Vista Kanban';
          btn.style.cssText += ';display:inline-flex;align-items:center;justify-content:center;gap:5px;';
        } else if (tabKey === 'declinados') {
          btn.textContent = 'Declinado';
        } else {
          btn.textContent = { prospectos: 'Prospecto', clientes: 'Aplicado', cerrados: 'Cliente' }[tabKey] || btn.textContent;
        }
      }

      // Remove old listeners by cloning
      const fresh = btn.cloneNode(true);
      btn.parentNode.replaceChild(fresh, btn);
      fresh.addEventListener('click', () => {
        document.querySelectorAll('[data-clients-tab]').forEach(b => b.classList.remove('active'));
        fresh.classList.add('active');
        currentClientsTab = fresh.dataset.clientsTab;
        _skeletonLista(container, currentClientsTab);
        // Kanban manages its own padding internally
        if (currentClientsTab === 'kanban') {
          container.classList.remove('px-4');
          container.style.paddingLeft = '0';
          container.style.paddingRight = '0';
        } else {
          container.classList.add('px-4');
          container.style.paddingLeft = '';
          container.style.paddingRight = '';
        }
        _renderList(user, container);
      });
    });

    // Insert Search Bar between tabs wrapper and list container
    let searchEl = document.getElementById('clients-app-search-container');
    if (!searchEl) {
      searchEl = document.createElement('div');
      searchEl.id = 'clients-app-search-container';
      searchEl.innerHTML = searchHTML;
      // Va en la barra de filtros del encabezado (a la derecha); si no existe, antes de la lista
      const barraDer = document.getElementById('clients-barra-der');
      if (barraDer) barraDer.appendChild(searchEl);
      else { searchEl.style.padding = '0 16px'; searchEl.style.marginBottom = '4px'; container.parentNode.insertBefore(searchEl, container); }
      document.getElementById('clients-app-search')?.addEventListener('input', () => {
        _renderList(user, container);
      });
    }
    // Show/hide search based on active tab (kanban has its own chip filters)
    searchEl.style.display = currentClientsTab === 'kanban' ? 'none' : 'block';

    // ── Wire "+" nav button → open new prospect modal ────────
    const navPlus = document.getElementById('nav-btn-nuevo-cliente');
    if (navPlus) {
      const freshPlus = navPlus.cloneNode(true);
      navPlus.parentNode.replaceChild(freshPlus, navPlus);
      freshPlus.addEventListener('click', (e) => {
        e.preventDefault();
        editingClientId = null;
        resetModal();
        const title = document.querySelector('#modal-nuevo-cliente h3');
        if (title) title.textContent = 'Nuevo Prospecto';
        const modal = document.getElementById('modal-nuevo-cliente');
        if (modal) { modal.classList.remove('nuclear-hidden'); modal.style.display = 'flex'; }

        const mapCont = document.getElementById('quick-map-container');
        if (mapCont) mapCont.style.display = 'block';
        const dirInput = document.getElementById('quick-direccion');
        if (dirInput) dirInput.dataset.quickMapsLoaded = '';

        // Department is NOT pre-selected based on filter — user must pick it explicitly

        if (window.initQuickMaps) setTimeout(window.initQuickMaps, 400);
      });
    }

    // ── Wire modal controls ──────────────────────────────────
    _wireModalControls(user, container);

    // ── Initial list render ──────────────────────────────────
    await _renderList(user, container);
  } catch (err) {
    console.error('Error rendering clients:', err);
    container.innerHTML = `
      <div style="text-align:center; padding:40px 20px; color:var(--text-muted)">
        <i class="fas fa-calendar-check" style="font-size:3rem; margin-bottom:16px; opacity:0.3"></i>
        <h3>Sin citas pendientes</h3>
        <p style="font-size:0.85rem">No tienes visitas pendientes aún.</p>
      </div>
    `;
  }
}

// ── Render client/prospect list ──────────────────────────────
// Skeleton loading al cambiar de pestaña (Prospecto, Cliente, Cerrado, Declinado, Kanban) o de unidad
let _skeletonClientes = null;
function _skeletonLista(container, tab) {
  if (!container || !window.RenewSkeleton) return;
  // manual: no se quita solo; lo quita _renderList cuando ya pintó la pestaña correcta
  _skeletonClientes = window.RenewSkeleton.show(container, tab === 'kanban' ? 'kanban' : 'list', {
    clave: 'clients-tab:' + tab,
    manual: true,
    maxMs: 15000,
    revisar: () => currentClientsTab === tab && !!document.querySelector('#screen-clients.active')
  });
}
function _liberarSkeletonLista() {
  if (_skeletonClientes && window.RenewSkeleton?.liberar) window.RenewSkeleton.liberar(_skeletonClientes);
  _skeletonClientes = null;
}

// Cada cambio de pestaña o filtro tiene su turno: si el usuario cambia otra vez antes de que
// lleguen los datos, la carga vieja se descarta (no pinta clientes de la pestaña anterior)
// y el skeleton sigue hasta que la lista correcta está pintada.
let _turnoLista = 0;
async function _renderList(user, container) {
  const turno = ++_turnoLista;
  try {
    await _renderListaTurno(user, container, () => turno === _turnoLista);
  } finally {
    if (turno === _turnoLista) _liberarSkeletonLista();
  }
}

async function _renderListaTurno(user, container, vigente) {
  const todosClientes = await getClientesMaestro(true);
  if (!vigente()) return;
  const db = getDB();

  // Sync user profile from DB to get latest permissions/equipo_ids
  if (db && db.Usuarios) {
      const freshUser = db.Usuarios.find(u => u.id === user.id);
      if (freshUser) {
          user = { ...user, ...freshUser };
          try { localStorage.setItem('rs_user', JSON.stringify(user)); } catch(e) {}
      }
  }

  if (activeDeptFilter === null) activeDeptFilter = localStorage.getItem('active_unit') || 'Todos';
  const pipelineKeyword = activeDeptFilter === 'Todos' ? null : activeDeptFilter.replace('Renew ', '').trim();
  const activePipelineObj = pipelineKeyword ? (db.Admin_Pipelines || []).find(pip => pip.nombre.toLowerCase().trim() === pipelineKeyword.toLowerCase().trim() || pip.nombre.toLowerCase().trim() === ('renew ' + pipelineKeyword).toLowerCase().trim()) : null;
  const allProys = [...(db.Proyectos_Dinamicos || [])].sort((a,b) => new Date(b.created_at || b.fecha || 0) - new Date(a.created_at || a.fecha || 0));

  const allFases = db.Admin_Fases || [];

  // RBAC filter
  const activeUnit = activeDeptFilter === 'Todos' ? null : activeDeptFilter;

  const userRole = window.getUserRoles(user).join(' ').toLowerCase();
  const userRolNorm = userRole;

  // Call Center ve todos los clientes, como Admin/CEO (auditorías y llamadas a prospectos)
  const isCallCenterRole = window.isCallCenterUser(user);
  const isHighRole = isCallCenterRole || window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo', 'manager', 'partner'].includes(r));
  const isTecnico = esTecnicoPuro(user);
  const isSupervisorRole = window.isSupervisorUser(user);
  const supTeamIds = isSupervisorRole ? window.getTeamIds(user) : [];

  // Pre-map projects by client to fix O(N*M) performance issue
  const projectsByClient = new Map();
  allProys.forEach(p => {
    if (!projectsByClient.has(p.cliente_id)) projectsByClient.set(p.cliente_id, []);
    projectsByClient.get(p.cliente_id).push(p);
  });

  (todosClientes || []).forEach(c => {
    if (c.nombre) c.nombre = cleanDisplay(c.nombre);
    if (c.telefono) c.telefono = cleanDisplay(c.telefono);
    if (c.email) c.email = cleanDisplay(c.email);
    if (c.direccion) c.direccion = cleanDisplay(c.direccion);
  });

  const misClientes = (todosClientes || []).filter(c => {
    const clientProjects = projectsByClient.get(c.id) || [];
    // Ownership check for non-admin users
    if (!isHighRole) {
      // For technicians, show if they are assigned regardless of the current phase
      const isTecnicoOfProject = clientProjects.some(p => String(p.tecnico_id) === String(user.id));

      // Check if user is responsable or creator of any project, or a collaborator
      const isProjectOwner = clientProjects.some(p => 
        String(p.responsable_id) === String(user.id) || 
        String(p.creador_id) === String(user.id) ||
        (Array.isArray(p.colaboradores) && p.colaboradores.some(colab => String(colab.id) === String(user.id)))
      );

      // Supervisor logic
      const isSupervisorOfRep = isSupervisorRole && window.clientBelongsTo(c, supTeamIds, clientProjects);

      // Leads no asignados o provenientes de la web oficial deben ser visibles para el equipo comercial en "Mis Prospectos"
      const isUnassignedLead = (!c.vendedor_asignado_id && !c.creador_id && !c.responsable_id) || c.origen_tipo === 'sitio_web';

      if (!isUnassignedLead &&
        String(c.creador_id) !== String(user.id) &&
        String(c.responsable_id) !== String(user.id) &&
        !String(c.vendedor_asignado_id || '').split(',').map(x => x.trim()).includes(String(user.id)) &&
        String(c.origen_id) !== String(user.id) &&
        String(c.tecnico_id) !== String(user.id) &&
        !isTecnicoOfProject && 
        !isProjectOwner &&
        !isSupervisorOfRep) return false;
    }

    // Pipeline filter (applies to everyone including admins) — multi-dept aware
    if (activeUnit) {
      const activeKeyword = activeUnit.replace('Renew ', '').trim().toLowerCase(); // 'solar', 'water', 'home'
      
      // Use departamentos_activos as the authoritative source (modern field).
      // ONLY fall back to legacy fields if departamentos_activos is empty.
      const hasModernDepts = Array.isArray(c.departamentos_activos) && c.departamentos_activos.length > 0;
      const clientDepts = getDeptArray(c).map(d => d.toLowerCase().trim());
      
      if (hasModernDepts) {
        // Trust ONLY the modern field — ignore stale empresa/departamento
        const matchesModern = clientDepts.some(d => d.includes(activeKeyword));
        if (!matchesModern) return false;
      } else {
        // Legacy fallback: use empresa / departamento
        const legacyDept = (c.departamento || c.empresa || '').toLowerCase().trim();
        const isGeneric = !legacyDept || legacyDept === 'lead (nuevo)' || legacyDept === '-' || legacyDept === 'renew' || legacyDept === 'renew group';
        
        if (clientDepts.length === 0 && isGeneric) {
          // Generic/unassigned clients default to Solar only
          return activeKeyword === 'solar';
        }
        
        const matchesActive = clientDepts.some(d => d.includes(activeKeyword));
        const matchesLegacy = !isGeneric && legacyDept.includes(activeKeyword);
        if (!matchesActive && !matchesLegacy) return false;
      }
    }
    return true;
  });


  // Search filtering applied FIRST so counts reflect search
  const searchInput = document.getElementById('clients-app-search');
  // Sin acentos ni mayúsculas: "jose" encuentra "José"
  const sinAcentos = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const searchQuery = searchInput ? sinAcentos(searchInput.value).trim() : '';
  let baseClientes = misClientes;
  if (searchQuery) {
      const qDig = searchQuery.replace(/\D/g, '');
      baseClientes = baseClientes.filter(c =>
        sinAcentos(c.nombre).includes(searchQuery) ||
        sinAcentos(c.email).includes(searchQuery) ||
        (qDig.length >= 4 && String(c.telefono || '').replace(/\D/g, '').includes(qDig)));
  }

  // --- NEW: Calculate and update tab counters ---
  let countProspectos = 0;
  let countClientes = 0;
  let countCerrados = 0;
  let countDeclinados = 0;
  // Un cliente está "cerrado" cuando la venta ya se hizo en todos sus proyectos de este pipeline
  const proyectosDelFiltro = (cps) => cps.filter(p => !activePipelineObj || String(p.pipeline_id) === String(activePipelineObj.id));
  const esCerrado = (cps) => { const ps = proyectosDelFiltro(cps); return ps.length > 0 && ps.every(p => isProjectFinished(p, db)); };

  baseClientes.forEach(c => {
      if (c.macro_estado === 'Declinado') {
          countDeclinados++;
          return;
      }
      
      const clientProjects = projectsByClient.get(c.id) || [];
      if (isTecnico) {
        const hasOpenProject = clientProjects.some(p => {
          const isTerminal = p.estado === 'Completado' || p.fase_id === 'Completado' || p.fase_id === null;
          return !isTerminal;
        });
        const hasClosedProject = clientProjects.some(p => {
          const isTerminal = p.estado === 'Completado' || p.fase_id === 'Completado' || p.fase_id === null;
          return isTerminal;
        });
        if (hasOpenProject || clientProjects.length === 0) countProspectos++;
        if (hasClosedProject) countClientes++;
      } else {
        const isProspectoMacro = c.macro_estado === 'Prospectos' || c.macro_estado === 'Prospecto' || c.estado === 'Lead';
        if (isProspectoMacro) countProspectos++;
        if (activePipelineObj) {
          const hasProjectInPipeline = clientProjects.some(p => String(p.pipeline_id) === String(activePipelineObj.id));
          if (!hasProjectInPipeline && !isProspectoMacro) countProspectos++;
          if (hasProjectInPipeline) { if (esCerrado(clientProjects)) countCerrados++; else countClientes++; }
        } else {
          if (clientProjects.length === 0 && !isProspectoMacro) countProspectos++;
          if (clientProjects.length > 0) { if (esCerrado(clientProjects)) countCerrados++; else countClientes++; }
        }
      }
  });

  const btnPros = document.querySelector('[data-clients-tab="prospectos"]');
  const btnCli = document.querySelector('[data-clients-tab="clientes"]');
  const btnDec = document.querySelector('[data-clients-tab="declinados"]');
  
  if (btnPros) {
      if (isTecnico) btnPros.innerHTML = (t('clients_tab_prospects_tech') || 'Nuevas Citas') + ` <span style="font-size:0.8em;opacity:0.8">(${countProspectos})</span>`;
      else btnPros.innerHTML = `Prospecto <span style="font-size:0.8em;opacity:0.8">(${countProspectos})</span>`;
  }
  if (btnCli) {
      if (isTecnico) btnCli.innerHTML = (t('clients_tab_clients_tech') || 'Citas Cerradas') + ` <span style="font-size:0.8em;opacity:0.8">(${countClientes})</span>`;
      else btnCli.innerHTML = `Aplicado <span style="font-size:0.8em;opacity:0.8">(${countClientes})</span>`;
  }
  const btnCer = document.querySelector('[data-clients-tab="cerrados"]');
  if (btnCer) btnCer.innerHTML = `Cliente <span style="font-size:0.8em;opacity:0.8">(${countCerrados})</span>`;
  if (btnDec) {
      btnDec.innerHTML = `Declinado <span style="font-size:0.8em;opacity:0.8">(${countDeclinados})</span>`;
  }
  if (_veAsignaciones(user)) {
      const asignaciones = buscarAsignaciones(asignacionesDe(misClientes, db.Usuarios), searchInput?.value);
      const btnAsig = document.querySelector('[data-clients-tab="asignaciones"]');
      if (btnAsig) btnAsig.innerHTML = `Asignaciones <span style="font-size:0.8em;opacity:0.8">(${asignaciones.length})</span>`;
      if (currentClientsTab === 'asignaciones') {
          pintarAsignaciones(container, asignaciones, (c) => abrirClienteDesdeEnlace(c.id));
          return;
      }
  }
  // ---------------------------------------------

  // Filter by tab (or merge for technician/call center)
  let filtered = [];

  if (isTecnico) {
    filtered = baseClientes.filter(c => {
      if (currentClientsTab === 'declinados') return c.macro_estado === 'Declinado';
      if (currentClientsTab !== 'kanban' && c.macro_estado === 'Declinado') return false;
      
      const clientProjects = projectsByClient.get(c.id) || [];
      const hasOpenProject = clientProjects.some(p => {
        const isTerminal = p.estado === 'Completado' || p.fase_id === 'Completado' || p.fase_id === null;
        return !isTerminal;
      });
      const hasClosedProject = clientProjects.some(p => {
        const isTerminal = p.estado === 'Completado' || p.fase_id === 'Completado' || p.fase_id === null;
        return isTerminal;
      });
      
      if (currentClientsTab === 'prospectos') return hasOpenProject || clientProjects.length === 0;
      return hasClosedProject;
    });
    filtered.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  } else {
    filtered = baseClientes.filter(c => {
      if (currentClientsTab === 'declinados') return c.macro_estado === 'Declinado';
      if (currentClientsTab !== 'kanban' && c.macro_estado === 'Declinado') return false;

      const clientProjects = projectsByClient.get(c.id) || [];
      const isProspectoMacro = c.macro_estado === 'Prospectos' || c.macro_estado === 'Prospecto' || c.estado === 'Lead';
      if (currentClientsTab === 'prospectos') {
        if (isProspectoMacro) return true;
        if (activePipelineObj) {
          const hasProjectInPipeline = clientProjects.some(p => String(p.pipeline_id) === String(activePipelineObj.id));
          return !hasProjectInPipeline;
        } else {
          return clientProjects.length === 0;
        }
      } else if (currentClientsTab === 'kanban') {
        return true;
      }
      
      const hasProject = clientProjects.some(p => (!activePipelineObj || String(p.pipeline_id) === String(activePipelineObj.id)));
      if (!hasProject) return false;
      return currentClientsTab === 'cerrados' ? esCerrado(clientProjects) : !esCerrado(clientProjects);
    });
  }

  // Orden en todas las pestañas (y en el Kanban): del más reciente al más viejo, según
  // la fecha en que el cliente entró a su etapa actual. Es la misma fecha que se muestra
  // en la tarjeta, para que el orden siempre coincida con lo que se ve:
  //   Prospecto → cuando se agregó · Cliente → cuando se creó su proyecto
  //   Cerrado → cuando se cerró     · Declinado → cuando se declinó
  const aMs = (v) => {
    if (!v) return 0;
    const s = String(v);
    const t = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + 'T12:00:00' : s).getTime();
    return isNaN(t) ? 0 : t;
  };
  const fechaAgregado = (c) => c.fecha || c.fecha_inicio || c.fecha_registro || c.created_at || null;
  const masReciente = (vals) => vals.filter(Boolean).reduce((m, v) => (aMs(v) > aMs(m) ? v : m), null);
  const etapaDe = (c) => {
    if (c.macro_estado === 'Declinado') return 'declinado';
    const ps = proyectosDelFiltro(projectsByClient.get(c.id) || []);
    if (!ps.length) return 'prospecto';
    return esCerrado(projectsByClient.get(c.id) || []) ? 'cerrado' : 'cliente';
  };
  // Devuelve { fecha, etiqueta } de la etapa actual del cliente
  const fechaEtapa = (c) => {
    const ps = proyectosDelFiltro(projectsByClient.get(c.id) || []);
    const adj = c.adjuntos_oficina && typeof c.adjuntos_oficina === 'object' ? c.adjuntos_oficina : {};
    // En la pestaña Prospecto todos se muestran como prospecto (aunque tengan proyecto en otra unidad)
    const etapa = currentClientsTab === 'prospectos' && !isTecnico ? 'prospecto' : etapaDe(c);
    let fecha = null, etiqueta = '';
    if (etapa === 'declinado') { fecha = adj.fecha_declinado; etiqueta = 'Declinado: '; }
    else if (etapa === 'cerrado') { fecha = masReciente(ps.map(p => p.fecha_cierre)) || c.fecha_cierre; etiqueta = 'Cliente desde: '; }
    else if (etapa === 'cliente') { fecha = masReciente(ps.map(p => p.created_at || p.fecha)) || c.fecha_conversion; etiqueta = 'Aplicado: '; }
    if (!fecha) { fecha = fechaAgregado(c); etiqueta = etapa === 'declinado' ? 'Declinado: ' : ''; }
    return { fecha, etiqueta, etapa };
  };
  // Color de la tarjeta según la etapa (los mismos de la Vista Kanban)
  const COLOR_ETAPA = { prospecto: '#3b82f6', cliente: '#f59e0b', cerrado: 'var(--primary)', declinado: '#ef4444' };
  const fechasEtapa = new Map(filtered.map(c => [c.id, fechaEtapa(c)]));
  filtered.sort((a, b) => aMs(fechasEtapa.get(b.id)?.fecha) - aMs(fechasEtapa.get(a.id)?.fecha));

  console.log('Rendering list for technician:', isTecnico, 'Found:', filtered.length, 'records');

  if (currentClientsTab === 'kanban') {
      _renderKanban(user, container, filtered, db);
      return;
  }

  if (!filtered || filtered.length === 0) {
    const msg = isTecnico
      ? (t('clients_empty_prospects_tech') || 'No tienes visitas pendientes aún.')
      : (currentClientsTab === 'prospectos'
        ? 'No tienes prospectos aún. Presiona <strong>+</strong> para agregar uno.'
        : 'No tienes clientes con proyectos aún.');

    container.innerHTML = `
      <div class="empty-state" style="text-align:center; padding:60px 20px; color:#94a3b8">
        <i class="fas fa-calendar-check" style="font-size:4rem; margin-bottom:20px; opacity:0.4; color:#64748b"></i>
        <h3 style="color:#f1f5f9; margin-bottom:8px; font-size:1.2rem;">${isTecnico ? (t('clients_title_tech') || 'Mis Citas') : 'Sin resultados'}</h3>
        <p style="font-size:0.9rem; max-width:240px; margin:0 auto; opacity:0.8;">${msg}</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.flatMap(c => {
    let proysToRender = allProys.filter(p => p.cliente_id === c.id && (!activePipelineObj || String(p.pipeline_id) === String(activePipelineObj.id)));
    
    if (isTecnico) {
      proysToRender = proysToRender.filter(p => {
        const isTerminal = p.estado === 'Completado' || p.fase_id === 'Completado' || p.fase_id === null;
        if (currentClientsTab === 'prospectos') return !isTerminal;
        return isTerminal;
      });
    }

    if (proysToRender.length === 0 || (currentClientsTab === 'prospectos' && !isTecnico)) {
      proysToRender = [null];
    }
    return proysToRender.map(proy => {
    let etapaLabel = 'PROSPECTO';
    let progress = 5;
    let rolEncargado = null;
    let enManosDeHtml = '';
    const declinada = _esDeclinada(c, proy);

    if (declinada) {
      etapaLabel = 'DECLINADO';
    } else if (proy) {
      const fase = allFases.find(f => f.id === proy.fase_id);

      if (fase) {
        etapaLabel = fase.nombre;
        rolEncargado = fase.rol_encargado || null;
        const pipFases = allFases.filter(f => f.pipeline_id === proy.pipeline_id).sort((a, b) => a.orden - b.orden);
        const totalPhases = pipFases.length;
        const currentOrder = fase.orden || 0;
        progress = totalPhases > 0 ? Math.round((currentOrder / totalPhases) * 100) : 50;
      } else if (proy.estado === 'Completado' || proy.fase_id === 'Completado' || proy.fase_id === null) {
        etapaLabel = 'COMPLETADO';
        progress = 100;
        rolEncargado = null;
      }
    }

    // Determine department badge
    let mainDept = 'Desconocido';
    if (proy && proy.pipeline_id) {
      const pip = (db.Admin_Pipelines || []).find(p => String(p.id) === String(proy.pipeline_id));
      if (pip) mainDept = pip.nombre;
    } else {
      const clientDepts = getDeptArray(c);
      if (clientDepts.length > 0) mainDept = clientDepts[0];
      else mainDept = c.departamento || c.empresa || 'Solar';
    }
    mainDept = mainDept.replace('Renew ', '').trim();
    let deptColor = 'var(--text-muted)';
    let deptBg = 'rgba(0,0,0,0.05)';
    if (mainDept.toLowerCase().includes('solar')) { deptColor = '#f59e0b'; deptBg = 'rgba(245, 158, 11, 0.15)'; mainDept = 'Solar'; }
    else if (mainDept.toLowerCase().includes('water')) { deptColor = '#0ea5e9'; deptBg = 'rgba(14, 165, 233, 0.15)'; mainDept = 'Water'; }
    else if (mainDept.toLowerCase().includes('home')) { deptColor = '#a855f7'; deptBg = 'rgba(168, 85, 247, 0.15)'; mainDept = 'Home'; }
    const deptBadgeHtml = `<span style="font-size:0.55rem; font-weight:900; background:${deptBg}; color:${deptColor}; padding:2px 6px; border-radius:6px; text-transform:uppercase; margin-left:6px; letter-spacing:0.5px; display:inline-block; vertical-align:middle; position:relative; top:-1px;">${mainDept}</span>`;

    const allWorkers = [...(db.Usuarios || [])];
    
    // --- "En manos de" chip ---
    // Show when the current phase's responsible is NOT the vendor (Vendedor)
    if (rolEncargado && !['vendedor', 'representante'].some(r => rolEncargado.toLowerCase().includes(r))) {

      // Helper: find the first worker matching a role (case-insensitive)
      const findByRol = (rolStr) => allWorkers.find(u => window.getUserRoles(u).some(r => r.includes(rolStr.toLowerCase())));
      const workerName = (u) => u ? `${u.nombre || ''} ${u.apellido || ''}`.trim() : '';

      let nombre = '';
      let icon = 'fa-user-shield';
      let color = '#64748b';

      if (rolEncargado.toLowerCase().includes('tecnico') || rolEncargado.toLowerCase().includes('técnico')) {
        const tecnico = proy?.tecnico_id
          ? allWorkers.find(u => u.id === proy.tecnico_id)
          : findByRol('tecnico');
        nombre = workerName(tecnico) || 'Técnico';
        icon = 'fa-tools';
        color = '#0d9488';
      } else if (rolEncargado.toLowerCase().includes('call')) {
        // If there's a specific assigned call center agent, show their name
        const agente = proy?.asignado_a
          ? allWorkers.find(u => u.id === proy.asignado_a)
          : findByRol('call');
        const nombreAgente = workerName(agente);
        nombre = nombreAgente || 'Call Center';
        icon = 'fa-headset';
        color = '#7c3aed';
      } else if (rolEncargado.toLowerCase().includes('admin') || rolEncargado.toLowerCase().includes('oficina')) {
        const admin = findByRol('admin');
        nombre = workerName(admin) || 'Administración';
        icon = 'fa-building';
        color = '#f59e0b';
      } else if (rolEncargado.toLowerCase().includes('financ')) {
        const fin = findByRol('financ');
        nombre = workerName(fin) || 'Financiero';
        icon = 'fa-file-invoice-dollar';
        color = '#2563eb';
      } else if (rolEncargado.toLowerCase() === 'ceo') {
        const ceo = findByRol('ceo');
        nombre = workerName(ceo) || 'CEO';
        icon = 'fa-crown';
        color = '#dc2626';
      } else {
        // Generic: try to find anyone with that role
        const generic = findByRol(rolEncargado);
        nombre = workerName(generic) || rolEncargado;
        icon = 'fa-user';
        color = '#64748b';
      }

      enManosDeHtml = `
        <div style="display:flex; align-items:center; gap:8px; margin-top:4px; padding:8px 12px; background:${color}18; border:1px solid ${color}35; border-radius:10px; min-width:0;">
          <i class="fas ${icon}" style="font-size:11px; color:${color}; flex-shrink:0;"></i>
          <span style="font-size:12px; font-weight:700; color:${color}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">En manos de: ${nombre}</span>
        </div>
      `;
    }

    const dateOptions = { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' };
    const etapaCard = fechasEtapa.get(c.id) || { fecha: c.fecha || c.fecha_inicio || null, etiqueta: '' };
    const fechaCard = etapaCard.fecha ? String(etapaCard.fecha) : null;
    const dateStr = fechaCard
      ? etapaCard.etiqueta + new Date(fechaCard.length === 10 ? fechaCard + 'T12:00:00' : fechaCard).toLocaleString('en-US', fechaCard.length === 10 ? { year: 'numeric', month: 'numeric', day: 'numeric' } : dateOptions)
      : 'Sin fecha';
    const targetId = proy ? proy.id : null;

    let deleteBtnHtml = '';
      const isDeletableRole = ['admin', 'administrador', 'ceo'].some(r => userRolNorm.includes(r));
      if (isDeletableRole) {
        deleteBtnHtml = `<button class="btn-eliminar-cliente" data-client-id="${c.id}" data-project-id="${targetId}" style="background:rgba(239, 68, 68, 0.1); border:none; color:#ef4444; width:30px; height:30px; border-radius:8px; display:flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; transition:all 0.2s;" title="${targetId ? 'Eliminar Proyecto' : 'Eliminar Prospecto'}"><i class="fas fa-trash-alt" style="font-size:0.85rem; pointer-events:none;"></i></button>`;
      }

      // Resolve Representative:
      // Priority: client's explicit vendedor_asignado_id (set from admin) > project's responsable_id > client fallbacks
      let repId = c.vendedor_asignado_id;
      if (!repId && proy) repId = proy.responsable_id || proy.creador_id;
      if (!repId) repId = c.responsable_id || c.creador_id || c.origen_id;
      if (repId && String(repId).includes(',')) repId = String(repId).split(',')[0].trim();
      const repUser = allWorkers.find(u => String(u.id) === String(repId));
      // Sin vendedor guardado: se muestra quién lo creó / de dónde vino; si no hay nada, "Sin asignar"
      const repName = repUser ? (repUser.nombre + ' ' + (repUser.apellido || '')).trim() : (c.vendedor_asignado_nombre || c.origen_nombre || 'Sin asignar');

      const cityName = getClientCity(c);
      const repHtml = `
        <div class="deal-meta-row">
          <span class="deal-meta-item"><i class="fa-solid fa-user-tie"></i> Rep: <strong data-rep-nombre>${repName}</strong>${isDeletableRole ? _btnAsignarRep(c.id, repName !== 'Sin asignar') : ''}</span>
          ${cityName ? `<span class="deal-meta-item"><i class="fa-solid fa-location-dot" style="color:var(--primary);"></i> <strong style="color:var(--text-secondary);">${cityName}</strong></span>` : ''}
        </div>
        ${_ultimaAsignacionHtml(c)}
      `;

      const notesHtml = String(c.notas || '').trim() ? `<span class="deal-icon-btn" title="${String(c.notas).trim().slice(0, 300).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}" style="background:rgba(245,158,11,0.12); color:#f59e0b;"><i class="fa-solid fa-note-sticky"></i></span>` : '';

      return `
        <div class="deal-card client-card" style="--card-accent:${COLOR_ETAPA[declinada ? 'declinado' : etapaCard.etapa] || 'var(--primary)'}; cursor:pointer;" data-id="${targetId}" data-client-id="${c.id}">
          <div class="deal-card-top client-card-top">
            <div class="client-card-head">
              <div class="deal-client-name client-card-name">${c.nombre} ${deptBadgeHtml}</div>
              ${(notesHtml || deleteBtnHtml) ? `<div class="client-card-actions">${notesHtml}${deleteBtnHtml}</div>` : ''}
            </div>
            <div class="client-card-stage"><span class="badge ${declinada ? 'badge-red' : progress === 100 ? 'badge-green' : 'badge-gray'}">${etapaLabel}</span></div>
            ${repHtml}
          </div>

        ${declinada ? `
        <div style="margin-top:8px; padding:8px 12px; background:rgba(239,68,68,0.08); border-left:3px solid #ef4444; border-radius:8px; font-size:0.8rem; color:var(--text-secondary); overflow-wrap:anywhere;">
          <strong style="color:#ef4444;">Motivo:</strong> ${_escRep(String(c.motivo_declinado || '').trim() || 'Sin motivo especificado')}
        </div>` : `
        <div class="deal-progress-wrap">
          <div class="deal-progress-info">
            <span>Avance de Proyecto</span>
            <span class="deal-progress-percentage">${progress}%</span>
          </div>
          <div class="deal-progress-bg">
            <div class="deal-progress-bar" style="width:${progress}%;${etapaCard.etapa === 'cliente' ? 'background:linear-gradient(90deg,#f59e0b,#fbbf24) !important;' : ''}"></div>
          </div>
        </div>`}

        ${enManosDeHtml}

        <div class="deal-card-bottom" style="display:flex; justify-content:space-between; align-items:center; color:var(--text-muted); font-size:0.8rem; margin-top:12px; padding-top:12px; border-top:1px solid var(--border);">
          <div class="deal-date">
            <i class="far fa-calendar-alt" style="margin-right:6px"></i>
            ${dateStr}
          </div>
          <i class="fas fa-chevron-right deal-arrow"></i>
        </div>
      </div>
    `;
    });
  }).join('');


  // ── Card click logic ─────────────────────────────────────
  container.querySelectorAll('.deal-card').forEach(card => {
    card.addEventListener('click', () => {
      const clientId = card.dataset.clientId;
      const projectId = card.dataset.id;
      const client = misClientes.find(c => c.id === clientId);

      if (!client) return;

      // Declinado → su ficha con el motivo (no el proyecto, que quedó en Aprobación)
      if (_esDeclinada(client, allProys.find(p => String(p.id) === String(projectId)))) {
        _showProspectoModal(client, user, db);
        return;
      }

      // If has project → go to project detail
      if (projectId && projectId !== 'null') {
        if (window.appNavigate) window.appNavigate('detail', projectId);
        else window.location.hash = '#detail/' + projectId;
        return;
      }

      // ── CALL CENTER & SUPERVISOR: show read-only lead info (no vendor flow) ──
      const isSupervisor = isSupervisorRole;
      const isOwner = String(client.creador_id) === String(user.id) || 
                      (client.responsable_id || '').split(',').map(x=>x.trim()).includes(String(user.id)) ||
                      (client.vendedor_asignado_id || '').split(',').map(x=>x.trim()).includes(String(user.id));
      
      if (((isCallCenterRole || isSupervisor) && !isOwner) || window.isSoloCallCenter(user)) {
        _showCallCenterLeadModal(client, allProys, db);
        return;
      }

      // ── VALIDAR DATOS ANTES DE MOSTRAR PIPELINE SELECTOR (Desactivado por petición: todos los campos opcionales) ──
      /*
      const missingFields = [];
      if (!client.email || client.email.trim() === '') missingFields.push('Email');
      if (!client.telefono || client.telefono.trim() === '') missingFields.push('Teléfono');
      if (!client.direccion || client.direccion.trim() === '') missingFields.push('Dirección');
      if (!client.dob || client.dob === '-' || client.dob.trim() === '') missingFields.push('Fecha de Nacimiento');
      if (!client.licencia || client.licencia === '-' || client.licencia.trim() === '') missingFields.push('Licencia / ID');

      const hasPhoto = (client.adjunto_id_url && client.adjunto_id_url !== 'null' && client.adjunto_id_url !== '-') ||
        (client.foto && client.foto !== 'null');
      if (!hasPhoto) missingFields.push('Foto del ID');

      if (missingFields.length > 0) {
        _showIncompleteDataModal(client, user, missingFields, container);
        return;
      }
      */

      // All data complete → show prospecto details modal
      _showProspectoModal(client, user, db);
    });
  });

  // ── Asignar vendedor a un cliente sin representante (solo Admin/CEO) ──
  if (container.querySelector('.btn-asignar-rep, .rep-asignado')) _estilosAsignarRep();
  container.querySelectorAll('.rep-responder').forEach(btn => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const db = getDB();
    const client = (db.Clientes_Maestro || []).find(c => String(c.id) === String(btn.dataset.clientId));
    if (client) _showProspectoModal(client, getCurrentUser(), db);
  }));
  container.querySelectorAll('.btn-asignar-rep').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const client = misClientes.find(c => String(c.id) === String(btn.dataset.clientId));
      if (client) _abrirAsignarVendedor(client);
    });
  });

  // ── Delete client logic ──────────────────────────────────
  container.querySelectorAll('.btn-eliminar-cliente').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const clientId = btn.dataset.clientId;
      const projectId = btn.dataset.projectId;
      const client = misClientes.find(c => c.id === clientId);
      if (!client) return;

      const isProjectDeletion = projectId && projectId !== 'null';
      
      // Determine if this is the last project the client has
      const db = getDB();
      const clientProjects = (db.Proyectos_Dinamicos || []).filter(p => String(p.cliente_id) === String(clientId));
      const isLastProject = isProjectDeletion && clientProjects.length <= 1;

      let promptMsg = '';
      if (isProjectDeletion) {
          if (isLastProject) {
              promptMsg = `¿Estás seguro de que deseas eliminar permanentemente ESTE PROYECTO de ${client.nombre}?\n\nNota: Al ser su único proyecto, el cliente también será eliminado del sistema.`;
          } else {
              promptMsg = `¿Estás seguro de que deseas eliminar permanentemente ESTE PROYECTO de ${client.nombre}?`;
          }
      } else {
          promptMsg = `¿Estás seguro de que deseas eliminar permanentemente al prospecto ${client.nombre}?`;
      }

      if (!confirm(promptMsg)) return;

      try {
        btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i>`;
        btn.disabled = true;

        if (isProjectDeletion && !isLastProject) {
            const { deleteAdminProject } = await import('../api.js');
            await deleteAdminProject(projectId);
            import('../components/toast.js').then(m => m.showToast('Proyecto eliminado', 'success'));
        } else {
            const { deleteClientesMaestro } = await import('../api.js');
            await deleteClientesMaestro(clientId);
            import('../components/toast.js').then(m => m.showToast(isLastProject ? 'Proyecto y cliente eliminados' : 'Prospecto eliminado', 'success'));
        }
        
        _renderList(user, container);
      } catch (err) {
        console.error(err);
        import('../components/toast.js').then(m => m.showToast('Error al eliminar', 'error'));
        btn.innerHTML = `<i class="fas fa-trash-alt" style="font-size:0.85rem; pointer-events:none;"></i>`;
        btn.disabled = false;
      }
    });
  });
}

// ── Call Center: read-only lead info modal ───────────────────
function _showCallCenterLeadModal(client, allProys, db) {
  const existing = document.getElementById('modal-cc-lead');
  if (existing) existing.remove();

  // Find any project for this client
  const project = allProys.find(p => p.cliente_id === client.id);
  const allFases = db.Admin_Fases || [];
  const allPipelines = db.Admin_Pipelines || [];

  let pipelineLabel = '';
  let faseLabel = '';
  let faseColor = 'var(--primary)';

  if (project) {
    const pip = allPipelines.find(p => p.id === project.pipeline_id);
    const fase = allFases.find(f => f.id === project.fase_id);
    pipelineLabel = pip ? pip.nombre : '';
    faseLabel = fase ? fase.nombre : '';
  } else {
    // Infer from departamentos_activos or legacy field
    const depts = Array.isArray(client.departamentos_activos) && client.departamentos_activos.length > 0
      ? client.departamentos_activos
      : (client.departamento ? [client.departamento] : []);
    pipelineLabel = depts.length > 0 ? `Renew ${depts[0]}` : 'Sin Pipeline';
    faseLabel = 'Pendiente de asignación';
    faseColor = '#f59e0b';
  }

  // Photo
  const photoUrl = client.adjunto_id_url || client.foto_id || client.foto || '';
  const photoHTML = photoUrl && photoUrl !== 'null' && photoUrl !== '-'
    ? `<img src="${photoUrl}" style="width:100%;max-height:180px;object-fit:cover;border-radius:12px;border:1px solid var(--border);" alt="ID"/>`
    : `<div style="background:var(--surface-alt);border-radius:12px;padding:20px;text-align:center;color:var(--text-muted);font-size:0.85rem;">Sin foto de ID adjunta</div>`;

  const modal = document.createElement('div');
  modal.id = 'modal-cc-lead';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.75);backdrop-filter:blur(8px);z-index:10000;display:flex;justify-content:center;align-items:flex-end;';
  modal.innerHTML = `
    <div style="background:var(--surface);width:100%;border-radius:32px 32px 0 0;padding:0;max-height:90vh;overflow-y:auto;animation:sheetUp .35s cubic-bezier(0.16,1,0.3,1) both;">
      <div style="width:44px;height:6px;background:rgba(255,255,255,0.12);border-radius:99px;margin:14px auto 0;"></div>

      <!-- Header -->
      <div style="padding:20px 24px 0;display:flex;align-items:center;justify-content:space-between;">
        <div>
          <h2 style="font-size:1.2rem;font-weight:900;color:var(--text-primary);margin:0;">${client.nombre || 'Sin nombre'}</h2>
          <span style="display:inline-block;margin-top:6px;background:rgba(0,245,212,0.12);color:var(--primary);font-size:0.72rem;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;padding:3px 10px;border-radius:99px;border:1px solid rgba(0,245,212,0.25);">${pipelineLabel}</span>
        </div>
        <button id="btn-cc-lead-close" style="background:var(--surface-alt);border:none;color:var(--text-muted);width:36px;height:36px;border-radius:50%;font-size:1.1rem;cursor:pointer;display:flex;align-items:center;justify-content:center;"><i class="fa-solid fa-xmark text-red-500"></i></button>
      </div>

      <!-- Phase stepper -->
      <div style="margin:16px 24px 0;background:var(--surface-alt);border-radius:14px;padding:14px 16px;display:flex;align-items:center;gap:10px;">
        <div style="width:10px;height:10px;border-radius:50%;background:${faseColor};flex-shrink:0;box-shadow:0 0 8px ${faseColor}80;"></div>
        <div>
          <p style="font-size:0.7rem;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.06em;margin:0;">Fase Actual</p>
          <p style="font-size:0.95rem;font-weight:800;color:var(--text-primary);margin:2px 0 0;">${faseLabel || 'Sin fase'}</p>
        </div>
      </div>

      <!-- Contact info -->
      <div style="margin:14px 24px 0;background:var(--surface-alt);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:12px;">
        <p style="font-size:0.7rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;margin:0 0 4px;">Datos de Contacto</p>
        ${client.telefono ? `
          <div style="display:flex;align-items:center;gap:10px;">
            <a href="tel:${client.telefono}" style="display:flex;align-items:center;gap:10px;text-decoration:none;flex:1;">
              <div style="width:36px;height:36px;border-radius:10px;background:rgba(0,245,212,0.1);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.5"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
              </div>
              <div>
                <p style="font-size:0.7rem;color:var(--text-muted);margin:0;">Teléfono</p>
                <p style="font-size:0.95rem;font-weight:700;color:var(--primary);margin:0;">${client.telefono}</p>
              </div>
            </a>
            <a href="tel:${client.telefono}" style="background:var(--primary);color:#0f172a;border:none;border-radius:10px;padding:10px 16px;font-weight:800;font-size:0.82rem;text-decoration:none;flex-shrink:0;">Llamar</a>
          </div>` : ''}
        ${client.email ? `
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:36px;height:36px;border-radius:10px;background:rgba(99,102,241,0.1);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6366f1" stroke-width="2.5"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
            </div>
            <div>
              <p style="font-size:0.7rem;color:var(--text-muted);margin:0;">Email</p>
              <p style="font-size:0.9rem;font-weight:600;color:var(--text-primary);margin:0;">${client.email}</p>
            </div>
          </div>` : ''}
        ${client.direccion ? `
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:36px;height:36px;border-radius:10px;background:rgba(239,68,68,0.1);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.5"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/></svg>
            </div>
            <div>
              <p style="font-size:0.7rem;color:var(--text-muted);margin:0;">Dirección</p>
              <p style="font-size:0.88rem;font-weight:600;color:var(--text-primary);margin:0;">${client.direccion}</p>
            </div>
          </div>` : ''}
        ${client.licencia && client.licencia !== '-' ? `
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:36px;height:36px;border-radius:10px;background:rgba(245,158,11,0.1);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="2.5"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
            </div>
            <div>
              <p style="font-size:0.7rem;color:var(--text-muted);margin:0;">ID / Licencia</p>
              <p style="font-size:0.95rem;font-weight:700;color:var(--text-primary);margin:0;">${client.licencia}</p>
            </div>
          </div>` : ''}
      </div>

      <!-- ID Photo -->
      <div style="margin:14px 24px 24px;">
        <p style="font-size:0.7rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;margin:0 0 8px;">Foto del ID</p>
        ${photoHTML}
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  document.getElementById('btn-cc-lead-close').addEventListener('click', () => modal.remove());
}

// ── Plantillas completadas del cliente (sin tener que crear el proyecto) ──
// Cada plantilla guarda su PDF en adjuntos_oficina o en el nivel superior del cliente.
const DOCS_CLIENTE = [
  { keys: ['app_url', 'credit_app_url'], name: 'Aplicación de Crédito', icon: 'fa-credit-card', color: '#3b82f6' },
  { keys: ['evidencia_credito_url'], name: 'Foto de evidencia - Aplicación de Crédito', icon: 'fa-camera', color: '#ec4899', image: true },
  { keys: ['adjunto_id_url', 'id_photo', 'id_photo_url'], name: 'Identificación (Aplicante)', icon: 'fa-id-card', color: '#8b5cf6', image: true },
  { keys: ['co_applicant_id_url'], name: 'Identificación (Co-aplicante)', icon: 'fa-id-card', color: '#8b5cf6', image: true },
  { keys: ['orden_trabajo_url'], name: 'Orden de Trabajo', icon: 'fa-wrench', color: '#14b8a6' },
  { keys: ['evidencia_orden_url'], name: 'Foto de evidencia - Orden de Trabajo', icon: 'fa-camera', color: '#ec4899', image: true },
  { keys: ['contrato_water_url', 'contrato_solar_url', 'contrato_home_url', 'contrato_url'], name: 'Contrato', icon: 'fa-file-signature', color: '#f59e0b' },
  { keys: ['plantilla_pozo_url'], name: 'Especificaciones de Pozo', icon: 'fa-water', color: '#0ea5e9' },
  { keys: ['confirmacion_instalacion_url'], name: 'Confirmación de Instalación', icon: 'fa-check', color: '#22c55e' },
  { keys: ['evidencia_confirmacion_url'], name: 'Foto de evidencia - Confirmación de Instalación', icon: 'fa-camera', color: '#ec4899', image: true },
  { keys: ['extras_instalacion_url'], name: 'Extras de Instalación', icon: 'fa-sack-dollar', color: '#f59e0b' },
  { keys: ['orden_instalacion_url'], name: 'Orden de Instalación', icon: 'fa-screwdriver-wrench', color: '#14b8a6' },
  { keys: ['recibo_url', 'recibo_vendedor_url', 'recibo_tecnico_url'], name: 'Recibo de Pago', icon: 'fa-receipt', color: '#64748b' },
];

function _plantillasClienteHtml(client) {
  const esUrl = (v) => typeof v === 'string' && /^(https?:|\/api\/|\/uploads\/)/.test(v);
  const escAttr = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const adj = (client.adjuntos_oficina && !Array.isArray(client.adjuntos_oficina)) ? client.adjuntos_oficina : {};
  const vistos = new Set();
  const docs = [];
  DOCS_CLIENTE.forEach((d) => {
    d.keys.forEach((k) => {
      [adj[k], client[k]].flatMap((v) => (typeof v === 'string' && d.name === 'Recibo de Pago' ? v.split(',').map((s) => s.trim()) : [v])).forEach((u) => {
        if (esUrl(u) && !vistos.has(u)) { vistos.add(u); docs.push({ ...d, url: u }); }
      });
    });
  });
  if (!docs.length) return '';

  return `
      <div style="margin:16px 24px 0;flex-shrink:0;">
        <p style="font-size:0.75rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;margin:0 0 8px;">Plantillas completadas (${docs.length})</p>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${docs.map((d) => `
            <a href="${escAttr(d.url)}" target="_blank" rel="noopener" style="display:flex;align-items:center;gap:12px;padding:12px 14px;background:var(--surface-alt);border:1px solid var(--border);border-radius:12px;text-decoration:none;">
              <div style="width:36px;height:36px;border-radius:10px;background:${d.color}1a;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                <i class="fa-solid ${d.icon}" style="color:${d.color};font-size:0.95rem;"></i>
              </div>
              <div style="flex:1;min-width:0;">
                <p style="margin:0;font-size:0.9rem;font-weight:700;color:var(--text-primary);">${d.name}</p>
                <p style="margin:0;font-size:0.7rem;color:var(--text-muted);">${d.image ? 'Imagen' : 'PDF'} · Toca para abrir</p>
              </div>
              <i class="fa-solid fa-arrow-up-right-from-square" style="color:var(--text-muted);font-size:0.8rem;"></i>
            </a>`).join('')}
        </div>
      </div>`;
}

// ── Prospecto Info Modal (Minimalist) ────────────────────────
// Proyectos del cliente: primero los que siguen abiertos y los más recientes
const _proyectosDe = (id, db) => (db.Proyectos_Dinamicos || []).filter(p => String(p.cliente_id) === String(id))
  .sort((a, b) => isProjectFinished(a) - isProjectFinished(b) || new Date(b.created_at || b.fecha || 0) - new Date(a.created_at || a.fecha || 0));

// Cliente declinado: sin proyecto, o con la aplicación declinada (su proyecto conserva la fase
// donde quedó, pero se muestra y se abre como Declinado)
const _esDeclinada = (cliente, proy) => cliente?.macro_estado === 'Declinado' && (!proy || proy.estado === 'Declinado');

// Enlace de WhatsApp (?deepCliente=ID): abre su proyecto o, si no tiene, su ficha
export function abrirClienteDesdeEnlace(id) {
  const db = getDB();
  const client = (db.Clientes_Maestro || []).find(c => String(c.id) === String(id));
  if (!client) { showToast('Este cliente ya no existe o no está disponible', 'error'); return; }
  const suyos = _proyectosDe(id, db);
  // Con una asignación por responder (o rechazada) se abre la ficha: ahí se contesta o se reasigna
  const [ult] = _asignaciones(client);
  const enFicha = ult?.pide && !ult.respuesta?.acepta;
  if (suyos.length && !enFicha && !_esDeclinada(client, suyos[0])) window.appNavigate('detail', suyos[0].id);
  else _showProspectoModal(client, getCurrentUser(), db);
}

function _showProspectoModal(client, user, db) {
  const existing = document.getElementById('modal-prospecto-info');
  if (existing) existing.remove();
  const proyecto = _proyectosDe(client.id, db).find(p => p.estado !== 'Declinado');

  const modal = document.createElement('div');
  modal.id = 'modal-prospecto-info';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.75);backdrop-filter:blur(8px);z-index:10000;display:flex;justify-content:center;align-items:flex-end;';
  modal.innerHTML = `
    <div style="background:var(--surface);width:100%;border-radius:32px 32px 0 0;padding:0;max-height:90vh;overflow-y:auto;animation:sheetUp .35s cubic-bezier(0.16,1,0.3,1) both; display:flex; flex-direction:column;">
      <div style="width:44px;height:6px;background:rgba(255,255,255,0.12);border-radius:99px;margin:14px auto 0;flex-shrink:0;"></div>

      <!-- Header -->
      <div style="padding:20px 24px 0;display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
        <div>
          <h2 style="font-size:1.3rem;font-weight:900;color:var(--text-primary);margin:0;">${cleanDisplay(client.nombre) || 'Sin nombre'}</h2>
          <span style="display:inline-block;margin-top:6px;background:${client.macro_estado === 'Declinado' ? 'rgba(239,68,68,0.12)' : 'rgba(59,130,246,0.12)'};color:${client.macro_estado === 'Declinado' ? '#ef4444' : '#3b82f6'};font-size:0.72rem;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;padding:3px 10px;border-radius:99px;border:1px solid ${client.macro_estado === 'Declinado' ? 'rgba(239,68,68,0.25)' : 'rgba(59,130,246,0.25)'};">${client.macro_estado || 'Prospecto'}</span>
        </div>
        <button id="btn-prospecto-close" style="background:var(--surface-alt);border:none;color:var(--text-muted);width:36px;height:36px;border-radius:50%;font-size:1.1rem;cursor:pointer;display:flex;align-items:center;justify-content:center;"><i class="fa-solid fa-xmark text-red-500"></i></button>
      </div>

      ${_preguntaHtml(client, user)}

      <!-- Contact info -->
      <div style="margin:20px 24px 0;background:var(--surface-alt);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:12px;flex-shrink:0;">
        <p style="font-size:0.75rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;margin:0 0 4px;">Datos de Contacto</p>
        
        <div style="display:flex;align-items:center;gap:10px;">
          <div style="width:36px;height:36px;border-radius:10px;background:rgba(0,245,212,0.1);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            <i class="fa-solid fa-phone" style="color:var(--primary); font-size:1rem;"></i>
          </div>
          <div style="flex:1;">
            <p style="font-size:0.7rem;color:var(--text-muted);margin:0;">Teléfono</p>
            <input type="text" id="prospecto-telefono" value="${cleanDisplay(client.telefono)}" placeholder="Añadir teléfono..." style="background:transparent;border:none;border-bottom:1px solid transparent;outline:none;color:var(--primary);font-size:0.95rem;font-weight:700;width:100%;font-family:inherit;padding:2px 0;transition:all 0.2s;" onfocus="this.style.borderBottom='1px solid var(--primary)'" onblur="this.style.borderBottom='1px solid transparent'">
          </div>
          ${client.telefono ? `` : ''}
        </div>
        
        <div style="display:flex;align-items:center;gap:10px;margin-top:4px;">
          <div style="width:36px;height:36px;border-radius:10px;background:rgba(99,102,241,0.1);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
             <i class="fa-solid fa-envelope" style="color:#6366f1; font-size:1rem;"></i>
          </div>
          <div style="flex:1;">
            <p style="font-size:0.7rem;color:var(--text-muted);margin:0;">Correo Electrónico</p>
            <input type="email" id="prospecto-email" value="${cleanDisplay(client.email)}" placeholder="Añadir correo..." style="background:transparent;border:none;border-bottom:1px solid transparent;outline:none;color:var(--text-primary);font-size:0.9rem;font-weight:600;width:100%;font-family:inherit;padding:2px 0;transition:all 0.2s;" onfocus="this.style.borderBottom='1px solid #6366f1'" onblur="this.style.borderBottom='1px solid transparent'">
          </div>
        </div>
        
        <div style="display:flex;align-items:center;gap:10px;margin-top:4px;">
          <div style="width:36px;height:36px;border-radius:10px;background:rgba(239,68,68,0.1);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
             <i class="fa-solid fa-location-dot" style="color:#ef4444; font-size:1rem;"></i>
          </div>
          <div style="flex:1;">
            <p style="font-size:0.7rem;color:var(--text-muted);margin:0;">Dirección</p>
            <input type="text" id="prospecto-direccion" value="${cleanDisplay(client.direccion)}" placeholder="Añadir dirección..." style="background:transparent;border:none;border-bottom:1px solid transparent;outline:none;color:var(--text-primary);font-size:0.9rem;font-weight:600;width:100%;font-family:inherit;padding:2px 0;transition:all 0.2s;" onfocus="this.style.borderBottom='1px solid #ef4444'" onblur="this.style.borderBottom='1px solid transparent'">
          </div>
        </div>
        
      </div>

      ${_plantillasClienteHtml(client)}

      ${_representanteHtml(client, user, db)}

      <!-- Tareas (las mismas de la sección Tareas) -->
      <div data-tareas-cliente style="margin:16px 24px 0;flex-shrink:0;">
        <p style="font-size:0.75rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;margin:0 0 8px;">Tareas</p>
        <div id="prospecto-tareas"><p style="margin:0;font-size:0.8rem;color:var(--text-muted);">Cargando...</p></div>
      </div>

      <!-- Programa de referidos -->
      <div style="margin:16px 24px 0;flex-shrink:0;">
        <p style="font-size:0.75rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;margin:0 0 8px;">Referidos</p>
        <button type="button" id="btn-enviar-referido" style="width:100%;min-height:48px;padding:10px 14px;border:1px solid #25d36670;border-radius:12px;background:#25d3661f;color:var(--text-primary);font:inherit;font-size:0.9rem;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;">
          <i class="fa-brands fa-whatsapp" style="color:#16a34a;font-size:1.1rem;"></i> Enviar enlace de referido <span data-cuantos hidden style="padding:3px 10px;border-radius:99px;background:#00776f;color:#fff;font-size:0.8rem;"></span>
        </button>
      </div>

      <!-- Notas -->
      <div style="margin:16px 24px 0;flex-shrink:0;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <p style="font-size:0.75rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;margin:0;">Notas del Prospecto</p>
            <button id="btn-save-notes" style="background:var(--primary);color:#0f172a;border:none;border-radius:8px;padding:4px 10px;font-size:0.7rem;font-weight:800;cursor:pointer;display:none;">Guardar</button>
        </div>
        <textarea id="prospecto-notes" placeholder="Escribe notas sobre este prospecto..." style="width:100%;height:100px;background:var(--surface-alt);border:1px solid var(--border);border-radius:12px;padding:12px;color:var(--text-primary);font-size:0.9rem;resize:none;font-family:inherit;box-sizing:border-box;">${client.notas || ''}</textarea>
      </div>

      <!-- Footer Buttons -->
      <div style="position:sticky;bottom:0;margin-top:16px;padding:14px 24px calc(16px + env(safe-area-inset-bottom));background:var(--surface);border-top:1px solid var(--border);box-shadow:0 -8px 20px rgba(15,23,42,0.06);display:flex;flex-direction:column;gap:10px;flex-shrink:0;z-index:2;">
        ${client.macro_estado === 'Declinado' 
          ? `
             <div style="background:rgba(239,68,68,0.1); border-left:3px solid #ef4444; padding:12px; border-radius:8px; margin-bottom:4px;">
               <p style="font-size:0.75rem; color:#ef4444; font-weight:800; margin:0 0 4px 0; text-transform:uppercase;">Motivo de declinación</p>
               <p style="font-size:0.85rem; color:var(--text-secondary); margin:0;">${_escRep(client.motivo_declinado || 'Sin motivo especificado')}</p>
             </div>
             ${client.adjuntos_oficina?.aplicacion_declinada ? `
             <button id="btn-reactivar-aplicacion" style="width:100%;background:var(--primary);color:#0f172a;border:none;border-radius:12px;padding:16px;font-size:1rem;font-weight:900;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;transition:all 0.2s;">
               <i class="fa-solid fa-rotate-left"></i> Reactivar aplicación
             </button>` : `
             <button id="btn-revert-prospect" style="width:100%;background:var(--surface-alt);color:var(--text-primary);border:1px solid var(--border);border-radius:12px;padding:16px;font-size:1rem;font-weight:900;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;transition:all 0.2s;">
               <i class="fa-solid fa-rotate-left"></i> Revertir a Prospecto
             </button>`}
            ` 
          : proyecto ? `
             <button id="btn-abrir-proyecto" style="width:100%;background:var(--primary);color:#0f172a;border:none;border-radius:12px;padding:16px;font-size:1rem;font-weight:900;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;">
               <i class="fa-solid fa-folder-open"></i> Abrir proyecto
             </button>`
          : `
             <button id="btn-create-project" style="width:100%;background:var(--primary);color:#0f172a;border:none;border-radius:12px;padding:16px;font-size:1rem;font-weight:900;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;transition:all 0.2s;box-shadow:0 8px 16px rgba(0,245,212,0.2);">
               <i class="fa-solid fa-bolt"></i> Crear Proyecto
             </button>
             <button id="btn-decline-prospect" style="width:100%;background:rgba(239,68,68,0.1);color:#ef4444;border:none;border-radius:12px;padding:14px;font-size:0.95rem;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;transition:all 0.2s;">
               <i class="fa-solid fa-ban"></i> Declinar Prospecto
             </button>
            `
        }
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  import('./tareas.js?v=4').then(m => m.pintarTareasCliente(modal.querySelector('#prospecto-tareas'), client)); // misma versión que en app.js
  modal.querySelector('#btn-enviar-referido').addEventListener('click', () => import('../components/enviar-referido.js?v=3').then(m => m.abrirEnviarReferido(client)));
  import('../components/enviar-referido.js?v=3').then(m => m.contarReferidos(client, modal.querySelector('#btn-enviar-referido [data-cuantos]')));
  modal.querySelector('#btn-abrir-proyecto')?.addEventListener('click', () => { modal.remove(); window.appNavigate('detail', proyecto.id); });
  _estilosAsignarRep();
  _activarPregunta(modal, client, () => _showProspectoModal(client, user, db));
  modal.querySelector('.btn-asignar-rep')?.addEventListener('click', () => _abrirAsignarVendedor(client, () => _showProspectoModal(client, user, db)));

  const notesEl = modal.querySelector('#prospecto-notes');
  const telEl = modal.querySelector('#prospecto-telefono');
  const emailEl = modal.querySelector('#prospecto-email');
  const dirEl = modal.querySelector('#prospecto-direccion');
  const saveBtn = modal.querySelector('#btn-save-notes');

  const checkChanges = () => {
    if (notesEl.value !== (client.notas || '') || 
        telEl.value.trim() !== (client.telefono || '').trim() ||
        emailEl.value.trim() !== (client.email || '').trim() ||
        dirEl.value.trim() !== (client.direccion || '').trim()) {
      saveBtn.style.display = 'block';
    } else {
      saveBtn.style.display = 'none';
    }
  };

  notesEl.addEventListener('input', checkChanges);
  telEl.addEventListener('input', checkChanges);
  emailEl.addEventListener('input', checkChanges);
  dirEl.addEventListener('input', checkChanges);

  saveBtn.addEventListener('click', async () => {
    const newNotes = notesEl.value;
    const newTel = telEl.value.trim();
    const newEmail = emailEl.value.trim();
    const newDir = dirEl.value.trim();
    
    const saveOriginalHtml = saveBtn.innerHTML;
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    try {
      const { saveGranular } = await import('../api.js');
      await saveGranular('clientes_maestro', [{ ...client, notas: newNotes, telefono: newTel, email: newEmail, direccion: newDir }]);
      client.notas = newNotes; // Update locally
      client.telefono = newTel;
      client.email = newEmail;
      client.direccion = newDir;
      saveBtn.innerHTML = '¡Guardado!';
      saveBtn.style.background = '#10b981'; // Green
      import('../components/toast.js').then(m => m.showToast('Datos guardados', 'success'));
      setTimeout(() => {
        saveBtn.style.display = 'none';
        saveBtn.innerHTML = 'Guardar';
        saveBtn.style.background = 'var(--primary)';
      }, 1500);
    } catch (e) {
      console.error(e);
      saveBtn.innerHTML = 'Error';
      import('../components/toast.js').then(m => m.showToast('Error al guardar datos', 'error'));
      setTimeout(() => { saveBtn.innerHTML = saveOriginalHtml; }, 2000);
    }
  });

  const btnCreateProject = modal.querySelector('#btn-create-project');
  if (btnCreateProject) {
    btnCreateProject.addEventListener('click', () => {
      modal.remove();
      _showPipelineSelector(client, user);
    });
  }

  const btnDecline = modal.querySelector('#btn-decline-prospect');
  if (btnDecline) {
    btnDecline.addEventListener('click', async () => {
      const { value: motivo } = await Swal.fire({
        title: 'Declinar Prospecto',
        input: 'textarea',
        inputLabel: '¿Cuál es el motivo?',
        inputPlaceholder: 'Escribe el motivo aquí...',
        inputAttributes: {
          'aria-label': 'Escribe el motivo aquí'
        },
        showCancelButton: true,
        confirmButtonText: 'Confirmar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ef4444',
        cancelButtonColor: 'var(--surface-alt)',
        background: 'var(--surface)',
        color: 'var(--text-primary)',
        customClass: {
          popup: 'rounded-[24px] border border-[var(--border)] shadow-2xl',
          title: 'font-outfit font-bold text-xl',
          confirmButton: 'rounded-xl font-inter font-bold px-5 py-2.5',
          cancelButton: 'rounded-xl font-inter font-bold px-5 py-2.5 text-white',
        },
        didOpen: () => {
          const swalContainer = document.querySelector('.swal2-container');
          if (swalContainer) swalContainer.style.zIndex = '20000';
          
          const input = Swal.getInput();
          if (input) {
            input.style.backgroundColor = 'rgba(15,23,42,0.5)';
            input.style.border = '1px solid rgba(255,255,255,0.1)';
            input.style.borderRadius = '12px';
            input.style.color = '#f1f5f9';
            input.style.padding = '16px';
            input.style.fontFamily = 'Inter, sans-serif';
            input.style.fontSize = '0.9rem';
            input.style.outline = 'none';
            input.style.boxShadow = 'none';
          }
        }
      });

      if (motivo) {
        modal.remove();
        try {
          const { updateClientMaestro } = await import('../api.js');
          const adjPrev = client.adjuntos_oficina && typeof client.adjuntos_oficina === 'object' ? client.adjuntos_oficina : {};
          await updateClientMaestro(client.id, { 
            macro_estado: 'Declinado', 
            motivo_declinado: motivo,
            adjuntos_oficina: { ...adjPrev, fecha_declinado: new Date().toISOString() }
          });
          import('../components/toast.js').then(m => m.showToast('Prospecto declinado', 'success'));
          // Reload view
          const container = document.getElementById('lista-clientes-movil');
          if (container) {
             _renderList(user, container);
          }
        } catch(e) {
          import('../components/toast.js').then(m => m.showToast('Error al declinar: ' + e.message, 'error'));
        }
      }
    });
  }

  modal.querySelector('#btn-reactivar-aplicacion')?.addEventListener('click', async () => {
    const { getDB } = await import('../api.js');
    const { reactivarAplicacion } = await import('../components/declinar-aplicacion.js?v=1');
    if (await reactivarAplicacion({ proyectoId: client.adjuntos_oficina.aplicacion_declinada, db: getDB() })) {
      modal.remove();
      const container = document.getElementById('lista-clientes-movil');
      if (container) _renderList(user, container);
    }
  });

  const btnRevert = modal.querySelector('#btn-revert-prospect');
  if (btnRevert) {
    btnRevert.addEventListener('click', async () => {
      const result = await Swal.fire({
        title: 'Revertir a Prospecto',
        text: 'El prospecto volverá a su estado normal.',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Sí, revertir',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#10b981',
        cancelButtonColor: 'var(--surface-alt)',
        background: 'var(--surface)',
        color: 'var(--text-primary)',
        customClass: {
          popup: 'rounded-[24px] border border-[var(--border)] shadow-2xl',
          title: 'font-outfit font-bold text-xl',
          confirmButton: 'rounded-xl font-inter font-bold px-5 py-2.5 text-slate-900',
          cancelButton: 'rounded-xl font-inter font-bold px-5 py-2.5 text-white',
        },
        didOpen: () => {
          const swalContainer = document.querySelector('.swal2-container');
          if (swalContainer) swalContainer.style.zIndex = '20000';
        }
      });

      if (result.isConfirmed) {
        modal.remove();
        try {
          // El servidor lo cambia y avisa por WhatsApp al representante y al grupo de administración
          const r = await fetch(`/api/clientes/${encodeURIComponent(client.id)}/revertir-prospecto`, { method: 'POST' });
          const out = await r.json().catch(() => ({}));
          if (!r.ok && r.status !== 409) throw new Error(out.error || `HTTP ${r.status}`);
          const local = (getDB().Clientes_Maestro || []).find(c => String(c.id) === String(client.id));
          [client, local].forEach(c => { if (c) { c.macro_estado = 'Prospecto'; c.motivo_declinado = null; } });
          window.__rsLastLocalWrite = Date.now();
          const [msg, tipo] = !r.ok ? ['Este cliente ya estaba en Prospecto', 'info']
            : !out.aviso?.enviado ? ['Pasó a Prospecto, pero no se pudo enviar el aviso por WhatsApp', 'warning']
            : out.aviso.representante ? ['Pasó a Prospecto. Se avisó al representante y a administración', 'success']
            : ['Pasó a Prospecto. Se avisó solo a administración: no hay representante con teléfono válido', 'warning'];
          import('../components/toast.js').then(m => m.showToast(msg, tipo));
          // Reload view
          const container = document.getElementById('lista-clientes-movil');
          if (container) {
             _renderList(user, container);
          }
        } catch(e) {
          import('../components/toast.js').then(m => m.showToast('Error al revertir: ' + e.message, 'error'));
        }
      }
    });
  }

  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  document.getElementById('btn-prospecto-close').addEventListener('click', () => modal.remove());
}


// ── Incomplete data modal — breaks the loop ──────────────────
function _showIncompleteDataModal(client, user, missingFields, container) {
  const existing = document.getElementById('modal-incomplete-data');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'modal-incomplete-data';
  modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.7); backdrop-filter:blur(8px); z-index:10000; display:flex; justify-content:center; align-items:flex-end;';
  modal.innerHTML = `
    <div style="background:var(--surface); width:100%; border-radius:32px 32px 0 0; padding:0; max-height:80vh; overflow:hidden; display:flex; flex-direction:column; animation: sheetUp 0.35s cubic-bezier(0.16,1,0.3,1) both;">
      <div style="width:44px; height:6px; background:#cbd5e1; border-radius:99px; margin:14px auto; flex-shrink:0;"></div>
      <div style="padding:8px 24px 24px; display:flex; flex-direction:column; gap:16px;">
        <div style="display:flex; align-items:center; gap:12px;">
          <div style="width:44px; height:44px; border-radius:50%; background:#fef3c7; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
            <span style="font-size:1.3rem;"><i class="fa-solid fa-clipboard"></i></span>
          </div>
          <div>
            <h3 style="font-size:1.1rem; font-weight:800; color:var(--text-primary); margin:0;">Datos Incompletos</h3>
            <p style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">Para crear un proyecto con <strong style="color:var(--primary);">${client.nombre}</strong></p>
          </div>
        </div>
        <div style="background:var(--surface-alt); border-radius:12px; padding:16px; border-left:3px solid #f59e0b;">
          <p style="font-size:0.8rem; font-weight:700; color:#f59e0b; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:8px;">Campos faltantes:</p>
          <ul style="margin:0; padding-left:16px; color:var(--text-secondary); font-size:0.85rem; line-height:1.8;">
            ${missingFields.map(f => `<li>${f}</li>`).join('')}
          </ul>
        </div>
        <button id="btn-complete-client-data" style="width:100%; background:var(--primary); color:#0f172a; border:none; border-radius:14px; padding:16px; font-weight:800; font-size:1rem; cursor:pointer;"><i class="fa-solid fa-pencil"></i>️ Completar Datos del Cliente</button>
        <button id="btn-cancel-incomplete" style="width:100%; background:transparent; color:var(--text-muted); border:none; padding:8px; font-size:0.9rem; cursor:pointer;">Cancelar</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
  document.getElementById('btn-cancel-incomplete').addEventListener('click', () => modal.remove());
  document.getElementById('btn-complete-client-data').addEventListener('click', () => {
    modal.remove();
    // Open edit modal pre-filled with client data
    editingClientId = client.id;
    resetModal();
    document.getElementById('quick-nombre').value = (client.nombre || '').split(' ')[0];
    document.getElementById('quick-apellido').value = (client.nombre || '').split(' ').slice(1).join(' ');
    document.getElementById('quick-tel').value = client.telefono || '';
    document.getElementById('quick-email').value = client.email || '';
    document.getElementById('quick-direccion').value = client.direccion || '';
    const dobEl = document.getElementById('quick-dob');
    if (dobEl) dobEl.value = (client.dob && client.dob !== '-') ? client.dob : '';
    const licEl = document.getElementById('quick-state-id');
    if (licEl) licEl.value = (client.licencia && client.licencia !== '-') ? client.licencia : '';

    // Pre-fill attachments
    quickAdjID = client.adjunto_id_url || null;
    quickAdjBill = client.adjunto_bill_url || null;
    quickAdjSeguro = client.adjunto_seguro_url || null;

    // Update attachment UI
    if (quickAdjID) {
      const btn = document.getElementById('btn-quick-adj-id');
      if (btn) {
        btn.style.background = 'rgba(0,245,212,0.1)';
        btn.style.borderColor = 'var(--primary)';
        const lbl = btn.querySelector('p');
        if (lbl) { lbl.textContent = 'ACTUALIZAR'; lbl.style.color = 'var(--primary)'; }
      }
    }
    if (quickAdjBill) {
      const btn = document.getElementById('btn-quick-adj-bill');
      if (btn) {
        btn.style.background = 'rgba(0,245,212,0.1)';
        btn.style.borderColor = 'var(--primary)';
        const lbl = btn.querySelector('p');
        if (lbl) { lbl.textContent = 'ACTUALIZAR'; lbl.style.color = 'var(--primary)'; }
      }
    }
    if (quickAdjSeguro) {
      const btn = document.getElementById('btn-quick-adj-seguro');
      if (btn) {
        btn.style.background = 'rgba(0,245,212,0.1)';
        btn.style.borderColor = 'var(--primary)';
        const lbl = btn.querySelector('p');
        if (lbl) { lbl.textContent = 'ACTUALIZAR'; lbl.style.color = 'var(--primary)'; }
      }
    }

    const title = document.querySelector('#modal-nuevo-cliente h3');
    if (title) title.textContent = '<i class="fa-solid fa-pencil"></i>️ Completar Datos del Cliente';
    const editModal = document.getElementById('modal-nuevo-cliente');
    if (editModal) editModal.style.display = 'flex';

    // Auto-expand details panel if it's hidden
    const panel = document.getElementById('quick-detalles-adicionales');
    if (panel && (panel.style.display === 'none' || !panel.style.display)) {
      if (window.toggleQuickDetalles) window.toggleQuickDetalles();
      else panel.style.display = 'flex';
    }

    // Reinicializar el mapa al abrir el modal de completar datos
    const dirEl = document.getElementById('quick-direccion');
    if (dirEl) dirEl.dataset.quickMapsLoaded = '';
    
    const geocodeAndCenter = () => {
      if (!window.quickMapInstance || !window.google) return;
      const addr = dirEl ? dirEl.value.trim() : '';
      if (addr && addr !== '') {
        const geocoder = new google.maps.Geocoder();
        geocoder.geocode({ address: addr }, (results, status) => {
          if (status === 'OK' && results[0]) {
            const loc = results[0].geometry.location;
            window.quickMapInstance.setCenter(loc);
            window.quickMapInstance.setZoom(16);
            if (window.quickMapMarker) {
              window.quickMapMarker.setPosition(loc);
            }
            quickLat = loc.lat(); quickLng = loc.lng();
          }
        });
      }
      google.maps.event.trigger(window.quickMapInstance, 'resize');
    };

    if (window.quickMapInstance) {
      setTimeout(geocodeAndCenter, 500);
    } else if (window.initQuickMaps) {
      setTimeout(window.initQuickMaps, 400);
    }
  });
}

// ── Pipeline selector modal for creating a project ───────────
function _showPipelineSelector(client, user) {
  const db = getDB();
  const allPipelines = db.Admin_Pipelines || [];

  // Filter pipelines the user has access to via their authorized units (unidades)
  const isHighRole = window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo'].includes(r));
  const userUnidades = user.unidades || [];
  const availablePipelines = allPipelines.filter(pip => {
    if (isHighRole) return true;
    if (window.getUserRoles(user).some(r => ['project manager', 'supervisor', 'supervisión'].includes(r))) {
        const allowedIds = user.pipeline_ids || [];
        return allowedIds.includes(String(pip.id));
    }
    // Match by pipeline name against user's authorized units
    return userUnidades.some(u => u.toLowerCase().trim() === pip.nombre.toLowerCase().trim());
  });

  // Remove existing modal if any
  const existing = document.getElementById('modal-pipeline-selector');
  if (existing) existing.remove();

  // Get workers for the dropdown
  // Use await? No, _showPipelineSelector is not async, but we can make it async or just use getDB().
  // Wait, getAdminWorkers is async. Let's just use getDB() synchronously to avoid refactoring the caller.
  const dynamicUsers = db.Usuarios || [];
  // MOCK_USERS equivalent since we can't await easily without making callers async
  const mockUsers = [];
  const allWorkersMap = new Map();
  mockUsers.forEach(u => allWorkersMap.set(u.id, u));
  dynamicUsers.forEach(u => allWorkersMap.set(u.id, u));
  const deletedIds = db.Deleted_Workers || [];
  const activeWorkers = Array.from(allWorkersMap.values())
    .filter(u => !deletedIds.includes(u.id))
    .sort((a, b) => {
      const nameA = `${a.nombre || ''} ${a.apellido || ''}`.trim().toLowerCase();
      const nameB = `${b.nombre || ''} ${b.apellido || ''}`.trim().toLowerCase();
      return nameA.localeCompare(nameB);
    });
  const isActuallyAdmin = window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo', 'manager'].includes(r));

  // Representante por defecto: el que trajo / tiene asignado al cliente (igual que "Rep:" en la tarjeta);
  // si no hay, quien está creando el proyecto.
  let repDefId = client.vendedor_asignado_id || client.responsable_id || client.creador_id || client.origen_id;
  if (repDefId && String(repDefId).includes(',')) repDefId = String(repDefId).split(',')[0].trim();
  let repDef = activeWorkers.find(w => String(w.id) === String(repDefId));
  if (!repDef) {
    const nom = String(client.vendedor_asignado_nombre || client.origen_nombre || '').trim().toLowerCase();
    if (nom) repDef = activeWorkers.find(w => `${w.nombre || ''} ${w.apellido || ''}`.trim().toLowerCase() === nom);
  }
  const repSelId = String(repDef ? repDef.id : user.id);

  const repsHTML = `
    <div style="margin-bottom: 20px;">
      <label style="display:block; font-size:0.8rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:1px; margin-bottom:8px;">Representante Asignado</label>
      <select id="pip-selector-rep" style="width:100%; padding:12px; border-radius:12px; background:var(--surface-alt); border:1px solid var(--border); color:var(--text-primary); font-size:0.95rem; outline:none;">
        ${activeWorkers.map(w => `<option value="${w.id}" ${String(w.id) === repSelId ? 'selected' : ''}>${w.nombre} ${w.apellido || ''}</option>`).join('')}
      </select>
    </div>
  `;

  const pipelinesHTML = availablePipelines.length > 0
    ? availablePipelines.map(pip => `
        <button class="pip-select-btn" data-pip-id="${pip.id}" data-pip-name="${pip.nombre}" style="
          width:100%; display:flex; align-items:center; gap:14px;
          background:var(--surface-alt); border:1.5px solid var(--border);
          border-radius:14px; padding:16px 18px; cursor:pointer;
          color:var(--text-primary); font-weight:700; font-size:0.95rem;
          transition: border-color 0.2s, background 0.2s; margin-bottom:10px;
        ">
          <span style="width:14px; height:14px; border-radius:50%; background:${pip.color || 'var(--primary)'}; flex-shrink:0; display:inline-block;"></span>
          ${pip.nombre}
          <span class="pip-check" style="margin-left:auto; width:22px; height:22px; border-radius:7px; border:2px solid var(--border); display:inline-flex; align-items:center; justify-content:center; font-size:12px; color:#04201c; flex-shrink:0;"></span>
        </button>
      `).join('')
    : `<p style="color:var(--text-muted); text-align:center; padding:20px 0;">No tienes pipelines disponibles. Contacta al administrador.</p>`;

  const modal = document.createElement('div');
  modal.id = 'modal-pipeline-selector';
  modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.65); backdrop-filter:blur(8px); z-index:10000; display:flex; justify-content:center; align-items:flex-end;';
  modal.innerHTML = `
    <div style="background:var(--surface); width:100%; border-radius:32px 32px 0 0; padding:0; max-height:90vh; overflow:hidden; display:flex; flex-direction:column; animation: sheetUp 0.35s cubic-bezier(0.16,1,0.3,1) both;">
      <div style="width:44px; height:6px; background:#cbd5e1; border-radius:99px; margin:14px auto; flex-shrink:0;"></div>
      <div style="padding:8px 24px 20px; border-bottom:1px solid var(--border); flex-shrink:0; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <h3 style="font-size:1.2rem; font-weight:800; color:var(--text-primary); margin:0;">Crear Proyecto</h3>
          <p style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">Para: <strong style="color:var(--primary);">${client.nombre}</strong></p>
        </div>
        <button id="btn-close-pip-selector" style="background:var(--surface-alt); border:none; color:var(--text-secondary); width:36px; height:36px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:1.2rem; cursor:pointer;">&times;</button>
      </div>
      <div style="flex:1; overflow-y:auto; padding:20px 20px 32px;">
        ${isActuallyAdmin ? repsHTML : `<input type="hidden" id="pip-selector-rep" value="${user.id}">`}
        <p style="font-size:0.8rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:1px; margin-bottom:4px;">Selecciona los pipelines</p>
        <p style="font-size:0.75rem; color:var(--text-muted); margin:0 0 14px;">Puedes marcar varios: se crea un proyecto por cada uno.</p>
        ${pipelinesHTML}
        ${availablePipelines.length ? `<button id="btn-crear-proyectos" disabled style="width:100%; margin-top:8px; padding:15px; border:none; border-radius:14px; background:var(--primary); color:#04201c; font-weight:800; font-size:0.95rem; cursor:pointer; opacity:.45;">Selecciona al menos un pipeline</button>` : ''}
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  // Close on backdrop
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
  document.getElementById('btn-close-pip-selector').addEventListener('click', () => modal.remove());

  // Selección múltiple de pipelines: se crea un proyecto por cada uno marcado
  const seleccionados = new Set();
  const btnCrear = document.getElementById('btn-crear-proyectos');
  const pintarSeleccion = () => {
    modal.querySelectorAll('.pip-select-btn').forEach(btn => {
      const on = seleccionados.has(btn.dataset.pipName);
      btn.style.borderColor = on ? 'var(--primary)' : 'var(--border)';
      btn.style.background = on ? 'rgba(0,245,212,0.08)' : 'var(--surface-alt)';
      const chk = btn.querySelector('.pip-check');
      if (chk) {
        chk.style.background = on ? 'var(--primary)' : 'transparent';
        chk.style.borderColor = on ? 'var(--primary)' : 'var(--border)';
        chk.innerHTML = on ? '<i class="fa-solid fa-check"></i>' : '';
      }
    });
    if (btnCrear) {
      const n = seleccionados.size;
      btnCrear.disabled = n === 0;
      btnCrear.style.opacity = n === 0 ? '.45' : '1';
      btnCrear.textContent = n === 0 ? 'Selecciona al menos un pipeline' : (n === 1 ? 'Crear proyecto' : `Crear ${n} proyectos`);
    }
  };
  modal.querySelectorAll('.pip-select-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const nombre = btn.dataset.pipName;
      if (seleccionados.has(nombre)) seleccionados.delete(nombre); else seleccionados.add(nombre);
      pintarSeleccion();
    });
  });

  if (btnCrear) btnCrear.addEventListener('click', async () => {
    const pips = [...seleccionados];
    if (!pips.length) return;
    btnCrear.disabled = true;
    const repSelect = document.getElementById('pip-selector-rep');
    const selectedRepId = repSelect ? repSelect.value : user.id;
    const creados = [];
    const fallidos = [];
    // Uno tras otro para que los consecutivos de ID no choquen
    for (const pipName of pips) {
      btnCrear.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Creando ${pipName}… (${creados.length + fallidos.length + 1}/${pips.length})`;
      try {
        const result = await createDynamicDeal({
          cliente_id: client.id,
          respuestas: {},
          pipelineName: pipName,
          responsable_id: selectedRepId
        });
        creados.push({ pipName, id: result && result.id });
      } catch (err) {
        console.error(err);
        fallidos.push(`${pipName}: ${err.message}`);
      }
    }
    modal.remove();
    if (fallidos.length) showToast(`No se pudo crear: ${fallidos.join(' · ')}`, 'error');
    if (creados.length) showToast(creados.length === 1 ? `Proyecto creado en ${creados[0].pipName}` : `${creados.length} proyectos creados: ${creados.map(c => c.pipName).join(', ')}`, 'success');

    if (creados.length === 1 && creados[0].id && window.appNavigate) {
      window.appNavigate('detail', creados[0].id);
    } else {
      const container = document.getElementById('lista-clientes-movil');
      if (container && typeof _renderList === 'function') _renderList(user, container);
      else if (window.renderClientsList) window.renderClientsList();
    }
  });
}

// ── Modal controls wiring ─────────────────────────────────────
let quickLat = null;
let quickLng = null;
let quickAdjID = null;
let quickAdjBill = null;
let quickAdjSeguro = null;

function resetModal() {
  window.quickSelectedClientId = null;
  const btnGuardarQuick = document.getElementById('btn-guardar-quick');
  if (btnGuardarQuick) {
      btnGuardarQuick.innerHTML = 'Guardar';
      btnGuardarQuick.disabled = false;
  }
  const searchInp = document.getElementById('quick-search-existing');
  if(searchInp) { 
      searchInp.value = ''; 
      if (searchInp.parentElement) searchInp.parentElement.style.display = 'flex';
  }
  const searchRes = document.getElementById('quick-search-results');
  if(searchRes) searchRes.style.display = 'none';
  const selChip = document.getElementById('quick-selected-client-chip');
  if(selChip) selChip.style.display = 'none';
  
  ['quick-nombre', 'quick-apellido', 'quick-notas'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.value = ''; el.disabled = false; }
  });
  const tel = document.getElementById('quick-tel');
  if (tel) { tel.value = '+1 '; tel.disabled = false; }
  const email = document.getElementById('quick-email');
  if (email) { email.value = ''; email.disabled = false; }
  const dir = document.getElementById('quick-direccion');
  if (dir) { dir.value = ''; dir.disabled = false; }
  const dob = document.getElementById('quick-dob');
  if (dob) {
    dob.value = '';
    dob.disabled = false;
    if (dob._flatpickr) {
        dob._flatpickr.clear();
        if (dob._flatpickr.altInput) dob._flatpickr.altInput.disabled = false;
    }
  }
  const dept = document.getElementById('quick-dept');
  if (dept) dept.value = 'Solar'; // default to first option, NOT linked to active filter

  const lic = document.getElementById('quick-state-id');
  if (lic) lic.value = '';

  const isCitaChk = document.getElementById('quick-is-cita');
  if (isCitaChk) isCitaChk.checked = false;
  const citaDateContainer = document.getElementById('quick-cita-date-container');
  if (citaDateContainer) citaDateContainer.style.display = 'none';
  const citaDateInp = document.getElementById('quick-cita-date');
  if (citaDateInp) citaDateInp.value = '';

  quickAdjID = null; quickAdjBill = null; quickAdjSeguro = null;

  document.querySelectorAll('.doc-btn').forEach(btn => {
    btn.style.background = 'var(--bg)';
    btn.style.borderColor = 'var(--border)';
    const label = btn.querySelector('p');
    if (label) {
      label.style.color = 'var(--text-muted)';
      // Restore original labels
      if (btn.id === 'btn-quick-adj-id') label.textContent = 'Foto ID';
      if (btn.id === 'btn-quick-adj-bill') label.textContent = 'Bill';
      if (btn.id === 'btn-quick-adj-seguro') label.textContent = 'Seguro';
    }
  });
  const panelDetalles = document.getElementById('quick-detalles-adicionales');
  const btnToggle = document.getElementById('btn-toggle-quick-detalles');
  if (panelDetalles) panelDetalles.style.display = 'none';
  if (btnToggle) btnToggle.innerHTML = '<i class="fas fa-plus-circle mr-2"></i> Ver más detalles';


  quickLat = null; quickLng = null;
}

function _wireModalControls(user, container) {
  const modalQuick = document.getElementById('modal-nuevo-cliente');
  const btnGuardarQuick = document.getElementById('btn-guardar-quick');
  const btnCancelarQuick = document.getElementById('btn-cancelar-quick');
  const btnCancelBottom = document.getElementById('btn-cancelar-quick-bottom');

  const closeModals = () => { if (modalQuick) modalQuick.style.display = 'none'; };

  if (btnCancelarQuick) {
    const fresh = btnCancelarQuick.cloneNode(true);
    btnCancelarQuick.parentNode.replaceChild(fresh, btnCancelarQuick);
    fresh.addEventListener('click', closeModals);
  }
  if (btnCancelBottom) {
    const fresh = btnCancelBottom.cloneNode(true);
    btnCancelBottom.parentNode.replaceChild(fresh, btnCancelBottom);
    fresh.addEventListener('click', closeModals);
  }

  // File uploads
  const setupUpload = (btnId, inputId, setter) => {
    let btn = document.getElementById(btnId);
    if (!btn) return;
    const freshBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(freshBtn, btn);
    btn = freshBtn;

    const inp = document.getElementById(inputId);
    if (!inp) return;

    btn.addEventListener('click', e => {
      if (e.target === inp) return;
      e.preventDefault();
      e.stopPropagation();
      inp.click();
    });
    inp.addEventListener('change', async (e) => {
      e.stopPropagation();
      const file = inp.files[0];
      if (!file) return;
      try {
        showToast('Subiendo archivo...', 'info');
        const fileUrl = await uploadFile(file, 'clients');
        setter(fileUrl);
        btn.style.background = 'rgba(0,245,212,0.1)';
        btn.style.borderColor = 'var(--primary)';
        const label = btn.querySelector('p');
        if (label) { label.textContent = 'ACTUALIZAR'; label.style.color = 'var(--primary)'; }
        showToast('Archivo subido', 'success');
      } catch (err) {
        showToast('Error al subir archivo', 'error');
      }
    });
  };
  setupUpload('btn-quick-adj-id', 'inp-quick-adj-id', v => { quickAdjID = v; });
  setupUpload('btn-quick-adj-bill', 'inp-quick-adj-bill', v => { quickAdjBill = v; });
  setupUpload('btn-quick-adj-seguro', 'inp-quick-adj-seguro', v => { quickAdjSeguro = v; });

  // ── Existing Client Search ──────────────────────────────────
  const searchInp = document.getElementById('quick-search-existing');
  const searchRes = document.getElementById('quick-search-results');
  const selChip = document.getElementById('quick-selected-client-chip');
  const selName = document.getElementById('quick-selected-client-name');
  const btnClearCli = document.getElementById('btn-quick-clear-client');

  if (searchInp && searchRes && selChip) {
      searchInp.addEventListener('input', (e) => {
          const q = e.target.value.toLowerCase().trim();
          if (q.length < 2) {
              searchRes.style.display = 'none';
              return;
          }
          const db = getDB();
          const matches = (db.Clientes_Maestro || []).filter(c => {
              const qMatch = (c.nombre || '').toLowerCase().includes(q) || (c.telefono || '').toLowerCase().includes(q);
              const est = (c.estado || '').toLowerCase();
              const isClient = est === 'cliente' || est === 'completado' || est === 'en proceso';
              return qMatch && isClient;
          }).slice(0, 5);

          if (matches.length > 0) {
              searchRes.innerHTML = matches.map(c => `
                  <div class="quick-client-suggestion" data-id="${c.id}" style="padding:10px 14px; border-bottom:1px solid var(--border); cursor:pointer; display:flex; align-items:center; gap:10px;">
                      <div style="width:30px; height:30px; border-radius:8px; background:rgba(0,245,212,0.1); color:var(--primary); display:flex; align-items:center; justify-content:center; font-weight:800;">
                          ${c.nombre ? c.nombre[0].toUpperCase() : '?'}
                      </div>
                      <div>
                          <div style="font-size:0.85rem; font-weight:bold; color:var(--text-primary);">${c.nombre || 'Desconocido'} ${c.apellido || ''}</div>
                          <div style="font-size:0.75rem; color:var(--text-muted);">${c.telefono || '-'}</div>
                      </div>
                  </div>
              `).join('');
              searchRes.style.display = 'block';
              
              searchRes.querySelectorAll('.quick-client-suggestion').forEach(el => {
                  el.addEventListener('click', () => {
                      const cid = el.dataset.id;
                      const cli = matches.find(m => m.id === cid);
                      if (cli) {
                          window.quickSelectedClientId = cid;
                          selName.textContent = `${cli.nombre} ${cli.apellido || ''}`.trim();
                          selChip.style.display = 'flex';
                          searchInp.parentElement.style.display = 'none';
                          searchRes.style.display = 'none';
                          
                          // Autofill and lock fields
                          const full = (cli.nombre || '').split(' ');
                          const fname = full[0] || '';
                          const lname = full.slice(1).join(' ') || (cli.apellido || '');

                          const nom = document.getElementById('quick-nombre'); if(nom) { nom.value = fname; nom.disabled = true; }
                          const ape = document.getElementById('quick-apellido'); if(ape) { ape.value = lname; ape.disabled = true; }
                          const tel = document.getElementById('quick-tel'); if(tel) { tel.value = cli.telefono || ''; tel.disabled = true; }
                          const eml = document.getElementById('quick-email'); if(eml) { eml.value = cli.email || ''; eml.disabled = true; }
                          const dir = document.getElementById('quick-direccion'); if(dir) { dir.value = cli.direccion || ''; dir.disabled = true; }
                          
                          // Formatear DOB a YYYY-MM-DD para <input type="date">
                          const dob = document.getElementById('quick-dob'); 
                          if(dob) { 
                              try {
                                  let dval = (cli.dob && cli.dob !== '-') ? String(cli.dob).trim() : '';
                                  if (dval && !/^\d{4}-\d{2}-\d{2}$/.test(dval)) {
                                      let sep = dval.includes('/') ? '/' : (dval.includes('-') ? '-' : null);
                                      if (sep) {
                                          let parts = dval.split(sep);
                                          if (parts.length === 3) {
                                              let p1 = parseInt(parts[0]), p2 = parseInt(parts[1]), p3 = parseInt(parts[2]);
                                              let y, m, d;
                                              if (p3 > 1000) { y = p3; if (p1 > 12) { d = p1; m = p2; } else { m = p1; d = p2; } } 
                                              else if (p1 > 1000) { y = p1; if (p2 > 12) { d = p2; m = p3; } else { m = p2; d = p3; } }
                                              if (y && m && d) dval = `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
                                          }
                                      }
                                      if (!/^\d{4}-\d{2}-\d{2}$/.test(dval)) {
                                          let dt = new Date(dval);
                                          if (!isNaN(dt.getTime())) dval = dt.toISOString().split('T')[0];
                                      }
                                  }
                                  if (dob._flatpickr) {
                                      dob._flatpickr.setDate(dval);
                                      if (dob._flatpickr.altInput) dob._flatpickr.altInput.disabled = true;
                                  } else {
                                      dob.value = dval;
                                  }
                                  dob.disabled = true; 
                                  console.log('[DEBUG DOB] Set dob value to', dval);
                              } catch(err) {
                                  console.error('[DEBUG DOB] ERROR:', err);
                                  showToast('DOB Error: ' + err.message, 'error');
                              }
                          }
                          const licInput = document.getElementById('quick-state-id');
                          if (licInput) licInput.value = (data['licenseNumber'] || '');
                          if (licInput) { licInput.value = cli.licencia || ''; licInput.disabled = true; }
                          const nts = document.getElementById('quick-notas'); if(nts) { nts.value = cli.notas || ''; }

                          // Preserve existing documents in global state
                          quickAdjID = cli.adjunto_id_url || null;
                          quickAdjBill = cli.adjunto_bill_url || null;
                          quickAdjSeguro = cli.adjunto_seguro_url || null;

                          // Update document labels visually
                          if (quickAdjID) {
                              const lbl = document.querySelector('#btn-quick-adj-id p');
                              if (lbl) { lbl.textContent = '<i class="fa-solid fa-check text-green-500"></i> CARGADO'; lbl.style.color = 'var(--primary)'; }
                          }
                          if (quickAdjBill) {
                              const lbl = document.querySelector('#btn-quick-adj-bill p');
                              if (lbl) { lbl.textContent = '<i class="fa-solid fa-check text-green-500"></i> CARGADO'; lbl.style.color = 'var(--primary)'; }
                          }
                          if (quickAdjSeguro) {
                              const lbl = document.querySelector('#btn-quick-adj-seguro p');
                              if (lbl) { lbl.textContent = '<i class="fa-solid fa-check text-green-500"></i> CARGADO'; lbl.style.color = 'var(--primary)'; }
                          }
                          

                      }
                  });
              });
          } else {
              searchRes.innerHTML = `<div style="padding:10px 14px; font-size:0.8rem; color:var(--text-muted); text-align:center;">No se encontraron clientes</div>`;
              searchRes.style.display = 'block';
          }
      });

      if (btnClearCli) {
          btnClearCli.addEventListener('click', () => {
              window.quickSelectedClientId = null;
              selChip.style.display = 'none';
              searchInp.parentElement.style.display = 'flex';
              searchInp.value = '';
              
              ['quick-nombre', 'quick-apellido', 'quick-tel', 'quick-email', 'quick-direccion', 'quick-dob', 'quick-notas'].forEach(id => {
                  const el = document.getElementById(id);
                  if (el) { 
                      el.value = id === 'quick-tel' ? '+1 ' : ''; 
                      el.disabled = false; 
                      if (el._flatpickr) {
                          el._flatpickr.clear();
                          if (el._flatpickr.altInput) el._flatpickr.altInput.disabled = false;
                      }
                  }
              });

              // Reset documents
              quickAdjID = null; quickAdjBill = null; quickAdjSeguro = null;
              document.querySelectorAll('.doc-btn p').forEach(p => {
                  if (p.closest('#btn-quick-adj-id')) p.textContent = 'Foto ID';
                  if (p.closest('#btn-quick-adj-bill')) p.textContent = 'Bill';
                  if (p.closest('#btn-quick-adj-seguro')) p.textContent = 'Seguro';
                  p.style.color = 'var(--text-muted)';
              });
          });
      }
  }

  // ── Smart ID Scanner Removed ──────────────────────────────────────

  // Toggle extra details
  window.toggleQuickDetalles = function () {
    const panel = document.getElementById('quick-detalles-adicionales');
    const btn = document.getElementById('btn-toggle-quick-detalles');
    if (!panel || !btn) return;
    if (panel.style.display === 'none' || !panel.style.display) {
      panel.style.display = 'flex';
      btn.innerHTML = '<i class="fas fa-minus-circle mr-2"></i> Ver menos detalles';
      if (window.quickMapInstance) {
        // El mapa ya existe → solo refrescar con un pequeño delay para que el DOM pinte
        setTimeout(() => {
          window.google && google.maps.event.trigger(window.quickMapInstance, 'resize');
          window.quickMapInstance.setCenter(window.quickMapInstance.getCenter());
        }, 150);
      } else if (window.initQuickMaps) {
        // El mapa aún no fue creado → inicializarlo ahora
        setTimeout(window.initQuickMaps, 200);
      }
    } else {
      panel.style.display = 'none';
      btn.innerHTML = '<i class="fas fa-plus-circle mr-2"></i> Ver más detalles';
    }
  };

  // Google Maps
  window.initQuickMaps = () => {
    const dirInput = document.getElementById('quick-direccion');
    const mapContainer = document.getElementById('quick-map-container');
    const mapDiv = document.getElementById('quick-map');
    if (!dirInput || !mapDiv || !mapContainer) return;

    if (!window.google || !window.google.maps || !window.google.maps.places) {
      setTimeout(window.initQuickMaps, 500);
      return;
    }

    // If already initialized, just ensure it's visible and resized
    if (window.quickMapInstance) {
      mapContainer.style.display = 'block';
      setTimeout(() => window.dispatchEvent(new Event('resize')), 300);
      setTimeout(() => {
        window.google.maps.event.trigger(window.quickMapInstance, 'resize');
        if (window.quickMapInstance.getCenter()) {
          window.quickMapInstance.setCenter(window.quickMapInstance.getCenter());
        }
      }, 500);
      return;
    }

    const darkMapStyle = [
      { elementType: "geometry", stylers: [{ color: "#242f3e" }] },
      { elementType: "labels.text.stroke", stylers: [{ color: "#242f3e" }] },
      { elementType: "labels.text.fill", stylers: [{ color: "#746855" }] },
      { featureType: "administrative.locality", elementType: "labels.text.fill", stylers: [{ color: "#d59563" }] },
      { featureType: "poi", elementType: "labels.text.fill", stylers: [{ color: "#d59563" }] },
      { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#263c3f" }] },
      { featureType: "poi.park", elementType: "labels.text.fill", stylers: [{ color: "#6b9a76" }] },
      { featureType: "road", elementType: "geometry", stylers: [{ color: "#38414e" }] },
      { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#212a37" }] },
      { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#9ca5b3" }] },
      { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#746855" }] },
      { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#1f2835" }] },
      { featureType: "road.highway", elementType: "labels.text.fill", stylers: [{ color: "#f3d19c" }] },
      { featureType: "transit", elementType: "geometry", stylers: [{ color: "#2f3948" }] },
      { featureType: "transit.station", elementType: "labels.text.fill", stylers: [{ color: "#d59563" }] },
      { featureType: "water", elementType: "geometry", stylers: [{ color: "#17263c" }] },
      { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#515c6d" }] },
      { featureType: "water", elementType: "labels.text.stroke", stylers: [{ color: "#17263c" }] }
    ];

    let map = null;
    let marker = null;
    const defaultCenter = { lat: 25.7617, lng: -80.1918 };

    const initAutocomplete = () => {
      if (dirInput.dataset.autocompleteLoaded === 'true') return;
      dirInput.dataset.autocompleteLoaded = 'true';
      const autocomplete = new window.google.maps.places.Autocomplete(dirInput, {
        types: ['address']
      });

      autocomplete.addListener('place_changed', () => {
        const place = autocomplete.getPlace();
        if (!place.geometry) return;

        if (place.formatted_address) {
          dirInput.value = place.formatted_address;
        } else if (place.name) {
          dirInput.value = place.name;
        }

        ensureMapCreated();
        setTimeout(() => {
          if (window.quickMapInstance) {
            window.google.maps.event.trigger(window.quickMapInstance, 'resize');
            window.quickMapInstance.setCenter(place.geometry.location);
            window.quickMapInstance.setZoom(17);
            if (window.quickMapMarker) window.quickMapMarker.setPosition(place.geometry.location);
            quickLat = place.geometry.location.lat();
            quickLng = place.geometry.location.lng();
          }
        }, 200);
      });
    };
    initAutocomplete();

    let intentosMapa = 0;
    const ensureMapCreated = () => {
      if (map) return;
      mapContainer.style.display = 'block';
      // Si el modal todavía no se ve (ancho 0), Google crea el mapa en blanco: esperar a que tenga tamaño
      if (!mapDiv.offsetWidth && intentosMapa++ < 30) { setTimeout(ensureMapCreated, 150); return; }
      map = new window.google.maps.Map(mapDiv, {
        center: defaultCenter,
        zoom: 15,
        disableDefaultUI: true,
        zoomControl: true,
        styles: darkMapStyle
      });
      window.quickMapInstance = map;
      marker = new window.google.maps.Marker({
        map,
        position: defaultCenter,
        draggable: true,
        animation: window.google.maps.Animation.DROP
      });
      window.quickMapMarker = marker;

      const geocoder = new google.maps.Geocoder();
      const updateAddressFromLatLng = (latLng) => {
        geocoder.geocode({ location: latLng }, (results, status) => {
          if (status === 'OK' && results[0]) {
            dirInput.value = results[0].formatted_address;
          }
        });
      };

      // Geocodificar dirección existente si hay una
      if (dirInput.value && dirInput.value.trim() !== '') {
        geocoder.geocode({ address: dirInput.value }, (results, status) => {
          if (status === 'OK' && results[0]) {
            const loc = results[0].geometry.location;
            map.setCenter(loc);
            marker.setPosition(loc);
            quickLat = loc.lat(); quickLng = loc.lng();
          }
        });
      } else if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition((pos) => {
          const userLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          map.panTo(userLoc);
          marker.setPosition(userLoc);
          quickLat = userLoc.lat; quickLng = userLoc.lng;
        }, () => { }, { timeout: 3000 });
      }

      map.addListener('click', e => {
        marker.setPosition(e.latLng);
        map.panTo(e.latLng);
        quickLat = e.latLng.lat(); quickLng = e.latLng.lng();
        marker.setAnimation(window.google.maps.Animation.BOUNCE);
        setTimeout(() => marker.setAnimation(null), 300);
        updateAddressFromLatLng(e.latLng);
      });

      marker.addListener('dragend', () => {
        const pos = marker.getPosition();
        quickLat = pos.lat(); quickLng = pos.lng();
        updateAddressFromLatLng(pos);
      });

      setTimeout(() => {
        google.maps.event.trigger(map, 'resize');
        if (!dirInput.value || dirInput.value.trim() === '') {
          map.setCenter(defaultCenter);
        }
      }, 500);
    };

    // Inicializar el mapa inmediatamente al abrir el modal (no esperar al focus)
    ensureMapCreated();

    dirInput.addEventListener('focus', () => {
      ensureMapCreated(); // seguridad por si no se creó antes
      if (map) {
        setTimeout(() => {
          google.maps.event.trigger(map, 'resize');
          map.setCenter(map.getCenter());
        }, 150);
      }
    });

    // (el autocompletado de la dirección ya se maneja en initAutocomplete)

    // Fix for mobile: Google Places sometimes requires a double tap or fails on mobile touch
    setTimeout(() => {
      const pacContainers = document.querySelectorAll('.pac-container');
      pacContainers.forEach(container => {
        container.addEventListener('touchstart', (e) => {
          e.stopImmediatePropagation();
        }, { passive: true });
      });
    }, 1000);
  };

  // Save button
  if (btnGuardarQuick) {
    const newBtnSave = btnGuardarQuick.cloneNode(true);
    btnGuardarQuick.parentNode.replaceChild(newBtnSave, btnGuardarQuick);
    newBtnSave.addEventListener('click', async () => {
      const nombre = document.getElementById('quick-nombre').value.trim();
      const apellido = document.getElementById('quick-apellido').value.trim();
      const tel = document.getElementById('quick-tel').value.trim();
      const email = document.getElementById('quick-email').value.trim();
      const dir = document.getElementById('quick-direccion').value.trim();
      const dob = document.getElementById('quick-dob')?.value || '';
      const licencia = document.getElementById('quick-state-id')?.value.trim() || '-';
      let dept = document.getElementById('quick-dept')?.value || 'Solar';

      // Department comes directly from what the user selected — no override

      const notas = document.getElementById('quick-notas')?.value.trim() || '';
      
      const isCita = document.getElementById('quick-is-cita')?.checked;
      const citaDate = document.getElementById('quick-cita-date')?.value;

      if (isCita && !citaDate) {
         showToast('Por favor, selecciona la fecha y hora de la cita', 'warning');
         return;
      }
      
      // Validation (Reactivado con Nombre, Apellido y Direccion obligatorios)
      if (!nombre || !apellido || !dir) {
         showToast('Por favor, completa Nombre, Apellido y Dirección obligatorios.', 'warning');
         return;
      }

      try {
        newBtnSave.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Guardando...';
        newBtnSave.disabled = true;

        const fullNombre = apellido ? `${nombre} ${apellido}` : nombre;

        if (editingClientId) {
          await updateClientMaestro(editingClientId, {
            nombre: fullNombre, email, telefono: tel, direccion: dir,
            dob: dob || '-',
            licencia,
            notas,
            adjunto_id_url: quickAdjID,
            adjunto_bill_url: quickAdjBill,
            adjunto_seguro_url: quickAdjSeguro,
          });
          showToast('Datos del cliente actualizados', 'success');
        } else {
          // If we selected an existing client to create a new prospect
          if (window.quickSelectedClientId) {
             await updateClientMaestro(window.quickSelectedClientId, {
                nombre: fullNombre, email, telefono: tel, direccion: dir,
                dob: dob || '-',
                licencia,
                notas,
                departamento: dept,
                adjunto_id_url: quickAdjID,
                adjunto_bill_url: quickAdjBill,
                adjunto_seguro_url: quickAdjSeguro,

             });
             
             closeModals();
             
             const db = getDB();
             if (isCita && citaDate) {
                 if (!db.calendario_eventos) db.calendario_eventos = [];
                 const nuevoEvento = {
                     id: 'ev_' + Date.now(),
                     created_at: new Date().toISOString(),
                     nombre: `Cita Prospecto: ${fullNombre}`,
                     fecha_inicio: citaDate,
                     fecha_fin: citaDate,
                     direccion: dir,
                     descripcion: `Cita con prospecto. Tel: ${tel || 'N/A'}\nNotas: ${notas || ''}`.trim(),
                     color: 'Verde',
                     colaboradores: [{ id: user.id, nombre: `${user.nombre} ${user.apellido || ''}`.trim(), email: user.email || '' }],
                     departamentos: [dept],
                     attendees: [],
                     notificacion_recordatorio: null
                 };
                 db.calendario_eventos.push(nuevoEvento);
                 // Evitar sobrescritura de bd si hay concurrencia
                 try {
                   const { saveGranular } = await import('../api.js');
                   await saveGranular('calendario_eventos', [nuevoEvento]);
                 } catch(e) { await saveDB(db); }
                 
                 showToast('Cita creada en el calendario', 'success');
             }

             const updatedClient = db.Clientes_Maestro.find(c => c.id === window.quickSelectedClientId);
             if (updatedClient) {
                 _showPipelineSelector(updatedClient, user);
             }
             return; // Halt here so we don't clear the loading state prematurely
          }

          // If completely new client
          await createDynamicDeal({
            cliente_id: null,
            cliente: {
              nombre: fullNombre, email, telefono: tel,
              direccion: dir,
              zip: 'Pendiente', dob: dob || '-',
              licencia,
              departamento: dept, empresa: dept,
              estado: 'Lead',
              adjunto_id_url: quickAdjID, adjunto_bill_url: quickAdjBill,
              adjunto_seguro_url: quickAdjSeguro,
              notas, fecha: new Date().toISOString()
            },
            respuestas: {},
            pipelineName: null,
            responsable_id: user.id
          });
          
          if (isCita && citaDate) {
              const db = getDB();
              if (!db.calendario_eventos) db.calendario_eventos = [];
              const nuevoEvento = {
                  id: 'ev_' + Date.now(),
                  created_at: new Date().toISOString(),
                  nombre: `Cita Prospecto: ${fullNombre}`,
                  fecha_inicio: citaDate,
                  fecha_fin: citaDate,
                  direccion: dir,
                  descripcion: `Cita con prospecto. Tel: ${tel || 'N/A'}\nNotas: ${notas || ''}`.trim(),
                  color: 'Verde',
                  colaboradores: [{ id: user.id, nombre: `${user.nombre} ${user.apellido || ''}`.trim(), email: user.email || '' }],
                  departamentos: [dept],
                  attendees: [],
                  notificacion_recordatorio: null
              };
              db.calendario_eventos.push(nuevoEvento);
              try {
                const { saveGranular } = await import('../api.js');
                await saveGranular('calendario_eventos', [nuevoEvento]);
              } catch(e) { await saveDB(db); }

              showToast('Cita creada en el calendario', 'success');
          }
          
          showToast('Prospecto guardado con éxito <i class="fa-solid fa-check text-green-500"></i>', 'success');
        }

        closeModals();
        // Refresh list
        const container2 = document.getElementById('lista-clientes-movil');
        if (container2) await _renderList(user, container2);
        if (window.appNavigate) {
            window.appNavigate('clients');
            setTimeout(() => {
                const tabProsp = document.getElementById('clients-tab-prospectos');
                if (tabProsp) tabProsp.click();
            }, 100);
        }
      } catch (err) {
        console.error(err);
        showToast('Error al guardar: ' + err.message, 'error');
      } finally {
        const currBtn = document.getElementById('btn-guardar-quick');
        if (currBtn) {
            currBtn.innerHTML = 'Guardar';
            currBtn.disabled = false;
        } else {
            newBtnSave.innerHTML = 'Guardar';
            newBtnSave.disabled = false;
        }
      }
    });
  }
}

window.openNuevoProspectoGlobal = () => {
    editingClientId = null;
    resetModal();
    const title = document.querySelector('#modal-nuevo-cliente h3');
    if (title) title.textContent = 'Nuevo Prospecto';
    const modal = document.getElementById('modal-nuevo-cliente');
    if (modal) { modal.classList.remove('nuclear-hidden'); modal.style.display = 'flex'; }

    const mapCont = document.getElementById('quick-map-container');
    if (mapCont) mapCont.style.display = 'block';
    const dirInput = document.getElementById('quick-direccion');
    if (dirInput) dirInput.dataset.quickMapsLoaded = '';

    if (window.initQuickMaps) {
        setTimeout(() => {
            window.initQuickMaps();
            if (window.quickMapInstance && window.google) {
                google.maps.event.trigger(window.quickMapInstance, 'resize');
                window.quickMapInstance.setCenter(window.quickMapInstance.getCenter());
            }
        }, 400);
    }

    const user = getCurrentUser();
    const container = document.getElementById('lista-clientes-movil');
    _wireModalControls(user, container);
};

function getRepNameForKanban(client, db) {
  let repId = client.vendedor_asignado_id || client.responsable_id || client.creador_id;
  if (repId && String(repId).includes(',')) repId = String(repId).split(',')[0].trim();
  const allWorkers = db?.Usuarios || [];
  const repUser = allWorkers.find(u => String(u.id) === String(repId));
  return repUser ? (repUser.nombre + ' ' + (repUser.apellido || '')).trim() : (client.vendedor_asignado_nombre || 'Sin asignar');
}

function _renderKanban(user, container, filteredClients, db) {
    if (!filteredClients || filteredClients.length === 0) {
        container.innerHTML = `
          <div class="empty-state" style="text-align:center; padding:60px 20px; color:#94a3b8">
            <i class="fa-solid fa-grip-vertical" style="font-size:3rem; margin-bottom:20px; opacity:0.4; color:#64748b"></i>
            <h3 style="color:#f1f5f9; margin-bottom:8px; font-size:1.2rem;">Sin registros</h3>
            <p style="font-size:0.9rem; max-width:240px; margin:0 auto; opacity:0.8;">No tienes prospectos para mostrar en el Kanban.</p>
          </div>
        `;
        return;
    }

    const MACRO_COLS = [
        { key: 'Prospecto',  color: '#3b82f6', bg: 'rgba(59,130,246,0.12)', icon: 'fa-user-clock' },
        { key: 'En Proceso', label: 'Aplicado', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)',  icon: 'fa-spinner' },
        { key: 'Cliente',   color: '#00f5d4', bg: 'rgba(0,245,212,0.12)',   icon: 'fa-circle-check' },
        { key: 'Declinado', color: '#ef4444', bg: 'rgba(239,68,68,0.12)',   icon: 'fa-circle-xmark' },
    ];

    // Build clientId → first projectId map (so we navigate to the project, not the client)
    const allProys = db.Proyectos_Dinamicos || [];
    const projectByClient = {};
    allProys.forEach(p => {
        if (!projectByClient[p.cliente_id]) projectByClient[p.cliente_id] = p.id;
    });

    // Group clients by macro_estado
    const grouped = {};
    MACRO_COLS.forEach(col => grouped[col.key] = []);
    filteredClients.forEach(c => {
        const estado = c.macro_estado || 'Prospecto';
        if (grouped[estado]) grouped[estado].push(c);
        else grouped['Prospecto'].push(c);
    });

    // Summary chips row
    const summaryHtml = MACRO_COLS.map(col => {
        const count = (grouped[col.key] || []).length;
        return `
        <button class="kanban-filter-chip" data-filter="${col.key}" style="
            display:inline-flex;align-items:center;gap:5px;
            padding:6px 11px;border-radius:50px;
            background:${count > 0 ? col.bg : 'rgba(255,255,255,0.04)'};
            border:1.5px solid ${count > 0 ? col.color + '50' : 'rgba(255,255,255,0.08)'};
            color:${count > 0 ? col.color : '#64748b'};
            font-size:0.65rem;font-weight:900;text-transform:uppercase;letter-spacing:0.5px;
            cursor:pointer;transition:all 0.2s;white-space:nowrap;flex-shrink:0;
        ">
            <i class="fa-solid ${col.icon}" style="font-size:0.62rem;"></i>
            ${col.label || col.key}
            <span style="background:${col.color}25;color:${col.color};padding:1px 6px;border-radius:99px;font-size:9px;font-weight:900;">${count}</span>
        </button>
        `;
    }).join('');

    // Build all cards across all groups (sorted by status)
    let activeFilter = null;

    const renderCards = (filter) => {
        const colsToShow = filter ? MACRO_COLS.filter(c => c.key === filter) : MACRO_COLS;
        return colsToShow.map(col => {
            const cards = grouped[col.key] || [];
            if (cards.length === 0 && filter) return '';
            const cardsHtml = cards.map(c => {
                const depts = Array.isArray(c.departamentos_activos) && c.departamentos_activos.length
                    ? c.departamentos_activos : (c.departamento ? [c.departamento] : []);
                const deptBadges = depts.map(d => {
                    const _nm = d.replace('Renew ', '');
                    const dc = _nm.toLowerCase().includes('water') ? '#0ea5e9' : _nm.toLowerCase().includes('solar') ? '#f59e0b' : '#84cc16';
                    return `<span style="padding:2px 8px;border-radius:99px;font-size:0.6rem;font-weight:900;text-transform:uppercase;background:${dc}18;color:${dc};border:1px solid ${dc}30;">${_nm}</span>`;
                }).join('');
                const repName = getRepNameForKanban(c, db);
                const projectId = projectByClient[c.id] || null;
                return `
                <div class="kanban-app-card" data-project-id="${projectId}" data-client-id="${c.id}" style="
                    background:var(--surface);border-radius:14px;
                    border:1px solid var(--border);padding:12px 14px;
                    cursor:pointer;
                    border-left:3px solid ${col.color};
                    transition:transform 0.15s ease,box-shadow 0.15s ease;
                ">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:7px;gap:8px;">
                        <span style="font-weight:800;font-size:0.88rem;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.nombre || 'Sin nombre'}</span>
                        <span style="background:${col.bg};color:${col.color};padding:2px 8px;border-radius:99px;font-size:0.58rem;font-weight:900;text-transform:uppercase;flex-shrink:0;">${col.label || col.key}</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:7px;margin-bottom:6px;">
                        <i class="fa-solid fa-phone" style="color:var(--text-muted);font-size:0.65rem;flex-shrink:0;"></i>
                        <span style="font-size:0.78rem;color:var(--text-secondary);">${c.telefono || '\u2014'}</span>
                        ${getClientCity(c) ? `<i class="fa-solid fa-location-dot" style="color:var(--text-muted);font-size:0.65rem;flex-shrink:0;margin-left:6px;"></i><span style="font-size:0.78rem;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${getClientCity(c)}</span>` : ''}
                    </div>
                    <div style="display:flex;align-items:center;justify-content:space-between;">
                        <div style="display:flex;align-items:center;gap:5px;min-width:0;">
                            <i class="fa-solid fa-user-tie" style="color:var(--primary);font-size:0.6rem;flex-shrink:0;"></i>
                            <span style="font-size:0.68rem;color:var(--text-muted);font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${repName}</span>
                        </div>
                        <div style="display:flex;gap:3px;flex-shrink:0;margin-left:6px;">${deptBadges}</div>
                    </div>
                </div>
                `;
            }).join('');

            if (cards.length === 0) return `
            <div style="margin-bottom:8px;">
                <div style="display:flex;align-items:center;gap:8px;padding:10px 0 8px;">
                    <i class="fa-solid ${col.icon}" style="color:${col.color};font-size:0.75rem;"></i>
                    <span style="font-size:0.7rem;font-weight:900;color:${col.color};text-transform:uppercase;letter-spacing:1px;">${col.key}</span>
                    <span style="background:${col.color}15;color:${col.color};padding:1px 8px;border-radius:99px;font-size:10px;font-weight:900;">0</span>
                </div>
                <div style="text-align:center;padding:20px;background:rgba(255,255,255,0.02);border-radius:12px;border:1px dashed rgba(255,255,255,0.06);">
                    <span style="font-size:0.75rem;color:#475569;font-style:italic;">Sin clientes en esta etapa</span>
                </div>
            </div>`;

            return `
            <div style="margin-bottom:16px;">
                <div style="display:flex;align-items:center;gap:8px;padding:10px 0 8px;">
                    <i class="fa-solid ${col.icon}" style="color:${col.color};font-size:0.75rem;"></i>
                    <span style="font-size:0.7rem;font-weight:900;color:${col.color};text-transform:uppercase;letter-spacing:1px;">${col.key}</span>
                    <span style="background:${col.color}15;color:${col.color};padding:1px 8px;border-radius:99px;font-size:10px;font-weight:900;">${cards.length}</span>
                </div>
                <div class="kanban-card-row">
                ${cardsHtml}
                </div>
            </div>`;

        }).join('');
    };

    container.innerHTML = `
        <style>
          .kanban-app-wrapper {
            max-width: 860px;
            margin: 0 auto;
            padding: 0 16px 80px;
            box-sizing: border-box;
            width: 100%;
          }
          .kanban-chips-row {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            padding: 4px 0 14px;
          }
          .kanban-card-row {
            display: grid;
            grid-template-columns: 1fr;
            gap: 10px;
          }
          @media (min-width: 900px) {
            .kanban-app-wrapper { padding: 0 24px 40px; }
            .kanban-card-row { grid-template-columns: 1fr 1fr; }
          }
          .kanban-app-card {
            box-sizing: border-box;
            width: 100%;
            overflow: hidden;
          }
          .kanban-app-card:hover {
            transform: translateY(-2px);
            box-shadow: 0 8px 24px rgba(0,0,0,0.2);
          }
        </style>
        <div class="kanban-app-wrapper">
            <!-- Filter chips -->
            <div class="kanban-chips-row">
                <button class="kanban-filter-chip" data-filter="all" style="
                    display:inline-flex;align-items:center;gap:6px;
                    padding:6px 12px;border-radius:50px;
                    background:rgba(0,245,212,0.1);border:1.5px solid rgba(0,245,212,0.3);
                    color:var(--primary);font-size:0.68rem;font-weight:900;text-transform:uppercase;letter-spacing:0.5px;
                    cursor:pointer;white-space:nowrap;flex-shrink:0;
                ">Todos <span style="background:rgba(0,245,212,0.2);color:var(--primary);padding:1px 6px;border-radius:99px;font-size:9px;font-weight:900;">${filteredClients.length}</span></button>
                ${summaryHtml}
            </div>
            <!-- Cards -->
            <div id="kanban-cards-body">
                ${renderCards(null)}
            </div>
        </div>
    `;



    // Wire filter chip clicks
    container.querySelectorAll('.kanban-filter-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            container.querySelectorAll('.kanban-filter-chip').forEach(c => {
                c.style.background = 'rgba(255,255,255,0.04)';
                c.style.borderColor = 'rgba(255,255,255,0.08)';
                c.style.color = '#64748b';
            });
            const filterVal = chip.dataset.filter;
            if (filterVal === 'all') {
                chip.style.background = 'rgba(0,245,212,0.1)';
                chip.style.borderColor = 'rgba(0,245,212,0.3)';
                chip.style.color = 'var(--primary)';
            } else {
                const col = MACRO_COLS.find(c => c.key === filterVal);
                if (col) {
                    chip.style.background = col.bg;
                    chip.style.borderColor = col.color + '50';
                    chip.style.color = col.color;
                }
            }
            const body = container.querySelector('#kanban-cards-body');
            if (body) {
                body.innerHTML = renderCards(filterVal === 'all' ? null : filterVal);
                wireKanbanCards(body);
            }
        });
    });

    // Wire card clicks (use project ID if available, else pipeline selector)
    function wireKanbanCards(root) {
        root.querySelectorAll('.kanban-app-card').forEach(card => {
            card.addEventListener('click', () => {
                const projectId = card.dataset.projectId;
                const clientId = card.dataset.clientId;
                const cliente = filteredClients.find(c => String(c.id) === String(clientId));
                if (_esDeclinada(cliente, (db.Proyectos_Dinamicos || []).find(p => String(p.id) === String(projectId)))) {
                    _showProspectoModal(cliente, user, db);
                } else if (projectId && projectId !== 'null') {
                    if (window.appNavigate) window.appNavigate('detail', projectId);
                    else window.location.hash = '#detail/' + projectId;
                } else {
                    // No project yet — check status
                    const client = filteredClients.find(c => c.id === clientId);
                    if (client && typeof _showPipelineSelector === 'function') _showPipelineSelector(client, user);
                }
            });
        });
    }
    wireKanbanCards(container);
}

// ── Global Helper for Modals ──
window.openClientOrProspectModal = async (clientId, projectId) => {
    const { getDB, getCurrentUser } = await import('../api.js');
    const db = getDB();
    const user = getCurrentUser();
    const declinado = (db.Clientes_Maestro || []).find(c => String(c.id) === String(clientId));
    if (_esDeclinada(declinado, (db.Proyectos_Dinamicos || []).find(p => String(p.id) === String(projectId)))) {
        _showProspectoModal(declinado, user, db);
        return;
    }
    if (projectId && projectId !== 'null' && !projectId.startsWith('VIRTUAL_')) {
        if (window.appNavigate) window.appNavigate('detail', projectId);
        else window.location.hash = '#detail/' + projectId;
        return;
    }
    const client = (db.Clientes_Maestro || []).find(c => String(c.id) === String(clientId));
    if (client) {
        _showProspectoModal(client, user, db);
    }
};
window._showProspectoModal = _showProspectoModal;




// ── Selector para asignar un vendedor (Admin/CEO) ─────────────────
const _escRep = (v) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function _estilosAsignarRep() {
  estilosRespuesta();
  if (document.getElementById('asig-rep-estilos')) return;
  const st = document.createElement('style');
  st.id = 'asig-rep-estilos';
  st.textContent = `
  .btn-asignar-rep{margin-left:6px;border:1px dashed var(--primary);background:transparent;color:var(--primary-dark);font-size:11px;font-weight:800;padding:2px 9px;border-radius:999px;cursor:pointer;transition:var(--transition);vertical-align:middle}
  .btn-asignar-rep:hover{background:var(--primary-glow);border-style:solid}
  body.dark-theme .btn-asignar-rep{color:var(--primary)}
  .rep-asignado{margin-top:4px;font-size:12px;color:var(--text-muted)}
  .rep-hist{list-style:none;margin:12px 0 0;padding:12px 0 0;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:10px;max-height:220px;overflow:auto}
  .rep-hist li{position:relative;padding-left:18px;font-size:13px;line-height:1.4;color:var(--text-primary)}
  .rep-hist li::before{content:'';position:absolute;left:2px;top:6px;width:8px;height:8px;border-radius:50%;background:var(--border)}
  .rep-hist li:first-child::before{background:var(--primary)}
  .rep-hist small{display:block;font-size:12px;color:var(--text-muted)}
  #asig-rep-fondo{position:fixed;inset:0;z-index:10050;background:rgba(2,6,23,.5);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:16px}
  #asig-rep-caja{width:100%;max-width:420px;max-height:80vh;display:flex;flex-direction:column;background:var(--surface);color:var(--text-primary);border:1px solid var(--border);border-radius:var(--radius-lg);box-shadow:var(--shadow-lg);overflow:hidden}
  #asig-rep-caja .ar-cab{padding:18px 20px 12px}
  #asig-rep-caja h3{margin:0;font-size:16px;font-weight:800}
  #asig-rep-caja p{margin:3px 0 0;font-size:12.5px;color:var(--text-secondary)}
  #asig-rep-caja input{margin-top:12px;width:100%;box-sizing:border-box;background:var(--surface-alt);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px 12px;font-size:14px;color:var(--text-primary);outline:none}
  #asig-rep-caja input:focus{border-color:var(--primary);box-shadow:0 0 0 3px var(--primary-glow)}
  #asig-rep-caja .ar-lista{overflow:auto;padding:4px 10px 12px;border-top:1px solid var(--border)}
  #asig-rep-caja .ar-item{width:100%;display:flex;align-items:center;gap:10px;padding:9px 10px;border:0;background:transparent;border-radius:12px;cursor:pointer;text-align:left;color:var(--text-primary);font:inherit}
  #asig-rep-caja .ar-item:hover{background:var(--surface-alt)}
  #asig-rep-caja .ar-av{width:34px;height:34px;flex:none;border-radius:10px;background:var(--primary-glow);color:var(--primary-dark);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;background-size:cover;background-position:center}
  #asig-rep-caja .ar-n{font-size:14px;font-weight:700}
  #asig-rep-caja .ar-r{font-size:11.5px;color:var(--text-muted)}
  #asig-rep-caja .ar-vacio{padding:16px;text-align:center;font-size:13px;color:var(--text-muted)}
  `;
  document.head.appendChild(st);
}

const _btnAsignarRep = (clientId, tieneRep) => ` <button type="button" class="btn-asignar-rep" data-client-id="${clientId}" title="${tieneRep ? 'Cambiar el representante' : 'Asignar un representante'}"><i class="fa-solid ${tieneRep ? 'fa-people-arrows' : 'fa-user-plus'}"></i> ${tieneRep ? 'Reasignar' : 'Asignar'}</button>`;

// Historial de representantes, del más reciente al más viejo (lo escribe el servidor)
const _asignaciones = (c) => (Array.isArray(c?.adjuntos_oficina?.historial_asignaciones) ? [...c.adjuntos_oficina.historial_asignaciones].reverse() : []);
const _fechaAsignacion = (f) => new Date(f).toLocaleString('es-US', { timeZone: 'America/New_York', day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit' });
// ¿Aceptó el cliente? Solo las asignaciones que preguntaron (h.pide) muestran respuesta
const _respuestaHtml = (h) => (h.pide ? ' ' + estadoRespuesta(h.respuesta || { acepta: null }) : '');
const _porResponder = (c, user) => { const [u] = _asignaciones(c); return !!(u?.pide && !u.respuesta && String(u.a_id) === String(user?.id)); };
function _preguntaHtml(client, user) {
  if (!_porResponder(client, user)) return '';
  const [u] = _asignaciones(client);
  return `<div style="margin:16px 24px 0;flex-shrink:0;">${preguntaRespuesta('¿Aceptas este cliente?', `${u.por} te lo asignó el ${_fechaAsignacion(u.fecha)}`)}</div>`;
}
function _activarPregunta(modal, client, alTerminar) {
  activarRespuesta(modal, `/api/clientes/${encodeURIComponent(client.id)}/responder-asignacion`, (out) => {
    window.__rsLastLocalWrite = Date.now();
    const enDb = (getDB().Clientes_Maestro || []).find(c => String(c.id) === String(client.id));
    [client, enDb].forEach(c => { if (c) c.adjuntos_oficina = { ...(c.adjuntos_oficina || {}), historial_asignaciones: out.historial }; });
    const lista = document.getElementById('lista-clientes-movil');
    if (lista) _renderList(getCurrentUser(), lista);
    alTerminar();
  });
}
function _ultimaAsignacionHtml(c) {
  const [u] = _asignaciones(c);
  return u ? `<div class="rep-asignado"><i class="fa-solid fa-clock-rotate-left"></i> Asignado por ${_escRep(u.por)} · ${_fechaAsignacion(u.fecha)}${_respuestaHtml(u)}${_porResponder(c, getCurrentUser()) ? ` <button type="button" class="rep-responder" data-client-id="${_escRep(c.id)}">¿Lo aceptas? Responder</button>` : ''}</div>` : '';
}
function _representanteHtml(client, user, db) {
  const id = String(client.vendedor_asignado_id || client.responsable_id || client.creador_id || client.origen_id || '').split(',')[0].trim();
  const u = (db.Usuarios || []).find(x => String(x.id) === id);
  const nombre = u ? `${u.nombre || ''} ${u.apellido || ''}`.trim() : (client.vendedor_asignado_nombre || client.origen_nombre || '');
  const puede = window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo'].includes(r));
  const hist = _asignaciones(client);
  return `
      <div style="margin:16px 24px 0;flex-shrink:0;">
        <p style="font-size:0.75rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;margin:0 0 8px;">Representante</p>
        <div style="background:var(--surface-alt);border-radius:16px;padding:14px 16px;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;color:var(--text-primary);font-size:0.95rem;font-weight:700;">
            <i class="fa-solid fa-user-tie" style="color:var(--primary);"></i> ${_escRep(nombre || 'Sin asignar')}${puede ? _btnAsignarRep(client.id, !!nombre) : ''}
          </div>
          ${hist.length ? `<ul class="rep-hist">${hist.map(h => `
            <li><b>${_escRep(h.a || 'Representante')}</b>${h.antes ? ` <span style="color:var(--text-muted)">(antes: ${_escRep(h.antes)})</span>` : ''}
              <small>Asignado por ${_escRep(h.por)} · ${_fechaAsignacion(h.fecha)}</small>${_respuestaHtml(h)}</li>`).join('')}</ul>`
    : '<p style="margin:8px 0 0;font-size:12px;color:var(--text-muted);">Todavía no hay cambios de representante registrados.</p>'}
        </div>
      </div>`;
}

// alTerminar: qué volver a pintar además de la lista (la ficha, si se abrió desde ahí)
export function _abrirAsignarVendedor(client, alTerminar) {
  _estilosAsignarRep();
  const db = getDB();
  const roles = (u) => (window.getUserRoles ? window.getUserRoles(u) : [].concat(u.rol || [])).join(' ').toLowerCase();
  const esVentas = (u) => /vendedor|representante|supervisor|manager/.test(roles(u)) || /ventas/i.test(u.department || '');
  const actual = String(client.vendedor_asignado_id || '');
  const activos = (db.Usuarios || []).filter(u => !u.is_suspended && String(u.id) !== actual && (u.nombre || u.apellido));
  const lista = (activos.some(esVentas) ? activos.filter(esVentas) : activos)
    .map(u => ({ u, nombre: `${u.nombre || ''} ${u.apellido || ''}`.trim() }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));

  const fondo = document.createElement('div');
  fondo.id = 'asig-rep-fondo';
  fondo.innerHTML = `
    <div id="asig-rep-caja" role="dialog" aria-modal="true">
      <div class="ar-cab">
        <h3>${actual ? 'Reasignar representante' : 'Asignar representante'}</h3>
        <p>Cliente: <b>${_escRep(client.nombre)}</b>${actual && client.vendedor_asignado_nombre ? ` · Ahora: ${_escRep(client.vendedor_asignado_nombre)}` : ''}</p>
        <input type="text" placeholder="Buscar representante..." autocomplete="off">
      </div>
      <div class="ar-lista"></div>
    </div>`;
  document.body.appendChild(fondo);
  const cerrar = () => fondo.remove();
  fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(); });
  document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { cerrar(); document.removeEventListener('keydown', esc); } });

  const cont = fondo.querySelector('.ar-lista');
  const buscar = fondo.querySelector('input');
  const pintar = () => {
    const q = buscar.value.trim().toLowerCase();
    const vis = lista.filter(x => !q || x.nombre.toLowerCase().includes(q));
    cont.innerHTML = vis.length ? vis.map(({ u, nombre }) => {
      const ini = ((u.nombre || '')[0] || '') + ((u.apellido || '')[0] || '');
      const rol = (window.getUserRoles ? window.getUserRoles(u) : [].concat(u.rol || [])).join(', ');
      return `<button type="button" class="ar-item" data-id="${_escRep(u.id)}">
        <span class="ar-av" ${u.foto ? `style="background-image:url('${_escRep(u.foto)}')"` : ''}>${u.foto ? '' : _escRep(ini.toUpperCase())}</span>
        <span><span class="ar-n">${_escRep(nombre)}</span><br><span class="ar-r">${_escRep(rol || 'Vendedor')}${u.sede ? ' · ' + _escRep(u.sede) : ''}</span></span>
      </button>`;
    }).join('') : '<div class="ar-vacio">Sin resultados</div>';
  };
  buscar.addEventListener('input', pintar);
  pintar();
  setTimeout(() => buscar.focus(), 50);

  cont.addEventListener('click', async (e) => {
    const item = e.target.closest('.ar-item');
    if (!item) return;
    const elegido = lista.find(x => String(x.u.id) === String(item.dataset.id));
    if (!elegido) return;
    const cerrada = client.macro_estado !== 'Declinado' && _proyectosDe(client.id, db).some(p => p.estado !== 'Declinado' && isProjectFinished(p, db));
    if (!confirm(`¿Asignar a ${elegido.nombre} como representante de ${client.nombre}?${cerrada ? '\n\nEste cliente ya tiene una venta cerrada: en las estadísticas contará para el nuevo representante.' : ''}`)) return;
    cont.style.pointerEvents = 'none';
    cont.style.opacity = '.6';
    try {
      const r = await fetch(`/api/clientes/${encodeURIComponent(client.id)}/asignar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuarioId: elegido.u.id }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || `Error ${r.status}`);
      window.__rsLastLocalWrite = Date.now(); // que la sincronización de fondo no traiga la versión anterior
      const base = getDB();
      const enDb = (base.Clientes_Maestro || []).find(c => String(c.id) === String(client.id));
      [client, enDb].forEach(c => c && Object.assign(c, out.cliente, { responsable_id: out.cliente.vendedor_asignado_id }));
      (base.Proyectos_Dinamicos || []).forEach(p => { const nuevo = out.proyectos.find(x => x.id === p.id); if (nuevo) p.responsable_id = nuevo.responsable_id; });
      cerrar();
      const cont2 = document.getElementById('lista-clientes-movil');
      if (cont2) _renderList(getCurrentUser(), cont2);
      if (alTerminar) alTerminar();
      showToast(`${elegido.nombre} ahora es el representante de ${client.nombre}`, 'success');
      if (out.aviso.enviado) showToast(`Se le avisó por WhatsApp a ${elegido.nombre}`, 'success');
      else showToast(`Quedó asignado, pero no se pudo avisar por WhatsApp a ${elegido.nombre}: ${out.aviso.motivo}`, 'error');
    } catch (err) {
      console.error('[Asignar vendedor]', err);
      cont.style.pointerEvents = '';
      cont.style.opacity = '';
      showToast('No se pudo asignar: ' + (err.message || 'intenta de nuevo'), 'error');
    }
  });
}
