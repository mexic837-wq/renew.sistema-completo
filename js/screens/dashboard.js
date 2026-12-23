/* ============================================================
   RENEW SOLAR \u2013 screens/dashboard.js
   ============================================================ */
import { getDealsByUser, STAGE_CONFIG, formatDate, getAdminWorkers, getDB, getDeptArray, getCurrentUser, logout, isProjectFinished, getProjectDate } from '../api.js';
import { showToast } from '../components/toast.js';
// Removed import from ../app.js to break circular dependency

import { t } from '../i18n.js';
import { initAdminBell, updateAdminBellBadge } from '../components/admin-notif-bell.js';


// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// ════════════════════════════════════════════════════════════
//  RANK SYSTEM — Renew Water (add more pipelines later)
//  type: 'total' = all-time accumulated sales
//        'monthly' = current month only (resets 1st of each month)
//
//  <i class="fa-solid fa-triangle-exclamation text-orange-500"></i>   UPDATE: Change 'minSales' for Iniciante and Junior once
//               the user provides those numbers.
// ════════════════════════════════════════════════════════════
// ========================================================================================================================
export const RANK_CONFIG = {
  'Renew Water': [
    { name: 'Nuevo', emoji: '<i class="fa-solid fa-seedling"></i>', color: '#5eead4', bg: 'rgba(94,234,212,0.1)',  border: 'rgba(94,234,212,0.25)', minSales: 0,  type: 'total', priceKey: 'precio_subvende' },
    { name: 'Novato',         emoji: '<i class="fa-solid fa-medal" style="color:#b08d57"></i>', color: '#2dd4bf', bg: 'rgba(45,212,191,0.1)',  border: 'rgba(45,212,191,0.25)', minSales: 3,  type: 'total', priceKey: 'precio_subvende' },
    { name: 'Iniciante',           emoji: '<i class="fa-solid fa-medal" style="color:#c0c0c0"></i>', color: '#0d9488', bg: 'rgba(13,148,136,0.1)', border: 'rgba(13,148,136,0.25)', minSales: 25, type: 'total', priceKey: 'precio_iniciante' },
    { name: 'Junior',              emoji: '<i class="fa-solid fa-medal" style="color:#ffd700"></i>', color: '#0284c7', bg: 'rgba(2,132,199,0.1)',  border: 'rgba(2,132,199,0.25)', minSales: 33, type: 'total', priceKey: 'precio_junior' },
    { name: 'Vendedor',            emoji: '<i class="fa-solid fa-bolt"></i>',      color: '#1e40af', bg: 'rgba(30,64,175,0.1)',  border: 'rgba(30,64,175,0.25)', minSales: 53, type: 'total', priceKey: 'precio_vendedor' },
    { name: 'Analista', emoji: '<i class="fa-solid fa-crown"></i>', color: '#fbbf24', bg: 'rgba(251,191,36,0.1)', border: 'rgba(251,191,36,0.25)', minSales: 73, type: 'total', priceKey: 'precio_analista' },
    { name: 'Oficina', emoji: '<i class="fa-solid fa-star"></i>',      color: '#f59e0b', bg: 'rgba(245,158,11,0.1)', border: 'rgba(245,158,11,0.25)', minSales: 15, type: 'monthly', priceKey: 'precio_oficina' },
  ]
};

export function computeUserRank(userId, activeUnit, db) {
  const ranks = RANK_CONFIG[activeUnit];
  if (!ranks) return null;

  const user = getCurrentUser();
  const dbUser = (db.Usuarios || []).find(u => String(u.id) === String(userId)) || user;
  
  let targetRankVal = activeUnit === 'Renew Solar' && dbUser.rango_solar ? dbUser.rango_solar : dbUser.rango;

  if (targetRankVal && targetRankVal !== 'auto') {
    let targetRankName = '';
    if (targetRankVal === 'referidos') targetRankName = 'Nuevo';
    else if (targetRankVal === 'subvendedor' || targetRankVal === 'novato') targetRankName = 'Novato';
    else if (targetRankVal === 'iniciante') targetRankName = 'Iniciante';
    else if (targetRankVal === 'junior') targetRankName = 'Junior';
    else if (targetRankVal === 'vendedor' || targetRankVal === 'representante') targetRankName = 'Vendedor';
    else if (targetRankVal === 'asesor') targetRankName = 'Asesor';
    else if (targetRankVal === 'analista') targetRankName = 'Analista';
    else if (targetRankVal === 'oficina') targetRankName = 'Oficina';
    else if (targetRankVal === 'dealer') targetRankName = 'Dealer';
    else if (targetRankVal === 'no_aplica') targetRankName = 'No Aplica';

    if (targetRankName === 'Dealer') {
      return {
        cur: { name: 'Dealer', emoji: '<i class="fa-solid fa-handshake"></i>', color: '#a855f7', bg: 'rgba(168,85,247,0.1)', border: 'rgba(168,85,247,0.25)', minSales: 0, type: 'total', priceKey: 'precio_dealer' },
        next: null,
        progress: { count: 'N/A', total: 0, pct: 100 },
        isManual: true,
        totalAT: 0,
        totalMonth: 0
      };
    }

    if (targetRankName === 'No Aplica') {
      return {
        cur: { name: 'No Aplica', emoji: '🚫', color: '#9ca3af', bg: 'rgba(156,163,175,0.1)', border: 'rgba(156,163,175,0.25)', minSales: 0, type: 'total', priceKey: null },
        next: null,
        progress: { count: 'N/A', total: 0, pct: 100 },
        isManual: true,
        isNoAplica: true,
        totalAT: 0,
        totalMonth: 0
      };
    }

    const manualRank = ranks.find(r => r.name === targetRankName);
    if (manualRank) {
      const idx = ranks.indexOf(manualRank);
      return {
        cur: manualRank,
        next: ranks[idx + 1] || null,
        progress: { count: 'N/A', total: manualRank.minSales, pct: 100 },
        isManual: true,
        totalAT: 0,
        totalMonth: 0
      };
    }
  }

  const pipeline   = (db.Admin_Pipelines || []).find(p => p.nombre === activeUnit);
  const myProjects = (db.Proyectos_Dinamicos || []).filter(p => {
    if (pipeline && p.pipeline_id !== pipeline.id) return false;
    if (!isProjectFinished(p, db)) return false;
    
    // A project belongs to the user if they are the responsable OR the assigned vendor in the client record
    const isResponsable = (p.responsable_id || '').split(',').map(id=>id.trim()).includes(String(userId)) || (p.asignado_a === userId) || (Array.isArray(p.colaboradores) && p.colaboradores.some(c => c.id === userId));
    if (isResponsable) return true;
    
    const cli = (db.Clientes_Maestro || []).find(c => String(c.id) === String(p.cliente_id));
    if (cli) {
      const isVendor = (cli.vendedor_asignado_id || '').split(',').map(id=>id.trim()).includes(String(userId));
      return isVendor;
    }
    return false;
  });

  const now        = new Date();
  const curMonth   = now.getMonth();
  const curYear    = now.getFullYear();
  const totalAT    = myProjects.length;
  const totalMonth = myProjects.filter(p => {
    const cli = (db.Clientes_Maestro || []).find(c => String(c.id) === String(p.cliente_id));
    const dateToUse = p.fecha_cierre || p.fecha || (cli ? (cli.fecha || cli.fecha_inicio) : null);
    if (!dateToUse) return false;
    let dStr = String(dateToUse).trim();
    if (dStr.includes(' ') && !dStr.includes('T')) dStr = dStr.replace(' ', 'T');
    if (!dStr.includes('T')) dStr += 'T12:00:00';
    const d = new Date(dStr);
    if (isNaN(d.getTime())) return false;
    return d.getMonth() === curMonth && d.getFullYear() === curYear;
  }).length;

  // Scan from lowest → highest, keep last qualifying rank
  let rankIdx = 0;
  for (let i = 0; i < ranks.length; i++) {
    const count = ranks[i].type === 'monthly' ? totalMonth : totalAT;
    if (count >= ranks[i].minSales) rankIdx = i;
  }

  const cur  = ranks[rankIdx];
  const next = ranks[rankIdx + 1] || null;

  let progress = 100, remaining = 0;
  if (next) {
    const myCount = next.type === 'monthly' ? totalMonth : totalAT;
    remaining = Math.max(0, next.minSales - myCount);
    progress  = Math.min(100, Math.round((myCount / next.minSales) * 100));
  }

  return { cur, next, rankIdx, totalRanks: ranks.length, totalAT, totalMonth, progress, remaining, isMax: !next };
}

function buildRankBannerHTML(rd, barId = 'rank-prog-bar') {
  const { cur, totalAT, totalMonth, isNoAplica } = rd;
  const displayCount = (cur.type === 'monthly' ? totalMonth : totalAT) || 0;
  const displayLabel = cur.type === 'monthly' ? 'ventas este mes' : 'ventas totales';

  if (isNoAplica) {
    return `
      <div style="background:rgba(156,163,175,0.1); border:1px solid rgba(156,163,175,0.25); border-radius:14px; padding:16px; text-align:center; margin-bottom:16px;">
        <span style="font-size:1.2rem; display:block; margin-bottom:6px;">🚫</span>
        <span style="font-size:.75rem; font-weight:900; color:#9ca3af; letter-spacing:-.2px;">SIN LISTA DE PRECIOS ASIGNADA</span>
        <div style="margin-top:6px; font-size:.58rem; color:var(--text-muted); font-style:italic;">
           No tienes una lista de precios asignada o configurada.
        </div>
      </div>
    `;
  }

  const progressSection = `
    <div style="background:linear-gradient(135deg,rgba(168,85,247,.15),rgba(0,245,212,.08));border:1px solid rgba(168,85,247,.3);border-radius:14px;padding:12px 14px;text-align:center;">
      <span style="font-size:.75rem;font-weight:900;color:#a855f7;letter-spacing:-.2px;">🎉 ¡SIGUE ASÍ, EXCELENTE TRABAJO!</span>
      <div style="margin-top:6px; font-size:.58rem; color:var(--text-muted); font-style:italic;">
        Has logrado ${displayCount} ${displayLabel}. ¡Sigue transformando vidas con Renew!
      </div>
    </div>
  `;

  return `
    <style id="rank-anim-css">
      @keyframes rankSlideIn { from{opacity:0;transform:translateY(-12px)} to{opacity:1;transform:translateY(0)} }
      @keyframes rankGlow { 0%,100%{box-shadow:0 0 0 0 ${cur.color}35} 50%{box-shadow:0 0 0 7px transparent} }
    </style>
    <div style="
      background:linear-gradient(135deg,${cur.bg},rgba(255,255,255,.01));
      border:1.5px solid ${cur.border};border-radius:20px;padding:16px 18px;
      margin-bottom:16px;position:relative;overflow:hidden;
      animation:rankSlideIn .5s cubic-bezier(.34,1.56,.64,1) both;
    ">
      <!-- ambient glow -->
      <div style="position:absolute;top:-28px;right:-14px;width:96px;height:96px;border-radius:50%;background:${cur.color};opacity:.06;filter:blur(28px);pointer-events:none;"></div>

      <!-- Header row -->
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
        <div style="
          width:46px;height:46px;border-radius:14px;
          background:${cur.bg};border:1.5px solid ${cur.border};
          display:flex;align-items:center;justify-content:center;font-size:1.3rem;
          flex-shrink:0;animation:rankGlow 2.5s ease-in-out infinite;
        ">${cur.emoji}</div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:.57rem;font-weight:900;color:${cur.color};text-transform:uppercase;letter-spacing:1.5px;margin-bottom:1px;">Tu Rango / Lista de Precios</div>
          <div style="font-size:1.15rem;font-weight:900;color:var(--text-primary);letter-spacing:-.3px;">${cur.name}</div>
        </div>
        <div style="text-align:right;flex-shrink:0;">
          <div style="font-size:1.75rem;font-weight:900;color:${cur.color};line-height:1;">${displayCount}</div>
          <div style="font-size:.52rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;">${displayLabel}</div>
        </div>
      </div>

      ${progressSection}
    </div>
  `;
}

export async function renderDashboard() {
  const user = getCurrentUser();
  const screen = document.getElementById('screen-dashboard');
  let activeUnit = localStorage.getItem('active_unit') || 'Renew Solar';

  const isCC = user && window.getUserRoles(user).some(r => r.includes('call'));

  // —— Destroy old charts ——————————————————————————————————\u2014
  if (window.rendimientoChartInstance?.destroy) { window.rendimientoChartInstance.destroy(); window.rendimientoChartInstance = null; }
  if (window.leaderboardChartInstance?.destroy) { window.leaderboardChartInstance.destroy(); window.leaderboardChartInstance = null; }

  screen.innerHTML = `
    <style>
      /* —— Pipeline chip selector (Clean Segmented Control) —— */
      .pip-chips-row {
        display: flex; gap: 6px; padding: 4px;
        background: rgba(0, 0, 0, 0.35);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 14px;
        width: fit-content;
        margin: 6px auto 14px !important;
        align-items: center;
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        overflow-x: auto;
        scrollbar-width: none;
      }
      body:not(.dark-theme) .pip-chips-row {
        background: rgba(0, 0, 0, 0.03);
        border-color: rgba(0, 0, 0, 0.08);
      }
      .pip-chips-row::-webkit-scrollbar { display: none; }
      .pip-chip {
        flex-shrink: 0;
        display: flex; flex-direction: row; align-items: center; justify-content: center;
        gap: 8px;
        padding: 6px 14px;
        border-radius: 10px;
        border: 1px solid transparent;
        background: transparent;
        cursor: pointer; min-width: auto;
        transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
        position: relative;
      }
      .pip-chip:hover:not(.active) {
        background: rgba(255, 255, 255, 0.04);
      }
      body:not(.dark-theme) .pip-chip:hover:not(.active) {
        background: rgba(0, 0, 0, 0.04);
      }
      .pip-chip.active {
        background: color-mix(in srgb, var(--pip-accent) 14%, rgba(255, 255, 255, 0.03));
        border-color: color-mix(in srgb, var(--pip-accent) 40%, transparent);
        box-shadow: 0 2px 10px -2px color-mix(in srgb, var(--pip-accent) 25%, transparent);
      }
      .pip-chip-logo {
        height: 18px; width: auto; max-width: 65px; object-fit: contain;
        filter: drop-shadow(0 1px 2px rgba(0,0,0,0.3));
      }
      .pip-chip-badge {
        font-size: 0.65rem; font-weight: 700; color: var(--text-muted);
        font-family: monospace;
        padding: 1px 6px; border-radius: 6px;
        background: rgba(255, 255, 255, 0.06);
      }
      body:not(.dark-theme) .pip-chip-badge {
        background: rgba(0, 0, 0, 0.06);
      }
      .pip-chip.active .pip-chip-badge {
        background: color-mix(in srgb, var(--pip-accent) 20%, transparent);
        color: var(--pip-accent);
      }
      /* —— Tool list (Academia-style full-width rectangles) —— */
      @keyframes toolIn {
        from { opacity: 0; transform: translateY(10px); }
        to   { opacity: 1; transform: translateY(0); }
      }
      .tool-list { display: flex; flex-direction: column; gap: 20px; padding: 14px 16px 100px; }
      .tool-row {
        position: relative; overflow: hidden;
        min-height: 90px; height: auto !important;
        margin-bottom: 4px;
        border-radius: 20px;
        border: 1px solid var(--border);
        cursor: pointer;
        display: flex; align-items: center;
        transition: transform 0.15s ease, box-shadow 0.15s ease;
        animation: toolIn 0.35s ease both;
        background-size: cover; background-position: center;
      }
      .tool-row:active { transform: scale(0.98); }
      .tool-row:hover  { box-shadow: 0 8px 28px rgba(0,0,0,0.35); }
      .tool-row-overlay {
        position: absolute; inset: 0;
        background: linear-gradient(to right, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.18) 100%);
      }
      .tool-row-body {
        position: relative; padding: 12px 16px;
        display: flex; align-items: center; gap: 12px;
        width: 100%;
      }
      .tool-row-icon {
        width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;
        display: flex; align-items: center; justify-content: center;
        font-size: 1rem;
      }
      .tool-row-text { display: flex; flex-direction: column; }
      .tool-row-tag {
        font-size: 0.5rem; font-weight: 900; letter-spacing: 1.8px;
        text-transform: uppercase; color: var(--primary); margin-bottom: 2px;
      }
      .tool-row-name {
        font-size: 1rem; font-weight: 950; color: #fff;
        text-transform: uppercase; letter-spacing: -0.3px; line-height: 1;
      }
      body:not(.dark-theme) .tool-row-name { color: #0f172a; }
      body:not(.dark-theme) .tool-row-tag { color: rgba(0,0,0,0.6); }
      body:not(.dark-theme) .tool-row-overlay {
        background: linear-gradient(to right, rgba(255,255,255,0.7) 0%, rgba(255,255,255,0.1) 100%);
      }

      /* Tool colors variables */
      :root {
        --bg-tool-credito: linear-gradient(135deg, #f0f7ff, #e0f2fe);
        --bg-tool-trabajo: linear-gradient(135deg, #f0fdf4, #dcfce7);
        --bg-tool-inventario: linear-gradient(135deg, #fffbeb, #fef3c7);
        --bg-tool-clientes: linear-gradient(135deg, #fff7ed, #ffedd5);
        --bg-tool-calendario: linear-gradient(135deg, #f0fdfa, #ccfbf1);
        --bg-tool-admin: linear-gradient(135deg, #fff1f2, #ffe4e6);
        --bg-tool-callcenter: linear-gradient(135deg, #e6fffa, #ccfbf1);
        --bg-tool-default: linear-gradient(135deg, #f8fafc, #f1f5f9);
      }
      body.dark-theme {
        --bg-tool-credito: linear-gradient(135deg, #0f172a, #1e3a5f);
        --bg-tool-trabajo: linear-gradient(135deg, #0f1f1e, #063e38);
        --bg-tool-inventario: linear-gradient(135deg, #0f172a, #1e1b4b);
        --bg-tool-clientes: linear-gradient(135deg, #1a1200, #3d2e00);
        --bg-tool-calendario: linear-gradient(135deg, #001a0f, #003d1f);
        --bg-tool-admin: linear-gradient(135deg, #1a0a00, #3d1500);
        --bg-tool-callcenter: linear-gradient(135deg, #00302b, #004d40);
        --bg-tool-default: linear-gradient(135deg, #0f172a, #1e293b);
      }

      /* —— Mobile: los 3 chips (Solar, Water, Home) caben siempre sin cortarse —— */
      @media (max-width: 767px) {
        .pip-chips-row {
          width: 100%; max-width: 100%; box-sizing: border-box;
          margin: 6px 0 14px !important;
          gap: 4px;
        }
        .pip-chip {
          flex: 1 1 0; min-width: 0;
          flex-direction: column; gap: 3px;
          padding: 6px 4px;
        }
        .pip-chip-logo { height: 15px; max-width: 100%; }
        .pip-chip-badge {
          font-size: 0.58rem; padding: 1px 4px;
          max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
      }

      /* —— Desktop Proportions —— */
      @media (min-width: 768px) {
        .pip-chips-row {
          gap: 8px;
          margin: 10px auto 20px !important;
          padding: 5px;
        }
        .pip-chip {
          padding: 8px 18px;
          gap: 10px;
        }
        .pip-chip-logo {
          height: 22px;
          max-height: 22px;
          max-width: 80px;
        }
        .pip-chip-badge {
          font-size: 0.7rem;
        }
      }
    </style>

    <div class="dash-header" style="padding-bottom: 12px;">
      <div class="dash-header-top">
        <div class="dash-greeting">
          <div class="greeting-time">${getGreeting()}</div>
          <h1 class="text-xl font-black tracking-tight">Hola, ${user.nombre.split(' ')[0]} <i class="fa-solid fa-handshake"></i></h1>
        </div>

        <div class="flex items-center gap-4">
          <button id="btn-app-bell" title="Notificaciones Admin"
            class="relative w-10 h-10 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-tealAccent transition-all active:scale-90 !bg-transparent !border-none !shadow-none">
            <i class="fa-solid fa-bell text-xl"></i>
            <span id="app-bell-badge" class="hidden absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-orange-500 text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-white dark:border-[#0b1120] animate-pulse"></span>
          </button>

          <button id="btn-chat-mobile" onclick="window.openInternalChat && window.openInternalChat()" 
            class="relative w-10 h-10 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-tealAccent transition-all active:scale-90 !bg-transparent !border-none !shadow-none">
            <i class="fa-solid fa-comment-dots text-xl"></i>
            <span id="chat-badge-mobile" class="absolute -top-1 -right-1 bg-tealAccent text-black text-[9px] font-black w-4 h-4 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-[#0b1120] ${window._unreadChatCount > 0 ? '' : 'hidden'}">${window._unreadChatCount || 0}</span>
          </button>
          
          <button class="avatar-btn" id="avatar-btn" aria-label="Perfil"
            style="${user.foto ? `background-image:url(${user.foto});background-size:cover;background-position:center;color:transparent;border:2px solid rgba(255,255,255,0.15)` : ''}">
            ${user.foto ? '' : (user.initials || (user.nombre[0] + (user.apellido ? user.apellido[0] : ''))).toUpperCase()}
          </button>
        </div>
      </div>
    </div>

    <div id="pip-chips-row" class="pip-chips-row" style="margin: 8px 0 10px;"></div>

    <div class="dash-tabs-wrapper">
      <div class="dash-tabs-container">
        <button class="dash-tab active" data-target="tab-inicio">Inicio</button>
        <button class="dash-tab" data-target="tab-rendimiento">${t('dash_tab_perf')}</button>
        ${window.isSupervisorUser(user) ? `<button class="dash-tab" data-target="tab-equipo">Mi Equipo</button>` : ''}
        ${((user.permisos && 'app_ranking' in user.permisos) ? user.permisos.app_ranking : true) ? `<button class="dash-tab" data-target="tab-leaderboard">${t('dash_tab_rank')}</button>` : ''}
      </div>
    </div>

    <div id="tab-inicio" class="dash-tab-content">
      <div id="dash-aviso-pago"></div>
      <div id="dash-tools-grid" class="tool-list mobile-only"></div>
      
      <!-- DESKTOP WELCOME PRESENTATION -->
      <div class="desktop-only w-full">
        <style>
          #dash-bienvenida { position: relative; overflow: hidden; width: 100%; max-width: 1400px; box-sizing: border-box; margin: 8px auto 0; border-radius: 28px; padding: 34px 64px; min-height: 300px;
            display: grid; grid-template-columns: minmax(0, 560px) 340px; justify-content: center; align-items: center; column-gap: clamp(32px, 6vw, 110px);
            /* Colores según el tema (claro por defecto; oscuro en body.dark-theme) */
            --rb-base: linear-gradient(135deg, #ffffff 0%, #f6fbfa 55%, #eef8f5 100%);
            --rb-glow1: rgba(0,223,191,.14); --rb-glow2: rgba(234,212,40,.12); --rb-glow3: rgba(0,223,191,.07);
            --rb-tx: var(--text-primary, #0b1120); --rb-tx2: var(--text-secondary, #475569); --rb-ceja: #0f766e;
            --rb-btn-b-bg: var(--surface-alt, #f1f5f9); --rb-btn-b-bd: var(--border, #e2e8f0); --rb-btn-b-tx: var(--text-primary, #0b1120);
            --rb-grad: linear-gradient(90deg, #00b89c 0%, #2fbf8a 40%, #c7b000 70%, #00b89c 100%);
            --rb-sombra: 0 18px 44px rgba(15,23,42,.08); --rb-barrido: rgba(255,255,255,.55);
            background:
              radial-gradient(circle at 76% 50%, var(--rb-glow1), transparent 52%),
              radial-gradient(circle at 96% 92%, var(--rb-glow2), transparent 42%),
              radial-gradient(circle at 0% 0%, var(--rb-glow3), transparent 40%),
              var(--rb-base);
            border: 1px solid var(--border, #e2e8f0);
            box-shadow: var(--rb-sombra);
            animation: rsCard .9s cubic-bezier(.2,.8,.2,1) both; }
          body.dark-theme #dash-bienvenida {
            --rb-base: linear-gradient(135deg, #0b0f10 0%, #0f1516 55%, #101b1a 100%);
            --rb-glow1: rgba(0,223,191,.13); --rb-glow2: rgba(234,212,40,.07); --rb-glow3: rgba(0,223,191,.05);
            --rb-tx: #ffffff; --rb-tx2: rgba(226,232,240,.7); --rb-ceja: rgba(230,255,251,.8);
            --rb-btn-b-bg: rgba(255,255,255,.05); --rb-btn-b-bd: rgba(255,255,255,.14); --rb-btn-b-tx: #f1f5f9;
            --rb-grad: linear-gradient(90deg, #00dfbf 0%, #7be3a2 45%, #eadc28 70%, #00dfbf 100%);
            --rb-sombra: 0 18px 50px rgba(0,0,0,.45); --rb-barrido: rgba(255,255,255,.06);
            border-color: var(--border, #2a2a2a); }
          #dash-bienvenida::after { content: ''; position: absolute; inset: 0; border-radius: inherit; padding: 1px; pointer-events: none; z-index: 2;
            background: linear-gradient(120deg, rgba(0,223,191,.5), transparent 32%, transparent 68%, rgba(234,212,40,.45));
            -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }
          @keyframes rsCard { from { opacity: 0; transform: translateY(22px) scale(.975); filter: blur(6px); } to { opacity: 1; transform: none; filter: none; } }
          .rs-barrido { position: absolute; top: 0; bottom: 0; width: 40%; left: -50%; z-index: 1; pointer-events: none;
            background: linear-gradient(100deg, transparent, var(--rb-barrido), transparent); transform: skewX(-18deg);
            animation: rsBarrido 1.6s ease 1.9s both; }
          @keyframes rsBarrido { from { left: -50%; } to { left: 130%; } }
          .rs-dash-txt { position: relative; z-index: 3; color: var(--rb-tx); }
          .rs-ceja { display: flex; align-items: center; gap: 14px; font-size: .72rem; font-weight: 800; letter-spacing: .32em; text-transform: uppercase; color: var(--rb-ceja); margin-bottom: 14px; }
          .rs-ceja i { display: block; height: 2px; width: 44px; border-radius: 2px; background: linear-gradient(90deg, #00dfbf, #eadc28); transform-origin: left; animation: rsLinea .7s cubic-bezier(.2,.8,.2,1) .35s both; }
          .rs-ceja span { animation: rsCeja .9s ease .55s both; }
          @keyframes rsLinea { from { transform: scaleX(0); } to { transform: scaleX(1); } }
          @keyframes rsCeja { from { opacity: 0; letter-spacing: .6em; } to { opacity: 1; letter-spacing: .32em; } }
          .rs-titulo { margin: 0 0 14px; font-size: clamp(2.1rem, 3.1vw, 2.9rem); line-height: 1.04; font-weight: 900; letter-spacing: -.03em; color: var(--rb-tx); }
          .rs-linea-t { display: block; overflow: hidden; padding-bottom: .08em; }
          .rs-linea-t > span { display: inline-block; animation: rsSube .9s cubic-bezier(.2,.8,.2,1) both; }
          @keyframes rsSube { from { transform: translateY(110%); opacity: 0; } to { transform: none; opacity: 1; } }
          .rs-grad { background: var(--rb-grad); background-size: 220% 100%;
            -webkit-background-clip: text; background-clip: text; color: transparent; animation: rsSube .9s cubic-bezier(.2,.8,.2,1) .75s both, rsBrillo 6s linear 1.8s infinite; }
          @keyframes rsBrillo { to { background-position: -220% 0; } }
          .rs-dash-p { margin: 0 0 22px; max-width: 470px; font-size: .98rem; line-height: 1.55; color: var(--rb-tx2); }
          .rs-dash-btns { display: flex; gap: 12px; flex-wrap: wrap; }
          .rs-btn-a, .rs-btn-b { display: inline-flex; align-items: center; gap: 10px; padding: 13px 26px; border-radius: 999px; font-size: .8rem; font-weight: 900; letter-spacing: .14em; text-transform: uppercase; cursor: pointer; transition: transform .2s, box-shadow .2s, background .2s; }
          .rs-btn-a { border: 0; color: #03211c; background: linear-gradient(90deg, #00dfbf, #eadc28); box-shadow: 0 10px 28px rgba(0,223,191,.28); }
          .rs-btn-a:hover { transform: translateY(-2px); box-shadow: 0 14px 34px rgba(0,223,191,.4); }
          .rs-btn-b { color: var(--rb-btn-b-tx); background: var(--rb-btn-b-bg); border: 1px solid var(--rb-btn-b-bd); }
          .rs-btn-b:hover { transform: translateY(-2px); border-color: rgba(0,223,191,.5); }
          .rs-entra { opacity: 0; animation: rsEntra .8s cubic-bezier(.2,.8,.2,1) forwards; }
          @keyframes rsEntra { from { opacity: 0; transform: translateY(16px); filter: blur(4px); } to { opacity: 1; transform: none; filter: none; } }
          .rs-dash-logo { position: relative; z-index: 3; justify-self: center; width: 340px; height: 250px; display: flex; align-items: center; justify-content: center; }
          .rs-halo { position: absolute; inset: 0; border-radius: 50%; background: radial-gradient(circle, rgba(0,223,191,.28) 0%, rgba(234,212,40,.08) 40%, transparent 68%); filter: blur(18px); animation: rsHalo 1.4s ease 1.7s both; }
          @keyframes rsHalo { 0% { opacity: .35; transform: scale(.8); } 45% { opacity: 1; transform: scale(1.12); } 100% { opacity: .7; transform: scale(1); } }
          @media (max-width: 1150px) { #dash-bienvenida { grid-template-columns: 1fr; text-align: center; padding: 28px 24px; } .rs-ceja, .rs-dash-btns { justify-content: center; } .rs-dash-p { margin-left: auto; margin-right: auto; } .rs-dash-logo { order: -1; height: 200px; } }
          @media (prefers-reduced-motion: reduce) { #dash-bienvenida, .rs-entra, .rs-linea-t > span, .rs-grad, .rs-ceja i, .rs-ceja span, .rs-halo, .rs-barrido { animation: none !important; opacity: 1; } }
        </style>
        <div id="dash-bienvenida">
          <canvas id="dash-luces" style="position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 0;"></canvas>
          <div class="rs-barrido"></div>
          <div class="rs-dash-txt">
            <div class="rs-ceja"><i></i><span>Bienvenido al Equipo Renew</span></div>
            <h2 class="rs-titulo">
              <span class="rs-linea-t"><span style="animation-delay: .55s;">Tu Portal</span></span>
              <span class="rs-linea-t"><span class="rs-grad">de Ventas</span></span>
            </h2>
            <p class="rs-dash-p rs-entra" style="animation-delay: 1s;">El centro de operaciones del Equipo Renew para llevar tu rendimiento al siguiente nivel. Elige una herramienta del menú para comenzar tu jornada.</p>
            <div class="rs-dash-btns rs-entra" style="animation-delay: 1.2s;">
              <button class="rs-btn-a" onclick="document.querySelector('[data-target=\\'tab-rendimiento\\']').click()"><i class="fa-solid fa-chart-line"></i> Mi Rendimiento</button>
              <button class="rs-btn-b" onclick="document.querySelector('[data-target=\\'tab-leaderboard\\']').click()"><i class="fa-solid fa-trophy" style="color: #eadc28;"></i> Leaderboard</button>
            </div>
          </div>
          <div class="rs-dash-logo">
            <div class="rs-halo"></div>
            <img id="dash-logo-img" src="assets/images/renew copia logo.png" alt="Equipo Renew" style="width: 170px; position: relative; z-index: 10; filter: drop-shadow(0 10px 24px rgba(0,223,191,.3));">
            <canvas id="dash-logo-particulas" style="display: none; position: relative; z-index: 10; width: 340px; height: 250px;"></canvas>
          </div>
        </div>
      </div>
    </div>

    <div class="desktop-dashboard-wrapper" style="padding:0 20px;">
      <div id="tab-rendimiento" class="dash-tab-content" style="display:none; padding:0 0 24px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; margin-top:8px;">
          <h3 style="font-size:1.1rem; color:var(--text-primary); margin:0;">Mi Rendimiento</h3>
          <select id="rendimiento-time-filter" style="background:var(--surface-alt); color:var(--text-primary); border:1px solid var(--border); padding:6px 12px; border-radius:12px; font-size:0.8rem; font-weight:700; outline:none; cursor:pointer;">
            <option value="mes">Mensual</option>
            <option value="anio">Anual</option>
            <option value="global">Global</option>
          </select>
        </div>
        <div style="background:rgba(255,255,255,0.03); backdrop-filter:blur(10px); padding:20px; border-radius:24px; border:1px solid rgba(255,255,255,0.08); box-shadow:var(--shadow-lg);">
          <canvas id="rendimientoChart" height="220"></canvas>
        </div>
        <div id="rendimiento-quick-stats" style="margin-top:24px;"></div>
        <div id="rank-banner-rendimiento" style="margin-top:20px;"></div>
      </div>

      <div id="tab-equipo" class="dash-tab-content" style="display:none; padding:0 0 24px;"></div>

      <div id="tab-leaderboard" class="dash-tab-content" style="display:none; padding:0 0 24px;">
        <h3 style="font-size:1.1rem; color:var(--text-primary); margin-bottom:12px; margin-top:8px;">${t('dash_top_sellers')}</h3>
        <div style="background:var(--surface-alt); padding:16px; border-radius:16px; border:1px solid var(--border); box-shadow:0 4px 12px rgba(0,0,0,0.05);">
          <canvas id="leaderboardChart" height="240"></canvas>
        </div>
      </div>
    </div>
  `;

  document.getElementById('avatar-btn').addEventListener('click', showProfileModal);

  // Init admin bell (re-init each time dashboard renders so bell button is fresh)
  initAdminBell();

  _buildPipelineChips(user, activeUnit);
  _renderToolsForPipeline(user, activeUnit);
  // Aviso de información pendiente (W-9, carnet, contrato, Zelle/banco...) solo para quien le falta algo
  window.renewAvisoPago?.(document.getElementById('dash-aviso-pago'));

  // Animación de bienvenida: el logo se forma con partículas (solo escritorio, donde se ve la tarjeta)
  let logoAnim = null;
  if (window.innerWidth >= 768) {
    import('../components/logo-particulas.js?v=2').then(m => {
      logoAnim = m.montarLogoParticulas({
        tarjeta: document.getElementById('dash-bienvenida'),
        lienzoLogo: document.getElementById('dash-logo-particulas'),
        lienzoFondo: document.getElementById('dash-luces'),
        imgRespaldo: document.getElementById('dash-logo-img'),
      });
    }).catch(e => console.warn('[Inicio] animación no disponible', e));
  }

  const tabs     = document.querySelectorAll('.dash-tab');
  const contents = document.querySelectorAll('.dash-tab-content');

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      contents.forEach(c => c.style.display = 'none');
      tab.classList.add('active');
      const id = tab.dataset.target;
      document.getElementById(id).style.display = 'block';
      if (id === 'tab-rendimiento' && !window.rendimientoChartInstance) initRendimientoChart(user);
      if (id === 'tab-leaderboard' && !window.leaderboardChartInstance) initLeaderboardChart(user);
      if (id === 'tab-equipo') initTeamPerformance(user);
      if (id === 'tab-inicio' && logoAnim) logoAnim.reiniciar();
    });
  });
}

const PIPE_META = {
  'Renew Solar': { img: 'assets/images/2.png', accent: '#f4c430' },
  'Renew Water': { img: 'assets/images/1.png', accent: '#22c55e' },
  'Renew Home':  { img: 'assets/images/3.png', accent: '#a3d96b' },
};

function _buildPipelineChips(user, activeUnit) {
  const row = document.getElementById('pip-chips-row');
  if (!row) return;

  const db = getDB();
  const allPipelines = db.Admin_Pipelines || [];
  const allClientes  = db.Clientes_Maestro || [];
  const allProyectos = db.Proyectos_Dinamicos || [];
  const allRoles     = window.getUserRoles(user);
  const isHighRole   = allRoles.some(r => ['admin', 'administrador', 'ceo', 'partner'].includes(r));

  const pipelineNames = ['Renew Solar', 'Renew Water', 'Renew Home'];
  const isSupChips = window.isSupervisorUser(user);
  const supChipTeam = isSupChips ? window.getTeamIds(user) : [];
  
  // Pre-calculate project presence and technician assignments to fix O(N*M) delay
  const projectClientIds = new Set(allProyectos.map(p => String(p.cliente_id)));
  const userTecnicoProjectClientIds = new Set();
  if (!isHighRole) {
    const allFases = db.Admin_Fases || [];
    allProyectos.forEach(p => {
      if (p.tecnico_id === user.id) {
        const fase = allFases.find(f => f.id === p.fase_id);
        if (fase) {
          const rolFase = (fase.rol_encargado || '').toLowerCase();
          if (rolFase.includes('tecnico') || rolFase.includes('técnico')) {
            userTecnicoProjectClientIds.add(String(p.cliente_id));
          }
        }
      }
    });
  }
  
  row.innerHTML = pipelineNames.map(pipName => {
    const meta    = PIPE_META[pipName] || { img: '', accent: 'var(--primary)' };
    const isActive= pipName === activeUnit;

    const myClients = allClientes.filter(c => {
      if (!isHighRole) {
        // Ownership check (Strict for everyone)
        const isTecnicoOfProject = userTecnicoProjectClientIds.has(String(c.id));

        // Supervisor logic
        const isSupervisorOfRep = isSupChips && window.clientBelongsTo(c, supChipTeam, allProyectos);

        if (c.creador_id !== user.id && 
            !(c.responsable_id || '').split(',').map(id=>id.trim()).includes(String(user.id)) && 
            !(c.vendedor_asignado_id || '').split(',').map(id=>id.trim()).includes(String(user.id)) &&
            c.tecnico_id !== user.id &&
            !isTecnicoOfProject &&
            !isSupervisorOfRep) return false;
      }
      const cDepts = getDeptArray(c).map(d => d.toLowerCase());
      const pipShort = pipName.replace('Renew ','').toLowerCase();
      return cDepts.some(d => d === pipShort || d === pipName.toLowerCase() || pipName.toLowerCase().includes(d));
    });
    const prospectos = myClients.filter(c => !projectClientIds.has(String(c.id))).length;
    const clientes   = myClients.filter(c =>  projectClientIds.has(String(c.id))).length;
    const total      = prospectos + clientes;

    const hasAccess = isHighRole || (user.unidades && user.unidades.some(u => u.toLowerCase() === pipName.toLowerCase() || pipName.toLowerCase().includes(u.toLowerCase().replace('renew ', '').trim())));
    const disabledStyle = hasAccess ? '' : 'filter: grayscale(1); opacity: 0.4; cursor: not-allowed; border-color: rgba(255,255,255,0.05);';

    return `
      <div class="pip-chip ${isActive ? 'active' : ''}" data-pip="${pipName}" data-access="${hasAccess}"
        style="--pip-accent:${meta.accent}; ${disabledStyle}">
        ${meta.img
          ? `<img class="pip-chip-logo" src="${meta.img}" alt="${pipName}">`
          : `<span style="font-weight:900;font-size:0.85rem;color:${meta.accent}">${pipName.replace('Renew ','')}</span>`
        }
        <span class="pip-chip-badge">${hasAccess ? `${total} ${total === 1 ? 'contacto' : 'contactos'}` : 'Sin acceso'}</span>
      </div>
    `;
  }).join('');

  row.querySelectorAll('.pip-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const hasAccess = chip.dataset.access === 'true';
      if (!hasAccess) {
          showToast('No tienes acceso autorizado para esta unidad.', 'error');
          return;
      }
      const pip = chip.dataset.pip;
      localStorage.setItem('active_unit', pip);
      row.querySelectorAll('.pip-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      
      // Update tools grid for the new active unit
      _renderToolsForPipeline(user, pip);

      // Destroy and nullify both chart instances to force re-render on next tab switch
      if (window.rendimientoChartInstance) {
        if (typeof window.rendimientoChartInstance.destroy === 'function') window.rendimientoChartInstance.destroy();
        window.rendimientoChartInstance = null;
      }
      if (window.leaderboardChartInstance) {
        if (typeof window.leaderboardChartInstance.destroy === 'function') window.leaderboardChartInstance.destroy();
        window.leaderboardChartInstance = null;
      }
      
      // Re-render active tab content if needed
      const activeTab = document.querySelector('.dash-tab.active');
      if (activeTab) {
          const id = activeTab.dataset.target;
          if (id === 'tab-rendimiento') initRendimientoChart(user);
          else if (id === 'tab-leaderboard') initLeaderboardChart(user);
          else if (id === 'tab-equipo') initTeamPerformance(user);
      }
    });
  });
}

export function _renderToolsForPipeline(user, activeUnit) {
  const grid = document.getElementById('dash-tools-grid');
  // Note: grid may not exist when called from non-dashboard screens,
  // but we still want to populate the desktop sidebar, so we don't return early.

  const db          = getDB();
  const allRoles    = window.getUserRoles(user);
  const userRole    = allRoles.join(' ').toLowerCase();
  
  const isTecnico   = allRoles.some(r => /t[eéÉ]cn[io]co/i.test(r) || r === 'tecnico' || r === 'técnico');
  const isVendedor  = allRoles.some(r => ['vendedor', 'representante de ventas', 'asesor', 'manager de ventas', 'supervisor', 'supervisión', 'project manager'].includes(r));
  const isStrictTecnico = isTecnico && window.getUserRoles(user).every(r => /t[eéÉ]cn[io]co/i.test(r));
  const isAdmin     = allRoles.some(r => ['admin', 'administrador', 'desenvolvedor', 'ceo'].includes(r));
  const isVentas    = allRoles.some(r => r.includes('vendedor') || r.includes('representante') || ['supervisor', 'supervisión', 'manager', 'partner'].includes(r));
  const canInventoryRoles = ['contabilidad','finanzas','procesador','ceo','admin','administrador','desarrollador','partner'];
  let canInventory  = isTecnico || allRoles.some(r => canInventoryRoles.includes(r));
  if (user.permisos && 'app_inventario' in user.permisos) canInventory = user.permisos.app_inventario;

  const waterHighRoles = ['admin','administrador','desarrollador','ceo','supervisión','finanzas','contabilidad','procesador','manager', 'partner'];
  let canWater = allRoles.some(r => waterHighRoles.includes(r) || r.includes('call'));
  if (!canWater && (isVentas || isTecnico)) {
    const waterPip = (db.Admin_Pipelines || []).find(p => (p.nombre||'').toLowerCase().includes('water'));
    const hasWaterUnit = (user.unidades || []).includes('Renew Water');
    if (waterPip) {
      canWater = hasWaterUnit || 
                 (user.pipeline_perms || []).includes(waterPip.id) ||
                 (db.Proyectos_Dinamicos || []).some(p => p.pipeline_id === waterPip.id && (p.vendedor_id === user.id || p.tecnico_id === user.id));
    } else {
      canWater = hasWaterUnit;
    }
  }

  const TOOLS = {
    'Renew Water': [
      ((user.permisos && 'app_callcenter' in user.permisos) ? user.permisos.app_callcenter : (isAdmin || userRole.includes('call'))) ? {
        name: 'Gestión de Leads (Fase 1)', tag: 'Call Center',
        gradient: 'linear-gradient(90deg,#00f5d4,#00bbf9)',
        iconBg: 'rgba(0,245,212,0.12)', iconColor: '#00f5d4',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`,
        action: () => window.appNavigate('call-center'), delay: '0s', screen: 'call-center'
      } : null,
      ((user.permisos && 'app_clientes' in user.permisos) ? user.permisos.app_clientes : (canWater || isTecnico || allRoles.includes('manager'))) ? {
        name: (isVendedor && isTecnico) ? 'Clientes / Citas' : (isStrictTecnico ? t('nav_clients_tech') : (window.isCallCenterUser(user) ? 'Clientes' : 'Mis Clientes')), tag: 'Renew Water',
        gradient: 'linear-gradient(90deg,#22c55e,#16a34a)',
        iconBg: 'rgba(34,197,94,0.12)', iconColor: '#22c55e',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
        action: () => window.appNavigate('clients'), delay: '0s', screen: 'clients'
      } : null,
      ((user.permisos && 'app_plantillas' in user.permisos) ? user.permisos.app_plantillas : (canWater && !isTecnico)) ? {
        name: 'Plantillas', tag: 'Renew Water',
        gradient: 'linear-gradient(90deg,#2563eb,#0d9488)',
        iconBg: 'rgba(37,99,235,0.12)', iconColor: '#2563eb',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
        action: () => window.showPlantillasModal(), delay: '0s', screen: 'plantillas'
      } : null,
      canInventory ? {
        name: 'Inventario', tag: null,
        gradient: 'linear-gradient(90deg,#3b82f6,#6366f1)',
        iconBg: 'rgba(59,130,246,0.1)', iconColor: 'var(--info)',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`,
        action: () => window.appNavigate('inventory-tech'), delay: '0.12s', screen: 'inventory-tech'
      } : null,
      ((user.permisos && 'app_pagos' in user.permisos) ? user.permisos.app_pagos : (canWater || isTecnico)) ? {
        name: 'Mis Recibos de Pagos', tag: 'Renew Water',
        gradient: 'linear-gradient(90deg,#8b5cf6,#6366f1)',
        iconBg: 'rgba(139,92,246,0.12)', iconColor: '#8b5cf6',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`,
        action: () => window.appNavigate('mis-recibos'), delay: '0.15s', screen: 'mis-recibos'
      } : null,
      window.puedeVerListaPrecios(user) ? {
        name: 'Lista de Precios', tag: 'Renew Water',
        gradient: 'linear-gradient(90deg,#ec4899,#f43f5e)',
        iconBg: 'rgba(236,72,153,0.12)', iconColor: '#ec4899',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5.586a1 1 0 0 1 .707.293l5.414 5.414a1 1 0 0 1 .293.707V19a2 2 0 0 1-2 2z"/></svg>`,
        action: () => window.appNavigate('lista-precios'), delay: '0.18s', screen: 'lista-precios'
      } : null,
      window.puedeVerCatalogo(user) ? {
        name: 'Catálogo', tag: 'Renew Water',
        gradient: 'linear-gradient(90deg,#0ea5e9,#0284c7)',
        iconBg: 'rgba(14,165,233,0.12)', iconColor: '#0ea5e9',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>`,
        action: () => window.appNavigate('catalogo'), delay: '0.19s', screen: 'catalogo'
      } : null,
    ],
    'Renew Solar': [
      ((user.permisos && 'app_callcenter' in user.permisos) ? user.permisos.app_callcenter : (isAdmin || userRole.includes('call'))) ? {
        name: 'Gestión de Leads (Fase 1)', tag: 'Call Center',
        gradient: 'linear-gradient(90deg,#00f5d4,#00bbf9)',
        iconBg: 'rgba(0,245,212,0.12)', iconColor: '#00f5d4',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`,
        action: () => window.appNavigate('call-center'), delay: '0s', screen: 'call-center'
      } : null,
      ((user.permisos && 'app_clientes' in user.permisos) ? user.permisos.app_clientes : (true || userRole === 'manager')) ? {
        name: (isVendedor && isTecnico) ? 'Clientes / Citas' : (isStrictTecnico ? t('nav_clients_tech') : (window.isCallCenterUser(user) ? 'Clientes' : 'Mis Clientes')), tag: 'Renew Solar',
        gradient: 'linear-gradient(90deg,#f4c430,#f59e0b)',
        iconBg: 'rgba(244,196,48,0.12)', iconColor: '#f4c430',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
        action: () => window.appNavigate('clients'), delay: '0s', screen: 'clients'
      } : null,
      ((user.permisos && 'app_plantillas' in user.permisos) ? user.permisos.app_plantillas : !isTecnico) ? {
        name: 'Plantillas', tag: 'Renew Solar',
        gradient: 'linear-gradient(90deg,#f4c430,#f59e0b)',
        iconBg: 'rgba(244,196,48,0.12)', iconColor: '#f4c430',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
        action: () => window.showPlantillasModal(), delay: '0s', screen: 'plantillas'
      } : null,
      canInventory ? {
        name: 'Inventario', tag: null,
        gradient: 'linear-gradient(90deg,#3b82f6,#6366f1)',
        iconBg: 'rgba(59,130,246,0.1)', iconColor: 'var(--info)',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`,
        action: () => window.appNavigate('inventory-tech'), delay: '0.06s', screen: 'inventory-tech'
      } : null,
      ((user.permisos && 'app_pagos' in user.permisos) ? user.permisos.app_pagos : true) ? {
        name: 'Mis Recibos de Pagos', tag: 'Renew Solar',
        gradient: 'linear-gradient(90deg,#f4c430,#f59e0b)',
        iconBg: 'rgba(244,196,48,0.12)', iconColor: '#f4c430',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`,
        action: () => window.appNavigate('mis-recibos'), delay: '0.15s', screen: 'mis-recibos'
      } : null,
    ],
    'Renew Home': [
      ((user.permisos && 'app_callcenter' in user.permisos) ? user.permisos.app_callcenter : (isAdmin || userRole.includes('call'))) ? {
        name: 'Gestión de Leads (Fase 1)', tag: 'Call Center',
        gradient: 'linear-gradient(90deg,#00f5d4,#00bbf9)',
        iconBg: 'rgba(0,245,212,0.12)', iconColor: '#00f5d4',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`,
        action: () => window.appNavigate('call-center'), delay: '0s', screen: 'call-center'
      } : null,
      ((user.permisos && 'app_clientes' in user.permisos) ? user.permisos.app_clientes : true) ? {
        name: (isVendedor && isTecnico) ? 'Clientes / Citas' : (isStrictTecnico ? t('nav_clients_tech') : (window.isCallCenterUser(user) ? 'Clientes' : 'Mis Clientes')), tag: 'Renew Home',
        gradient: 'linear-gradient(90deg,#a3d96b,#84cc16)',
        iconBg: 'rgba(163,217,107,0.12)', iconColor: '#a3d96b',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
        action: () => window.appNavigate('clients'), delay: '0s', screen: 'clients'
      } : null,
    ],
  };

  const commonTools = [
    ((user.permisos && 'app_mapa' in user.permisos) ? user.permisos.app_mapa : true) ? {
      name: 'Mi Mapa', tag: null,
      gradient: 'linear-gradient(90deg,#8b5cf6,#d946ef)',
      iconBg: 'rgba(139,92,246,0.1)', iconColor: '#a78bfa',
      icon: `<i class="fas fa-map-marked-alt"></i>`,
      action: () => window.appNavigate('mi-mapa'), delay: '0.19s', screen: 'mi-mapa'
    } : null,
    window.puedeVerPartners(user) ? {
      name: 'Partners', tag: null,
      gradient: 'linear-gradient(90deg,#10b981,#059669)',
      iconBg: 'rgba(16,185,129,0.1)', iconColor: '#10b981',
      icon: `<i class="fa-solid fa-handshake"></i>`,
      action: () => window.appNavigate('partners'), delay: '0.23s', screen: 'partners'
    } : null,
    ((user.permisos && 'app_calendario' in user.permisos) ? user.permisos.app_calendario : true) ? {
      name: 'Calendario', tag: null,
      gradient: 'linear-gradient(90deg,#00ff88,#00d4ff)',
      iconBg: 'rgba(0,255,136,0.1)', iconColor: '#00ff88',
      icon: `<i class="fas fa-calendar-alt"></i>`,
      className: 'desktop-only',
      action: () => window.appNavigate('mi-calendario'), delay: '0.20s', screen: 'mi-calendario'
    } : null,
    {
      name: 'Mi Equipo', tag: null,
      gradient: 'linear-gradient(90deg,#f4c430,#f59e0b)',
      iconBg: 'rgba(244,196,48,0.12)', iconColor: '#f4c430',
      icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
      action: () => window.appNavigate('mi-equipo'), delay: '0.22s', screen: 'mi-equipo'
    },
    ((user.permisos && 'app_os' in user.permisos) ? user.permisos.app_os : (isAdmin || userRole === 'manager' || userRole === 'partner')) ? {
      name: 'Renew OS (Admin)', tag: null,
      gradient: 'linear-gradient(90deg,#f59e0b,#ef4444)',
      iconBg: 'rgba(245,158,11,0.1)', iconColor: 'var(--warning)',
      icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>`,
      action: () => { window.location.href = 'admin.html'; }, delay: '0.24s'
    } : null,
    ((user.permisos && 'app_adelantos' in user.permisos) ? user.permisos.app_adelantos : true) ? {
      name: allRoles.some(r => ['admin', 'administrador', 'ceo'].includes(r)) ? 'Adelantos' : 'Mis Adelantos', tag: 'RRHH',
      gradient: 'linear-gradient(90deg,#0ea5e9,#2563eb)',
      iconBg: 'rgba(14,165,233,0.12)', iconColor: '#0ea5e9',
      icon: `<i class="fa-solid fa-hand-holding-dollar"></i>`,
      action: () => window.appNavigate('mis-adelantos'), delay: '0.25s', screen: 'mis-adelantos'
    } : null,
    ((user.permisos && 'app_servicios' in user.permisos) ? user.permisos.app_servicios : true) ? {
      name: 'Servicios', tag: 'Mant.',
      gradient: 'linear-gradient(90deg,#14b8a6,#0f766e)',
      iconBg: 'rgba(20,184,166,0.12)', iconColor: '#14b8a6',
      icon: `<i class="fa-solid fa-screwdriver-wrench"></i>`,
      action: () => window.appNavigate('servicios'), delay: '0.26s', screen: 'servicios'
    } : null,
    ((user.permisos && 'app_tareas' in user.permisos) ? user.permisos.app_tareas : true) ? {
      name: 'Tareas', tag: null,
      gradient: 'linear-gradient(90deg,#818cf8,#4f46e5)',
      iconBg: 'rgba(99,102,241,0.12)', iconColor: '#6366f1',
      icon: `<i class="fa-solid fa-list-check"></i>`,
      action: () => window.appNavigate('tareas'), delay: '0.27s', screen: 'tareas'
    } : null,
    ((user.permisos && 'app_referidos' in user.permisos) ? user.permisos.app_referidos : true) ? {
      name: 'Referidos', tag: null,
      gradient: 'linear-gradient(90deg,#00e0d0,#05d680)',
      iconBg: 'rgba(0,169,157,0.12)', iconColor: '#00a99d',
      icon: `<i class="fa-solid fa-user-group"></i>`,
      action: () => window.appNavigate('referidos'), delay: '0.28s', screen: 'referidos'
    } : null
  ];

  const pipTools = (TOOLS[activeUnit] || TOOLS['Renew Solar']).filter(Boolean);
  const allTools = [...pipTools, ...commonTools.filter(Boolean)];

  const VARS = {
    'Plantillas':            'var(--bg-tool-credito)',
    'Inventario':       'var(--bg-tool-inventario)',
    'Mis Clientes':          'var(--bg-tool-clientes)',
      'Clientes / Citas':      'var(--bg-tool-clientes)',
    'Clientes':              'var(--bg-tool-clientes)',
    'Gestión de Leads (Fase 1)': 'var(--bg-tool-callcenter)',
    'Mi Mapa':               'var(--bg-tool-mapa)',
    'Calendario':         'var(--bg-tool-calendario)',
    'Renew OS (Admin)':      'var(--bg-tool-admin)',
    'Mis Adelantos':       'var(--bg-tool-credito)',
  };

  if (grid) {
    grid.innerHTML = allTools.map((tool, i) => `
      <div class="tool-row ${tool.className || ''}" id="tool-${i}"
        style="background: ${VARS[tool.name] || 'var(--bg-tool-default)'}; animation-delay:${tool.delay || `${i*0.07}s`};">
        <div class="tool-row-overlay"></div>
        <div style="position:absolute; top:0; left:0; right:0; height:2.5px; background:${tool.gradient};"></div>
        <div class="tool-row-body">
          <div class="tool-row-icon" style="background:${tool.iconBg}; color:${tool.iconColor};">
            ${tool.icon}
          </div>
          <div class="tool-row-text">
            ${tool.tag ? `<span class="tool-row-tag">${tool.tag}</span>` : ''}
            <span class="tool-row-name">${tool.name}</span>
          </div>
        </div>
      </div>
    `).join('');

    allTools.forEach((tool, i) => {
      const el = document.getElementById(`tool-${i}`);
      if (el && tool.action) el.addEventListener('click', tool.action);
    });
  }

  // Dynamically populate desktop sidebar with structured modern sections
  const desktopContainer = document.getElementById('desktop-dynamic-tools');
  if (desktopContainer) {
    const desktopTools = allTools.filter(tool => tool.name !== 'Calendario');
    
    // Categorize tools for modern cyber UX
    const getCategory = (tool) => {
      const n = (tool.name || '').toLowerCase();
      const s = (tool.screen || '').toLowerCase();
      if (s === 'call-center' || n.includes('lead') || s === 'clients' || n.includes('cliente') || n.includes('llamada') || s === 'mi-mapa' || n.includes('mapa') || s === 'referidos') {
        return 'comercial';
      }
      if (n.includes('plantilla') || n.includes('inventario') || s === 'mis-recibos' || n.includes('recibo')) {
        return 'operaciones';
      }
      return 'organizacion';
    };

    const categories = [
      { id: 'comercial', label: 'Comercial' },
      { id: 'operaciones', label: 'Operaciones' },
      { id: 'organizacion', label: 'Organización' }
    ];

    let html = '';
    categories.forEach(cat => {
      const itemsInCat = desktopTools
        .map((tool, index) => ({ tool, index }))
        .filter(item => getCategory(item.tool) === cat.id);

      if (itemsInCat.length > 0) {
        html += `<div class="sidebar-section-title"><span>${cat.label}</span></div>`;
        html += itemsInCat.map(({ tool, index }) => {
          let cleanLabel = tool.name
            .replace(' (Admin)', '')
            .replace('Gestión de Leads (Fase 1)', 'Leads')
            .replace('Mis ', '')
            .replace(' de Pagos', '')
            .replace('Lista de Precios', 'Lista');

          const isAdminTool = tool.name.includes('Renew OS') || tool.name.includes('Admin');
          const badge = isAdminTool ? `<span class="sidebar-pill-badge admin-badge">OS</span>` : '';

          return `
            <a href="#" class="nav-item ${isAdminTool ? 'nav-item-admin' : ''}" id="desktop-tool-${index}" title="${cleanLabel}" data-screen="${tool.screen || ''}">
              <div class="nav-icon-box">
                ${tool.icon}
              </div>
              <span class="nav-text" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block;">${cleanLabel}</span>
              ${badge}
            </a>
          `;
        }).join('');
      }
    });

    desktopContainer.innerHTML = html;

    desktopTools.forEach((tool, i) => {
      const btn = document.getElementById(`desktop-tool-${i}`);
      if (btn && tool.action) btn.addEventListener('click', (e) => {
        e.preventDefault();
        tool.action();
      });
    });

    // Populate user profile in sidebar
    if (user) {
      const nameEl = document.getElementById('sidebar-user-name');
      const roleEl = document.getElementById('sidebar-user-role');
      const avatarEl = document.getElementById('sidebar-user-avatar');
      if (nameEl) nameEl.textContent = (user.nombre || user.name || 'Usuario').split(' ')[0];
      if (roleEl) roleEl.textContent = window.rolesDisplay(user);
      if (avatarEl) {
        if (user.foto || user.avatar) {
          avatarEl.innerHTML = `<img src="${user.foto || user.avatar}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;" alt="Avatar" />`;
        } else {
          avatarEl.textContent = (user.nombre || user.name || 'U').charAt(0).toUpperCase();
        }
      }
    }
  }
}

function renderDeals(deals, user, screen, rankData = null) {
  const statsEl = document.getElementById('dash-stats');
  const listEl  = document.getElementById('deals-list');
  const countEl = document.getElementById('deals-count');

  const safeDeals = deals || [];
  const enProceso  = safeDeals.filter(d => d.etapa !== 'Completado').length;
  const completado = safeDeals.filter(d => d.etapa === 'Completado').length;

  statsEl.innerHTML = `
    <div class="stat-chip" style="background: rgba(59, 130, 246, 0.05) !important; border: 1px solid rgba(59, 130, 246, 0.15); box-shadow: 0 4px 15px rgba(59, 130, 246, 0.1);">
      <div class="stat-num" style="color: #3b82f6;">${safeDeals.length}</div>
      <div class="stat-label">Total</div>
    </div>
    <div class="stat-chip" style="background: rgba(0, 223, 191, 0.05) !important; border: 1px solid rgba(0, 223, 191, 0.15); box-shadow: 0 4px 15px rgba(0, 223, 191, 0.1);">
      <div class="stat-num" style="color: var(--primary);">${enProceso}</div>
      <div class="stat-label">En Proceso</div>
    </div>
    <div class="stat-chip" style="background: rgba(5, 213, 100, 0.05) !important; border: 1px solid rgba(5, 213, 100, 0.15); box-shadow: 0 4px 15px rgba(5, 213, 100, 0.1);">
      <div class="stat-num" style="color: #05d564;">${completado}</div>
      <div class="stat-label">Completados</div>
    </div>
  `;

  countEl.textContent = `${safeDeals.length} proyecto${safeDeals.length !== 1 ? 's' : ''}`;

  if (!safeDeals.length) {
    listEl.innerHTML = `
      <div class="empty-state">
        <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
          <polyline points="10 9 9 9 8 9"/>
        </svg>
        <h3>Sin proyectos a\u00FAn</h3>
        <p>Toca el bot\u00F3n <strong>+</strong> para registrar tu primer cliente.</p>
      </div>`;
    return;
  }

  listEl.innerHTML = safeDeals.map(deal => {
    const cfg = STAGE_CONFIG[deal.etapa] || { label: deal.etapa, badge: 'badge-gray' };
    const accentMap = {
      'badge-blue': '#3b82f6', 'badge-purple': '#8b5cf6',
      'badge-green': '#059669', 'badge-teal': '#0d9488',
      'badge-orange': '#f59e0b', 'badge-gray': '#94a3b8',
      'badge-yellow': '#d97706', 'badge-red': '#ef4444',
    };
    const accent = accentMap[cfg.badge] || 'var(--primary)';
    
    const percentage = deal.total_fases > 0 
      ? Math.round((deal.fase_orden / deal.total_fases) * 100) 
      : 0;

    return `
      <div class="deal-card ${deal.is_locked || deal.etapa === 'Completado' ? 'deal-locked' : ''}" style="--card-accent:${accent}" data-id="${deal.id}" data-completed="${deal.etapa === 'Completado'}">
        <div class="deal-card-top">
          <div class="deal-client-name" style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            ${deal.nombre_cliente}
            ${deal.is_locked ? `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="color:var(--text-muted)"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>` : ''}
            ${deal.tiene_problema ? `<span style="display:inline-flex; align-items:center; gap:3px; background:#fef2f2; color:#ef4444; padding:2px 6px; border-radius:8px; font-size:0.55rem; font-weight:800; text-transform:uppercase; border:1px solid #fecaca;"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>Problema</span>` : ''}
          </div>
          <span class="badge ${cfg.badge}">${cfg.label}</span>
        </div>
        
        <div class="deal-progress-wrap">
          <div class="deal-progress-info">
            <span style="display:flex; align-items:center; gap:4px">
              ${deal.etapa === 'Completado' ? `<span style="font-size:0.6rem; color:var(--text-muted); font-weight:700; text-transform:uppercase">\u2705 Proyecto cerrado</span>` : deal.is_locked ? `<span style="font-size:0.6rem; color:var(--text-muted); font-weight:700; text-transform:uppercase">Esperando a ${deal.rol_fase}</span>` : 'Progreso'}
            </span>
            <span class="deal-progress-percentage">${percentage}%</span>
          </div>
          <div class="deal-progress-bg">
            <div class="deal-progress-bar" style="width:${percentage}%; background:${accent}; opacity:${deal.is_locked ? '0.4' : '1'}"></div>
          </div>
        </div>

        <div class="deal-card-bottom">
          <div class="deal-date">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/>
              <line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
            </svg>
            ${formatDate(deal.fecha)}
          </div>
          <svg class="deal-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="9 18 15 12 9 6"/>
          </svg>
        </div>
      </div>`;
  }).join('');

  listEl.querySelectorAll('.deal-card').forEach(card => {
    card.addEventListener('click', () => {
      if (card.dataset.completed === 'true') {
        import('../components/toast.js').then(({showToast}) => {
          showToast('Este proyecto est\u00E1 cerrado y no admite m\u00E1s ediciones.', 'info');
        });
        return;
      }
      navigate('detail', card.dataset.id);
    });
  });
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Buenos d\u00EDas \u2600\uFE0F';
  if (h < 18) return 'Buenas tardes \uD83C\uDF24\uFE0F';
  return 'Buenas noches \uD83C\uDF19';
}

async function initRendimientoChart(user) {
  const ctx = document.getElementById('rendimientoChart');
  if (!ctx) return;
  
  const db = getDB();
  const allProjects = db.Proyectos_Dinamicos || [];
  const activeUnit = localStorage.getItem('active_unit') || 'Renew Solar';
  const pipeline = (db.Admin_Pipelines || []).find(pip => pip.nombre === activeUnit);
  
  const isTecnico = user && window.getUserRoles(user).some(r => /t[eéÉ]cn[io]co/i.test(r));
  const isVendedor = user && window.getUserRoles(user).some(r => ['vendedor', 'representante de ventas', 'asesor', 'manager de ventas', 'supervisor', 'supervisión', 'project manager'].includes(r));
  const isStrictTecnico = isTecnico && window.getUserRoles(user).every(r => /t[eéÉ]cn[io]co/i.test(r));
  const userProjects = allProjects.filter(p => {
    const cli = (db.Clientes_Maestro || []).find(c => String(c.id) === String(p.cliente_id)) || {};
    const isAssignedVendor = (cli.vendedor_asignado_id || '').split(',').map(id=>id.trim()).includes(String(user.id));
    const isCreator = (p.responsable_id || '').split(',').map(id=>id.trim()).includes(String(user.id));
    const isAssignedTech = isTecnico && String(p.tecnico_id) === String(user.id);

    return (isCreator || isAssignedVendor || isAssignedTech) && 
           (!pipeline || String(p.pipeline_id) === String(pipeline.id));
  });
  
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  
  const filterEl = document.getElementById('rendimiento-time-filter');
  if (filterEl && !filterEl.dataset.bound) {
    filterEl.dataset.bound = 'true';
    filterEl.addEventListener('change', () => {
      if (window.rendimientoChartInstance) {
        window.rendimientoChartInstance.destroy();
        window.rendimientoChartInstance = null;
      }
      initRendimientoChart(user);
    });
  }
  const timeFilter = filterEl ? filterEl.value : 'mes';
  
  const labels = [];
  const ventasMap = new Array(daysInMonth).fill(0);

  for (let i = 1; i <= daysInMonth; i++) {
    labels.push(i.toString());
  }

  let totalVentasMonth = 0;
  let closedMonth = 0;

  userProjects.forEach(p => {
    const isCompleted = isProjectFinished(p, db);
    const dateToUse = getProjectDate(p, db);
    let pDate = null;
    if (dateToUse) {
      let dStr = String(dateToUse).trim();
      if (dStr.includes(' ') && !dStr.includes('T')) dStr = dStr.replace(' ', 'T');
      if (!dStr.includes('T')) dStr += 'T12:00:00';
      const parsed = new Date(dStr);
      if (!isNaN(parsed.getTime())) pDate = parsed;
    }
    
    if (pDate) {
      let isMatch = false;
      if (timeFilter === 'mes') {
        isMatch = (pDate.getMonth() === currentMonth && pDate.getFullYear() === currentYear);
      } else if (timeFilter === 'anio') {
        isMatch = (pDate.getFullYear() === currentYear);
      } else if (timeFilter === 'global') {
        isMatch = true;
      }

      if (isMatch) {
        totalVentasMonth += 1;
        if (isCompleted) {
          closedMonth++;
        }
      }
    }
  });

  const pendientes = totalVentasMonth - closedMonth;

  // Dynamically render Quick Stats below the graph
  const quickStatsEl = document.getElementById('rendimiento-quick-stats');
  if (quickStatsEl) {
    const currentMonthProjects = totalVentasMonth;
    const tasaDeCierre = currentMonthProjects > 0 ? Math.round((closedMonth / currentMonthProjects) * 100) : 0;
  // Calcular comisiones reales
  let comisionesEstimadas = 0;
  const recibos = db.Recibos_Pagos || [];
  recibos.forEach(r => {
    if (String(r.trabajador_id) !== String(user.id)) return;
    let pDate = null;
    let rawDate = r.fecha_recibo || r.created_at;
    if (rawDate) {
        let dStr = String(rawDate).trim();
        if (dStr.includes(' ') && !dStr.includes('T')) dStr = dStr.replace(' ', 'T');
        if (!dStr.includes('T')) dStr += 'T12:00:00';
        const parsed = new Date(dStr);
        if (!isNaN(parsed.getTime())) pDate = parsed;
    }
    if (pDate) {
      let isMatch = false;
      if (timeFilter === 'mes') {
        isMatch = (pDate.getMonth() === currentMonth && pDate.getFullYear() === currentYear);
      } else if (timeFilter === 'anio') {
        isMatch = (pDate.getFullYear() === currentYear);
      } else if (timeFilter === 'global') {
        isMatch = true;
      }
      if (isMatch) {
          const json = r.datos_json || {};
          const amt = parseFloat(json.grand_total) || parseFloat(json.total_price) || 0;
          comisionesEstimadas += amt;
      }
    }
  });

  const timeLabel = timeFilter === 'mes' ? 'Este Mes' : (timeFilter === 'anio' ? 'Este Año' : 'Total');
    const titleLabel = timeFilter === 'mes' ? 'DEL MES' : (timeFilter === 'anio' ? 'DEL AÑO' : 'GLOBALES');
    
    if (isStrictTecnico) {
      quickStatsEl.innerHTML = `
        <label style="font-size:.75rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:1px; display:block; margin-bottom:16px; margin-top: 10px;">ESTADÍSTICAS RÁPIDAS ${titleLabel}</label>
        <div style="display:flex; gap:12px">
          <div style="flex:1; background:rgba(255,255,255,0.03); backdrop-filter: blur(10px); padding:20px; border-radius:20px; border:1px solid rgba(255,255,255,0.08); box-shadow: 0 8px 32px rgba(0,0,0,0.2);">
            <p style="font-size:0.75rem; color:var(--text-secondary); margin-bottom:6px; font-weight: 500;">Citas Asignadas</p>
            <p style="font-size:1.8rem; font-weight:800; color:var(--text-primary); margin:0">${totalVentasMonth}</p>
            <span style="font-size:0.65rem; color:var(--primary); font-weight:700; text-transform: uppercase;">${timeLabel}</span>
          </div>
          <div style="flex:1; background:rgba(255,255,255,0.03); backdrop-filter: blur(10px); padding:20px; border-radius:20px; border:1px solid rgba(255,255,255,0.08); box-shadow: 0 8px 32px rgba(0,0,0,0.2);">
            <p style="font-size:0.75rem; color:var(--text-secondary); margin-bottom:6px; font-weight: 500;">Citas Completadas</p>
            <p style="font-size:1.8rem; font-weight:800; color:#05d564; margin:0">${closedMonth}</p>
            <span style="font-size:0.65rem; color:var(--text-muted); font-weight:700; text-transform: uppercase;">${timeLabel}</span>
          </div>
        </div>
      `;
    } else {
      quickStatsEl.innerHTML = `
        <label style="font-size:.75rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:1px; display:block; margin-bottom:16px; margin-top: 10px;">ESTADÍSTICAS RÁPIDAS ${titleLabel}</label>
        <div style="display:flex; gap:12px">
          <div style="flex:1; background:rgba(255,255,255,0.03); backdrop-filter: blur(10px); padding:20px; border-radius:20px; border:1px solid rgba(255,255,255,0.08); box-shadow: 0 8px 32px rgba(0,0,0,0.2);">
            <p style="font-size:0.75rem; color:var(--text-secondary); margin-bottom:6px; font-weight: 500;">Tasa de Cierre</p>
            <p style="font-size:1.8rem; font-weight:800; color:var(--text-primary); margin:0">${tasaDeCierre}%</p>
            <span style="font-size:0.65rem; color:var(--primary); font-weight:700; text-transform: uppercase;">${timeLabel}</span>
          </div>
          <div style="flex:1; background:rgba(255,255,255,0.03); backdrop-filter: blur(10px); padding:20px; border-radius:20px; border:1px solid rgba(255,255,255,0.08); box-shadow: 0 8px 32px rgba(0,0,0,0.2);">
            <p style="font-size:0.75rem; color:var(--text-secondary); margin-bottom:6px; font-weight: 500;">Comisiones Est.</p>
            <p style="font-size:1.8rem; font-weight:800; color:#3b82f6; margin:0">$${comisionesEstimadas.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</p>
            <span style="font-size:0.65rem; color:var(--text-muted); font-weight:700; text-transform: uppercase;">Proyectadas</span>
          </div>
        </div>
      `;
    }
  }

  // —— Rank Banner in Rendimiento tab ———————————————————————————————
  const rankBannerRend = document.getElementById('rank-banner-rendimiento');
  const isCallCenter = user && window.isSoloCallCenter(user);
  if (rankBannerRend) {
    if (isStrictTecnico || isCallCenter) {
      rankBannerRend.style.display = 'none';
    } else {
      const rankData = computeUserRank(user.id, activeUnit, db);
      if (rankData) {
        rankBannerRend.innerHTML = buildRankBannerHTML(rankData, 'rank-prog-bar-r');
        requestAnimationFrame(() => {
          setTimeout(() => {
            const bar = document.getElementById('rank-prog-bar-r');
            if (bar) bar.style.width = bar.dataset.w + '%';
          }, 120);
        });
      }
    }
  }

  window.rendimientoChartInstance = new Chart(ctx.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: [isStrictTecnico ? 'Completadas' : 'Ventas', isStrictTecnico ? 'Pendientes' : 'En Proceso'],
      datasets: [
        {
          data: [closedMonth, pendientes],
          backgroundColor: ['#3b82f6', '#334155'],
          hoverBackgroundColor: ['#60a5fa', '#475569'],
          borderWidth: 0,
          hoverOffset: 8
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '75%',
      layout: {
        padding: 10
      },
      plugins: {
        legend: { 
          display: true,
          position: 'bottom',
          labels: { 
            color: document.body.classList.contains('dark-theme') ? '#e2e8f0' : '#64748b', 
            usePointStyle: true,
            pointStyle: 'circle',
            font: { family: 'Inter', size: 12, weight: '600' },
            padding: 20
          } 
        },
        tooltip: {
          backgroundColor: 'rgba(0,0,0,0.8)',
          titleFont: { size: 13, weight: 'bold' },
          bodyFont: { size: 13 },
          padding: 12,
          cornerRadius: 12,
          displayColors: true
        }
      }
    }
  });
}

// \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
//  CALL CENTER \u2014 Stats header
// \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
async function renderCCStats(user, screen) {
  let prospectos = [];
  try {
    const res = await fetch(`/api/cc-prospectos?operador_id=${encodeURIComponent(user.id)}`);
    if (res.ok) prospectos = await res.json();
  } catch(_) {}

  const now   = new Date();
  const thisM = now.getMonth();
  const thisY = now.getFullYear();

  const thisMonth = prospectos.filter(p => {
    const d = new Date(p.fecha_creacion || p.fecha_gestion || '');
    return d.getMonth() === thisM && d.getFullYear() === thisY;
  });

  const asignados = thisMonth.length;
  const aceptados = thisMonth.filter(p => p.estado === 'aceptado').length;
  const rechazados= thisMonth.filter(p => p.estado === 'rechazado').length;

  const statsEl = document.getElementById('dash-stats');
  if (statsEl) {
    statsEl.innerHTML = `
      <div class="stat-chip">
        <div class="stat-num">${asignados}</div>
        <div class="stat-label">Asignados</div>
      </div>
      <div class="stat-chip">
        <div class="stat-num" style="color:#22c55e">${aceptados}</div>
        <div class="stat-label">Aceptados</div>
      </div>
      <div class="stat-chip">
        <div class="stat-num" style="color:#ef4444">${rechazados}</div>
        <div class="stat-label">Rechazados</div>
      </div>
    `;
  }

  const listEl  = document.getElementById('deals-list');
  const countEl = document.getElementById('deals-count');
  if (countEl) countEl.textContent = `${asignados} este mes`;
  if (listEl) {
    const pendientes = prospectos.filter(p => p.estado === 'pendiente' || !p.estado);
    if (pendientes.length > 0) {
      listEl.innerHTML = `
        <div style="background:rgba(0,245,212,0.06);border:1px solid rgba(0,245,212,0.2);border-radius:16px;padding:16px;text-align:center;">
          <p style="font-size:28px;font-weight:900;color:var(--primary);margin:0;">${pendientes.length}</p>
          <p style="font-size:11px;color:var(--text-secondary);font-weight:700;text-transform:uppercase;letter-spacing:0.1em;margin:4px 0 12px;">Prospectos pendientes hoy</p>
          <button id="btn-go-cc" style="background:var(--primary);color:black;border:none;border-radius:12px;padding:12px 24px;font-size:13px;font-weight:900;cursor:pointer;">\uD83C\uDFA7 Ir al m\u00F3dulo Call Center</button>
        </div>`;
      setTimeout(() => {
        const btn = document.getElementById('btn-go-cc');
        if (btn) btn.addEventListener('click', () => navigate('call-center'));
      }, 0);
    } else {
      listEl.innerHTML = `
        <div class="empty-state">
          <div style="font-size:3rem;margin-bottom:8px;">\u2705</div>
          <h3>\u00A1Todo al d\u00EDa!</h3>
          <p>No tienes prospectos pendientes por gestionar.</p>
        </div>`;
    }

    // AHORA AGREGAR LOS PROYECTOS DEL PIPELINE RENEW WATER (ROUND ROBIN)
    try {
      const { STAGE_CONFIG, formatDate } = await import('../api.js');
      // Import getDealsByUser explicitly since we need to call it here
      const { getDealsByUser } = await import('../api.js');
      // Fetch deals across ALL pipelines by passing null as the second argument
      const pipelineDeals = await getDealsByUser(user.id, null);
      
      if (pipelineDeals && pipelineDeals.length > 0) {
        const headerHtml = `<h3 style="font-size:13px; font-weight:800; color:var(--text-secondary); text-transform:uppercase; margin:24px 0 12px; letter-spacing:1px;">Proyectos Asignados</h3>`;
        
        const dealsHtml = pipelineDeals.map(deal => {
          const cfg = STAGE_CONFIG[deal.etapa] || { label: deal.etapa, badge: 'badge-gray' };
          const accentMap = {
            'badge-blue': '#3b82f6', 'badge-purple': '#8b5cf6', 'badge-green': '#059669', 'badge-teal': '#0d9488',
            'badge-orange': '#f59e0b', 'badge-gray': '#94a3b8', 'badge-yellow': '#d97706', 'badge-red': '#ef4444'
          };
          const accent = accentMap[cfg.badge] || 'var(--primary)';
          const percentage = deal.total_fases > 0 ? Math.round((deal.fase_orden / deal.total_fases) * 100) : 0;

          return `
            <div class="deal-card ${deal.is_locked || deal.etapa === 'Completado' ? 'deal-locked' : ''}" style="--card-accent:${accent}" data-id="${deal.id}" data-completed="${deal.etapa === 'Completado'}">
              <div class="deal-card-top">
                <div class="deal-client-name" style="display:flex; align-items:center; gap:6px">
                  ${deal.nombre_cliente}
                  ${deal.is_locked ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="color:var(--text-muted)"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>' : ''}
                </div>
                <span class="badge ${cfg.badge}">${cfg.label}</span>
              </div>
              <div class="deal-progress-wrap">
                <div class="deal-progress-info">
                  <span style="display:flex; align-items:center; gap:4px">
                    ${deal.etapa === 'Completado' ? '<span style="font-size:0.6rem; color:var(--text-muted); font-weight:700; text-transform:uppercase">\u2705 Proyecto cerrado</span>' : deal.is_locked ? `<span style="font-size:0.6rem; color:var(--text-muted); font-weight:700; text-transform:uppercase">Esperando a ${deal.rol_fase}</span>` : 'Progreso'}
                  </span>
                  <span class="deal-progress-percentage">${percentage}%</span>
                </div>
                <div class="deal-progress-bg">
                  <div class="deal-progress-bar" style="width:${percentage}%; background:${accent}; opacity:${deal.is_locked ? '0.4' : '1'}"></div>
                </div>
              </div>
              <div class="deal-card-bottom">
                <div class="deal-date">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/>
                    <line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                  </svg>
                  ${formatDate(deal.fecha)}
                </div>
                <svg class="deal-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="9 18 15 12 9 6"/>
                </svg>
              </div>
            </div>`;
        }).join('');

        listEl.innerHTML += headerHtml + dealsHtml;

        // Add event listeners for the new deals
        listEl.querySelectorAll('.deal-card').forEach(card => {
          card.addEventListener('click', () => {
            if (card.dataset.completed === 'true') {
              import('../components/toast.js').then(({showToast}) => showToast('Proyecto cerrado.', 'info'));
              return;
            }
            import('../app.js').then(({navigate}) => navigate('detail', card.dataset.id));
          });
        });
      }
    } catch(err) {
      console.warn("No se pudieron cargar los proyectos de pipeline para Call Center:", err);
    }
  }
}

// \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
//  CALL CENTER \u2014 Mi Rendimiento: tasa de aceptaci\u00F3n del mes
// \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
async function initCCRendimientoChart(user) {
  const ctx = document.getElementById('rendimientoChart');
  if (!ctx) return;

  let prospectos = [];
  try {
    const res = await fetch(`/api/cc-prospectos?operador_id=${encodeURIComponent(user.id)}`);
    if (res.ok) prospectos = await res.json();
  } catch(_) {}

  const now          = new Date();
  const currentMonth = now.getMonth();
  const currentYear  = now.getFullYear();
  const daysInMonth  = new Date(currentYear, currentMonth + 1, 0).getDate();

  // Daily buckets
  const aceptadosByDay = new Array(daysInMonth).fill(0);
  const totalByDay     = new Array(daysInMonth).fill(0);
  const labels         = Array.from({ length: daysInMonth }, (_, i) => (i + 1).toString());

  let totalAceptados = 0;
  let totalMes       = 0;

  prospectos.forEach(p => {
    const ref = p.fecha_gestion || p.fecha_creacion;
    if (!ref) return;
    const d = new Date(ref);
    if (d.getMonth() !== currentMonth || d.getFullYear() !== currentYear) return;
    const day = d.getDate() - 1;
    totalByDay[day]++;
    totalMes++;
    if (p.estado === 'aceptado') {
      aceptadosByDay[day]++;
      totalAceptados++;
    }
  });

  // Acceptance rate % per day
  const pctByDay = totalByDay.map((t, i) => t > 0 ? Math.round((aceptadosByDay[i] / t) * 100) : null);

  const tasaMes  = totalMes > 0 ? Math.round((totalAceptados / totalMes) * 100) : 0;
  const rechazados = totalMes - totalAceptados;

  // Quick stats
  const quickStatsEl = document.getElementById('rendimiento-quick-stats');
  if (quickStatsEl) {
    quickStatsEl.innerHTML = `
      <label style="font-size:.75rem;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;display:block;margin-bottom:12px;margin-top:10px;">\uD83D\uDCCA ESTAD\u00CDSTICAS DEL MES</label>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;">
        <div style="background:rgba(255,255,255,0.03); backdrop-filter: blur(8px); padding:14px;border-radius:16px;border:1px solid rgba(255,255,255,0.08);text-align:center;box-shadow:0 4px 15px rgba(0,0,0,0.1)">
          <p style="font-size:.68rem;color:var(--text-secondary);margin-bottom:4px;font-weight:500;">Tasa Aceptaci\u00F3n</p>
          <p style="font-size:1.4rem;font-weight:900;color:var(--primary);margin:0">${tasaMes}%</p>
          <span style="font-size:.55rem;color:var(--primary);font-weight:700;text-transform:uppercase;">Este Mes</span>
        </div>
        <div style="background:rgba(34,197,94,0.05); backdrop-filter: blur(8px); padding:14px;border-radius:16px;border:1px solid rgba(34,197,94,0.15);text-align:center;box-shadow:0 4px 15px rgba(0,0,0,0.1)">
          <p style="font-size:.68rem;color:var(--text-secondary);margin-bottom:4px;font-weight:500;">Aceptados</p>
          <p style="font-size:1.4rem;font-weight:900;color:#22c55e;margin:0">${totalAceptados}</p>
          <span style="font-size:.55rem;color:#22c55e;font-weight:700;text-transform:uppercase;">Leads</span>
        </div>
        <div style="background:rgba(239,68,68,0.05); backdrop-filter: blur(8px); padding:14px;border-radius:16px;border:1px solid rgba(239,68,68,0.15);text-align:center;box-shadow:0 4px 15px rgba(0,0,0,0.1)">
          <p style="font-size:.68rem;color:var(--text-secondary);margin-bottom:4px;font-weight:500;">Rechazados</p>
          <p style="font-size:1.4rem;font-weight:900;color:#ef4444;margin:0">${rechazados}</p>
          <span style="font-size:.55rem;color:#ef4444;font-weight:700;text-transform:uppercase;">No Calificados</span>
        </div>
      </div>
    `;
  }

  window.rendimientoChartInstance = new Chart(ctx.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: ['Aceptados', 'Rechazados'],
      datasets: [
        {
          data: [totalAceptados, rechazados],
          backgroundColor: ['#00f5d4', '#ef4444'],
          hoverBackgroundColor: ['#2dd4bf', '#f87171'],
          borderWidth: 0,
          hoverOffset: 8
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '75%',
      layout: {
        padding: 10
      },
      plugins: {
        legend: { 
          display: true,
          position: 'bottom',
          labels: { 
            color: document.body.classList.contains('dark-theme') ? '#e2e8f0' : '#64748b',
            pointStyle: 'circle',
            usePointStyle: true,
            font: { family: 'Inter', size: 12, weight: '600' } 
          } 
        },
        tooltip: {
          backgroundColor: 'rgba(0,0,0,0.8)',
          titleFont: { size: 13, weight: 'bold' },
          bodyFont: { size: 13 },
          padding: 12,
          cornerRadius: 12,
          displayColors: true
        }
      }
    }
  });
}

// \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
//  CALL CENTER \u2014 Leaderboard: ranking operadores CC del mes
// \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
async function initCCLeaderboardChart(user) {
  const ctx = document.getElementById('leaderboardChart');
  const tab = document.getElementById('tab-leaderboard');
  if (!ctx) return;

  // Fetch ALL prospectos (no filter by operator) \u2014 need full list for ranking
  let prospectos = [];
  try {
    const res = await fetch('/api/cc-prospectos');
    if (res.ok) prospectos = await res.json();
  } catch(_) {}

  const now          = new Date();
  const currentMonth = now.getMonth();
  const currentYear  = now.getFullYear();

  // Filter to this month
  const mesData = prospectos.filter(p => {
    const ref = p.fecha_gestion || p.fecha_creacion;
    if (!ref) return false;
    const d = new Date(ref);
    const juneFirst = new Date('2026-06-01T00:00:00');
    return d >= juneFirst;
  });

  // Aggregate by operator
  const opMap = {}; // { operador_nombre: { aceptados, rechazados, total } }
  mesData.forEach(p => {
    const name = p.operador_nombre || 'Sin asignar';
    if (!opMap[name]) opMap[name] = { aceptados: 0, rechazados: 0, total: 0, isMe: p.operador_id === user.id };
    opMap[name].total++;
    if (p.estado === 'aceptado')  opMap[name].aceptados++;
    if (p.estado === 'rechazado') opMap[name].rechazados++;
  });

  const sorted = Object.entries(opMap)
    .map(([name, v]) => ({ name, ...v, tasa: v.total > 0 ? Math.round((v.aceptados / v.total) * 100) : 0 }))
    .sort((a, b) => b.aceptados - a.aceptados)
    .slice(0, 8);

  if (sorted.length === 0) {
    if (tab) tab.innerHTML = `
      <h3 style="font-size:1.1rem;color:var(--text-primary);margin-bottom:12px;">\uD83C\uDFC6 Top Call Center \u2014 Mes Actual</h3>
      <div style="background:var(--surface-alt);padding:40px;border-radius:16px;border:1px solid var(--border);text-align:center;opacity:0.5;">
        <p style="font-size:2rem;">\uD83D\uDCEB</p>
        <p style="margin:8px 0 0;font-size:13px;color:var(--text-secondary);">Sin datos este mes</p>
      </div>`;
    return;
  }

  // Replace chart container with rich HTML leaderboard
  const monthName = now.toLocaleDateString('en-US', { month: 'long' });
  if (tab) tab.innerHTML = `
    <h3 style="font-size:1.1rem;color:var(--text-primary);margin-bottom:4px;">\uD83C\uDFC6 Top Call Center</h3>
    <p style="font-size:.75rem;color:var(--text-muted);margin-bottom:16px;text-transform:capitalize;">Desde Junio 2026</p>
    <div id="cc-leaderboard-list" style="display:flex;flex-direction:column;gap:10px;"></div>
  `;

  const medals = ['\uD83E\uDD47', '\uD83E\uDD48', '\uD83E\uDD49'];
  const listEl  = document.getElementById('cc-leaderboard-list');
  if (!listEl) return;

  sorted.forEach((op, i) => {
    const isMe   = op.isMe;
    const medal  = medals[i] || `<span style="font-size:.8rem;font-weight:900;color:var(--text-muted);">#${i+1}</span>`;
    const bar    = op.total > 0 ? (op.aceptados / sorted[0].aceptados) * 100 : 0;

    listEl.insertAdjacentHTML('beforeend', `
      <div style="background:${isMe ? 'rgba(0,245,212,0.06)' : 'var(--surface-alt)'};border:1.5px solid ${isMe ? 'rgba(0,245,212,0.3)' : 'var(--border)'};border-radius:16px;padding:14px 16px;">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
          <span style="font-size:1.2rem;width:24px;text-align:center;flex-shrink:0;">${medal}</span>
          <div style="flex:1;overflow:hidden;">
            <p style="font-size:.85rem;font-weight:800;color:${isMe ? 'var(--primary)' : 'var(--text-primary)'};margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              ${op.name}${isMe ? ' <span style="font-size:.65rem;opacity:.7;">(T\u00FA)</span>' : ''}
            </p>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <p style="font-size:1rem;font-weight:900;color:#22c55e;margin:0;">${op.aceptados}</p>
            <p style="font-size:.6rem;color:var(--text-muted);margin:0;font-weight:700;">aceptados</p>
          </div>
        </div>
        <!-- Bar -->
        <div style="height:4px;background:var(--border);border-radius:2px;overflow:hidden;margin-bottom:6px;">
          <div style="height:100%;width:${bar}%;background:${isMe ? 'var(--primary)' : '#0d9488'};border-radius:2px;transition:width .6s ease;"></div>
        </div>
        <!-- Mini stats -->
        <div style="display:flex;gap:12px;">
          <span style="font-size:.65rem;color:#22c55e;font-weight:700;">\u2705 ${op.aceptados} ac.</span>
          <span style="font-size:.65rem;color:#ef4444;font-weight:700;">\u274C ${op.rechazados} rej.</span>
          <span style="font-size:.65rem;color:var(--primary);font-weight:700;">\uD83D\uDCC8 ${op.tasa}% tasa</span>
        </div>
      </div>
    `);
  });

  // Dummy chart instance to avoid re-init
  window.leaderboardChartInstance = true;
}


async function initLeaderboardChart(user) {
  const tab = document.getElementById('tab-leaderboard');
  if (!tab) return;

  const workers = await getAdminWorkers();
  const db = getDB();
  const allProjects = db.Proyectos_Dinamicos || [];
  const activeUnit = localStorage.getItem('active_unit') || 'Renew Solar';
  const activeKey = activeUnit.toLowerCase().replace('renew', '').trim(); // 'solar', 'water', 'home'
  const pipeline = (db.Admin_Pipelines || []).find(pip => {
    const pNom = (pip.nombre || '').toLowerCase();
    return pNom === activeUnit.toLowerCase() || (activeKey && pNom.includes(activeKey));
  });

  const isTecnico = user && window.getUserRoles(user).some(r => /t[eéÉ]cn[io]co/i.test(r));
  const isVendedor = user && window.getUserRoles(user).some(r => ['vendedor', 'representante de ventas', 'asesor', 'manager de ventas', 'supervisor', 'supervisión', 'project manager'].includes(r));
  const isStrictTecnico = isTecnico && window.getUserRoles(user).every(r => /t[eéÉ]cn[io]co/i.test(r));
  const isCallCenter = user && window.isSoloCallCenter(user);

  // ── Month Filter State ──────────────────────────────────────────
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1; // 1-12
  const curMonthKey = `${curYear}-${String(curMonth).padStart(2, '0')}`;

  if (window.lbMonthFilter === undefined) {
    window.lbMonthFilter = curMonthKey; // Default to current month
  }

  const monthNames = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];

  const parseSafeDate = (raw) => {
    if (!raw) return null;
    let str = String(raw).trim();
    if (/^\d{4}\s\d{2}\s\d{2}/.test(str)) str = str.replace(/\s/g, '-');
    if (str.includes(' ') && !str.includes('T')) str = str.replace(' ', 'T');
    if (!str.includes('T')) str += 'T12:00:00';
    let d = new Date(str);
    if (isNaN(d.getTime())) {
      const parts = String(raw).split(/[\/\-]/);
      if (parts.length === 3) {
        if (parseInt(parts[0]) > 12) {
          d = new Date(`${parts[2]}-${parts[1]}-${parts[0]}T12:00:00`);
        } else {
          d = new Date(`${parts[2]}-${parts[0]}-${parts[1]}T12:00:00`);
        }
      }
    }
    return isNaN(d.getTime()) ? null : d;
  };

  const projectCountByUserId = {};
  window.lbLocationFilter = 'General';

  allProjects.forEach(p => {
    // Filtrar por unidad activa
    if (pipeline) {
      if (String(p.pipeline_id) !== String(pipeline.id)) return;
    } else if (activeKey) {
      const pPip = (db.Admin_Pipelines || []).find(pip => String(pip.id) === String(p.pipeline_id));
      const pPipNom = (pPip?.nombre || '').toLowerCase();
      if (!pPipNom.includes(activeKey)) return;
    }
    
    const cli = (db.Clientes_Maestro || []).find(c => String(c.id) === String(p.cliente_id)) || {};
    if (cli.macro_estado === 'Declinado' || p.estado === 'Declinado') return;

    // ── Month Filter Check ───────────────────────────────────────
    if (window.lbMonthFilter && window.lbMonthFilter !== 'all') {
      const pDateRaw = p.fecha_cierre || p.fecha || p.created_at || cli.fecha_cierre || cli.fecha_conversion || cli.fecha || cli.fecha_inicio || cli.fecha_registro || cli.created_at;
      const pDate = parseSafeDate(pDateRaw);
      if (!pDate) return; // Exclude records without valid dates from month filter
      const pYear = pDate.getFullYear();
      const pMonth = pDate.getMonth() + 1;
      const pKey = `${pYear}-${String(pMonth).padStart(2, '0')}`;
      if (pKey !== window.lbMonthFilter) return;
    }

    if (isStrictTecnico) {
      const isFinished = isProjectFinished(p, db);
      if (!isFinished) return;
      const targetUserId = p.tecnico_id;
      if (targetUserId) {
        projectCountByUserId[targetUserId] = (projectCountByUserId[targetUserId] || 0) + 1;
      }
    } else {
      // Solo contar proyectos FINALIZADOS como ventas (misma lógica que el Kanban)
      const isFinished = isProjectFinished(p, db);
      if (!isFinished) return;

      // Asignar venta al representante
      let repId = (cli.vendedor_asignado_id || '').split(',')[0].trim() 
               || (cli.responsable_id || '').split(',')[0].trim() 
               || (cli.creador_id || '').split(',')[0].trim() 
               || (p.responsable_id || '').split(',')[0].trim() 
               || (p.asignado_a || '').split(',')[0].trim() 
               || (p.creador_id || '').split(',')[0].trim();

      // Si repId viene como nombre o no coincide con UUID, buscar por nombre
      if (!repId || !workers.some(w => String(w.id) === String(repId))) {
        const repName = (cli.vendedor_asignado_nombre || repId || '').trim().toLowerCase();
        if (repName) {
          const match = workers.find(w => `${w.nombre || ''} ${w.apellido || ''}`.trim().toLowerCase() === repName || (w.nombre || '').toLowerCase() === repName);
          if (match) repId = match.id;
        }
      }

      if (repId) {
        projectCountByUserId[repId] = (projectCountByUserId[repId] || 0) + 1;
      }
    }
  });

  // Manager de Venta: por defecto ve el ranking de su equipo
  const isSupLb = window.isSupervisorUser(user);
  if (isSupLb && !window.lbScopeFilter) window.lbScopeFilter = 'equipo';
  const lbTeamIds = new Set([...window.getTeamIds(user), String(user.id)]);
  const lbOnlyTeam = isSupLb && window.lbScopeFilter === 'equipo';

  const leaderboardData = [];
  workers.forEach(w => {
    if (lbOnlyTeam && !lbTeamIds.has(String(w.id))) return;
    const count = projectCountByUserId[w.id] || 0;
    const isWHighRole = window.getUserRoles(w).some(r => ['admin', 'administrador', 'ceo'].includes(r));
    const hasUnitAccess = isWHighRole || (w.unidades && w.unidades.some(u => u.toLowerCase() === activeUnit.toLowerCase() || activeUnit.toLowerCase().includes(u.toLowerCase().replace('renew ', '').trim())));
    
    const isWTecnico = window.getUserRoles(w).some(r => /t[eé]cn[io]co/i.test(r));
    const isWVendedor = window.getUserRoles(w).some(r => r.includes('vendedor') || r.includes('representante'));
    const isWCall = window.getUserRoles(w).some(r => r.includes('call'));

    if (window.lbLocationFilter === 'Ciudad' && user.sede) {
        const wSede = (w.sede || '').toLowerCase();
        const uSede = (user.sede || '').toLowerCase();
        if (wSede !== uSede) return; // Skip if city doesn't match
    }

    let shouldInclude = false;
    if (lbOnlyTeam) {
        shouldInclude = true;
    } else if (isStrictTecnico) {
        shouldInclude = isWTecnico || w.id === user.id;
    } else if (isCallCenter) {
        shouldInclude = isWCall || w.id === user.id;
    } else {
        shouldInclude = isWVendedor || w.id === user.id;
    }

    if (count > 0 || (hasUnitAccess && shouldInclude)) {
      leaderboardData.push({
        id: w.id,
        name: `${w.nombre || ''} ${w.apellido || ''}`.trim() || 'Usuario',
        firstName: w.nombre || 'Usuario',
        sales: count,
        foto: w.foto || '',
        initials: ((w.nombre ? w.nombre[0] : 'U') + (w.apellido ? w.apellido[0] : '')).toUpperCase(),
        isMe: w.id === user.id
      });
    }
  });

  leaderboardData.sort((a, b) => b.sales - a.sales);
  const maxSales = leaderboardData.length > 0 ? leaderboardData[0].sales : 1;

  // ── Month Filter Helper & Options ─────────────────────────
  window.setLeaderboardMonth = (val) => {
    window.lbMonthFilter = val;
    initLeaderboardChart(getCurrentUser());
  };

  window.toggleLbMonthDropdown = () => {
    const menu = document.getElementById('lb-month-menu');
    const chevron = document.getElementById('lb-month-chevron');
    const btn = document.getElementById('lb-month-trigger-btn');
    if (!menu) return;
    const isHidden = menu.style.display === 'none' || menu.style.display === '';
    if (isHidden) {
      menu.style.display = 'block';
      menu.style.animation = 'lbDropdownScaleIn 0.22s cubic-bezier(0.16,1,0.3,1) forwards';
      if (chevron) chevron.style.transform = 'rotate(180deg)';
      if (btn) {
        btn.style.borderColor = 'var(--primary)';
        btn.style.boxShadow = '0 0 14px rgba(0,223,191,0.22)';
      }
    } else {
      menu.style.display = 'none';
      if (chevron) chevron.style.transform = 'rotate(0deg)';
      if (btn) {
        btn.style.borderColor = 'rgba(0,223,191,0.25)';
        btn.style.boxShadow = '0 2px 8px rgba(0,0,0,0.06)';
      }
    }
  };

  window.selectLbMonth = (val) => {
    const menu = document.getElementById('lb-month-menu');
    if (menu) menu.style.display = 'none';
    window.setLeaderboardMonth(val);
  };

  if (!window._lbDropdownDocClickBound) {
    window._lbDropdownDocClickBound = true;
    document.addEventListener('click', (e) => {
      const wrapper = document.getElementById('lb-month-dropdown-wrapper');
      const menu = document.getElementById('lb-month-menu');
      const chevron = document.getElementById('lb-month-chevron');
      const btn = document.getElementById('lb-month-trigger-btn');
      if (wrapper && menu && !wrapper.contains(e.target)) {
        menu.style.display = 'none';
        if (chevron) chevron.style.transform = 'rotate(0deg)';
        if (btn) {
          btn.style.borderColor = 'rgba(0,223,191,0.25)';
          btn.style.boxShadow = '0 2px 8px rgba(0,0,0,0.06)';
        }
      }
    });
  }

  let selectedMonthText = 'Histórico Completo';
  if (window.lbMonthFilter && window.lbMonthFilter !== 'all') {
    const [y, m] = window.lbMonthFilter.split('-').map(Number);
    const isCurrent = window.lbMonthFilter === curMonthKey;
    selectedMonthText = `${monthNames[m - 1]} ${y}${isCurrent ? ' (Mes Actual)' : ''}`;
  }

  const dropdownItemsHTML = [];
  for (let m = 1; m <= 12; m++) {
    const key = `${curYear}-${String(m).padStart(2, '0')}`;
    const isCurrent = key === curMonthKey;
    const isSelected = window.lbMonthFilter === key;
    const label = `${monthNames[m - 1]} ${curYear}`;
    dropdownItemsHTML.push(`
      <button type="button" onclick="window.selectLbMonth('${key}')" class="lb-month-menu-item ${isSelected ? 'active' : ''}">
        <span style="display:flex; align-items:center; gap:8px;">
          <i class="fa-regular fa-calendar" style="font-size:0.75rem; opacity:${isSelected ? '1' : '0.5'};"></i>
          <span>${label}</span>
        </span>
        <span style="display:flex; align-items:center; gap:6px;">
          ${isCurrent ? '<span style="font-size:0.62rem; background:rgba(0,223,191,0.18); color:var(--primary); padding:1px 6px; border-radius:99px; font-weight:800; letter-spacing:0.3px;">Actual</span>' : ''}
          ${isSelected ? '<i class="fa-solid fa-check" style="font-size:0.72rem; color:var(--primary);"></i>' : ''}
        </span>
      </button>
    `);
  }

  const isAllSelected = window.lbMonthFilter === 'all';
  dropdownItemsHTML.push(`
    <div style="height:1px; background:var(--border); margin:4px 0;"></div>
    <button type="button" onclick="window.selectLbMonth('all')" class="lb-month-menu-item ${isAllSelected ? 'active' : ''}">
      <span style="display:flex; align-items:center; gap:8px;">
        <i class="fa-solid fa-layer-group" style="font-size:0.75rem; opacity:${isAllSelected ? '1' : '0.5'};"></i>
        <span>Histórico Completo</span>
      </span>
      ${isAllSelected ? '<i class="fa-solid fa-check" style="font-size:0.72rem; color:var(--primary);"></i>' : ''}
    </button>
  `);

  window.setLeaderboardScope = (val) => {
    window.lbScopeFilter = val;
    initLeaderboardChart(getCurrentUser());
  };
  const scopeToggleHTML = isSupLb ? `
    <div style="display:inline-flex; padding:3px; gap:3px; background:var(--surface-alt); border:1px solid var(--border); border-radius:12px;">
      ${[['equipo', 'Mi equipo'], ['general', 'General']].map(([k, label]) => `
        <button type="button" onclick="window.setLeaderboardScope('${k}')" style="padding:6px 14px; border:none; border-radius:9px; font-size:0.75rem; font-weight:800; cursor:pointer; ${window.lbScopeFilter === k ? 'background:var(--surface); color:var(--primary); box-shadow:0 1px 4px rgba(0,0,0,.08);' : 'background:transparent; color:var(--text-muted);'}">${label}</button>`).join('')}
    </div>` : '';

  const monthDropdownHTML = `
    <style>
      @keyframes lbDropdownScaleIn {
        from {
          opacity: 0;
          transform: translateY(-8px) scale(0.96);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }
      .lb-month-menu-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        padding: 8px 12px;
        border-radius: 10px;
        border: none;
        background: transparent;
        color: var(--text-primary);
        font-size: 0.82rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
        text-align: left;
        box-sizing: border-box;
      }
      .lb-month-menu-item:hover {
        background: rgba(0, 223, 191, 0.08);
        color: var(--primary);
        transform: translateX(2px);
      }
      .lb-month-menu-item.active {
        background: rgba(0, 223, 191, 0.14);
        color: var(--primary);
        font-weight: 800;
      }
      #lb-month-menu::-webkit-scrollbar {
        width: 5px;
      }
      #lb-month-menu::-webkit-scrollbar-thumb {
        background: rgba(255,255,255,0.15);
        border-radius: 99px;
      }
    </style>
    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
      ${scopeToggleHTML}
      <label style="font-size:0.72rem; font-weight:800; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.8px;">Mes:</label>
      <div style="position:relative;" id="lb-month-dropdown-wrapper">
        <button type="button" onclick="window.toggleLbMonthDropdown()" id="lb-month-trigger-btn" style="display:flex; align-items:center; gap:8px; background:var(--surface-alt); color:var(--text-primary); border:1px solid rgba(0,223,191,0.25); padding:7px 14px; border-radius:12px; font-size:0.82rem; font-weight:700; cursor:pointer; outline:none; transition:all 0.2s cubic-bezier(0.16,1,0.3,1); box-shadow:0 2px 8px rgba(0,0,0,0.06);">
          <i class="fa-regular fa-calendar-days" style="color:var(--primary); font-size:0.85rem;"></i>
          <span id="lb-month-selected-label">${selectedMonthText}</span>
          <i class="fa-solid fa-chevron-down" id="lb-month-chevron" style="font-size:0.7rem; color:var(--text-muted); transition:transform 0.25s cubic-bezier(0.16,1,0.3,1); margin-left:3px;"></i>
        </button>
        
        <div id="lb-month-menu" style="display:none; position:absolute; right:0; top:calc(100% + 6px); width:220px; max-height:280px; overflow-y:auto; background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:6px; box-shadow:0 14px 35px rgba(0,0,0,0.35); z-index:100; backdrop-filter:blur(14px);">
          <div style="padding:4px 8px 6px; font-size:0.68rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); letter-spacing:0.06em; border-bottom:1px solid var(--border); margin-bottom:4px; display:flex; align-items:center; justify-content:space-between;">
            <span>Período</span>
            <span style="font-size:0.62rem; color:var(--primary);">${curYear}</span>
          </div>
          ${dropdownItemsHTML.join('')}
        </div>
      </div>
    </div>
  `;

  let subLabel = `${activeUnit} · Histórico Completo`;
  if (window.lbMonthFilter && window.lbMonthFilter !== 'all') {
    const [y, m] = window.lbMonthFilter.split('-').map(Number);
    subLabel = `${activeUnit} · ${monthNames[m - 1]} ${y}`;
  }

  // Empty state
  if (leaderboardData.length === 0) {
    tab.innerHTML = `
      <div style="margin-bottom:20px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:12px;">
          <h2 style="font-size:1.2rem;font-weight:900;color:var(--text-primary);margin:0;">\uD83C\uDFC6 ${isStrictTecnico ? 'Tabla de Posiciones' : t('lb_title')}</h2>
          ${monthDropdownHTML}
        </div>
        <p style="text-align:center;font-size:.78rem;color:var(--text-muted);margin:0;">${subLabel}</p>
      </div>
      <div style="text-align:center;padding:40px 20px; background:var(--surface-alt); border-radius:20px; border:1px solid var(--border);">
        <div style="font-size:3rem;margin-bottom:16px;opacity:.3;">\uD83D\uDCEB</div>
        <h3 style="color:var(--text-primary);font-size:1.1rem;margin:0 0 6px;">${t('lb_title')}</h3>
        <p style="color:var(--text-muted);font-size:.85rem;margin:0 0 16px;">No hay registros de ventas para el mes seleccionado (${subLabel}).</p>
        <button onclick="window.setLeaderboardMonth('${curMonthKey}')" style="background:var(--primary); color:#0f172a; border:none; padding:8px 16px; border-radius:10px; font-weight:800; font-size:0.8rem; cursor:pointer;">Ver Mes Actual</button>
      </div>`;
    return;
  }

  // —— Avatar helper ——
  const avatar = (obj, sz, ring = '') => {
    const ringStyle = ring ? `padding:3px;background:${ring};` : '';
    if (obj.foto) {
      return `<div style="border-radius:50%;${ringStyle}flex-shrink:0;"><img src="${obj.foto}" style="width:${sz}px;height:${sz}px;border-radius:50%;object-fit:cover;display:block;border:2px solid rgba(0,0,0,0.2);"></div>`;
    }
    const colors = ['#6366f1','#0ea5e9','#f59e0b','#ef4444','#8b5cf6','#14b8a6','#ec4899','#f97316'];
    const bg = colors[obj.initials.charCodeAt(0) % colors.length];
    return `<div style="border-radius:50%;${ringStyle}flex-shrink:0;"><div style="width:${sz}px;height:${sz}px;border-radius:50%;background:linear-gradient(135deg,${bg},${bg}cc);display:flex;align-items:center;justify-content:center;font-weight:900;color:white;font-size:${Math.round(sz * 0.38)}px;letter-spacing:-0.5px;border:2px solid rgba(255,255,255,0.15);">${obj.initials}</div></div>`;
  };

  // —— Podium config ——
  const medals = [
    { emoji: '\uD83D\uDC51', gradient: 'linear-gradient(135deg,#fef08a,#eab308)', glow: 'rgba(234,179,8,0.5)', color: '#eab308', textColor: '#fde047', height: 110, avatarSize: 72 },
    { emoji: '\uD83E\uDD48', gradient: 'linear-gradient(135deg,#e2e8f0,#94a3b8)', glow: 'rgba(148,163,184,0.4)', color: '#94a3b8', textColor: '#cbd5e1', height: 80, avatarSize: 58 },
    { emoji: '\uD83E\uDD49', gradient: 'linear-gradient(135deg,#fcd34d,#b45309)', glow: 'rgba(180,83,9,0.4)', color: '#b45309', textColor: '#fbbf24', height: 60, avatarSize: 58 }
  ];
  const podiumOrder = [1, 0, 2]; // 2nd, 1st, 3rd visual order
  const top3 = leaderboardData.slice(0, 3);

  let podiumCards = '';
  const isAdminView = window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo', 'project manager', 'manager de ventas', 'account manager', 'supervisión'].includes(r));
  
  podiumOrder.forEach(idx => {
    if (!top3[idx]) return;
    const p = top3[idx];
    const m = medals[idx];
    const rank = idx + 1;
    const salesLabel = isStrictTecnico ? 'Citas' : (isCallCenter ? 'Leads' : t('lb_sales'));
    const hiddenLabel = isStrictTecnico ? 'Citas Ocultas' : (isCallCenter ? 'Leads Ocultos' : 'Ventas Ocultas');
    const displaySales = p.isMe || isAdminView ? `${p.sales} ${salesLabel}` : hiddenLabel;
    podiumCards += `
      <div style="display:flex;flex-direction:column;align-items:center;flex:1;max-width:120px;padding:0 4px;">
        <div style="position:relative;margin-bottom:14px;">
          ${avatar(p, m.avatarSize, m.gradient)}
          <div style="position:absolute;bottom:-10px;left:50%;transform:translateX(-50%);font-size:18px;z-index:2;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.4));">${m.emoji}</div>
        </div>
        <p style="color:var(--text-primary);font-weight:800;font-size:${rank === 1 ? '.9rem' : '.8rem'};margin:0;text-align:center;line-height:1.2;width:100%;max-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${p.firstName}</p>
        <p style="color:${m.textColor};font-weight:900;font-size:.75rem;margin:4px 0 8px;">${displaySales}</p>
        <div style="width:100%;height:${m.height}px;background:${m.gradient};border-radius:12px 12px 0 0;position:relative;display:flex;align-items:center;justify-content:center;box-shadow:0 -4px 20px ${m.glow};">
          <span style="font-size:1.8rem;font-weight:900;color:rgba(0,0,0,0.2);">${rank}</span>
        </div>
      </div>`;
  });

  // \u2014\u2014\u2014 Rankings list \u2014\u2014\u2014
  let listHTML = '';
  leaderboardData.forEach((op, i) => {
    const rank = i + 1;
    const isMe = op.isMe;
    const pct = maxSales > 0 ? Math.round((op.sales / maxSales) * 100) : 0;
    const rankColors = { 1: '#eab308', 2: '#94a3b8', 3: '#b45309' };
    const rankColor = rankColors[rank] || 'var(--text-muted)';
    const meBorder = isMe ? 'border:1.5px solid var(--primary);box-shadow:0 0 12px rgba(0,223,191,0.15);' : 'border:1px solid var(--border);';
    const rankBadge = rank <= 3
      ? `<div style="width:28px;height:28px;border-radius:50%;background:${rankColor};display:flex;align-items:center;justify-content:center;font-weight:900;font-size:13px;color:${rank === 3 ? '#fff' : '#0f172a'};flex-shrink:0;">${rank}</div>`
      : `<div style="width:28px;height:28px;border-radius:50%;background:var(--surface);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;color:var(--text-muted);flex-shrink:0;border:1px solid var(--border);">${rank}</div>`;

    listHTML += `
      <div style="display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:14px;background:var(--surface-alt);${meBorder}transition:all .2s;">
        ${rankBadge}
        ${avatar(op, 40)}
        <div style="flex:1;min-width:0;">
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="font-weight:700;font-size:.88rem;color:${isMe ? 'var(--primary)' : 'var(--text-primary)'};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${op.name}</span>
            ${isMe ? `<span style="font-size:.6rem;background:var(--primary);color:#0f172a;padding:1px 6px;border-radius:6px;font-weight:800;">${t('lb_you')}</span>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:4px;">
            <div style="flex:1;height:5px;background:rgba(255,255,255,0.06);border-radius:99px;overflow:hidden;">
              <div style="height:100%;width:${pct}%;background:${rank <= 3 ? rankColor : 'var(--primary)'};border-radius:99px;transition:width .8s ease;"></div>
            </div>
            <span style="font-size:.72rem;font-weight:800;color:${rank <= 3 ? rankColor : 'var(--text-muted)'};flex-shrink:0;">${isMe || isAdminView ? op.sales : '***'}</span>
          </div>
        </div>
      </div>`;
  });

  // \u2014\u2014\u2014 Final assembly \u2014\u2014\u2014
  
  window.toggleLbFilter = async (filter) => {
      window.lbLocationFilter = filter;
      initLeaderboardChart(getCurrentUser());
  };

  tab.innerHTML = `
    <div style="margin-bottom:20px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:12px;">
        <h2 style="font-size:1.2rem;font-weight:900;color:var(--text-primary);margin:0;">\uD83C\uDFC6 ${isStrictTecnico ? 'Tabla de Posiciones' : t('lb_title')}</h2>
        
        <!-- Month Filter Selector -->
        ${monthDropdownHTML}
      </div>
      <p style="text-align:center;font-size:.78rem;color:var(--text-muted);margin:0;">${subLabel}</p>
    </div>
    <div style="background:linear-gradient(180deg, rgba(0,223,191,0.08) 0%, var(--surface-alt) 60%);border-radius:20px;padding:24px 12px 0;margin-bottom:16px;border:1px solid rgba(0,223,191,0.1);">
      <p style="text-align:center;font-size:.75rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:1.5px;margin:0 0 18px;">${isStrictTecnico ? 'MEJORES TÉCNICOS' : (isCallCenter ? 'MEJORES OPERADORES' : t('lb_top_performers'))}</p>
      <div style="display:flex;justify-content:center;align-items:flex-end;gap:8px;">
        ${podiumCards}
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${listHTML}
    </div>
  `;

  window.leaderboardChartInstance = true;
}

function showProfileModal() {
  const user = getCurrentUser();
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay profile-modal';
  // fixed (no absolute): con absolute el panel quedaba al fondo de todo el contenido,
  // fuera de la pantalla, y solo se veía la capa oscura bloqueando la app.
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.zIndex = '1000';
  
  // —— Load pipelines dynamically from admin DB ——————————————
  const db = getDB();
  const adminPipelines = (db.Admin_Pipelines || []);

  // Icon map: match by pipeline name keywords
  const getPipelineIcon = (nombre, color) => {
    const n = nombre.toLowerCase();
    if (n.includes('solar') || n.includes('sun')) return `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.5"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`;
    if (n.includes('water') || n.includes('agua') || n.includes('drop')) return `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.5"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`;
    if (n.includes('home') || n.includes('casa') || n.includes('hogar')) return `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.5"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;
    if (n.includes('hvac') || n.includes('aire') || n.includes('wind')) return `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.5"><path d="M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 10 16H2m15.73-8.27A2 2 0 1 1 19 12H2"/></svg>`;
    // Generic bolt icon for any other pipeline
    return `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
  };

  const allUnits = adminPipelines.map(pip => ({
    name: pip.nombre,
    color: pip.color || '#0d9488',
    icon: getPipelineIcon(pip.nombre, pip.color || '#0d9488')
  }));

  // Fallback if DB not yet initialized
  if (allUnits.length === 0) {
    allUnits.push(
      { name: 'Renew Solar', color: '#0d9488', icon: getPipelineIcon('solar', '#0d9488') },
      { name: 'Renew Water', color: '#0284c7', icon: getPipelineIcon('water', '#0284c7') }
    );
  }

  // Admins and CEOs have access to all pipelines automatically
  const isHighRole = window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo'].includes(r));

  const unitsHtml = allUnits.map(u => {
    const hasUnit = isHighRole || (user.unidades && user.unidades.some(un => un.toLowerCase() === u.name.toLowerCase() || u.name.toLowerCase().includes(un.toLowerCase().replace('renew ', '').trim())));
    const divStyle = [
      'display:flex', 'flex-direction:column', 'align-items:center',
      hasUnit ? 'cursor:default' : 'cursor:default; opacity:0.35; filter:grayscale(1)'
    ].join('; ');
    return `
      <div style="${divStyle}">
        <div style="width:48px; height:48px; border-radius:12px; background:${hasUnit ? u.color + '18' : 'var(--border)'}; color:${hasUnit ? u.color : 'var(--text-muted)'}; display:flex; align-items:center; justify-content:center; margin-bottom:6px; border: 1.5px solid ${hasUnit ? u.color + '30' : 'transparent'}">
          ${u.icon}
        </div>
        <span style="font-size:0.7rem; font-weight:700; color:${hasUnit ? 'var(--text-primary)' : 'var(--text-muted)'}">${u.name.replace('Renew ', '')}</span>
        ${hasUnit ? `<span style="font-size:0.55rem; font-weight:800; color:${u.color}; margin-top:2px; text-transform:uppercase; letter-spacing:.5px">Activo</span>` : ''}
      </div>
    `;
  }).join('');

  const fullName = `${user.nombre} ${user.apellido}`;
  const rol = window.rolLabel(window.getUserRoles(user)[0] || 'Representante de Ventas');
  const roleColor = rol.toLowerCase() === 'admin' ? 'badge-red' : 'badge-green';

  overlay.innerHTML = `
    <div class="modal-sheet profile-sheet" style="padding:0; text-align:center; width:100%; border-radius: 24px 24px 0 0; position:absolute; bottom:0; left:0; height:80vh; max-height:80vh; display:flex; flex-direction:column; overflow:hidden;">
      
      <!-- Fixed Handle area -->
      <button class="profile-close" aria-label="Cerrar" type="button">&times;</button>
      <div class="modal-handle" style="width: 40px; height: 5px; background: var(--border); border-radius: 99px; margin: 12px auto; cursor:pointer; flex-shrink:0;"></div>
      
      <!-- Scrollable Profile Content -->
      <div class="profile-body" style="flex:1; overflow-y:auto; padding: 20px 24px 40px;">
        <div class="profile-left">
        <!-- Center Profile Image -->
        <div class="avatar-btn" style="width:88px; height:88px; font-size:2.2rem; cursor:default; margin: 0 auto 16px; box-shadow: 0 8px 24px rgba(0,0,0,0.1); ${user.foto ? `background-image: url(${user.foto}); background-size: cover; background-position: center; color: transparent;` : ''}">
          ${user.foto ? '' : (user.initials || (user.nombre[0] + (user.apellido ? user.apellido[0] : ''))).toUpperCase()}
        </div>
        
        <h2 style="font-size:1.4rem; font-weight:800; color:var(--text-primary); margin-bottom:6px">${fullName}</h2>
        <span class="badge ${roleColor}" style="padding:4px 14px; font-size:0.75rem">${rol}</span>
        
        <div class="divider" style="margin:24px 0"></div>
        </div>
        <div class="profile-right">
      <!-- Info Fields -->
      <div style="text-align:left; display:flex; flex-direction:column; gap:12px; margin-bottom:24px">
        <div class="field-group" style="margin-bottom:0">
          <label style="color:var(--text-muted); font-size:0.75rem; margin-bottom:6px">Email Corporativo</label>
          <div class="input-wrap no-icon">
            <input type="email" id="profile-email-readonly" value="${user.email}" readonly style="background:var(--surface-alt); color:var(--text-primary); border-color:transparent; font-weight:500" />
          </div>
        </div>
        <div class="field-group" style="margin-bottom:0">
          <label style="color:var(--text-muted); font-size:0.75rem; margin-bottom:6px">Tel\u00E9fono Laboral</label>
          <div class="input-wrap no-icon">
            <input type="tel" value="${user.telefono || 'No registrado'}" readonly style="background:var(--surface-alt); color:var(--text-primary); border-color:transparent; font-weight:500" />
          </div>
        </div>
      </div>
      
      <!-- Acceso a Ecosistemas -->
      <div style="text-align:left; margin-bottom:32px">
        <label style="font-size:.7rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:1px; display:block; margin-bottom:16px">Departamentos Autorizados</label>
        <div style="display:flex; justify-content:space-around">
          <div class="profile-units" style="display:flex; justify-content:space-around">${unitsHtml}</div>
        </div>
      </div>
        </div>
      </div>
    </div>
  `;

  const app = document.getElementById('app');
  if (app) app.appendChild(overlay);
  else document.body.appendChild(overlay);

  // Close animation logic
  const closeModal = () => {
    const sheet = overlay.querySelector('.modal-sheet');
    sheet.style.animation = 'sheetDown .3s cubic-bezier(.4,0,.2,1) both';
    overlay.style.animation = 'overlayOut .3s ease both';
    setTimeout(() => overlay.remove(), 300);
  };
  
  // Close modal on outside click
  overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });

  // Handle Drag/Click to close (Social Media style)
  const handle = overlay.querySelector('.modal-handle');
  const sheet = overlay.querySelector('.modal-sheet');
  handle.style.cursor = 'pointer';
  handle.addEventListener('click', closeModal);
  const btnCloseProfile = overlay.querySelector('.profile-close');
  if (btnCloseProfile) btnCloseProfile.addEventListener('click', closeModal);
  const onEsc = e => { if (e.key === 'Escape') { closeModal(); document.removeEventListener('keydown', onEsc); } };
  document.addEventListener('keydown', onEsc);

  let touchStartY = 0;
  handle.addEventListener('touchstart', e => {
    touchStartY = e.touches[0].clientY;
    sheet.style.transition = 'none';
  }, { passive: true });

  handle.addEventListener('touchmove', e => {
    const diff = e.touches[0].clientY - touchStartY;
    if (diff > 0) {
      sheet.style.transform = `translateY(${diff}px)`;
    } else {
      sheet.style.transform = `translateY(0)`;
    }
  }, { passive: true });

  handle.addEventListener('touchend', e => {
    const diff = e.changedTouches[0].clientY - touchStartY;
    sheet.style.transition = 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
    if (diff > 100) {
      closeModal();
    } else {
      sheet.style.transform = 'translateY(0)';
    }
  }, { passive: true });

  // Ecosistemas section is now READ-ONLY (pipeline is selected from home screen chips)
}


// Re-render chart on theme change
window.addEventListener('themechange', () => {
  const chartCanvas = document.getElementById('rendimientoChart');
  if (chartCanvas && chartCanvas.offsetParent !== null) {
    const user = getCurrentUser();
    if (window.rendimientoChartInstance) {
      window.rendimientoChartInstance.destroy();
    }
    const isCC = user && window.isSoloCallCenter(user);
    if (isCC) initCCRendimientoChart(user);
    else initRendimientoChart(user);
  }
});

// ============================================================
//  MANAGER DE VENTA — Mi Equipo: cómo van las ventas de su equipo
// ============================================================
async function initTeamPerformance(user) {
  const tab = document.getElementById('tab-equipo');
  if (!tab) return;

  const db = getDB();
  const workers = await getAdminWorkers();
  const teamIds = window.getTeamIds(user);
  const members = workers.filter(w => teamIds.includes(String(w.id)) && !w.is_suspended);

  const activeUnit = localStorage.getItem('active_unit') || 'Renew Solar';
  const activeKey = activeUnit.toLowerCase().replace('renew', '').trim();
  const pipelines = db.Admin_Pipelines || [];
  const pipeline = pipelines.find(pip => {
    const n = (pip.nombre || '').toLowerCase();
    return n === activeUnit.toLowerCase() || (activeKey && n.includes(activeKey));
  });

  if (!window.teamPerfPeriod) window.teamPerfPeriod = 'mes';
  const period = window.teamPerfPeriod;
  const now = new Date();
  const inPeriod = (d) => {
    if (period === 'global') return true;
    if (!d || isNaN(d.getTime())) return false;
    if (period === 'anio') return d.getFullYear() === now.getFullYear();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  };

  const escH = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const first = v => String(v || '').split(',')[0].trim();
  const clientsById = new Map((db.Clientes_Maestro || []).map(c => [String(c.id), c]));

  // Mismo criterio que el Leaderboard para atribuir la venta al representante
  const repOf = (p, cli) => first(cli.vendedor_asignado_id) || first(cli.responsable_id) || first(cli.creador_id)
    || first(p.responsable_id) || first(p.asignado_a) || first(p.creador_id);

  const stats = {};
  members.forEach(m => { stats[String(m.id)] = { ventas: 0, enProceso: 0, prospectos: 0 }; });

  const projectClientIds = new Set();
  (db.Proyectos_Dinamicos || []).forEach(p => {
    projectClientIds.add(String(p.cliente_id));
    if (pipeline) {
      if (String(p.pipeline_id) !== String(pipeline.id)) return;
    } else if (activeKey) {
      const pp = pipelines.find(x => String(x.id) === String(p.pipeline_id));
      if (!(pp?.nombre || '').toLowerCase().includes(activeKey)) return;
    }
    const cli = clientsById.get(String(p.cliente_id)) || {};
    if (cli.macro_estado === 'Declinado' || p.estado === 'Declinado') return;
    const rep = String(repOf(p, cli));
    if (!stats[rep]) return;
    if (isProjectFinished(p, db)) {
      const raw = getProjectDate(p, db);
      if (inPeriod(raw ? new Date(raw) : null)) stats[rep].ventas++;
    } else {
      stats[rep].enProceso++;
    }
  });

  (db.Clientes_Maestro || []).forEach(c => {
    if (projectClientIds.has(String(c.id))) return;
    const depts = getDeptArray(c).map(d => d.toLowerCase());
    if (activeKey && depts.length && !depts.some(d => d.includes(activeKey))) return;
    const rep = String(first(c.vendedor_asignado_id) || first(c.responsable_id) || first(c.creador_id));
    if (stats[rep]) stats[rep].prospectos++;
  });

  const rows = members.map(m => ({ m, ...stats[String(m.id)] })).sort((a, b) => b.ventas - a.ventas || b.enProceso - a.enProceso);
  const tot = rows.reduce((acc, r) => ({ ventas: acc.ventas + r.ventas, enProceso: acc.enProceso + r.enProceso, prospectos: acc.prospectos + r.prospectos }), { ventas: 0, enProceso: 0, prospectos: 0 });
  const maxVentas = Math.max(1, ...rows.map(r => r.ventas));
  const periodLabel = { mes: 'este mes', anio: 'este año', global: 'histórico' }[period];

  window.setTeamPerfPeriod = (v) => { window.teamPerfPeriod = v; initTeamPerformance(getCurrentUser()); };

  const kpi = (label, value, icon, color) => `
    <div class="tp-kpi">
      <span class="tp-kpi-icon" style="background:${color}1f; color:${color};"><i class="fa-solid ${icon}"></i></span>
      <div><b>${value}</b><span>${label}</span></div>
    </div>`;

  const avatar = (w) => {
    const ini = ((w.nombre || 'U')[0] + ((w.apellido || '')[0] || '')).toUpperCase();
    return w.foto
      ? `<img src="${escH(w.foto)}" class="tp-avatar" alt="">`
      : `<div class="tp-avatar tp-avatar-ini">${escH(ini)}</div>`;
  };

  const listHtml = rows.length ? rows.map((r, i) => `
    <div class="tp-row">
      <span class="tp-pos">${i + 1}</span>
      ${avatar(r.m)}
      <div class="tp-info">
        <div class="tp-name">${escH(`${r.m.nombre || ''} ${r.m.apellido || ''}`.trim())}</div>
        <div class="tp-sub"><i class="fa-solid fa-location-dot"></i> ${escH(r.m.sede || 'Sin sede')}</div>
        <div class="tp-bar"><span style="width:${Math.round((r.ventas / maxVentas) * 100)}%"></span></div>
      </div>
      <div class="tp-nums">
        <div><b>${r.ventas}</b><span>Ventas</span></div>
        <div><b>${r.enProceso}</b><span>En proceso</span></div>
        <div><b>${r.prospectos}</b><span>Prospectos</span></div>
      </div>
    </div>`).join('') : `
    <div class="tp-empty">
      <i class="fa-solid fa-user-group"></i>
      <p>Aún no tienes personas asignadas a tu equipo.</p>
      <span>Un administrador puede asignarlas desde el panel de usuarios.</span>
    </div>`;

  tab.innerHTML = `
    <style>
      .tp-head { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin:8px 0 16px; }
      .tp-head h3 { margin:0; font-size:1.1rem; color:var(--text-primary); }
      .tp-head p { margin:2px 0 0; font-size:.78rem; color:var(--text-muted); }
      .tp-seg { display:inline-flex; padding:3px; gap:3px; background:var(--surface-alt); border:1px solid var(--border); border-radius:12px; }
      .tp-seg button { padding:6px 14px; border:none; border-radius:9px; font-size:.75rem; font-weight:800; cursor:pointer; background:transparent; color:var(--text-muted); }
      .tp-seg button.on { background:var(--surface); color:var(--primary); box-shadow:0 1px 4px rgba(0,0,0,.08); }
      .tp-kpis { display:grid; grid-template-columns:repeat(4, 1fr); gap:12px; margin-bottom:16px; }
      .tp-kpi { display:flex; align-items:center; gap:12px; padding:14px; background:var(--surface); border:1px solid var(--border); border-radius:16px; }
      .tp-kpi-icon { width:40px; height:40px; border-radius:12px; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
      .tp-kpi b { display:block; font-size:1.35rem; line-height:1.1; color:var(--text-primary); }
      .tp-kpi span { font-size:.68rem; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:var(--text-muted); }
      .tp-list { display:flex; flex-direction:column; gap:10px; }
      .tp-row { display:flex; align-items:center; gap:14px; padding:14px 16px; background:var(--surface); border:1px solid var(--border); border-radius:16px; }
      .tp-pos { width:24px; text-align:center; font-weight:900; color:var(--text-muted); font-size:.85rem; }
      .tp-avatar { width:44px; height:44px; border-radius:50%; object-fit:cover; flex-shrink:0; }
      .tp-avatar-ini { display:flex; align-items:center; justify-content:center; font-weight:800; color:#04342c; background:linear-gradient(135deg,#00dfbf,#05d564); }
      .tp-info { flex:1; min-width:0; }
      .tp-name { font-weight:800; color:var(--text-primary); font-size:.92rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .tp-sub { font-size:.72rem; color:var(--text-muted); margin-top:2px; }
      .tp-bar { height:6px; background:var(--surface-alt); border-radius:99px; margin-top:8px; overflow:hidden; }
      .tp-bar span { display:block; height:100%; border-radius:99px; background:linear-gradient(90deg,#00dfbf,#05d564); }
      .tp-nums { display:flex; gap:18px; text-align:center; }
      .tp-nums b { display:block; font-size:1.05rem; color:var(--text-primary); }
      .tp-nums span { font-size:.62rem; font-weight:700; text-transform:uppercase; letter-spacing:.05em; color:var(--text-muted); }
      .tp-nums div:first-child b { color:var(--primary); }
      .tp-empty { text-align:center; padding:40px 20px; background:var(--surface-alt); border:1px solid var(--border); border-radius:20px; color:var(--text-muted); }
      .tp-empty i { font-size:2rem; opacity:.4; margin-bottom:10px; }
      .tp-empty p { margin:0 0 4px; font-weight:700; color:var(--text-primary); }
      .tp-empty span { font-size:.8rem; }
      @media (max-width: 767px) {
        .tp-kpis { grid-template-columns:repeat(2, 1fr); }
        .tp-row { flex-wrap:wrap; }
        .tp-nums { width:100%; justify-content:space-around; padding-top:8px; border-top:1px solid var(--border); }
      }
    </style>
    <div class="tp-head">
      <div>
        <h3>Mi Equipo</h3>
        <p>${escH(activeUnit)} · ventas ${periodLabel}</p>
      </div>
      <div class="tp-seg">
        ${[['mes', 'Mensual'], ['anio', 'Anual'], ['global', 'Global']].map(([k, l]) => `<button type="button" class="${period === k ? 'on' : ''}" onclick="window.setTeamPerfPeriod('${k}')">${l}</button>`).join('')}
      </div>
    </div>
    <div class="tp-kpis">
      ${kpi('Personas', members.length, 'fa-user-group', '#0e7fab')}
      ${kpi('Ventas ' + periodLabel, tot.ventas, 'fa-trophy', '#00bfa3')}
      ${kpi('En proceso', tot.enProceso, 'fa-spinner', '#f59e0b')}
      ${kpi('Prospectos', tot.prospectos, 'fa-user-plus', '#8b5cf6')}
    </div>
    <div class="tp-list">${listHtml}</div>
  `;
}
