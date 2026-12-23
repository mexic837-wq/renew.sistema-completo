/* ============================================================
   RENEW OS – components/historial-asignaciones.js
   Clientes → "Asignaciones" (solo Admin y CEO): todas las asignaciones y reasignaciones
   de representante, de la más reciente a la más vieja.
   Sale de adjuntos_oficina.historial_asignaciones de cada cliente, que escribe el servidor.
   Lo anterior a ese registro no tiene fecha: se deduce de quién dio de alta al cliente.
   ============================================================ */
import { estilosRespuesta, estadoRespuesta } from './respuesta.js?v=1';

const ZONA = 'America/New_York';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sinAcentos = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ids = (v) => String(v || '').split(',').map(x => x.trim()).filter(Boolean);
const nombreDe = (u) => (u ? `${u.nombre || ''} ${u.apellido || ''}`.trim() : '');
const fmt = (f, op) => new Date(f).toLocaleString('es-US', { timeZone: ZONA, ...op });

/** [{ cliente, fecha, a_id, a, antes, por, pide, respuesta, previa }] de los clientes dados. */
export function asignacionesDe(clientes, usuarios) {
    const mapa = new Map((usuarios || []).map(u => [String(u.id), u]));
    const nombres = (v, escrito) => escrito || ids(v).map(id => nombreDe(mapa.get(id))).filter(Boolean).join(', ') || 'Representante';
    const lista = [];
    for (const c of clientes) {
        const hist = c.adjuntos_oficina?.historial_asignaciones;
        if (Array.isArray(hist) && hist.length) {
            hist.forEach(h => { if (h && !isNaN(new Date(h.fecha))) lista.push({ ...h, a: nombres(h.a_id, h.a), antes: h.antes || (h.antes_id ? nombres(h.antes_id) : ''), cliente: c }); });
            continue;
        }
        // Lo dio de alta otra persona: alguien se lo asignó antes de que existiera el registro
        const reps = ids(c.vendedor_asignado_id);
        if (reps.length && c.origen_id && !reps.includes(String(c.origen_id))) {
            lista.push({ previa: true, a_id: c.vendedor_asignado_id, a: nombres(c.vendedor_asignado_id, c.vendedor_asignado_nombre), alta: c.origen_nombre || nombreDe(mapa.get(String(c.origen_id))), cliente: c });
        }
    }
    const alta = (x) => new Date(x.cliente.fecha || x.cliente.fecha_inicio || 0).getTime() || 0;
    return lista.sort((a, b) => (a.previa ? 1 : 0) - (b.previa ? 1 : 0) || (a.previa ? alta(b) - alta(a) : new Date(b.fecha) - new Date(a.fecha)));
}

/** Busca por cliente, teléfono, representante (nuevo o anterior) o quien asignó. */
export function buscarAsignaciones(lista, texto) {
    const q = sinAcentos(texto).trim(), dig = q.replace(/\D/g, '');
    if (!q) return lista;
    return lista.filter(x => [x.cliente.nombre, x.cliente.email, x.a, x.antes, x.por, x.alta].some(v => sinAcentos(v).includes(q))
        || (dig.length >= 4 && String(x.cliente.telefono || '').replace(/\D/g, '').includes(dig)));
}

const FILTROS = {
    todas: ['Todas', () => true],
    asignado: ['Asignados', x => !x.previa && !x.antes],
    reasignado: ['Reasignados', x => !x.previa && !!x.antes],
    previa: ['Antes del registro', x => !!x.previa],
};
const estado = { filtro: 'todas', rep: '' };

function filaHtml(x, i) {
    const tipo = x.previa ? ['Anterior', 'gris'] : x.antes ? ['Reasignado', 'ambar'] : ['Asignado', 'verde'];
    return `<button type="button" class="ha-fila" data-i="${i}">
        <span class="ha-hora">${x.previa ? 'Sin fecha' : fmt(x.fecha, { hour: 'numeric', minute: '2-digit' })}</span>
        <span class="ha-cliente"><b>${esc(x.cliente.nombre || 'Sin nombre')}</b>${x.cliente.telefono ? `<small>${esc(x.cliente.telefono)}</small>` : ''}</span>
        <span class="ha-rep"><span>${x.antes ? `<s>${esc(x.antes)}</s> <i class="fa-solid fa-arrow-right" aria-label="pasó a"></i> ` : ''}<b>${esc(x.a)}</b></span>
            <small>${x.previa ? (x.alta ? `Cliente registrado por ${esc(x.alta)}` : '') : `Por ${esc(x.por || 'Sistema')}`}</small>
            ${x.pide ? estadoRespuesta(x.respuesta || { acepta: null }) : ''}</span>
        <span class="ha-tipo ${tipo[1]}">${tipo[0]}</span>
    </button>`;
}

export function pintarAsignaciones(cont, lista, abrirCliente) {
    estilos();
    estilosRespuesta();
    const reps = [...new Set(lista.map(x => x.a))].sort((a, b) => a.localeCompare(b));
    if (estado.rep && !reps.includes(estado.rep)) estado.rep = '';
    const delRep = lista.filter(x => !estado.rep || x.a === estado.rep || x.antes === estado.rep);
    const ver = delRep.filter(FILTROS[estado.filtro][1]);

    const grupos = new Map();
    ver.forEach((x, i) => {
        const g = x.previa ? 'Antes del registro' : fmt(x.fecha, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        if (!grupos.has(g)) grupos.set(g, []);
        grupos.get(g).push(filaHtml(x, i));
    });
    cont.innerHTML = `<div class="ha">
        <div class="ha-filtros">
            ${Object.entries(FILTROS).map(([k, [t, f]]) => `<button type="button" data-filtro="${k}" aria-pressed="${estado.filtro === k}">${t} <span>${delRep.filter(f).length}</span></button>`).join('')}
            <select aria-label="Representante"><option value="">Todos los representantes</option>${reps.map(r => `<option ${r === estado.rep ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
        </div>
        ${[...grupos].map(([g, filas]) => `<section><h4>${esc(g)} <span>${filas.length}</span></h4>
            ${g === 'Antes del registro' ? '<p class="ha-nota">Se asignaron antes de que el sistema guardara el historial: no quedó la fecha ni quién lo hizo.</p>' : ''}
            <div class="ha-lista">${filas.join('')}</div></section>`).join('')
        || '<p class="ha-vacio">No hay asignaciones para mostrar</p>'}
    </div>`;
    const raiz = cont.firstElementChild;
    raiz.addEventListener('click', (e) => {
        const f = e.target.closest('[data-filtro]');
        if (f) { estado.filtro = f.dataset.filtro; return pintarAsignaciones(cont, lista, abrirCliente); }
        const fila = e.target.closest('.ha-fila');
        if (fila) abrirCliente(ver[Number(fila.dataset.i)].cliente);
    });
    raiz.querySelector('select').addEventListener('change', (e) => { estado.rep = e.target.value; pintarAsignaciones(cont, lista, abrirCliente); });
}

function estilos() {
    if (document.getElementById('ha-estilos')) return;
    const s = document.createElement('style');
    s.id = 'ha-estilos';
    s.textContent = `
    .ha{max-width:1000px;margin:0 auto;padding-bottom:40px;color:var(--text-primary)}
    .ha-filtros{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px}
    .ha-filtros button,.ha-filtros select{min-height:40px;padding:0 14px;border:1px solid var(--border);border-radius:12px;background:var(--surface);color:var(--text-primary);font:inherit;font-size:.82rem;font-weight:700;cursor:pointer}
    .ha-filtros button span{color:var(--text-muted);font-weight:600}
    .ha-filtros button[aria-pressed=true]{border-color:var(--primary);background:rgba(0,223,191,.12)}
    .ha-filtros select{margin-left:auto;max-width:100%}
    .ha h4{margin:18px 2px 8px;font-size:.88rem;font-weight:800}
    .ha h4::first-letter{text-transform:uppercase}
    .ha h4 span{color:var(--text-muted);font-weight:600}
    .ha-nota{margin:0 2px 10px;font-size:.8rem;color:var(--text-muted)}
    .ha-lista{border:1px solid var(--border);border-radius:16px;overflow:hidden;background:var(--surface)}
    .ha-fila{display:grid;grid-template-columns:84px minmax(0,1fr) minmax(0,1.4fr) auto;gap:4px 16px;align-items:center;width:100%;padding:13px 16px;border:0;border-bottom:1px solid var(--border);background:none;color:inherit;font:inherit;font-size:.88rem;text-align:left;cursor:pointer}
    .ha-fila:last-child{border-bottom:0}
    .ha-fila:hover{background:var(--surface-alt)}
    .ha-fila b{font-weight:700;overflow-wrap:anywhere}
    .ha-fila small{display:block;margin-top:2px;font-size:.76rem;color:var(--text-muted)}
    .ha-fila s{color:var(--text-muted)}
    .ha-rep i.fa-arrow-right{margin:0 4px;font-size:.72rem;color:var(--text-muted)}
    .ha-hora{font-size:.8rem;color:var(--text-muted);font-variant-numeric:tabular-nums}
    .ha-tipo{padding:4px 10px;border-radius:8px;font-size:.72rem;font-weight:800}
    .ha-tipo.verde{background:rgba(16,185,129,.14);color:#047857}.ha-tipo.ambar{background:rgba(245,158,11,.16);color:#b45309}.ha-tipo.gris{background:var(--surface-alt);color:var(--text-muted)}
    body.dark-theme .ha-tipo.verde{color:#34d399}body.dark-theme .ha-tipo.ambar{color:#fbbf24}
    .ha-vacio{padding:50px 20px;text-align:center;color:var(--text-muted)}
    @media (max-width:700px){
      .ha-fila{grid-template-columns:minmax(0,1fr) auto}
      .ha-cliente{grid-row:1;grid-column:1}.ha-tipo{grid-row:1;grid-column:2}
      .ha-rep{grid-row:2;grid-column:1}.ha-hora{grid-row:2;grid-column:2;text-align:right;align-self:start}
      .ha-filtros select{margin-left:0;width:100%;font-size:16px}
    }`;
    document.head.appendChild(s);
}
