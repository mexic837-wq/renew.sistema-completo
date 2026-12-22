/* ============================================================
   RENEW SOLAR – screens/calendar.js
   ============================================================ */
import { getCurrentUser } from '../app.js';
import { encabezado } from '../components/encabezado.js';
import { getDB, saveGranular, deleteRecord, getAdminWorkers, genId } from '../api.js';
import { t } from '../i18n.js';
import { mostrarCumpleanos } from '../components/cumpleanos.js?v=2';

const CSS_CAL = `
/* Sin esto la animación de entrada deja un transform y el botón + no queda fijo a la ventana */
#screen-mi-calendario{animation-fill-mode:backwards;}
.cal{--cal-suave:rgba(148,163,184,.12);padding:14px 14px 150px;width:100%;box-sizing:border-box;}
.cal button{font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;}
.cal button:focus-visible{outline:2px solid var(--primary);outline-offset:2px;}
.cal-barra{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:12px;}
.cal-titulo{flex:1;min-width:0;margin:0;font-size:1.15rem;font-weight:900;letter-spacing:-.02em;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.cal-titulo span{color:var(--text-muted);font-weight:700;}
.cal-nav{display:flex;gap:4px;}
.cal-nav button{height:36px;min-width:36px;padding:0 10px;border:1px solid var(--border);border-radius:11px;background:var(--surface);color:var(--text-primary);font-size:.76rem;font-weight:800;transition:background .15s;}
.cal-nav button:hover{background:var(--cal-suave);}
.cal-vistas{display:flex;padding:3px;border-radius:12px;background:var(--surface);border:1px solid var(--border);}
.cal-vistas button{height:30px;padding:0 14px;border:0;border-radius:9px;background:none;color:var(--text-muted);font-size:.76rem;font-weight:800;}
.cal-vistas button[aria-pressed=true]{background:var(--primary);color:#04201c;}
.cal-nuevo{display:none;height:36px;padding:0 16px;border:0;border-radius:11px;background:linear-gradient(135deg,#00dfbf,#05d564);color:#04201c;font-size:.78rem;font-weight:900;align-items:center;gap:7px;box-shadow:0 6px 16px rgba(0,223,191,.28);}
.cal-filtros{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none;order:9;width:calc(100% + 28px);box-sizing:border-box;margin:0 -14px;padding:2px 14px;}
.cal-filtros::-webkit-scrollbar{display:none;}
.cal-filtros button{flex-shrink:0;height:32px;padding:0 12px;border-radius:99px;border:1px solid var(--border);background:transparent;color:var(--text-muted);font-size:.73rem;font-weight:800;display:flex;align-items:center;gap:7px;opacity:.65;}
.cal-filtros button[aria-pressed=true]{opacity:1;color:var(--text-primary);background:color-mix(in srgb,var(--c) 14%,transparent);border-color:color-mix(in srgb,var(--c) 45%,transparent);}
.cal-filtros i{color:var(--c);font-size:.72rem;}
.cal-caja{background:var(--surface);border:1px solid var(--border);border-radius:20px;overflow:hidden;}
.cal-sem{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));}
.cal-cab span{padding:10px 0 6px;text-align:center;font-size:.6rem;font-weight:900;letter-spacing:.08em;text-transform:uppercase;color:var(--text-muted);}
.cal-dias{padding:0 6px 8px;touch-action:pan-y;}
.cal-dia{position:relative;height:50px;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border-radius:14px;cursor:pointer;}
.cal-num{width:30px;height:30px;padding:0;border:0;border-radius:10px;background:none;color:var(--text-primary);font-size:.82rem;font-weight:700;display:flex;align-items:center;justify-content:center;}
.cal-otro .cal-num{color:var(--text-muted);opacity:.5;}
.cal-hoy .cal-num{color:var(--primary-dark);font-weight:900;box-shadow:inset 0 0 0 1.5px var(--primary);}
.cal-sel .cal-num{background:var(--primary);color:#04201c;font-weight:900;box-shadow:none;}
.cal-puntos{display:flex;gap:3px;height:5px;}
.cal-puntos i{width:5px;height:5px;border-radius:50%;background:var(--c);}
.cal-chips{display:none;}
.cal-chip{width:100%;min-width:0;height:22px;padding:0 6px;border:0;border-radius:7px;display:flex;align-items:center;gap:5px;text-align:left;background:color-mix(in srgb,var(--c) 16%,transparent);color:var(--text-primary);font-size:.68rem;font-weight:700;transition:background .15s;}
.cal-chip:hover{background:color-mix(in srgb,var(--c) 30%,transparent);}
.cal-chip i{color:var(--c);font-size:.6rem;flex-shrink:0;}
.cal-chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.cal-mas{border:0;background:none;padding:0 6px;text-align:left;font-size:.64rem;font-weight:800;color:var(--text-muted);}
.cal-lado{margin-top:16px;}
.cal-sub{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 2px 10px;}
.cal-sub h3{margin:0;font-size:.92rem;font-weight:900;color:var(--text-primary);}
.cal-sub small{font-size:.7rem;font-weight:700;color:var(--text-muted);margin-left:6px;}
.cal-sub button{width:32px;height:32px;flex-shrink:0;border:0;border-radius:10px;background:color-mix(in srgb,var(--primary) 16%,transparent);color:var(--primary-dark);font-size:.8rem;}
.cal-lista+.cal-sub{margin-top:22px;}
.cal-lista{display:flex;flex-direction:column;gap:8px;}
.cal-ev{width:100%;min-width:0;padding:11px 12px;border:1px solid var(--border);border-radius:15px;background:var(--surface);display:flex;align-items:center;gap:11px;text-align:left;transition:border-color .15s,transform .15s;}
.cal-ev:hover{border-color:var(--c);}
.cal-ev:active{transform:scale(.985);}
.cal-ico{width:36px;height:36px;flex-shrink:0;border-radius:11px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--c) 16%,transparent);color:var(--c);font-size:.85rem;}
.cal-txt{flex:1;min-width:0;}
.cal-txt b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:.82rem;font-weight:800;line-height:1.3;color:var(--text-primary);overflow-wrap:anywhere;}
.cal-txt small{display:block;margin-top:3px;font-size:.7rem;font-weight:700;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.cal-avs{display:flex;flex-shrink:0;}
.cal-avs span{width:24px;height:24px;margin-left:-7px;border-radius:50%;border:2px solid var(--surface);box-sizing:content-box;background:color-mix(in srgb,var(--c) 28%,var(--surface));color:var(--text-primary);display:flex;align-items:center;justify-content:center;font-size:.62rem;font-weight:900;}
.cal-hecho b,.cal-chip.cal-hecho span{opacity:.6;text-decoration:line-through;}
.cal-nada{padding:18px;border:1px dashed var(--border);border-radius:15px;text-align:center;font-size:.78rem;font-weight:700;color:var(--text-muted);}
.cal-semana{display:flex;flex-direction:column;gap:10px;touch-action:pan-y;}
.cal-col{display:flex;gap:10px;}
.cal-fecha{width:44px;height:52px;padding:0;flex-shrink:0;border:1px solid var(--border);border-radius:14px;background:var(--surface);display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--text-primary);font-size:1rem;font-weight:900;line-height:1.1;}
.cal-fecha small{font-size:.56rem;font-weight:900;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);}
.cal-hoy .cal-fecha{background:var(--primary);border-color:var(--primary);color:#04201c;}
.cal-hoy .cal-fecha small{color:#04201c;}
.cal-col .cal-lista{flex:1;min-width:0;justify-content:center;}
.cal-vacio-dia{font-size:.74rem;font-weight:700;color:var(--text-muted);opacity:.7;}
.cal-fab{position:fixed;right:18px;bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:100;width:54px;height:54px;border:0;border-radius:18px;background:linear-gradient(135deg,#00dfbf,#05d564);color:#04201c;font-size:1.25rem;box-shadow:0 8px 24px rgba(0,223,191,.4);}
@media (max-width:767px){
  .cal-titulo{order:-2;}.cal-nav{order:-1;}.cal-vistas{width:100%;}.cal-vistas button{flex:1;}
  .cal-filtros{gap:5px;}.cal-filtros button{height:30px;padding:0 9px;gap:5px;font-size:.69rem;}
}
@media (min-width:768px){
  .cal{padding:0 24px 16px;}
  #screen-mi-calendario{padding-bottom:0!important;} /* el espacio es para la barra inferior del teléfono */
  #screen-mi-calendario .rs-head-in{padding-top:18px;padding-bottom:12px;}
  #screen-mi-calendario .rs-head-icono{width:42px;height:42px;border-radius:13px;font-size:1.1rem;}
  #screen-mi-calendario .rs-head-titulo{font-size:1.45rem;}
  #screen-mi-calendario .rs-head-sub{font-size:.76rem;margin-top:2px;}
  .cal-fab{display:none;}
  .cal-nuevo{display:flex;}
  .cal-titulo{font-size:1.25rem;}
  .cal-filtros{width:100%;margin:0;padding:2px 0;}
  .cal-dias{padding:0;}
  .cal-cab{height:33px;box-sizing:border-box;border-bottom:1px solid var(--border);}
  .cal-caja{box-sizing:border-box;}
  .cal-chip{height:20px;flex-shrink:0;}
  .cal-dia{height:var(--dia,106px);overflow:hidden;padding:5px;box-sizing:border-box;border-radius:0;align-items:stretch;justify-content:flex-start;gap:3px;border-right:1px solid var(--border);border-bottom:1px solid var(--border);transition:background .15s;}
  .cal-dia:nth-child(7n){border-right:0;}.cal-dia:nth-last-child(-n+7){border-bottom:0;}
  .cal-dia:hover{background:var(--cal-suave);}
  .cal-dia.cal-sel{background:color-mix(in srgb,var(--primary) 9%,transparent);}
  .cal-num{width:24px;height:24px;border-radius:8px;font-size:.74rem;flex-shrink:0;}
  .cal-puntos{display:none;}
  .cal-chips{display:flex;flex-direction:column;gap:3px;min-width:0;}
}
@media (min-width:1480px){.cal-filtros{order:0;width:auto;}.cal-vistas,.cal-nuevo{order:1;}}
@media (min-width:1100px){
  .cal-mes{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:18px;align-items:start;}
  .cal-lado{margin-top:0;max-height:var(--alto);overflow-y:auto;scrollbar-width:thin;padding-right:4px;box-sizing:border-box;}
  .cal-semana{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;}
  .cal-col{flex-direction:column;gap:8px;padding:8px;min-height:max(300px,var(--alto,0px));box-sizing:border-box;border:1px solid var(--border);border-radius:18px;background:var(--surface);}
  .cal-hoy.cal-col{border-color:var(--primary);}
  .cal-col .cal-fecha{width:100%;height:46px;background:var(--cal-suave);border:0;}
  .cal-hoy .cal-fecha{background:var(--primary)!important;}
  .cal-col .cal-lista{flex:none;}
  .cal-col .cal-ev{flex-direction:column;align-items:flex-start;gap:7px;padding:9px;border-color:transparent;background:color-mix(in srgb,var(--c) 11%,transparent);}
  .cal-col .cal-ev:hover{border-color:var(--c);}
  .cal-col .cal-ico{width:26px;height:26px;border-radius:8px;font-size:.68rem;}
  .cal-col .cal-txt{width:100%;}
  .cal-col .cal-txt b{font-size:.75rem;-webkit-line-clamp:3;}
  .cal-col .cal-avs{padding-left:7px;}
  .cal-vacio-dia{text-align:center;padding:12px 0;}
}
@media (prefers-reduced-motion:reduce){.cal *,.evf *{transition:none!important;animation:none!important;}}
/* ---------- Formulario de evento ---------- */
.evf{position:fixed;inset:0;z-index:1100;display:flex;align-items:flex-end;justify-content:center;background:rgba(2,10,16,.6);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);}
.evf .hidden{display:none!important;}
.evf-panel{width:100%;max-height:94dvh;display:flex;flex-direction:column;overflow:hidden;background:var(--surface);color:var(--text-primary);border:1px solid var(--border);border-radius:26px 26px 0 0;box-shadow:0 30px 80px rgba(0,0,0,.4);animation:evfSube .26s cubic-bezier(.2,.8,.2,1);}
@keyframes evfSube{from{transform:translateY(36px);opacity:.4}}
.evf-cabeza{display:flex;align-items:center;gap:12px;padding:16px 18px 14px;border-bottom:1px solid var(--border);background:linear-gradient(100deg,rgba(0,223,191,.16),rgba(5,213,100,.05) 45%,transparent 75%);}
.evf-icono{width:42px;height:42px;flex-shrink:0;border-radius:13px;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#00dfbf,#05d564);color:#04201c;font-size:1.05rem;}
.evf-titulos{flex:1;min-width:0;}
.evf-titulos h3{margin:0;font-size:1.1rem;font-weight:900;letter-spacing:-.02em;line-height:1.2;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;}
.evf-titulos p{margin:3px 0 0;font-size:.74rem;font-weight:600;color:var(--text-muted);}
.evf-cerrar{width:36px;height:36px;flex-shrink:0;border:0;border-radius:11px;background:rgba(148,163,184,.16);color:var(--text-secondary);font-size:.95rem;cursor:pointer;}
.evf-cuerpo{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:18px;display:flex;flex-direction:column;gap:18px;scrollbar-width:thin;}
.evf-col{display:flex;flex-direction:column;gap:16px;min-width:0;}
.evf-campo{min-width:0;}
.evf-campo>label,.evf-label{display:block;margin:0 0 6px;font-size:.74rem;font-weight:800;color:var(--text-secondary);}
.evf-label b{color:var(--primary-dark);margin-left:4px;}
.evf-input{width:100%;min-width:0;height:44px;padding:0 13px;box-sizing:border-box;border:1.5px solid var(--border);border-radius:13px;background:var(--bg);color:var(--text-primary);font-family:inherit;font-size:.88rem;font-weight:600;outline:none;transition:border-color .15s,box-shadow .15s;}
textarea.evf-input{height:auto;padding:11px 13px;line-height:1.45;resize:vertical;min-height:74px;display:block;}
.evf-grande{height:48px;font-size:1rem;font-weight:800;}
.evf-input::placeholder{color:var(--text-muted);font-weight:500;}
.evf-input:focus{border-color:var(--primary);box-shadow:0 0 0 3px rgba(0,223,191,.18);}
.evf button:focus-visible,.evf-pills input:focus-visible+span,.evf-switch:focus-visible{outline:2px solid var(--primary);outline-offset:2px;}
body.dark-theme .evf-input{color-scheme:dark;}
.evf-fila{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:10px;}
.evf-nota{margin:-8px 2px 0;font-size:.75rem;font-weight:700;color:var(--primary-dark);}
.evf-nota:empty{display:none;}
.evf-conicono{position:relative;}
.evf-conicono>i{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:.82rem;pointer-events:none;}
.evf-conicono .evf-input{padding-left:38px;}
.evf-mapa{height:104px;margin-top:8px;border-radius:13px;overflow:hidden;border:1px solid var(--border);}
.evf-enlace{display:none;margin-top:8px;font-size:.78rem;font-weight:800;color:var(--primary-dark);text-decoration:none;align-items:center;gap:7px;}
.evf-pills{display:flex;flex-wrap:wrap;gap:6px;}
.evf-pills label{position:relative;cursor:pointer;}
.evf-pills input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:inherit;}
.evf-pills span{height:36px;padding:0 10px;display:flex;align-items:center;gap:6px;border:1.5px solid var(--border);border-radius:11px;font-size:.75rem;font-weight:800;color:var(--text-secondary);transition:all .15s;}
.evf-pills i{width:9px;height:9px;border-radius:50%;background:var(--c);}
.evf-pills input:checked+span{border-color:var(--c);background:color-mix(in srgb,var(--c) 15%,transparent);color:var(--text-primary);}
.evf-equipo{border:1.5px solid var(--border);border-radius:15px;overflow:hidden;background:var(--bg);}
.evf-buscar{border-bottom:1px solid var(--border);}
.evf-buscar .evf-input{height:40px;border:0;border-radius:0;background:transparent;box-shadow:none;font-size:.82rem;}
.evf-lista{max-height:178px;overflow-y:auto;padding:5px;scrollbar-width:thin;}
.evf-lista label{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:10px;cursor:pointer;}
.evf-lista label:hover{background:rgba(148,163,184,.12);}
.evf-lista label:has(:checked){background:rgba(0,223,191,.13);}
.evf-lista label[hidden]{display:none;}
.evf-av{width:30px;height:30px;flex-shrink:0;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(0,223,191,.18);color:var(--primary-dark);font-size:.74rem;font-weight:900;}
.evf-lista span.evf-per{flex:1;min-width:0;}
.evf-per b,.evf-per small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.evf-per b{font-size:.8rem;font-weight:800;}
.evf-per small{font-size:.68rem;font-weight:600;color:var(--text-muted);}
.evf-lista input{width:18px;height:18px;flex-shrink:0;accent-color:#00bfa3;cursor:pointer;}
.evf-lista p{margin:0;padding:14px;text-align:center;font-size:.78rem;color:var(--text-muted);}
.evf-prospecto{border:1.5px solid rgba(0,223,191,.4);border-radius:15px;padding:11px 13px;background:rgba(0,223,191,.07);}
.evf-prospecto label{display:flex;align-items:center;gap:12px;cursor:pointer;}
.evf-pros-txt{flex:1;min-width:0;}
.evf-pros-txt b{display:block;font-size:.82rem;font-weight:800;}
.evf-pros-txt small{display:block;margin-top:2px;font-size:.69rem;font-weight:600;color:var(--text-muted);}
#ev-prospecto-campos .evf-input{margin-top:9px;}
.evf-switch{appearance:none;-webkit-appearance:none;position:relative;width:42px;height:24px;flex-shrink:0;margin:0;border-radius:99px;background:rgba(148,163,184,.45)!important;border:0;cursor:pointer;transition:background .18s;}
.evf-switch::after{content:'';position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .18s;}
.evf-switch:checked{background:#00bfa3!important;}
.evf-switch:checked::after{transform:translateX(18px);}
.evf-pie{display:flex;align-items:center;gap:9px;padding:12px 18px calc(12px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--border);}
.evf-hueco{flex:1;}
.evf-btn{height:44px;padding:0 18px;border:0;border-radius:13px;background:rgba(148,163,184,.16);color:var(--text-primary);font-family:inherit;font-size:.83rem;font-weight:800;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:8px;}
.evf-principal{background:linear-gradient(135deg,#00dfbf,#05d564);color:#04201c;font-weight:900;box-shadow:0 6px 18px rgba(0,223,191,.28);}
.evf-btn:disabled{opacity:.6;cursor:default;}
.evf-rojo{background:rgba(239,68,68,.12);color:#ef4444;}
/* Solo lectura: se ve como ficha, sin campos vacíos ni opciones sin marcar */
.evf[data-modo=ver] .evf-input{border-color:transparent;background:rgba(148,163,184,.1);box-shadow:none;}
.evf[data-modo=ver] .evf-buscar .evf-input{background:transparent;}
.evf[data-modo=ver] :is(.evf-pills label:not(:has(:checked)),.evf-lista label:not(:has(:checked)),.evf-buscar,.evf-lista input,.evf-vacio){display:none;}
.evf[data-modo=ver] :is(.evf-pills label,.evf-lista label){cursor:default;}
.evf[data-modo=ver] .evf-lista label{background:none;}
.evf[data-modo=ver] .evf-enlace{display:flex;}
@media (max-width:767px){.evf-hueco{display:none;}.evf-btn{flex:1;padding:0 10px;}.evf-principal{flex:1.5;}.evf-input{font-size:16px;}}
@media (min-width:768px){
  .evf{align-items:center;padding:20px;}
  .evf-panel{max-width:880px;max-height:calc(100dvh - 32px);border-radius:24px;}
  .evf-cabeza{padding:16px 22px 14px;}
  .evf-cuerpo{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:26px;padding:18px 22px;}
  .evf-pie{padding:12px 22px;}
}
`;

const TIPOS = {
  eventos: { label: 'Eventos', color: '#00c9ad', icono: 'fa-calendar-check' },
  cumple: { label: 'Cumpleaños', color: '#ec4899', icono: 'fa-cake-candles' },
  servicios: { label: 'Servicios', color: '#0ea5e9', icono: 'fa-wrench', permiso: 'app_servicios' },
  tareas: { label: 'Tareas', color: '#6366f1', icono: 'fa-list-check', permiso: 'app_tareas' },
};
const COLOR_EVENTO = {
  'Cita': '#4caf50', 'Hold': '#ffb300', 'Cancelado': '#d32f2f', 'Reagendar': '#1e88e5',
  'Verde': '#4caf50', 'Amarillo': '#ffb300', 'Rojo': '#d32f2f', 'Azul': '#1e88e5', 'Naranja': '#ffb300'
};
const escCal = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dos = (n) => String(n).padStart(2, '0');
const claveDe = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const fechaDe = (clave) => { const [y, m, d] = clave.split('-').map(Number); return new Date(y, m - 1, d); };
const sumar = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const horaDe = (d) => `${d.getHours() % 12 || 12}:${dos(d.getMinutes())} ${d.getHours() < 12 ? 'a. m.' : 'p. m.'}`;
// Fecha guardada → Date local. Acepta "2026-12-22" y "2026-12-22 15:00:00+00" (Safari no entiende la segunda)
const leerFecha = (v) => {
  const s = String(v || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return fechaDe(s);
  return new Date(s.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
};
const participante = (p) => {
  if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { return {}; } }
  return p || {};
};

// Se conserva al salir y volver a la pantalla
const vista = { modo: 'mes', ref: null, dia: null, ocultos: new Set() };
const extras = { servicios: [], tareas: [] };

export async function renderMiCalendario() {
  const user = getCurrentUser();
  const screen = document.getElementById('screen-mi-calendario');
  if (!screen) return;
  if (!document.getElementById('cal-estilos')) {
    const st = document.createElement('style');
    st.id = 'cal-estilos';
    st.textContent = CSS_CAL;
    document.head.appendChild(st);
  }
  if (!vista.dia) { vista.dia = claveDe(new Date()); vista.ref = new Date(); }
  const tipos = Object.keys(TIPOS).filter(k => !TIPOS[k].permiso || user?.permisos?.[TIPOS[k].permiso] !== false);

  screen.innerHTML = `
    ${encabezado({
      titulo: 'Mi Calendario', subtitulo: 'Eventos, servicios, tareas y cumpleaños',
      icono: 'fa-calendar-days', color: '#22c55e',
    })}
    <div class="rs-body cal">
      <div class="cal-barra">
        <div class="cal-nav">
          <button type="button" data-mover="-1" aria-label="Anterior"><i class="fa-solid fa-chevron-left"></i></button>
          <button type="button" data-hoy>Hoy</button>
          <button type="button" data-mover="1" aria-label="Siguiente"><i class="fa-solid fa-chevron-right"></i></button>
        </div>
        <h2 class="cal-titulo" aria-live="polite"></h2>
        <div class="cal-vistas" role="group" aria-label="Vista">
          <button type="button" data-modo="mes">Mes</button><button type="button" data-modo="semana">Semana</button>
        </div>
        <button type="button" class="cal-nuevo" data-nuevo><i class="fa-solid fa-plus"></i> Añadir</button>
        <div class="cal-filtros" role="group" aria-label="Mostrar">
          ${tipos.map(k => `<button type="button" data-filtro="${k}" style="--c:${TIPOS[k].color}"><i class="fa-solid ${TIPOS[k].icono}"></i>${TIPOS[k].label}</button>`).join('')}
        </div>
      </div>
      <div id="mi-calendario-container"></div>
      <button type="button" class="cal-fab" data-nuevo aria-label="Añadir evento"><i class="fa-solid fa-plus"></i></button>
    </div>
  `;

  let currentEventId = null;

  // Listeners
  setTimeout(() => {
    const btnGuardar = document.getElementById('btn-guardar-evento');
    if (btnGuardar) {
        const newBtn = btnGuardar.cloneNode(true);
        btnGuardar.parentNode.replaceChild(newBtn, btnGuardar);
        newBtn.addEventListener('click', (e) => guardarEventoCalendario(e));
    }

    const btnEditar = document.getElementById('btn-editar-evento');
    if (btnEditar) btnEditar.addEventListener('click', () => switchEventToEditMode());

    const btnEliminar = document.getElementById('btn-eliminar-evento');
    if (btnEliminar) btnEliminar.addEventListener('click', () => eliminarEventoCalendario());
  }, 100);

  const raiz = screen.querySelector('.cal');
  const cont = document.getElementById('mi-calendario-container');
  const calendar = { refetchEvents: () => pintar() };
  window.currentCalendarApp = calendar;

  /* ---------- Datos ---------- */
  // Todo se convierte a: { id, tipo, title, start, dia, hora, color, icono, hecho, personas, detalle, extendedProps }
  let items = [];
  function reunir(desde, hasta) {
    const db = getDB() || {};
    const out = [];
    const ver = (k) => tipos.includes(k) && !vista.ocultos.has(k);

    if (ver('eventos')) {
      // Solo Admin/CEO ven todos los eventos; los demás, aquellos en los que participan (el servidor aplica la misma regla)
      const veTodo = window.getUserRoles(user).some(r => /\b(admin|administrador|ceo)\b/i.test(r));
      (db.calendario_eventos || []).forEach(ev => {
        const colaboradores = (Array.isArray(ev.colaboradores) ? ev.colaboradores : []).map(participante);
        const attendees = (Array.isArray(ev.attendees) ? ev.attendees : []).map(participante);
        const todos = [...colaboradores, ...attendees];
        if (!veTodo && !todos.some(p => String(p.id) === String(user.id))) return;
        const start = leerFecha(ev.fecha_inicio);
        if (isNaN(start)) return;
        out.push({
          id: String(ev.id), tipo: 'eventos', title: ev.nombre || 'Evento', start, hora: horaDe(start),
          color: COLOR_EVENTO[ev.color] || TIPOS.eventos.color, hecho: false, detalle: ev.direccion || '',
          personas: [...new Map(todos.filter(p => p.nombre).map(p => [String(p.id ?? p.nombre), p.nombre])).values()],
          extendedProps: {
            real_end: ev.fecha_fin, direccion: ev.direccion, description: ev.descripcion, color: ev.color,
            colaboradores, attendees: ev.attendees || [], departamentos: ev.departamentos || []
          }
        });
      });
    }

    if (ver('cumple')) (db.Usuarios || []).forEach(w => {
      const p = String(w.dob || '').split(/[/-]/).map(Number);
      const [mes, dia] = p[0] > 31 ? [p[1], p[2]] : [p[0], p[1]]; // AAAA-MM-DD o MM/DD
      if (!mes || !dia) return;
      for (let y = desde.getFullYear(); y <= hasta.getFullYear(); y++) out.push({
        id: `bday_${w.id}_${y}`, tipo: 'cumple', title: `${w.nombre || ''} ${w.apellido || ''}`.trim(), start: new Date(y, mes - 1, dia),
        hora: '', color: TIPOS.cumple.color, hecho: false, detalle: 'Cumpleaños', personas: [], extendedProps: { workerId: w.id }
      });
    });

    if (ver('servicios')) extras.servicios.forEach(s => {
      const start = leerFecha(s.fecha_programada);
      if (isNaN(start)) return;
      out.push({
        id: 'servicio_' + s.id, tipo: 'servicios', title: `${s.tipo || 'Servicio'} — ${s.cliente?.nombre || 'Cliente'}`, start, hora: horaDe(start),
        color: TIPOS.servicios.color, hecho: s.estado === 'Realizado', detalle: s.cliente?.direccion || '',
        personas: (s.tecnicos || []).map(x => x.nombre), extendedProps: { dato: s }
      });
    });

    // Las tareas se muestran en hora de Florida, igual que en su sección
    if (ver('tareas')) extras.tareas.forEach(x => {
      const start = new Date(`${x.dia}T${x.hora}`);
      out.push({
        id: 'tarea_' + x.id, tipo: 'tareas', title: x.nota.split('\n')[0].slice(0, 120), start, hora: horaDe(start),
        color: TIPOS.tareas.color, hecho: x.estado === 'Completada', detalle: `Para ${x.para.nombre}`,
        personas: [x.para, ...x.colaboradores].map(p => p.nombre), extendedProps: { dato: x }
      });
    });

    return out.filter(e => e.start >= desde && e.start < hasta)
      .map(e => ({ ...e, dia: claveDe(e.start), icono: e.hecho ? 'fa-circle-check' : TIPOS[e.tipo].icono }))
      .sort((a, b) => a.start - b.start);
  }

  // Servicios y Tareas vienen del servidor (cada quien recibe solo lo que puede ver)
  async function cargarExtra(id) {
    if (!tipos.includes(id)) return;
    try {
      const r = await fetch(`/api/${id}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      extras[id] = j[id] || [];
      if (raiz.isConnected) pintar();
    } catch (e) { console.warn(`[CALENDARIO] ${id}:`, e.message); }
  }

  /* ---------- Vistas ---------- */
  const nombreDia = (clave) => {
    const n = Math.round((Date.UTC(...partes(clave)) - Date.UTC(...partes(claveDe(new Date())))) / 86400000);
    const largo = mayus(fechaDe(clave).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }));
    return n === 0 ? `Hoy · ${largo}` : n === 1 ? `Mañana · ${largo}` : largo;
  };
  const partes = (clave) => { const [y, m, d] = clave.split('-').map(Number); return [y, m - 1, d]; };
  const tarjeta = (e, conFecha) => {
    const cuando = [conFecha ? mayus(e.start.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })) : '', e.hora, e.detalle].filter(Boolean).join(' · ');
    return `<button type="button" class="cal-ev${e.hecho ? ' cal-hecho' : ''}" data-ev="${escCal(e.id)}" style="--c:${e.color}">
      <span class="cal-ico"><i class="fa-solid ${e.icono}"></i></span>
      <span class="cal-txt"><b>${escCal(e.title)}</b><small>${escCal(cuando)}</small></span>
      ${e.personas.length ? `<span class="cal-avs" title="${escCal(e.personas.join(', '))}">${e.personas.slice(0, 3).map(n => `<span>${escCal(n.trim().charAt(0).toUpperCase())}</span>`).join('')}${e.personas.length > 3 ? `<span>+${e.personas.length - 3}</span>` : ''}</span>` : ''}
    </button>`;
  };
  const inicioSemana = (d) => sumar(d, -d.getDay());
  const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

  // En escritorio el calendario llena justo lo que queda de ventana, para verlo sin deslizar la página
  function altoLibre() {
    let y = 0;
    for (let e = cont; e; e = e.offsetParent) y += e.offsetTop;
    return window.innerHeight - y - 18;
  }

  function vistaMes(hoy) {
    const primero = new Date(vista.ref.getFullYear(), vista.ref.getMonth(), 1);
    const desde = inicioSemana(primero);
    const ultimo = new Date(primero.getFullYear(), primero.getMonth() + 1, 0);
    const total = Math.ceil((primero.getDay() + ultimo.getDate()) / 7) * 7;
    const hasta = sumar(desde, total);
    const finProx = sumar(fechaDe(hoy), 31);
    // Una sola lectura cubre la cuadrícula y los próximos 30 días
    items = reunir(desde < fechaDe(hoy) ? desde : fechaDe(hoy), hasta > finProx ? hasta : finProx);
    const porDia = new Map();
    items.forEach(e => porDia.set(e.dia, [...(porDia.get(e.dia) || []), e]));

    const altoDia = escritorio() ? Math.max(58, Math.floor((altoLibre() - 34) / (total / 7))) : 0;
    const lineas = altoDia ? Math.max(1, Math.floor((altoDia - 33) / 23)) : 3; // las que caben en cada día
    const celdas = Array.from({ length: total }, (_, i) => {
      const d = sumar(desde, i), k = claveDe(d), evs = porDia.get(k) || [];
      const visibles = evs.length > lineas ? lineas - 1 : lineas;
      return `<div class="cal-dia${d.getMonth() !== primero.getMonth() ? ' cal-otro' : ''}${k === hoy ? ' cal-hoy' : ''}${k === vista.dia ? ' cal-sel' : ''}" data-dia="${k}">
        <button type="button" class="cal-num" aria-pressed="${k === vista.dia}" aria-label="${escCal(nombreDia(k))}${evs.length ? `, ${evs.length} en agenda` : ''}">${d.getDate()}</button>
        <div class="cal-puntos">${evs.slice(0, 4).map(e => `<i style="--c:${e.color}"></i>`).join('')}</div>
        <div class="cal-chips">${evs.slice(0, visibles).map(e => `<button type="button" class="cal-chip${e.hecho ? ' cal-hecho' : ''}" data-ev="${escCal(e.id)}" style="--c:${e.color}" title="${escCal([e.hora, e.title].filter(Boolean).join(' · '))}"><i class="fa-solid ${e.icono}"></i><span>${escCal(e.title)}</span></button>`).join('')}${evs.length > visibles ? `<button type="button" class="cal-mas">+${evs.length - visibles} más</button>` : ''}</div>
      </div>`;
    }).join('');

    const delDia = porDia.get(vista.dia) || [];
    const proximos = items.filter(e => e.dia > hoy && e.dia !== vista.dia && e.start < finProx && !e.hecho).slice(0, 5);
    cont.innerHTML = `<div class="cal-mes"${altoDia ? ` style="--dia:${altoDia}px;--alto:${altoDia * total / 7 + 34}px"` : ''}>
      <div class="cal-caja">
        <div class="cal-sem cal-cab">${DIAS.map(d => `<span>${d}</span>`).join('')}</div>
        <div class="cal-sem cal-dias" data-deslizar>${celdas}</div>
      </div>
      <aside class="cal-lado">
        <div class="cal-sub"><h3>${escCal(nombreDia(vista.dia))}</h3><button type="button" data-nuevo="${vista.dia}" aria-label="Añadir evento este día"><i class="fa-solid fa-plus"></i></button></div>
        <div class="cal-lista">${delDia.map(e => tarjeta(e)).join('') || '<div class="cal-nada">Nada programado este día</div>'}</div>
        ${proximos.length ? `<div class="cal-sub"><h3>Próximos<small>30 días</small></h3></div><div class="cal-lista">${proximos.map(e => tarjeta(e, true)).join('')}</div>` : ''}
      </aside>
    </div>`;
    return `${mayus(primero.toLocaleDateString('es-ES', { month: 'long' }))} <span>${primero.getFullYear()}</span>`;
  }

  function vistaSemana(hoy) {
    const desde = inicioSemana(vista.ref), fin = sumar(desde, 6);
    items = reunir(desde, sumar(desde, 7));
    cont.innerHTML = `<div class="cal-semana" data-deslizar style="--alto:${altoLibre()}px">${DIAS.map((n, i) => {
      const d = sumar(desde, i), k = claveDe(d), evs = items.filter(e => e.dia === k);
      return `<div class="cal-col${k === hoy ? ' cal-hoy' : ''}">
        <button type="button" class="cal-fecha" data-nuevo="${k}" aria-label="Añadir evento el ${escCal(nombreDia(k))}"><small>${n}</small>${d.getDate()}</button>
        <div class="cal-lista">${evs.map(e => tarjeta(e)).join('') || '<span class="cal-vacio-dia">Libre</span>'}</div>
      </div>`;
    }).join('')}</div>`;
    const mes = (d) => d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
    const a = desde.getMonth() === fin.getMonth() ? desde.getDate() : `${desde.getDate()} ${mes(desde)}`;
    return `${a} – ${fin.getDate()} ${mes(fin)} <span>${fin.getFullYear()}</span>`;
  }

  function pintar() {
    const hoy = claveDe(new Date());
    raiz.querySelector('.cal-titulo').innerHTML = vista.modo === 'mes' ? vistaMes(hoy) : vistaSemana(hoy);
    raiz.querySelectorAll('[data-modo]').forEach(b => b.setAttribute('aria-pressed', b.dataset.modo === vista.modo));
    raiz.querySelectorAll('[data-filtro]').forEach(b => b.setAttribute('aria-pressed', !vista.ocultos.has(b.dataset.filtro)));
  }

  function mover(n) {
    const hoy = new Date();
    if (vista.modo === 'mes') {
      vista.ref = new Date(vista.ref.getFullYear(), vista.ref.getMonth() + n, 1);
      const esActual = vista.ref.getFullYear() === hoy.getFullYear() && vista.ref.getMonth() === hoy.getMonth();
      vista.dia = claveDe(esActual ? hoy : vista.ref);
    } else {
      vista.ref = sumar(vista.ref, 7 * n);
      vista.dia = claveDe(vista.ref);
    }
    pintar();
  }

  function abrir(e) {
    const refrescar = () => cargarExtra(e.tipo);
    if (e.tipo === 'tareas') import('./tareas.js?v=2').then(m => m.abrirDetalleTarea(e.extendedProps.dato, refrescar));
    else if (e.tipo === 'servicios') import('./servicios.js?v=12').then(m => m.abrirDetalle(e.extendedProps.dato, refrescar));
    else if (e.tipo === 'cumple') abrirCumpleanos(e);
    else mostrarDetalleEventoCalendario(e);
  }

  raiz.addEventListener('click', (ev) => {
    const b = (sel) => ev.target.closest(sel);
    let x;
    if ((x = b('[data-ev]'))) { const e = items.find(i => i.id === x.dataset.ev); if (e) abrir(e); }
    else if ((x = b('[data-nuevo]'))) mostrarDetalleEventoCalendario(null, x.dataset.nuevo);
    else if ((x = b('[data-mover]'))) mover(Number(x.dataset.mover));
    else if (b('[data-hoy]')) { vista.ref = new Date(); vista.dia = claveDe(vista.ref); pintar(); }
    else if ((x = b('[data-modo]'))) { vista.modo = x.dataset.modo; vista.ref = fechaDe(vista.dia); pintar(); }
    else if ((x = b('[data-filtro]'))) { const k = x.dataset.filtro; if (!vista.ocultos.delete(k)) vista.ocultos.add(k); pintar(); }
    else if ((x = b('[data-dia]'))) {
      const k = x.dataset.dia, conTeclado = ev.detail === 0;
      vista.dia = k;
      if (x.classList.contains('cal-otro')) vista.ref = fechaDe(k);
      pintar();
      if (conTeclado) cont.querySelector(`[data-dia="${k}"] .cal-num`)?.focus();
    }
  });

  const escritorio = () => window.innerWidth >= 768;
  const alRedimensionar = () => {
    if (!raiz.isConnected) window.removeEventListener('resize', alRedimensionar);
    else if (escritorio() && screen.classList.contains('active')) pintar();
  };
  window.addEventListener('resize', alRedimensionar);

  // Deslizar a los lados cambia de mes o de semana
  let toque = null;
  cont.addEventListener('touchstart', (e) => { toque = e.touches.length === 1 && e.target.closest('[data-deslizar]') ? e.touches[0] : null; }, { passive: true });
  cont.addEventListener('touchend', (e) => {
    if (!toque) return;
    const f = e.changedTouches[0], dx = f.clientX - toque.clientX, dy = f.clientY - toque.clientY;
    toque = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) mover(dx < 0 ? 1 : -1);
  }, { passive: true });

  pintar();
  cargarExtra('servicios');
  cargarExtra('tareas');

  function abrirCumpleanos(event) {
    const w = (getDB().Usuarios || []).find(x => String(x.id) === String(event.extendedProps.workerId));
    if (!w) return;
    const puedeQuitar = window.getUserRoles(user).some(r => ['admin', 'súper admin', 'gerente', 'administrador', 'ceo'].includes(r));
    mostrarCumpleanos({
      nombre: `${w.nombre || ''} ${w.apellido || ''}`, foto: w.foto, fecha: event.start,
      alQuitar: puedeQuitar ? () => { currentEventId = event.id; eliminarEventoCalendario(); } : null
    });
  }

  // Duración en minutos; los eventos con otra duración agregan su propia opción
  const DURACIONES = [30, 60, 90, 120, 180, 240, 300, 480];
  const textoDuracion = (m) => (m < 60 ? `${m} min` : `${String(Math.round(m / 6) / 10).replace('.', ',')} ${m === 60 ? 'hora' : 'horas'}`);
  function ponerDuracion(min) {
    const lista = [...new Set([...DURACIONES, min])].sort((a, b) => a - b);
    const sel = document.getElementById('ev-duracion');
    sel.innerHTML = lista.map(m => `<option value="${m}">${textoDuracion(m)}</option>`).join('');
    sel.value = String(min);
  }
  function pintarCuando() {
    const v = document.getElementById('ev-fecha-inicio').value;
    const ini = v ? new Date(v) : null;
    const fin = ini && new Date(ini.getTime() + Number(document.getElementById('ev-duracion').value) * 60000);
    document.getElementById('ev-cuando').textContent = !ini || isNaN(ini) ? ''
      : `${mayus(ini.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))}, de ${horaDe(ini)} a ${horaDe(fin)}`;
  }
  const contarColabs = () => {
    const n = document.querySelectorAll('.ev-colab-chk:checked').length;
    document.getElementById('ev-colab-n').textContent = n ? `· ${n}` : '';
  };

  // modo: 'ver' (ficha de solo lectura), 'editar' o 'crear'
  function ponerModo(modo) {
    const $ = (id) => document.getElementById(id);
    const ver = modo === 'ver';
    $('modal-calendar-event').dataset.modo = modo;
    ['ev-nombre', 'ev-fecha-inicio', 'ev-descripcion', 'ev-direccion'].forEach(id => { $(id).readOnly = ver; });
    $('ev-duracion').disabled = ver;
    document.querySelectorAll('input[name="ev-color"], input[name="ev-depto"], .ev-colab-chk').forEach(x => { x.disabled = ver; });
    // Desactivado además de oculto: así Enter no guarda desde la ficha
    const guardar = $('btn-guardar-evento');
    guardar.classList.toggle('nuclear-hidden', ver);
    guardar.disabled = ver;
    guardar.innerHTML = 'Guardar evento';
    $('btn-editar-evento').classList.toggle('hidden', !ver);
    $('btn-cancelar-evento').textContent = ver ? 'Cerrar' : 'Cancelar';
    // Solo Admin/CEO pueden eliminar
    const puedeEliminar = window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo'].includes(r));
    $('btn-eliminar-evento').classList.toggle('hidden', !ver || !puedeEliminar);
    // En la ficha no se muestran las secciones vacías
    const vacio = (sel, si) => document.querySelector(sel).classList.toggle('evf-vacio', si);
    vacio('.evf-direccion', !$('ev-direccion').value);
    vacio('.evf-detalles', !$('ev-descripcion').value);
    vacio('.evf-deptos', !document.querySelector('input[name="ev-depto"]:checked'));
    prepararProspectoUI(!ver);
    if (!ver) prepararDireccion(); else $('ev-map-preview').classList.add('hidden');
  }

  // dia (AAAA-MM-DD): al añadir desde un día concreto, la fecha ya viene puesta
  function mostrarDetalleEventoCalendario(event, dia = '') {
    const modal = document.getElementById('modal-calendar-event');
    if (!modal) return;
    const $ = (id) => document.getElementById(id);
    const props = event?.extendedProps || {};
    const local = (d) => `${claveDe(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}`;

    currentEventId = event ? event.id : null;
    $('form-calendario-evento').reset();
    $('ev-nombre').value = event ? event.title : '';
    $('ev-fecha-inicio').value = event ? local(event.start) : dia ? `${dia}T09:00` : '';
    const fin = props.real_end ? leerFecha(props.real_end) : null;
    const minutos = fin && !isNaN(fin) ? Math.round((fin - event.start) / 60000) : 60;
    ponerDuracion(minutos > 0 ? minutos : 60);
    $('ev-direccion').value = props.direccion || '';
    $('ev-direccion-link').href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(props.direccion || '')}`;
    $('ev-descripcion').value = props.description || '';
    const estados = { 'Verde': 'Cita', 'Amarillo': 'Hold', 'Naranja': 'Hold', 'Azul': 'Reagendar', 'Rojo': 'Cancelado' };
    const estado = document.querySelector(`input[name="ev-color"][value="${estados[props.color] || props.color || 'Cita'}"]`);
    if (estado) estado.checked = true;
    document.querySelectorAll('input[name="ev-depto"]').forEach(x => { x.checked = (props.departamentos || []).includes(x.value); });
    cargarEquipo(event);

    $('modal-calendar-title').textContent = event ? event.title : 'Nuevo evento';
    $('modal-calendar-sub').textContent = event ? 'Detalles del evento' : 'Tú quedas incluido automáticamente';
    $('modal-calendar-icono').className = `fa-solid ${event ? 'fa-calendar-check' : 'fa-calendar-plus'}`;
    ponerModo(event ? 'ver' : 'crear');
    pintarCuando();
    modal.classList.remove('nuclear-hidden');
    modal.style.display = 'flex';
    modal.querySelector('.evf-cuerpo').scrollTop = 0;

    // El formulario vive en index.html: sus eventos se conectan una sola vez
    if (modal._listo) return;
    modal._listo = true;
    $('ev-fecha-inicio').addEventListener('input', pintarCuando);
    $('ev-duracion').addEventListener('change', pintarCuando);
    $('ev-colaboradores-list').addEventListener('change', contarColabs);
    $('ev-colab-buscar').addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      $('ev-colaboradores-list').querySelectorAll('label').forEach(l => { l.hidden = !!q && !l.textContent.toLowerCase().includes(q); });
    });
    $('ev-colab-buscar').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    modal.addEventListener('mousedown', (e) => { if (e.target === modal && modal.dataset.modo === 'ver') window.closeModals(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal.dataset.modo === 'ver' && modal.style.display !== 'none') window.closeModals(); });
  }

  async function cargarEquipo(event) {
    const cont = document.getElementById('ev-colaboradores-list');
    const props = event?.extendedProps || {};
    const lista = (v) => (Array.isArray(v) ? v : []).map(participante);
    const dentro = [...lista(props.attendees), ...lista(props.colaboradores)];
    cont.innerHTML = '<p>Cargando equipo...</p>';
    contarColabs();
    const pedido = cont._pedido = {}; // si se abre otro evento antes de terminar, esta respuesta se descarta
    try {
      const equipo = (await getAdminWorkers() || []).map(w => {
        const nombre = `${w.nombre || ''} ${w.apellido || ''}`.trim(), email = w.email || '';
        return { id: w.id, nombre, email, rol: window.rolLabel(window.getUserRoles(w)[0] || 'Sin rol'),
          marcado: dentro.some(p => String(p.id) === String(w.id) || (p.email && p.email === email)) };
      }).sort((a, b) => b.marcado - a.marcado || a.nombre.localeCompare(b.nombre));
      if (cont._pedido !== pedido) return;
      const ver = document.getElementById('modal-calendar-event').dataset.modo === 'ver';
      cont.innerHTML = equipo.map(w => `<label title="${escCal(w.email)}">
          <span class="evf-av">${escCal(w.nombre.charAt(0).toUpperCase())}</span>
          <span class="evf-per"><b>${escCal(w.nombre)}</b><small>${escCal(w.rol)}</small></span>
          <input type="checkbox" class="ev-colab-chk" data-worker="${escCal(JSON.stringify({ id: w.id, nombre: w.nombre, email: w.email }))}" ${w.marcado ? 'checked' : ''} ${ver ? 'disabled' : ''}>
        </label>`).join('') || '<p>No hay colaboradores registrados.</p>';
      cont.scrollTop = 0;
      contarColabs();
    } catch (err) {
      if (cont._pedido === pedido) cont.innerHTML = '<p>No se pudo cargar el equipo.</p>';
      console.error('[CALENDAR] Error loading workers:', err);
    }
  }

  // Autocompletado de Google y mapa pequeño de la dirección
  function prepararDireccion() {
    const evDirInput = document.getElementById('ev-direccion');
    const evMapPreview = document.getElementById('ev-map-preview');
    const evMapCanvas = document.getElementById('ev-map-canvas');

    if (evDirInput && window.google && window.google.maps) {
        const updateMiniMap = (lat, lng) => {
            if (evMapPreview) evMapPreview.classList.remove('hidden');
            if (!evDirInput._evMap) {
                evDirInput._evMap = new google.maps.Map(evMapCanvas, {
                    center: { lat, lng },
                    zoom: 15,
                    mapTypeId: 'roadmap',
                    disableDefaultUI: true,
                    gestureHandling: 'none',
                    styles: [
                        { elementType: 'geometry', stylers: [{ color: '#1a2035' }] },
                        { elementType: 'labels.text.fill', stylers: [{ color: '#00f5d4' }] },
                        { elementType: 'labels.text.stroke', stylers: [{ color: '#0a1628' }] },
                        { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1e3a5f' }] },
                        { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0d1f3c' }] },
                        { featureType: 'poi', stylers: [{ visibility: 'off' }] }
                    ]
                });
                evDirInput._evMarker = new google.maps.Marker({
                    position: { lat, lng },
                    map: evDirInput._evMap,
                    icon: {
                        path: google.maps.SymbolPath.CIRCLE,
                        scale: 8,
                        fillColor: '#00f5d4',
                        fillOpacity: 1,
                        strokeColor: '#ffffff',
                        strokeWeight: 2
                    }
                });
            } else {
                evDirInput._evMap.setCenter({ lat, lng });
                evDirInput._evMarker.setPosition({ lat, lng });
                google.maps.event.trigger(evDirInput._evMap, 'resize');
            }
        };

        if (!evDirInput._placesInit && window.google.maps.places) {
            evDirInput._placesInit = true;
            const autocomplete = new google.maps.places.Autocomplete(evDirInput, {
                types: ['address'],
                fields: ['formatted_address', 'geometry', 'name']
            });

            autocomplete.addListener('place_changed', () => {
                const place = autocomplete.getPlace();
                if (place && place.geometry) {
                    const loc = place.geometry.location;
                    updateMiniMap(loc.lat(), loc.lng());
                    evDirInput.value = place.formatted_address || place.name || evDirInput.value;
                }
            });

            evDirInput.addEventListener('input', () => {
                if (!evDirInput.value.trim() && evMapPreview) {
                    evMapPreview.classList.add('hidden');
                }
            });
        }

        if (evDirInput.value.trim()) {
            const geocoder = new google.maps.Geocoder();
            geocoder.geocode({ address: evDirInput.value }, (results, status) => {
                if (status === 'OK' && results[0].geometry) {
                    const loc = results[0].geometry.location;
                    updateMiniMap(loc.lat(), loc.lng());
                }
            });
        } else if (evMapPreview) {
            evMapPreview.classList.add('hidden');
        }
    }
  }

  async function guardarEventoCalendario(e) {
    if (e) e.preventDefault();
    const btnGuardar = document.getElementById('btn-guardar-evento');
    
    try {
        const nombre = document.getElementById('ev-nombre').value;
        if (!nombre) { import('../components/toast.js').then(m => m.showToast('Nombre obligatorio', 'error')); return; }

        const fechaInicioVal = document.getElementById('ev-fecha-inicio').value;
        if (!fechaInicioVal) { import('../components/toast.js').then(m => m.showToast('Fecha inicio obligatoria', 'error')); return; }

        const quiereProspecto = !!document.getElementById('ev-crear-prospecto')?.checked;
        if (quiereProspecto && (!(document.getElementById('ev-pros-nombre').value || '').trim() || !(document.getElementById('ev-pros-telefono').value || '').trim())) {
            import('../components/toast.js').then(m => m.showToast('Para crear el prospecto escribe el nombre y el teléfono', 'error'));
            return;
        }

        btnGuardar.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
        btnGuardar.disabled = true;

        const fecha_inicio = new Date(fechaInicioVal).toISOString();
        const fecha_fin = new Date(new Date(fechaInicioVal).getTime() + Number(document.getElementById('ev-duracion').value) * 60000).toISOString();
        
        const direccion = document.getElementById('ev-direccion').value;
        const descripcion = document.getElementById('ev-descripcion').value;
        
        const colorNode = document.querySelector('input[name="ev-color"]:checked');
        let color = colorNode ? colorNode.value : 'Cita';
        const newToLegacy = { 'Cita': 'Verde', 'Hold': 'Amarillo', 'Reagendar': 'Azul', 'Cancelado': 'Rojo' };
        color = newToLegacy[color] || color;

        const departamentos = Array.from(document.querySelectorAll('input[name="ev-depto"]:checked')).map(el => el.value);
        
        const attendees = Array.from(document.querySelectorAll('.ev-colab-chk:checked')).map(chk => {
            try { return JSON.parse(chk.getAttribute('data-worker')); } catch(e) { return null; }
        }).filter(Boolean);

        // Vendor is automatically the collaborator
        const colaboradores = [{
            id: user.id,
            nombre: `${user.nombre || ''} ${user.apellido || ''}`.trim(),
            email: user.email || ''
        }];

        const db = getDB();
        if (!db.calendario_eventos) db.calendario_eventos = [];

        const existingIdx = db.calendario_eventos.findIndex(ev => ev.id === currentEventId);

        const newEvent = {
            id: currentEventId || ('ev_' + Date.now()),
            nombre,
            fecha_inicio,
            fecha_fin,
            direccion,
            descripcion,
            color,
            colaboradores,
            departamentos,
            attendees: attendees,
            created_at: new Date().toISOString()
        };

        if (existingIdx !== -1) {
            db.calendario_eventos[existingIdx] = newEvent;
        } else {
            db.calendario_eventos.push(newEvent);
        }
        await saveGranular('calendario_eventos', [newEvent]);

        // ── SYNC WITH GOOGLE CALENDAR VIA N8N ──
        try {
            fetch('https://n8n.renewgroup.site/webhook/calendario-renew', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    action: 'create_event',
                    source: 'mobile_app',
                    user: {
                        id: user.id,
                        nombre: `${user.nombre || ''} ${user.apellido || ''}`.trim(),
                        email: user.email || ''
                    },
                    event: {
                        id: newEvent.id,
                        summary: nombre,
                        location: direccion || '',
                    direccion: direccion || '',
                        description: descripcion,
                        start: fecha_inicio,
                        end: fecha_fin || new Date(new Date(fecha_inicio).getTime() + 3600000).toISOString(),
                        color: color,
                        colaboradores: colaboradores
                    }
                })
            }).catch(e => console.error('[N8N-SYNC-ERR]', e));
        } catch (n8nErr) {
            console.error('[N8N-ERR]', n8nErr);
        }

        let msgGuardado = 'Evento guardado';
        if (quiereProspecto) {
            try {
                // Representantes = todos los colaboradores de la cita (los marcados + quien la crea)
                const repsCita = [...attendees, ...colaboradores].filter((r, i, arr) => r && r.id && arr.findIndex(x => String(x.id) === String(r.id)) === i);
                const r = await crearProspectoDesdeCita(direccion, departamentos, repsCita);
                if (r.ok) msgGuardado = r.existente
                    ? `Evento guardado · ${r.cliente.nombre} ya existía como cliente (mismo teléfono)`
                    : `Evento guardado y ${r.cliente.nombre} creado como prospecto`;
            } catch (pe) {
                console.error('[CITA→PROSPECTO]', pe);
                msgGuardado = 'Evento guardado, pero no se pudo crear el prospecto';
            }
        }
        import('../components/toast.js').then(m => m.showToast(msgGuardado, msgGuardado.includes('no se pudo') ? 'error' : 'success'));
        
        // Close modal
        const modal = document.getElementById('modal-calendar-event');
        if (modal) {
            modal.classList.add('nuclear-hidden');
            modal.style.display = 'none';
        }

        // Refresh calendar
        calendar.refetchEvents();

    } catch (err) {
        console.error(err);
        import('../components/toast.js').then(m => m.showToast('Error al guardar', 'error'));
    } finally {
        btnGuardar.innerHTML = 'Guardar evento';
        btnGuardar.disabled = false;
    }
  }

  // ── Crear prospecto desde la cita ──
  function prepararProspectoUI(mostrar) {
      const wrap = document.getElementById('ev-prospecto-wrap');
      const chk = document.getElementById('ev-crear-prospecto');
      const campos = document.getElementById('ev-prospecto-campos');
      if (!wrap || !chk || !campos) return;
      wrap.style.display = mostrar ? '' : 'none';
      chk.checked = false;
      ['ev-pros-nombre', 'ev-pros-telefono', 'ev-pros-email'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
      campos.classList.add('nuclear-hidden'); campos.style.display = 'none';
      if (!chk._listo) {
          chk._listo = true;
          chk.addEventListener('change', () => {
              campos.classList.toggle('nuclear-hidden', !chk.checked);
              campos.style.display = chk.checked ? '' : 'none';
              if (chk.checked) campos.scrollIntoView({ block: 'nearest' });
              const nom = document.getElementById('ev-pros-nombre');
              if (chk.checked && nom && !nom.value) {
                  // Sugerir el nombre a partir del título de la cita ("CITA Leonardo Martín" → "Leonardo Martín")
                  nom.value = (document.getElementById('ev-nombre').value || '').replace(/^\s*(cita|instalaci[oó]n|visita)\s*[:\-]?\s*/i, '').trim();
              }
          });
      }
  }

  // Devuelve { ok, cliente, existente } o { ok:false, msg }
  // reps: colaboradores marcados en la cita → quedan como representantes del prospecto
  async function crearProspectoDesdeCita(direccion, departamentos, reps = []) {
      const nombre = (document.getElementById('ev-pros-nombre').value || '').trim();
      const telefono = (document.getElementById('ev-pros-telefono').value || '').trim();
      const email = (document.getElementById('ev-pros-email').value || '').trim();
      if (!nombre || !telefono) return { ok: false, msg: 'Para crear el prospecto escribe el nombre y el teléfono' };

      const db = getDB();
      if (!db.Clientes_Maestro) db.Clientes_Maestro = [];
      const dig = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : d; };
      const existente = db.Clientes_Maestro.find(c => dig(c.telefono) && dig(c.telefono) === dig(telefono));
      if (existente) return { ok: true, cliente: existente, existente: true };

      const nombreUsuario = `${user.nombre || ''} ${user.apellido || ''}`.trim();
      const repsOk = (reps || []).filter(r => r && r.id);
      const repsIds = repsOk.length ? repsOk.map(r => r.id).join(',') : user.id;
      const repsNombres = repsOk.length ? repsOk.map(r => r.nombre).filter(Boolean).join(', ') : (nombreUsuario || 'Representante');
      const depts = (departamentos || []).filter(Boolean);
      const hoy = new Date().toISOString();
      const nuevo = {
          id: genId('cli', db),
          nombre,
          telefono,
          email: email || 'Sin Email',
          direccion: direccion || 'Pendiente',
          zip: 'Pendiente',
          dob: '-',
          state_id: '-',
          estado: 'Lead',
          macro_estado: 'Prospecto',
          departamento: depts[0] || null,
          departamentos_activos: depts,
          fecha: hoy,
          fecha_inicio: hoy.split('T')[0],
          notas: 'Creado desde una cita del calendario',
          origen_tipo: 'representante',
          origen_id: user.id,
          origen_nombre: nombreUsuario || 'Representante',
          vendedor_asignado_id: repsIds,
          vendedor_asignado_nombre: repsNombres
      };
      db.Clientes_Maestro.push(nuevo);
      await saveGranular('clientes_maestro', [nuevo]);
      return { ok: true, cliente: nuevo, existente: false };
  }

  function switchEventToEditMode() {
      document.getElementById('modal-calendar-title').textContent = 'Editar evento';
      document.getElementById('modal-calendar-sub').textContent = 'Cambia lo que necesites y guarda';
      document.getElementById('modal-calendar-icono').className = 'fa-solid fa-pen';
      ponerModo('editar');
  }

  async function eliminarEventoCalendario() {
      if (!currentEventId) return;
      if (!confirm('¿Estás seguro de eliminar este evento?')) return;
      
      try {
          const btnEliminar = document.getElementById('btn-eliminar-evento');
          btnEliminar.disabled = true;
          btnEliminar.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
          
          if (currentEventId.startsWith('bday_')) {
              // Delete birthday
              const workerId = currentEventId.replace(/^bday_|_\d{4}$/g, ''); // el id puede llevar guiones bajos
              const db = getDB();
              const worker = (db.Usuarios || []).find(w => String(w.id) === String(workerId));
              if (worker) {
                  worker.dob = ''; // Clear DOB
                  await saveGranular('Usuarios', [worker]);
              }
              import('../components/toast.js').then(m => m.showToast('Cumpleaños eliminado', 'success'));
          } else {
              // Delete normal event
              await deleteRecord('calendario_eventos', currentEventId);
              
              const db = getDB();
              db.calendario_eventos = (db.calendario_eventos || []).filter(ev => ev.id !== currentEventId);
              
              import('../components/toast.js').then(m => m.showToast('Evento eliminado', 'success'));
          }
          
          // Close modal
          const modal = document.getElementById('modal-calendar-event');
          if (modal) {
              modal.classList.add('nuclear-hidden');
              modal.style.display = 'none';
          }
          
          calendar.refetchEvents();
      } catch (err) {
          console.error(err);
          import('../components/toast.js').then(m => m.showToast('Error al eliminar', 'error'));
      } finally {
          const btnEliminar = document.getElementById('btn-eliminar-evento');
          if (btnEliminar) {
              btnEliminar.disabled = false;
              btnEliminar.innerHTML = 'Eliminar';
          }
      }
  }
}
