/* ============================================================
   RENEW OS – screens/equipo.js
   Directorio "Mi Equipo" con filtrado por Ecosistema
   ============================================================ */
import { getAdminWorkers, getDB } from '../api.js';
import { computeUserRank } from './dashboard.js?v=24';
import { getCurrentUser, navigate } from '../app.js';
import { t } from '../i18n.js';
import { encabezado } from '../components/encabezado.js';
import { clientesPorRepresentante, abrirClientesDe } from '../components/clientes-vendedor.js?v=10';

let activeTeamDept = 'Todos';
let activeTeamSede = null; // clave de sede, 'todas' (admin/CEO) o 'general'

const SEDES_EQUIPO = [
  ['miami', 'Miami'], ['orlando', 'Orlando'], ['dallas', 'Dallas'], ['houston', 'Houston'], ['austin', 'Austin'],
  ['north_carolina', 'North Carolina'], ['new_york', 'Nueva York'], ['pensilvania', 'Pensilvania'], ['tampa', 'Tampa'], ['venezuela', 'Venezuela'],
  ['brasil', 'Brasil'], ['colombia', 'Colombia'], ['remoto', 'Remoto']
];

// "Nueva York", "new york", "New_York" → new_york
function normSede(v) {
  const k = String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/[\s-]+/g, '_');
  return k === 'nueva_york' ? 'new_york' : k;
}
let teamSearchQuery = '';
let allTeamWorkers = [];
let teamScope = null; // 'equipo' | 'todos' (solo Manager de Venta)

function _isAdminOrCeo(user) {
  return window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo', 'ceo-renew', 'desarrollador', 'desenvolvedor'].includes(r));
}

function _sedeOptionsHtml() {
  const user = getCurrentUser();
  const sel = k => (activeTeamSede === k ? 'selected' : '');
  if (_isAdminOrCeo(user)) {
    return `<option value="todas" ${sel('todas')}>Todas las sedes</option>` +
      SEDES_EQUIPO.map(([k, n]) => `<option value="${k}" ${sel(k)}>${n}</option>`).join('');
  }
  // Resto de roles: su propia sede y General (todos)
  const mine = normSede(user && user.sede);
  const own = SEDES_EQUIPO.find(([k]) => k === mine);
  return (own ? `<option value="${own[0]}" ${sel(own[0])}>${own[1]} (mi sede)</option>` : '') +
    `<option value="general" ${sel('general')}>General</option>`;
}

export async function renderMiEquipo() {
  const screen = document.getElementById('screen-mi-equipo');
  if (!screen) return;

  const user = getCurrentUser();
  const activeUnit = localStorage.getItem('active_unit') || 'Renew Solar';
  if (activeTeamDept === 'Todos') {
     activeTeamDept = 'Todos'; // We start showing everyone
  }

  // Sede predeterminada: admin/CEO ven todas; el resto, la suya (con opción General)
  if (activeTeamSede === null) {
    const isTop = _isAdminOrCeo(user);
    const mine = normSede(user && user.sede);
    const isSupUser = window.isSupervisorUser && window.isSupervisorUser(user);
    activeTeamSede = isTop ? 'todas' : (isSupUser ? 'general' : (SEDES_EQUIPO.some(([k]) => k === mine) ? mine : 'general'));
  }

  // UI Initial Skeleton
  screen.innerHTML = `
    ${encabezado({
      titulo: 'Mi Equipo', subtitulo: 'Compañeros de Renew Group',
      icono: 'fa-users', color: '#f59e0b',
      debajo: `<div class="rs-barra">
        <div class="rs-barra-izq">
          <div id="team-scope-filter" style="display:none; justify-content:flex-start;"></div>
          <div id="team-dept-filter" style="display:flex; justify-content:flex-start; overflow-x:auto; gap:8px; scrollbar-width:none;"></div>
        </div>
        <div class="rs-barra-der">
            <div class="relative group">
              <div class="relative bg-white dark:bg-[#0B0F1A] border border-gray-200 dark:border-white/10 rounded-2xl shadow-sm focus-within:border-tealAccent focus-within:ring-1 focus-within:ring-tealAccent transition-all overflow-hidden" style="height: 100%;">
                  <i class="fa-solid fa-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500 text-sm pointer-events-none"></i>
                  <input id="team-search" type="text" placeholder="Buscar compañero..." autocomplete="off" value="${teamSearchQuery}"
                    class="w-full bg-transparent border-none focus:ring-0 py-2.5 pl-11 pr-4 text-sm placeholder:text-gray-400 dark:placeholder:text-gray-600 text-gray-900 dark:text-white outline-none">
              </div>
            </div>
            <select id="team-sede-filter" style="border-radius:14px;border:1.5px solid var(--border);background:var(--surface);color:var(--text-primary);font-size:0.82rem;font-weight:600;padding:0 12px;outline:none; cursor:pointer;">
               ${_sedeOptionsHtml()}
            </select>
        </div>
      </div>`,
    })}

    <div class="team-container rs-body" style="padding: 24px 16px 100px;">
      <div id="team-grid" class="team-grid">
        <!-- Skeleton Loaders -->
        ${[1, 2, 3, 4, 5, 6, 7, 8].map(() => `
          <div class="team-card skeleton" style="height: 220px; border-radius: 24px; background: var(--surface-alt); opacity: 0.5;"></div>
        `).join('')}
      </div>
    </div>

    <style>
      .team-grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr); /* Mobile: 2 columns */
        gap: 12px;
        width: 100%;
      }
      
      @media (min-width: 768px) {
        .team-grid {
          grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); /* Desktop: as many as fit */
          gap: 32px;
          padding: 20px 40px;
        }
      }

      .team-card {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 24px;
        padding: 20px 12px;
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        transition: all 0.2s ease;
        position: relative;
        overflow: hidden;
        box-shadow: var(--shadow-sm);
      }
      .team-card:active {
        transform: scale(0.97);
      }
      .team-photo-wrapper {
        width: 70px;
        height: 70px;
        border-radius: 50%;
        margin-bottom: 12px;
        padding: 3px;
        background: linear-gradient(135deg, var(--primary), #3b82f6);
        position: relative;
      }
      .team-photo {
        width: 100%;
        height: 100%;
        border-radius: 50%;
        object-fit: cover;
        background: var(--surface-alt);
        border: 2px solid var(--surface);
      }
      .team-name {
        font-size: 0.9rem;
        font-weight: 800;
        color: var(--text-primary);
        margin-bottom: 4px;
        line-height: 1.2;
      }
      .team-role {
        font-size: 0.65rem;
        font-weight: 900;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        padding: 4px 10px;
        border-radius: 99px;
        background: rgba(0, 245, 212, 0.1);
        color: var(--primary);
        margin-bottom: 12px;
      }
      .team-contact {
        display: flex;
        gap: 8px;
        margin-top: auto;
      }
      .team-ventas {
        display: inline-flex; align-items: center; gap: 6px; min-height: 36px; margin-bottom: 12px; padding: 0 16px;
        border: 0; border-radius: 10px; background: var(--primary); color: #0f172a; font: inherit; font-size: 0.8rem; font-weight: 800; cursor: pointer;
      }
      .team-ventas:hover { filter: brightness(.94); }
      .contact-icon {
        width: 32px;
        height: 32px;
        border-radius: 10px;
        background: var(--surface-alt);
        color: var(--text-secondary);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 0.85rem;
        transition: all 0.2s;
        text-decoration: none;
      }
      .contact-icon:hover {
        background: var(--primary);
        color: white;
      }
      
      @keyframes fadeIn {
        from { opacity: 0; transform: translateY(10px); }
        to { opacity: 1; transform: translateY(0); }
      }
      .animate-fade-in {
        animation: fadeIn 0.4s ease forwards;
      }
    </style>
  `;

  // Mi equipo / Todos (solo Manager de Venta)
  const isSup = window.isSupervisorUser && window.isSupervisorUser(user);
  if (isSup && !teamScope) teamScope = 'equipo';
  const scopeContainer = document.getElementById('team-scope-filter');
  if (scopeContainer && isSup) {
    const nTeam = window.getTeamIds(user).length;
    scopeContainer.style.display = 'flex';
    scopeContainer.innerHTML = `
      <div style="display:inline-flex; padding:4px; gap:4px; background:var(--surface-alt); border:1px solid var(--border); border-radius:14px;">
        ${[['equipo', `Mi equipo (${nTeam})`, 'fa-user-group'], ['todos', 'Todos', 'fa-users']].map(([k, label, icon]) => `
          <button class="team-scope-btn" data-scope="${k}" style="padding:7px 16px; border:none; border-radius:10px; font-size:0.78rem; font-weight:800; cursor:pointer; display:flex; align-items:center; gap:6px; transition:all .2s; ${teamScope === k ? 'background:var(--surface); color:var(--primary-dark,#00bfa3); box-shadow:var(--shadow-sm);' : 'background:transparent; color:var(--text-muted);'}">
            <i class="fa-solid ${icon}"></i>${label}
          </button>`).join('')}
      </div>`;
    scopeContainer.querySelectorAll('.team-scope-btn').forEach(b => b.addEventListener('click', () => {
      teamScope = b.dataset.scope;
      renderMiEquipo();
    }));
  }

  // Render Department Pills
  const deptContainer = document.getElementById('team-dept-filter');
  if (deptContainer) {
    const depts = ['Todos', 'Solar', 'Water', 'Home'];
    deptContainer.innerHTML = depts.map(dept => {
      const isActive = activeTeamDept === dept;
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
        activeTeamDept = pill.dataset.dept;
        renderMiEquipo(); 
      });
    });
  }

  // Add event listener for back button
  setTimeout(() => {
    const btnBack = document.getElementById('btn-team-back');
    if (btnBack) {
      btnBack.addEventListener('click', () => navigate('dashboard'));
    }
    const searchInput = document.getElementById('team-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        teamSearchQuery = e.target.value;
        _renderTeamGrid();
      });
    }
    const sedeSelect = document.getElementById('team-sede-filter');
    if (sedeSelect) {
      sedeSelect.addEventListener('change', (e) => {
        activeTeamSede = e.target.value;
        _renderTeamGrid();
      });
    }
  }, 100);

  try {
    if (allTeamWorkers.length === 0) {
        allTeamWorkers = await getAdminWorkers();
    }
    _renderTeamGrid();

  } catch (err) {
    console.error('Error rendering team:', err);
    const grid = document.getElementById('team-grid');
    if (grid) grid.innerHTML = `<p style="color:red; text-align:center;">Error al cargar el equipo.</p>`;
  }
}

function _renderTeamGrid() {
    const grid = document.getElementById('team-grid');
    if (!grid) return;

    let filtered = allTeamWorkers.filter(w => !w.is_suspended);

    // Manager de Venta: por defecto solo las personas a su cargo
    const me = getCurrentUser();
    if (teamScope === 'equipo' && window.isSupervisorUser && window.isSupervisorUser(me)) {
      const teamIds = new Set(window.getTeamIds(me));
      filtered = filtered.filter(w => teamIds.has(String(w.id)));
    }

    // Filter by Dept
    if (activeTeamDept !== 'Todos') {
      filtered = filtered.filter(w => {
         const units = w.unidades || w.ecosistemas_autorizados || [];
         const unitsStr = units.join(' ').toLowerCase();
         return unitsStr.includes(activeTeamDept.toLowerCase());
      });
    }

    // Filter by Sede ('todas' y 'general' no filtran)
    if (activeTeamSede && activeTeamSede !== 'todas' && activeTeamSede !== 'general') {
       filtered = filtered.filter(w => normSede(w.sede) === activeTeamSede);
    }

    // Filter by Search
    if (teamSearchQuery.trim() !== '') {
       const q = teamSearchQuery.toLowerCase().trim();
       filtered = filtered.filter(w => {
           const fullName = `${w.nombre || ''} ${w.apellido || ''}`.toLowerCase();
           return fullName.includes(q);
       });
    }
    
    // Sort Alphabetically A-Z
    filtered.sort((a, b) => {
       const nameA = `${a.nombre || ''} ${a.apellido || ''}`.trim().toLowerCase();
       const nameB = `${b.nombre || ''} ${b.apellido || ''}`.trim().toLowerCase();
       return nameA.localeCompare(nameB);
    });

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: var(--text-muted);">
          <i class="fas fa-users-slash" style="font-size: 3rem; opacity: 0.2; margin-bottom: 16px;"></i>
          <p style="font-weight: 600;">${teamScope === 'equipo' && window.getTeamIds(getCurrentUser()).length === 0 ? 'Aún no tienes personas asignadas a tu equipo. Pide a un administrador que las asigne desde el panel de usuarios.' : 'No se encontraron compañeros con estos filtros.'}</p>
        </div>
      `;
      return;
    }

    // Rangos de Water y Solar: solo los ve administración / CEO
    const verRangos = _isAdminOrCeo(getCurrentUser());
    const dbR = verRangos ? getDB() : null;
    const RANGO_SOLAR = { novato: 'Novato', iniciante: 'Iniciante', junior: 'Junior', vendedor: 'Vendedor', asesor: 'Asesor' };
    const tieneRango = (w) => /vendedor|representante|supervis|manager|call center/.test(window.getUserRoles(w).join(' ').toLowerCase());
    const chipRango = (icono, color, unidad, nombre) => `<span title="Rango ${unidad}" style="display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:99px;background:${color}14;border:1px solid ${color}40;color:${color};font-size:0.62rem;font-weight:900;text-transform:uppercase;letter-spacing:.4px;white-space:nowrap;"><i class="fa-solid ${icono}"></i>${unidad}: ${nombre}</span>`;
    const rangosHtml = (w) => {
      if (!verRangos || !tieneRango(w)) return '';
      const chips = [];
      try {
        const rw = computeUserRank(w.id, 'Renew Water', dbR);
        if (rw && rw.cur && !rw.isNoAplica) chips.push(chipRango('fa-droplet', '#0ea5e9', 'Water', rw.cur.name));
      } catch (e) { /* sin rango Water */ }
      const rs = String(w.rango_solar || '').toLowerCase();
      if (rs && rs !== 'no_aplica') chips.push(chipRango('fa-sun', '#f59e0b', 'Solar', RANGO_SOLAR[rs] || rs));
      return chips.length ? `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:-6px 0 14px;">${chips.join('')}</div>` : '';
    };

    // Ventas (clientes de cada persona): Admin/CEO de todos; Manager de Venta solo de su equipo
    const deMiEquipo = new Set(window.isSupervisorUser && window.isSupervisorUser(me) ? window.getTeamIds(me) : []);
    const cartera = verRangos || deMiEquipo.size ? clientesPorRepresentante() : new Map();
    const ventasHtml = (w) => {
      const n = (cartera.get(String(w.id)) || []).length;
      if (!(verRangos || deMiEquipo.has(String(w.id))) || !(n || tieneRango(w))) return '';
      return `<button type="button" class="team-ventas" data-ventas="${w.id}" title="Ver sus clientes"><i class="fa-solid fa-chart-line"></i> Ventas</button>`;
    };

    grid.innerHTML = filtered.map((w, idx) => {
      const initials = (w.nombre?.[0] || '') + (w.apellido?.[0] || '');
      const photoUrl = w.foto || w.photo || null;
      
      return `
        <div class="team-card animate-fade-in" style="animation-delay: ${Math.min(idx * 0.05, 0.5)}s">
          <div class="team-photo-wrapper">
            ${photoUrl 
              ? `<img src="${photoUrl}" class="team-photo" alt="${w.nombre}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
                 <div class="team-photo" style="display:none; align-items:center; justify-content:center; font-weight:900; color:var(--text-muted); font-size:1.2rem; background:var(--bg-secondary);">${initials}</div>`
              : `<div class="team-photo" style="display:flex; align-items:center; justify-content:center; font-weight:900; color:var(--text-muted); font-size:1.2rem; background:var(--bg-secondary);">${initials}</div>`
            }
          </div>
          <div class="team-name">${w.nombre} ${w.apellido || ''}</div>
          <div class="team-role">${window.getUserRoles(w).some(r => r.includes('vendedor')) ? 'Representante de Ventas' : window.rolLabel(window.getUserRoles(w)[0] || 'Colaborador')}</div>
          <div class="team-sede" style="font-size: 0.6rem; font-weight: 800; text-transform: uppercase; color: var(--text-muted); margin-bottom: 8px;">
             <i class="fa-solid fa-location-dot" style="margin-right: 4px;"></i> Sede ${(w.sede || 'No asignada').replace(/_/g, ' ')}
          </div>
          
          <div class="team-units" style="display:flex; align-items:center; justify-content:center; gap:8px; margin-top:-8px; margin-bottom:15px; opacity: 0.8;">
            ${(() => {
              const units = w.unidades || w.ecosistemas_autorizados || [];
              return units.map(u => {
                const name = u.replace('Renew ', '').toLowerCase();
                let icon = 'fa-circle';
                let color = '#94a3b8';
                if (name.includes('solar')) { icon = 'fa-sun'; color = '#f59e0b'; }
                else if (name.includes('water')) { icon = 'fa-droplet'; color = '#0ea5e9'; }
                else if (name.includes('home')) { icon = 'fa-house'; color = '#84cc16'; }
                return `<i class="fa-solid ${icon}" style="font-size: 0.65rem; color: ${color};" title="${u}"></i>`;
              }).join('');
            })()}
          </div>
          
          ${rangosHtml(w)}
          ${ventasHtml(w)}
          <div class="team-contact">
            ${w.email ? `
              <a href="https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(w.email)}" target="_blank" rel="noopener noreferrer" class="contact-icon" title="Enviar correo a ${w.email}">
                <i class="fas fa-envelope"></i>
              </a>
            ` : ''}
            ${w.telefono ? `
              <a href="tel:${w.telefono}" class="contact-icon" title="${w.telefono}">
                <i class="fas fa-phone"></i>
              </a>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');
    grid.querySelectorAll('[data-ventas]').forEach(b => b.addEventListener('click', () => {
      const w = filtered.find(x => String(x.id) === b.dataset.ventas);
      if (w) abrirClientesDe(w);
    }));
}
