/* ============================================================
   RENEW SOLAR – screens/inventory.js
   Drill-down Inventory Form for Techs
   ============================================================ */
import { getInventario, inventarioWaterDeSede, inventarioDeSede, moverStock, saveInventario, getHistorialInventario, saveHistorialInventario, getDB, saveDB, saveGranular, syncKanbanActivity, uploadFile } from '../api.js';
import { encabezado } from '../components/encabezado.js';
import { showToast } from '../components/toast.js';
import { navigate, getCurrentUser } from '../app.js';

let selectedSede = null;
let selectedEcosistema = null;
let vistaStock = false; // "Stock disponible": solo productos con stock, de mayor a menor
let currentDealId = null;
let clienteSel = null; // { id, nombre } del cliente para el que se usa el material; id '__interno' = uso interno
let modoAccion = null;  // 'retiro' (−) o 'entrada' (+): decide qué campos se muestran en el panel
let entrada = { numero: '', url: '', archivo: '', fecha: '' }; // factura opcional de la entrada de material

const SEDES = [
  { id: 'orlando',  nombre: 'Orlando',    estado: 'Florida' },
  { id: 'miami',    nombre: 'Miami',      estado: 'Florida' },
  { id: 'dallas',   nombre: 'Dallas',     estado: 'Texas' },
  { id: 'houston',  nombre: 'Houston',    estado: 'Texas' },
  { id: 'austin',   nombre: 'Austin',     estado: 'Texas' },
  { id: 'north_carolina', nombre: 'North Carolina', estado: 'North Carolina' },
  { id: 'new_york', nombre: 'Nueva York', estado: 'New York' },
  { id: 'pensilvania', nombre: 'Pensilvania', estado: 'Pennsylvania' }
];

const ECOSISTEMAS = [
  { id: 'solar', nombre: 'Renew Solar', icon: 'fa-sun',     desc: 'Paneles y energía solar' },
  { id: 'water', nombre: 'Renew Water', icon: 'fa-droplet', desc: 'Tratamiento y filtración de agua' },
  { id: 'home',  nombre: 'Renew Home',  icon: 'fa-house',   desc: 'Soluciones para el hogar' }
];

// Solo la sede de Orlando maneja los tres ecosistemas; el resto solo Renew Water
function ecosistemasDeSede(sede) {
  return sede === 'orlando' ? ECOSISTEMAS : ECOSISTEMAS.filter(e => e.id === 'water');
}

function escHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function itemsDe(sede, eco) {
  if (!eco) return inventarioDeSede(sede);
  // Water: mismos productos que la lista de precios
  if (eco === 'water') {
    const vinculados = inventarioWaterDeSede(sede);
    if (vinculados) return vinculados;
  }
  return getInventario().filter(item => {
    const matchesSede = item.locacion === sede;
    const matchesEco = (item.category === eco) || (item.ecosistema && item.ecosistema.toLowerCase().includes(eco));
    return matchesSede && matchesEco;
  });
}

export function renderInventoryTech(dealId = null) {
  currentDealId = dealId;
  selectedSede = null;
  selectedEcosistema = null;
  const screen = document.getElementById('screen-inventory-tech');
  if (!screen) return;

  const user = getCurrentUser();
  const isAdmin = user && window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo', 'ceo-renew', 'supervisión'].includes(r));
  const verHistorial = user && window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo', 'ceo-renew'].includes(r));

  // Cliente por defecto: el del proyecto desde el que se abrió Inventario
  clienteSel = null;
  if (dealId) {
    const dbx = getDB();
    const pr = (dbx.Proyectos_Dinamicos || []).find(p => p.id === dealId);
    if (pr) {
      const cl = (dbx.Clientes_Maestro || []).find(c => String(c.id) === String(pr.cliente_id));
      clienteSel = { id: cl ? cl.id : pr.cliente_id, nombre: (cl && cl.nombre) || pr.nombre_cliente || 'Cliente' };
    }
  }

  const sedeCards = SEDES.map(s => {
    const items = itemsDe(s.id);
    const unidades = items.reduce((a, i) => a + (Number(i.stockActual) || 0), 0);
    return `
      <button class="inv-card inv-sede" data-sede="${s.id}">
        <span class="inv-card-icon"><i class="fa-solid fa-location-dot"></i></span>
        <span class="inv-card-body">
          <span class="inv-card-title">Sede ${s.nombre}</span>
          <span class="inv-card-sub">${s.estado}${isAdmin ? ` · ${items.length} artículos · ${unidades} uds` : ''}</span>
        </span>
        <i class="fa-solid fa-chevron-right inv-card-arrow"></i>
      </button>`;
  }).join('');

  const ecoCards = ECOSISTEMAS.map(e => `
      <button class="inv-card inv-eco inv-eco-${e.id}" data-eco="${e.id}">
        <span class="inv-card-icon"><i class="fa-solid ${e.icon}"></i></span>
        <span class="inv-card-body">
          <span class="inv-card-title">${e.nombre}</span>
          <span class="inv-card-sub">${e.desc}</span>
          <span class="inv-card-count" data-eco-count="${e.id}"></span>
        </span>
        <i class="fa-solid fa-chevron-right inv-card-arrow"></i>
      </button>`).join('');

  screen.innerHTML = `
    ${encabezado({ titulo: 'Inventario', subtitulo: 'Registro de uso técnico', icono: 'fa-box', color: '#f97316', idAtras: 'btn-inventory-back',
      derecha: verHistorial ? `
      <div class="inv-tabs" id="inv-tabs">
        <button type="button" class="inv-tab active" data-tab="retiro"><i class="fa-solid fa-box-open"></i> Retirar material</button>
        <button type="button" class="inv-tab" data-tab="historial"><i class="fa-solid fa-clock-rotate-left"></i> Historial</button>
      </div>` : '' })}
    <div class="inv-wrap">
      ${verHistorial ? `
      <div id="inv-historial" class="inv-hist" style="display:none;">
        <div class="inv-hist-filtros">
          <div class="inv-search" style="margin:0;flex:1;min-width:200px;">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input id="inv-hist-q" type="text" placeholder="Buscar producto, cliente o persona..." autocomplete="off">
          </div>
          <select id="inv-hist-sede" class="inv-hist-sel">
            <option value="">Todas las sedes</option>
            ${SEDES.map(x => `<option value="${x.id}">${x.nombre}</option>`).join('')}
          </select>
        </div>
        <div id="inv-hist-list" class="inv-hist-list"></div>
      </div>` : ''}

      <div id="inv-retiro">
      <div class="inv-crumbs" id="inv-crumbs">
        <span class="inv-crumb active" data-crumb="1"><b>1</b> Sede</span>
        <i class="fa-solid fa-chevron-right"></i>
        <span class="inv-crumb" data-crumb="2"><b>2</b> Ecosistema</span>
        <i class="fa-solid fa-chevron-right"></i>
        <span class="inv-crumb" data-crumb="3"><b>3</b> Material</span>
      </div>

      <div id="inv-step-1" class="inv-step">
        <p class="inv-label">Seleccione su sede</p>
        <div id="inv-step-1-grid" class="inv-grid inv-grid-2">${sedeCards}</div>
      </div>

      <div id="inv-step-2" class="inv-step" style="display:none;">
        <button id="btn-back-1" class="inv-link"><i class="fa-solid fa-arrow-left"></i> Volver a sedes</button>
        <p class="inv-label">Seleccione el ecosistema</p>
        <div id="inv-step-2-grid" class="inv-grid inv-grid-3">${ecoCards}</div>
      </div>

      <div id="inv-step-3" class="inv-step" style="display:none;">
        <div class="inv-toolbar">
          <div class="inv-toolbar-izq">
            <button id="btn-back-2" class="inv-link"><i class="fa-solid fa-arrow-left"></i> Volver a ecosistemas</button>
            <p class="inv-label" id="form-title">Retiro de material</p>
          </div>
          <div class="inv-vista" id="inv-vista">
            <button type="button" class="inv-vista-btn active" data-vista="todos"><i class="fa-solid fa-list"></i> Todos los productos</button>
            <button type="button" class="inv-vista-btn" data-vista="stock"><i class="fa-solid fa-boxes-stacked"></i> Stock disponible</button>
          </div>
        </div>

        <div class="inv-work">
          <div class="inv-panel inv-list-panel">
            <div class="inv-search">
              <i class="fa-solid fa-magnifying-glass"></i>
              <input id="inv-search-input" type="text" placeholder="Buscar artículo o código..." autocomplete="off">
            </div>
            <div id="inv-item-list-container" class="inv-items"></div>
          </div>

          <div class="inv-panel inv-action-panel">
            <p class="inv-mini-label">Artículo seleccionado</p>
            <div id="inv-trigger-content" class="inv-selected">
              <p id="inv-trigger-placeholder" class="inv-empty"><i class="fa-solid fa-hand-pointer"></i>Elija un artículo de la lista</p>
            </div>
            <input type="hidden" id="inv-item-select" value="">
            <div class="inv-actions">
              <button id="btn-sub-stock-inv" class="inv-round inv-minus" aria-label="Retirar material"><i class="fa-solid fa-minus"></i></button>
              ${isAdmin ? `<button id="btn-add-stock-inv" class="inv-round inv-plus" aria-label="Agregar material"><i class="fa-solid fa-plus"></i></button>` : ''}
            </div>
            <p class="inv-hint" id="inv-hint">${isAdmin ? 'Toca − para retirar o + para agregar material.' : 'Toca − para retirar material.'}</p>
            <div id="inv-cli" class="inv-cli"></div>
            <div id="inv-confirm" class="inv-confirm"></div>
          </div>
        </div>
      </div>
      </div>
    </div>
  `;

  // Attach Event Listeners
  const step1 = document.getElementById('inv-step-1');
  const step2 = document.getElementById('inv-step-2');
  const step3 = document.getElementById('inv-step-3');

  let pasoActual = 1;
  function mostrarPaso(n) {
    pasoActual = n;
    step1.style.display = n === 1 ? 'block' : 'none';
    step2.style.display = n === 2 ? 'block' : 'none';
    step3.style.display = n === 3 ? 'block' : 'none';
    screen.querySelectorAll('.inv-crumb').forEach(c => {
      const k = Number(c.dataset.crumb);
      c.classList.toggle('active', k === n);
      c.classList.toggle('done', k < n);
    });
  }

  document.querySelectorAll('.inv-sede').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedSede = btn.dataset.sede;
      ponerVista(false);
      const permitidos = ecosistemasDeSede(selectedSede).map(e => e.id);
      ECOSISTEMAS.forEach(e => {
        const card = screen.querySelector(`.inv-eco[data-eco="${e.id}"]`);
        if (card) card.style.display = permitidos.includes(e.id) ? '' : 'none';
        const el = screen.querySelector(`[data-eco-count="${e.id}"]`);
        if (el) el.textContent = `${itemsDe(selectedSede, e.id).length} artículos`;
      });
      document.getElementById('btn-back-2').innerHTML = `<i class="fa-solid fa-arrow-left"></i> ${permitidos.length === 1 ? 'Volver a sedes' : 'Volver a ecosistemas'}`;
      // Si la sede solo tiene un ecosistema (Water), saltar directo a los materiales
      if (permitidos.length === 1) {
        selectedEcosistema = permitidos[0];
        mostrarPaso(3);
        populateItems();
      } else {
        mostrarPaso(2);
      }
    });
  });

  document.querySelectorAll('.inv-eco').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedEcosistema = btn.dataset.eco;
      ponerVista(false);
      mostrarPaso(3);
      populateItems();
    });
  });

  function ponerVista(soloStock) {
    vistaStock = soloStock;
    screen.querySelectorAll('.inv-vista-btn').forEach(b => b.classList.toggle('active', (b.dataset.vista === 'stock') === soloStock));
  }
  screen.querySelectorAll('.inv-vista-btn').forEach(b => b.addEventListener('click', () => {
    ponerVista(b.dataset.vista === 'stock');
    populateItems();
  }));

  document.getElementById('btn-back-1').addEventListener('click', () => mostrarPaso(1));
  document.getElementById('btn-back-2').addEventListener('click', () => {
    mostrarPaso(ecosistemasDeSede(selectedSede).length === 1 ? 1 : 2);
  });

  const btnSubStock = document.getElementById('btn-sub-stock-inv');
  if (btnSubStock) {
    btnSubStock.addEventListener('click', () => {
        btnSubStock.style.transform = 'scale(0.9)';
        setTimeout(() => btnSubStock.style.transform = 'scale(1)', 150);
        tocarMenos();
    });
  }

  const btnAddStock = document.getElementById('btn-add-stock-inv');
  if (btnAddStock) {
    btnAddStock.addEventListener('click', () => {
        btnAddStock.style.transform = 'scale(0.9)';
        setTimeout(() => btnAddStock.style.transform = 'scale(1)', 150);
        tocarMas();
    });
  }

  // Back Button to Dashboard or Project
  const btnBackDash = document.getElementById('btn-inventory-back');
  if (btnBackDash) {
    btnBackDash.addEventListener('click', () => {
        // Retroceder dentro de Inventario: Material → Ecosistema → Sede
        if (pasoActual === 3) {
            mostrarPaso(ecosistemasDeSede(selectedSede).length === 1 ? 1 : 2);
            return;
        }
        if (pasoActual === 2) {
            mostrarPaso(1);
            return;
        }
        if (currentDealId) {
            navigate('detail', currentDealId);
        } else {
            navigate('dashboard');
        }
    });
  }

  // ── Selector de cliente ──
  const cliBox = document.getElementById('inv-cli');
  const ponerHint = (t) => { const h = document.getElementById('inv-hint'); if (h) h.textContent = t; };
  const hoyISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

  // − y + solo eligen la acción; el movimiento se hace con el botón de confirmar
  let cantidadSel = 1;
  let guardando = false;
  function marcarModo() {
    document.getElementById('btn-sub-stock-inv')?.classList.toggle('is-on', modoAccion === 'retiro');
    document.getElementById('btn-add-stock-inv')?.classList.toggle('is-on', modoAccion === 'entrada');
    const h = document.getElementById('inv-hint');
    if (h) h.style.display = modoAccion ? 'none' : '';
  }
  function tocarMenos() {
    modoAccion = 'retiro'; cantidadSel = 1;
    pintarCliente(!clienteSel);
  }
  function tocarMas() {
    modoAccion = 'entrada'; cantidadSel = 1;
    if (!entrada.fecha) entrada.fecha = hoyISO();
    pintarEntrada();
  }
  function pintarConfirmar() {
    const box = document.getElementById('inv-confirm');
    if (!box) return;
    marcarModo();
    if (!modoAccion) { box.innerHTML = ''; return; }
    const retiro = modoAccion === 'retiro';
    const listo = !retiro || !!clienteSel;
    const u = (n) => `${n} unidad${n === 1 ? '' : 'es'}`;
    box.innerHTML = `
      <div class="inv-confirm-row">
        <div class="inv-qty" aria-label="Cantidad">
          <button type="button" id="inv-qty-menos" aria-label="Menos">−</button>
          <input id="inv-qty" type="number" min="1" step="1" value="${cantidadSel}" inputmode="numeric">
          <button type="button" id="inv-qty-mas" aria-label="Más">+</button>
        </div>
        <button type="button" id="inv-confirmar" class="inv-confirmar ${retiro ? 'is-retiro' : 'is-entrada'}" ${listo ? '' : 'disabled'}>
          <i class="fa-solid ${retiro ? 'fa-minus' : 'fa-plus'}"></i>
          <span id="inv-confirmar-txt">${retiro ? (listo ? `Retirar ${u(cantidadSel)}` : 'Elige el cliente') : `Agregar ${u(cantidadSel)}`}</span>
        </button>
      </div>
      <button type="button" class="inv-cancelar" id="inv-cancelar">Cancelar</button>`;
    const inp = document.getElementById('inv-qty');
    const txt = document.getElementById('inv-confirmar-txt');
    const fijar = (n) => {
      cantidadSel = Math.max(1, Math.min(999, Math.trunc(Number(n)) || 1));
      inp.value = cantidadSel;
      if (listo) txt.textContent = `${retiro ? 'Retirar' : 'Agregar'} ${u(cantidadSel)}`;
    };
    document.getElementById('inv-qty-menos').onclick = () => fijar(cantidadSel - 1);
    document.getElementById('inv-qty-mas').onclick = () => fijar(cantidadSel + 1);
    inp.onchange = () => fijar(inp.value);
    document.getElementById('inv-cancelar').onclick = () => { modoAccion = null; cliBox.innerHTML = ''; pintarConfirmar(); };
    document.getElementById('inv-confirmar').onclick = async (e) => {
      if (guardando) return;
      guardando = true; e.currentTarget.disabled = true;
      try { await handleInventoryChange(retiro ? 'withdrawal' : 'addition', cantidadSel); }
      finally { guardando = false; pintarConfirmar(); }
    };
  }

  function pintarEntrada() {
    if (!cliBox) return;
    cliBox.innerHTML = `
      <p class="inv-mini-label">Entrada de material <em>opcional</em></p>
      <div class="inv-entrada">
        <div class="inv-search" style="margin:0;">
          <i class="fa-solid fa-file-invoice"></i>
          <input id="inv-fac-num" type="text" placeholder="Número de factura" value="${escHtml(entrada.numero)}" autocomplete="off">
        </div>
        ${entrada.url ? `
        <div class="inv-fac-file is-ok">
          <i class="fa-solid fa-file-pdf"></i>
          <a href="${escHtml(entrada.url)}" target="_blank" rel="noopener">${escHtml(entrada.archivo || 'Factura adjunta')}</a>
          <button type="button" id="inv-fac-quitar" aria-label="Quitar archivo"><i class="fa-solid fa-xmark"></i></button>
        </div>` : `
        <label class="inv-fac-file" id="inv-fac-label">
          <input id="inv-fac-pdf" type="file" accept="application/pdf,image/*" hidden>
          <i class="fa-solid fa-paperclip"></i><span>Adjuntar factura (PDF o foto)</span>
        </label>`}
        <label class="inv-fac-fecha"><span>Fecha</span><input id="inv-fac-fecha" type="date" value="${escHtml(entrada.fecha)}"></label>
      </div>`;
    document.getElementById('inv-fac-num').oninput = (e) => { entrada.numero = e.target.value.trim(); };
    document.getElementById('inv-fac-fecha').onchange = (e) => { entrada.fecha = e.target.value; };
    const quitar = document.getElementById('inv-fac-quitar');
    if (quitar) quitar.onclick = () => { entrada.url = ''; entrada.archivo = ''; pintarEntrada(); };
    pintarConfirmar();
    const pdf = document.getElementById('inv-fac-pdf');
    if (pdf) pdf.onchange = async () => {
      const f = pdf.files && pdf.files[0];
      if (!f) return;
      const lbl = document.getElementById('inv-fac-label');
      if (lbl) lbl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>Subiendo…</span>';
      try {
        const url = await uploadFile(f, 'inventario-facturas');
        if (!url) throw new Error('sin url');
        entrada.url = url; entrada.archivo = f.name;
      } catch (e) {
        showToast('No se pudo subir la factura', 'error');
      }
      if (modoAccion === 'entrada') pintarEntrada();
    };
  }

  function pintarCliente(abierto = false) {
    if (!cliBox) return;
    const tituloCli = '<p class="inv-mini-label">¿Para qué cliente? <em>obligatorio</em></p>';
    if (clienteSel && !abierto) {
      const interno = clienteSel.id === '__interno';
      cliBox.innerHTML = tituloCli + `
        <div class="inv-cli-sel${interno ? ' is-interno' : ''}">
          <span class="inv-cli-ico"><i class="fa-solid ${interno ? 'fa-warehouse' : 'fa-user'}"></i></span>
          <span class="inv-cli-nom">${escHtml(clienteSel.nombre)}</span>
          <button type="button" class="inv-cli-cambiar" id="inv-cli-cambiar">Cambiar</button>
        </div>`;
      document.getElementById('inv-cli-cambiar').onclick = () => pintarCliente(true);
      pintarConfirmar();
      return;
    }
    cliBox.innerHTML = tituloCli + `
      <div class="inv-search" style="margin:0;">
        <i class="fa-solid fa-magnifying-glass"></i>
        <input id="inv-cli-q" type="text" placeholder="Buscar cliente por nombre o teléfono..." autocomplete="off">
      </div>
      <div id="inv-cli-res" class="inv-cli-res"></div>`;
    const q = document.getElementById('inv-cli-q');
    const res = document.getElementById('inv-cli-res');
    const pintarRes = () => {
      const t = q.value.trim().toLowerCase();
      const dig = t.replace(/\D/g, '');
      const lista = (getDB().Clientes_Maestro || [])
        .filter(c => c && c.nombre && (!t || c.nombre.toLowerCase().includes(t) || (dig.length >= 3 && String(c.telefono || '').replace(/\D/g, '').includes(dig))))
        .slice(0, t ? 30 : 8);
      res.innerHTML = `
        <button type="button" class="inv-cli-op is-interno" data-id="__interno"><i class="fa-solid fa-warehouse"></i><span><b>Uso interno</b><small>Sin cliente</small></span></button>
        ${lista.map(c => `<button type="button" class="inv-cli-op" data-id="${escHtml(c.id)}"><i class="fa-solid fa-user"></i><span><b>${escHtml(c.nombre)}</b>${c.direccion || c.telefono ? `<small>${escHtml(c.direccion || c.telefono)}</small>` : ''}</span></button>`).join('')}
        ${t && !lista.length ? '<p class="inv-cli-vacio">No se encontró ese cliente</p>' : ''}`;
      res.querySelectorAll('.inv-cli-op').forEach(b => b.onclick = () => {
        const id = b.dataset.id;
        if (id === '__interno') clienteSel = { id, nombre: 'Uso interno' };
        else {
          const c = (getDB().Clientes_Maestro || []).find(x => String(x.id) === String(id));
          clienteSel = { id, nombre: (c && c.nombre) || 'Cliente' };
        }
        pintarCliente();
      });
    };
    q.oninput = pintarRes;
    pintarRes();
    pintarConfirmar();
    if (abierto) q.focus();
  }
  // Si se entró desde un proyecto, el cliente ya viene elegido y se muestra de una vez
  modoAccion = null;
  entrada = { numero: '', url: '', archivo: '', fecha: '' };
  if (clienteSel) { modoAccion = 'retiro'; pintarCliente(); }
  else pintarConfirmar();

  // ── Historial (solo admin / CEO) ──
  if (verHistorial) {
    const fmtFecha = (f) => { const d = new Date(f); return isNaN(d) ? '-' : d.toLocaleString('es', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
    const sedeNom = (id) => (SEDES.find(x => x.id === id) || {}).nombre || id || '-';
    const pintarHistorial = () => {
      const t = (document.getElementById('inv-hist-q').value || '').trim().toLowerCase();
      const sede = document.getElementById('inv-hist-sede').value;
      const filas = [...getHistorialInventario()]
        .filter(h => (!sede || h.sede === sede) && (!t || [h.item_nombre, h.cliente_nombre, h.tecnico_nombre].join(' ').toLowerCase().includes(t)))
        .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
        .slice(0, 300);
      const list = document.getElementById('inv-hist-list');
      if (!filas.length) { list.innerHTML = '<p class="inv-empty"><i class="fa-solid fa-clock-rotate-left"></i>No hay movimientos</p>'; return; }
      list.innerHTML = filas.map(h => {
        const n = Number(h.cantidad_retirada) || 0;
        const sale = n >= 0;
        return `
        <div class="inv-hist-row">
          <span class="inv-hist-qty ${sale ? 'is-out' : 'is-in'}">${sale ? '−' : '+'}${Math.abs(n)}</span>
          <div class="inv-hist-main">
            <b>${escHtml(h.item_nombre || 'Artículo')}</b>
            ${sale || !(h.factura_numero || h.factura_url || h.fecha_factura)
              ? `<small><i class="fa-solid fa-user"></i> ${escHtml(h.cliente_nombre || (sale ? 'Sin cliente' : 'Entrada de material'))}</small>`
              : `<small><i class="fa-solid fa-file-invoice"></i> ${h.factura_numero ? 'Factura ' + escHtml(h.factura_numero) : 'Factura'}${h.fecha_factura ? ' · ' + escHtml(String(h.fecha_factura).slice(0, 10).replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1')) : ''}${h.factura_url ? ` · <a href="${escHtml(h.factura_url)}" target="_blank" rel="noopener">Ver archivo</a>` : ''}</small>`}
          </div>
          <div class="inv-hist-meta">
            <span>${escHtml(h.tecnico_nombre || '-')}</span>
            <small>${fmtFecha(h.fecha)} · ${escHtml(sedeNom(h.sede))}</small>
          </div>
        </div>`;
      }).join('');
    };
    document.getElementById('inv-hist-q').oninput = pintarHistorial;
    document.getElementById('inv-hist-sede').onchange = pintarHistorial;
    screen.querySelectorAll('.inv-tab').forEach(b => b.addEventListener('click', () => {
      const hist = b.dataset.tab === 'historial';
      screen.querySelectorAll('.inv-tab').forEach(x => x.classList.toggle('active', x === b));
      document.getElementById('inv-historial').style.display = hist ? 'block' : 'none';
      document.getElementById('inv-retiro').style.display = hist ? 'none' : 'block';
      if (hist) pintarHistorial();
    }));
  }

  function renderSelected(item) {
    const triggerContent = document.getElementById('inv-trigger-content');
    triggerContent.innerHTML = `
      <span class="inv-sel-id">${escHtml(item.codigoLista || item.id)}</span>
      <span class="inv-sel-name">${escHtml(item.nombreItem)}</span>
      <span class="inv-sel-eco">${escHtml(item.ecosistema || '')}</span>
      ${isAdmin ? `<span class="inv-sel-stock"><b>${item.stockActual}</b> unidades disponibles</span>` : ''}
    `;
  }

  function populateItems() {
    const listContainer = document.getElementById('inv-item-list-container');
    const triggerContent = document.getElementById('inv-trigger-content');
    const hiddenInput = document.getElementById('inv-item-select');
    const searchInput = document.getElementById('inv-search-input');

    listContainer.innerHTML = '';
    hiddenInput.value = '';
    searchInput.value = '';
    triggerContent.innerHTML = `<p id="inv-trigger-placeholder" class="inv-empty"><i class="fa-solid fa-hand-pointer"></i>Elija un artículo de la lista</p>`;

    let formTitle = `Retiro de material · Sede ${escHtml(selectedSede.replace('_', ' '))} · ${escHtml(selectedEcosistema)}`;

    if (currentDealId) {
        const db = getDB();
        const proj = (db.Proyectos_Dinamicos || []).find(p => p.id === currentDealId);
        if (proj) {
            formTitle = `Retiro de material · Proyecto: ${escHtml(proj.nombre_cliente)}`;
        }
    }

    document.getElementById('form-title').innerHTML = formTitle;

    let filtered;
    if (vistaStock) {
        // Todos los ecosistemas de la sede, solo con stock (1 o más), de mayor a menor
        const vistos = new Set();
        filtered = [];
        ecosistemasDeSede(selectedSede).forEach(e => itemsDe(selectedSede, e.id).forEach(i => {
            if (!vistos.has(i.id)) { vistos.add(i.id); filtered.push(i); }
        }));
        filtered = filtered
            .filter(i => (Number(i.stockActual) || 0) >= 1)
            .sort((a, b) => (Number(b.stockActual) || 0) - (Number(a.stockActual) || 0) || (a.nombreItem || '').localeCompare(b.nombreItem || ''));
        if (!currentDealId) document.getElementById('form-title').innerHTML = `Stock disponible · Sede ${escHtml(selectedSede.replace('_', ' '))} · ${filtered.length} productos`;
    } else {
        filtered = itemsDe(selectedSede, selectedEcosistema);
    }

    if (filtered.length === 0) {
        listContainer.innerHTML = `<p class="inv-empty" style="grid-column:1/-1;"><i class="fa-solid fa-box-open"></i>${vistaStock ? 'No hay productos con stock en esta sede' : 'Sin existencias en esta línea'}</p>`;
        return;
    }

    // Water ya viene en el orden de la lista de precios
    if (!vistaStock && (selectedEcosistema !== 'water' || !filtered.some(i => i.codigoLista))) filtered.sort((a, b) => {
        const getRank = (eco) => {
            if (!eco) return 99;
            const text = eco.toLowerCase();
            if (text.includes('economica') || text.includes('económica')) return 1;
            if (text.includes('clasica') || text.includes('clásica')) return 2;
            if (text.includes('pozo')) return 3;
            return 99;
        };
        const rankA = getRank(a.ecosistema);
        const rankB = getRank(b.ecosistema);
        if (rankA !== rankB) return rankA - rankB;
        return (a.nombreItem || '').localeCompare(b.nombreItem || '');
    });

    filtered.forEach(item => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'inv-item';
      card.dataset.search = `${item.codigoLista || item.id} ${item.nombreItem} ${item.ecosistema || ''}`.toLowerCase();
      card.innerHTML = `
        <span class="inv-item-id">${escHtml(item.codigoLista || item.id)}</span>
        <span class="inv-item-name">${escHtml(item.nombreItem)}</span>
        <span class="inv-item-foot">
          <span class="inv-item-eco">${escHtml(item.ecosistema || '')}</span>
          ${isAdmin ? `<span class="inv-item-stock">Stock: ${item.stockActual}</span>` : ''}
        </span>
      `;

      card.addEventListener('click', () => {
          hiddenInput.value = item.id;
          listContainer.querySelectorAll('.inv-item').forEach(c => c.classList.remove('selected'));
          card.classList.add('selected');
          renderSelected(item);
      });

      listContainer.appendChild(card);
    });

    searchInput.oninput = () => {
      const q = searchInput.value.trim().toLowerCase();
      listContainer.querySelectorAll('.inv-item').forEach(c => {
        c.style.display = !q || c.dataset.search.includes(q) ? '' : 'none';
      });
    };
  }

  async function handleInventoryChange(mode = 'withdrawal', cantidad = 1) {
    const itemId = document.getElementById('inv-item-select').value;
    const qty = Math.max(1, Math.trunc(Number(cantidad)) || 1);

    if (!itemId) {
      showToast('Error: Debe seleccionar un artículo primero', 'error');
      return;
    }
    if (mode === 'withdrawal' && !clienteSel) {
      showToast('Elige para qué cliente es el material (o "Uso interno")', 'error');
      pintarCliente(true);
      return;
    }

    // Buscar en los artículos de la sede: los de Water que aún no tienen fila en esa sede solo existen
    // en memoria y se pierden cuando la app se resincroniza; itemsDe() los vuelve a crear.
    let item = getInventario().find(i => i.id === itemId)
      || itemsDe(selectedSede, selectedEcosistema).find(i => i.id === itemId);
    if (!item) {
      showToast('No se encontró el artículo. Vuelve a seleccionarlo.', 'error');
      return;
    }

    // El servidor aplica el cambio sobre el stock real (sin pisar lo que movieron otros al mismo tiempo)
    try {
      await moverStock(item, mode === 'withdrawal' ? -qty : qty);
    } catch (movErr) {
      showToast(movErr.stock !== undefined ? 'No hay suficiente material en la sede para este retiro' : movErr.message, 'error');
      renderSelected(item);
      const tag = document.querySelector('#inv-item-list-container .inv-item.selected .inv-item-stock');
      if (tag) tag.textContent = `Stock: ${item.stockActual}`;
      return;
    }

    // ── Registro en historialInventario ──────────────────────────
    try {
      const loggedUser = getCurrentUser() || {};
      const userName = [loggedUser.nombre, loggedUser.apellido].filter(Boolean).join(' ') || loggedUser.email || (mode === 'withdrawal' ? 'Técnico' : 'Admin');
      
      let clienteNombre = (mode === 'withdrawal' && clienteSel && clienteSel.id !== '__interno') ? clienteSel.nombre : null;
      if (!clienteNombre && currentDealId && mode === 'withdrawal') {
          const db = getDB();
          const proj = (db.Proyectos_Dinamicos || []).find(p => p.id === currentDealId);
          if (proj) {
              const cli = (db.Clientes_Maestro || []).find(c => String(c.id) === String(proj.cliente_id));
              if (cli) clienteNombre = cli.nombre;
          }
      }

      const historial = getHistorialInventario();
      const newEntry = {
        fecha: new Date().toISOString(),
        tecnico_nombre: userName,
        tecnico_id: loggedUser.id || null,
        item_nombre: item.nombreItem,
        item_id: item.id,
        cantidad_retirada: mode === 'withdrawal' ? qty : -qty,
        sede: selectedSede,
        ecosistema: item.category || selectedEcosistema,
        proyecto_id: currentDealId || null,
        cliente_nombre: clienteNombre,
        tipo_movimiento: mode !== 'withdrawal' ? 'SURTIDO' : (currentDealId ? 'Salida (Proyecto)' : (clienteSel && clienteSel.id === '__interno' ? 'USO INTERNO' : 'RETIRO'))
      };
      // Se agrega primero al historial local para que saveGranular lo fusione consigo mismo
      historial.unshift(newEntry);
      if (historial.length > 500) historial.length = 500;
      if (mode !== 'withdrawal') {
        // Datos opcionales de la factura de la entrada
        if (entrada.numero) newEntry.factura_numero = entrada.numero;
        if (entrada.url) newEntry.factura_url = entrada.url;
        if (entrada.fecha) newEntry.fecha_factura = entrada.fecha;
      }
      const { tecnico_id, ...histRecord } = newEntry;
      try {
        await saveGranular('historial_inventario', [histRecord]);
      } catch (e) {
        historial.shift();
        throw e;
      }

      if (currentDealId && mode === 'withdrawal') {
          syncKanbanActivity({
              proyecto_id: currentDealId,
              evento: 'RETIRO_MATERIAL',
              campo_etiqueta: 'Inventario',
              archivo_nombre: `${qty} x ${item.nombreItem}`,
              responsable_id: loggedUser.id,
              fase_nombre: 'Materiales',
              skipSave: true
          });
          const proj = (getDB().Proyectos_Dinamicos || []).find(p => p.id === currentDealId);
          if (proj) saveGranular('proyectos_dinamicos', [proj]).catch(e => console.warn('No se pudo guardar la actividad del proyecto:', e));
      }

    } catch (histErr) {
      // El stock ya quedó guardado en el servidor; solo falló el registro del movimiento
      console.warn('No se pudo guardar el historial de inventario:', histErr);
      showToast('El stock se guardó, pero no se pudo registrar el movimiento en el historial', 'error');
    }
    // ─────────────────────────────────────────────────────────────

    const uds = `${qty} unidad${qty === 1 ? '' : 'es'}`;
    showToast(mode === 'withdrawal' ? `${uds} retirada${qty === 1 ? '' : 's'} · ${clienteSel ? clienteSel.nombre : ''}` : `${uds} agregada${qty === 1 ? '' : 's'}${entrada.numero ? ' · Factura ' + entrada.numero : ''}`, 'success');
    
    // Update displayed stock immediately without clearing selection
    renderSelected(item);
    const stockTag = document.querySelector('#inv-item-list-container .inv-item.selected .inv-item-stock');
    if (stockTag) stockTag.textContent = `Stock: ${item.stockActual}`;
  }
}
