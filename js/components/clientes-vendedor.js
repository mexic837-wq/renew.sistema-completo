/* Ventana con todos los clientes de una persona del equipo (Mi Equipo → "Ventas") */
import { getDB, isProjectFinished } from '../api.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sinAcentos = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const lista = (v) => String(v || '').split(',').map(x => x.trim()).filter(Boolean);

// Mismos nombres que las pestañas de Clientes
const ETAPAS = [['todos', 'Todos'], ['prospecto', 'Prospecto'], ['aplicado', 'Aplicado'], ['cliente', 'Cliente'], ['declinado', 'Declinado']];

/** Clientes agrupados por representante: Map(idUsuario → [{ c, etapa, fase, unidad, fecha }]) */
export function clientesPorRepresentante() {
  const db = getDB();
  const proyectos = new Map();
  (db.Proyectos_Dinamicos || []).forEach(p => {
    const k = String(p.cliente_id);
    if (!proyectos.has(k)) proyectos.set(k, []);
    proyectos.get(k).push(p);
  });
  const fases = new Map((db.Admin_Fases || []).map(f => [String(f.id), f.nombre]));
  const pipelines = new Map((db.Admin_Pipelines || []).map(p => [String(p.id), p.nombre]));
  const mapa = new Map();
  (db.Clientes_Maestro || []).forEach(c => {
    const ps = proyectos.get(String(c.id)) || [];
    // El representante del cliente; si no tiene, quien lleva sus proyectos
    let reps = lista(c.vendedor_asignado_id);
    if (!reps.length) reps = ps.flatMap(p => lista(p.responsable_id));
    if (!reps.length) return;
    const vivos = ps.filter(p => p.estado !== 'Declinado');
    const abierto = vivos.find(p => !isProjectFinished(p, db));
    const etapa = c.macro_estado === 'Declinado' ? 'declinado' : !vivos.length ? 'prospecto' : abierto ? 'aplicado' : 'cliente';
    const p = abierto || vivos[0];
    const adj = c.adjuntos_oficina && typeof c.adjuntos_oficina === 'object' ? c.adjuntos_oficina : {};
    const deptos = Array.isArray(c.departamentos_activos) && c.departamentos_activos.length ? c.departamentos_activos : [c.departamento].filter(Boolean);
    const dato = {
      c, etapa,
      fase: etapa === 'aplicado' ? fases.get(String(p.fase_id)) || '' : '',
      unidad: [...new Set(vivos.length ? vivos.map(x => pipelines.get(String(x.pipeline_id))).filter(Boolean) : deptos)].map(u => String(u).replace(/renew /i, '')).join(', '),
      fecha: (etapa === 'declinado' && adj.fecha_declinado) || (etapa === 'cliente' && p.fecha_cierre) || (etapa !== 'prospecto' && p && (p.created_at || p.fecha)) || c.fecha || c.fecha_inicio || c.fecha_registro || c.created_at || '',
    };
    new Set(reps).forEach(id => { if (!mapa.has(id)) mapa.set(id, []); mapa.get(id).push(dato); });
  });
  return mapa;
}

const ms = (v) => { const t = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T12:00:00' : v).getTime(); return isNaN(t) ? 0 : t; };
const fechaTxt = (v) => (ms(v) ? new Date(ms(v)).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }) : '');

export function abrirClientesDe(persona) {
  estilos();
  document.getElementById('cv-fondo')?.remove();
  const datos = (clientesPorRepresentante().get(String(persona.id)) || []).sort((a, b) => ms(b.fecha) - ms(a.fecha));
  const cuantos = (e) => (e === 'todos' ? datos.length : datos.filter(d => d.etapa === e).length);
  const nombre = `${persona.nombre || ''} ${persona.apellido || ''}`.trim();
  let etapa = 'todos';

  const fondo = document.createElement('div');
  fondo.id = 'cv-fondo';
  fondo.innerHTML = `
    <div class="cv-caja" role="dialog" aria-modal="true" aria-label="Clientes de ${esc(nombre)}">
      <div class="cv-cab">
        <div><h3>${esc(nombre)}</h3><p>${datos.length} cliente${datos.length === 1 ? '' : 's'} · ${cuantos('cliente')} con venta cerrada</p></div>
        <button type="button" class="cv-x" aria-label="Cerrar">&times;</button>
      </div>
      <input type="search" class="cv-buscar" placeholder="Buscar por nombre o teléfono..." autocomplete="off">
      <div class="cv-tabs">${ETAPAS.map(([k, n]) => `<button type="button" data-etapa="${k}">${n} <b>${cuantos(k)}</b></button>`).join('')}</div>
      <div class="cv-lista"></div>
    </div>`;
  document.body.appendChild(fondo);
  const cont = fondo.querySelector('.cv-lista');
  const buscar = fondo.querySelector('.cv-buscar');

  const pintar = () => {
    fondo.querySelectorAll('[data-etapa]').forEach(b => b.classList.toggle('on', b.dataset.etapa === etapa));
    const q = sinAcentos(buscar.value).trim();
    const dig = q.replace(/\D/g, '');
    const vis = datos.filter(d => (etapa === 'todos' || d.etapa === etapa)
      && (!q || sinAcentos(d.c.nombre).includes(q) || (dig.length >= 4 && String(d.c.telefono || '').replace(/\D/g, '').includes(dig))));
    cont.innerHTML = vis.length ? vis.map(d => `
      <button type="button" class="cv-item" data-id="${esc(d.c.id)}">
        <span class="cv-datos"><strong>${esc(d.c.nombre || 'Sin nombre')}</strong>
          <small>${[d.c.telefono, d.unidad, fechaTxt(d.fecha)].filter(Boolean).map(esc).join(' · ')}</small>
          ${d.fase ? `<small>Fase: ${esc(d.fase)}</small>` : ''}</span>
        <span class="cv-etapa is-${d.etapa}">${ETAPAS.find(e => e[0] === d.etapa)[1]}</span>
      </button>`).join('') : `<p class="cv-vacio">${datos.length ? 'Sin resultados' : 'Todavía no tiene clientes a su nombre'}</p>`;
  };
  const teclas = (e) => { if (e.key === 'Escape') cerrar(); };
  const cerrar = () => { fondo.remove(); document.removeEventListener('keydown', teclas); };
  document.addEventListener('keydown', teclas);
  buscar.addEventListener('input', pintar);
  fondo.addEventListener('click', async (e) => {
    if (e.target === fondo || e.target.closest('.cv-x')) return cerrar();
    const tab = e.target.closest('[data-etapa]');
    if (tab) { etapa = tab.dataset.etapa; cont.scrollTop = 0; return pintar(); }
    const item = e.target.closest('.cv-item');
    if (!item) return;
    cerrar();
    const { abrirClienteDesdeEnlace } = await import('../screens/clients.js?v=38'); // misma versión que en app.js
    abrirClienteDesdeEnlace(item.dataset.id);
  });
  pintar();
}

function estilos() {
  if (document.getElementById('cv-estilos')) return;
  const s = document.createElement('style');
  s.id = 'cv-estilos';
  s.textContent = `
  #cv-fondo{position:fixed;inset:0;z-index:9990;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(2,6,23,.55);backdrop-filter:blur(4px)}
  .cv-caja{width:100%;max-width:560px;height:min(720px,90vh);box-sizing:border-box;padding:20px;border-radius:20px;border:1px solid var(--border);background:var(--surface);color:var(--text-primary);display:flex;flex-direction:column;gap:12px}
  .cv-cab{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
  .cv-cab h3{margin:0;font-size:1.1rem;font-weight:800}.cv-cab p{margin:2px 0 0;font-size:.8rem;color:var(--text-muted)}
  .cv-x{width:40px;height:40px;border:0;background:none;color:var(--text-muted);font-size:1.5rem;cursor:pointer}
  .cv-buscar{width:100%;box-sizing:border-box;padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--surface-alt);color:var(--text-primary);font:inherit;font-size:16px;outline:none}
  .cv-buscar:focus{border-color:var(--primary)}
  .cv-tabs{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;flex-shrink:0}
  .cv-tabs button{flex-shrink:0;min-height:36px;padding:0 12px;border-radius:999px;border:1px solid var(--border);background:transparent;color:var(--text-secondary);font:inherit;font-size:.78rem;font-weight:700;cursor:pointer}
  .cv-tabs button.on{background:var(--primary);border-color:var(--primary);color:#0f172a}
  .cv-lista{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:8px}
  .cv-item{flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;padding:12px 14px;border:1px solid var(--border);border-radius:14px;background:var(--surface-alt);color:var(--text-primary);font:inherit;text-align:left;cursor:pointer}
  .cv-item:hover{border-color:var(--primary)}
  .cv-datos{display:flex;flex-direction:column;min-width:0;gap:2px}
  .cv-datos strong{font-size:.92rem;overflow-wrap:anywhere}.cv-datos small{font-size:.76rem;color:var(--text-muted)}
  .cv-etapa{flex-shrink:0;padding:4px 10px;border-radius:999px;font-size:.7rem;font-weight:800}
  .cv-etapa.is-prospecto{background:#dbeafe;color:#1e40af}.cv-etapa.is-aplicado{background:#fef3c7;color:#92400e}
  .cv-etapa.is-cliente{background:#d1fae5;color:#065f46}.cv-etapa.is-declinado{background:#fee2e2;color:#991b1b}
  .cv-vacio{margin:40px 0;text-align:center;color:var(--text-muted)}`;
  document.head.appendChild(s);
}
