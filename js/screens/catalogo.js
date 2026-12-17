/* ============================================================
   RENEW OS – screens/catalogo.js
   Pantalla "Catálogo": vitrina para presentar los productos a los clientes.
   Estilos en css/catalogo.css (prefijo .ctg-).

   Lógica de precios (igual que antes):
   - Precio mostrado: el que el vendedor dejó guardado para ese producto, o el
     precio mínimo, o el precio de su rango, o el precio full.
   - El vendedor puede cambiar el precio en el detalle, pero solo se guarda si
     queda entre precio_minimo y precio_maximo del producto.
   ============================================================ */
import { getListaPrecios, getDB } from '../api.js';
import { encabezado } from '../components/encabezado.js';
import { getCurrentUser, navigate } from '../app.js';
import { computeUserRank } from './dashboard.js';

function formatPrice(val) {
  if (val == null || val === '') return '—';
  const n = Number(val);
  if (isNaN(n)) return '—';
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const preciosGuardados = () => { try { return JSON.parse(localStorage.getItem('catalogo_custom_prices') || '{}'); } catch (e) { return {}; } };

// Precio que se muestra para un producto (misma regla de siempre)
function precioDe(p, priceKey) {
  const cp = preciosGuardados();
  if (cp[p.id] !== undefined) return cp[p.id];
  const delRango = priceKey ? (p[priceKey] ?? (priceKey === 'precio_dealer' ? p.solo_equipo_grande : null)) : null;
  return p.precio_minimo || delRango || p.precio_full || 0;
}

const specsDe = (p) => [['Medida', p.medida], ['Botón', p.boton], ['Color', p.color]].filter(x => x[1]);

export async function renderCatalogo() {
  const screen = document.getElementById('screen-catalogo');
  if (!screen) return;

  const user = getCurrentUser();
  const db = getDB();
  const activeUnit = localStorage.getItem('active_unit') || 'Renew Water';

  let basePriceKey = null;
  const isAdmin = window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo', 'desarrollador'].includes(r));
  const isVentas = window.getUserRoles(user).some(r => ['vendedor', 'representante de ventas', 'asesor', 'analista', 'manager de ventas', 'supervisor', 'supervisión', 'project manager'].includes(r));

  if (!isAdmin && (!isVentas || !window.puedeVerCatalogo(user))) {
    const rankInfo = computeUserRank(user.id, activeUnit, db);
    if (!window.puedeVerCatalogo(user)) {
      screen.innerHTML = `
        ${encabezado({ titulo: 'Catálogo', subtitulo: 'Renew Water', icono: 'fa-book-open', color: '#0ea5e9', atras: 'menu' })}
        <div class="ctg-vacio">
          <i class="fas fa-lock"></i>
          <p><b>Acceso restringido</b></p>
          <p>No tienes acceso al catálogo en este momento. Contacta a administración si crees que es un error.</p>
        </div>`;
      setTimeout(() => {
        document.getElementById('btn-catalogo-back')?.addEventListener('click', () => (window.appNavigate ? window.appNavigate('menu') : navigate('menu')));
      }, 0);
      return;
    }
    basePriceKey = (rankInfo && rankInfo.cur && rankInfo.cur.priceKey) ? rankInfo.cur.priceKey : 'precio_subvende';
  }

  // Admin / CEO: precio de oficina (el selector de rangos vive en Lista de Precios)
  let activePriceKey = basePriceKey || 'precio_vendedor';
  if (isAdmin && !basePriceKey) activePriceKey = 'precio_oficina';

  screen.innerHTML = `
    ${encabezado({ titulo: 'Catálogo', subtitulo: 'Renew Water · Para presentar a tus clientes', icono: 'fa-book-open', color: '#0ea5e9', atras: 'menu' })}
    <div class="ctg">
      <section class="ctg-hero">
        <div class="ctg-hero-burbujas" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => `<span style="--i:${i}"></span>`).join('')}</div>
        <div class="ctg-hero-txt">
          <span class="ctg-hero-kicker"><i class="fa-solid fa-droplet"></i> Renew Water</span>
          <h2>Agua pura para todo tu hogar</h2>
          <p id="ctg-hero-sub">Sistemas de filtración y tratamiento de agua</p>
        </div>
        <div class="ctg-buscar">
          <i class="fas fa-search"></i>
          <input type="text" id="catalogo-search" placeholder="Buscar producto o código..." autocomplete="off">
          <button type="button" id="ctg-limpiar" aria-label="Limpiar búsqueda" hidden><i class="fa-solid fa-xmark"></i></button>
        </div>
        <svg class="ctg-ola" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0,30 C150,60 350,0 600,30 C850,60 1050,0 1200,30 L1200,60 L0,60 Z"></path>
        </svg>
      </section>

      <div class="ctg-cats-wrap"><div id="catalogo-category-tabs" class="ctg-cats"></div></div>

      <div id="catalogo-grid" class="ctg-grid">
        ${[1, 2, 3, 4, 5, 6].map(() => '<div class="ctg-skel"></div>').join('')}
      </div>
    </div>`;

  document.getElementById('btn-catalogo-back')?.addEventListener('click', () => navigate('menu'));

  try {
    const allProducts = (await getListaPrecios()).filter(p => p.es_activo !== false);
    const grid = document.getElementById('catalogo-grid');
    const searchInput = document.getElementById('catalogo-search');
    const btnLimpiar = document.getElementById('ctg-limpiar');
    const catTabs = document.getElementById('catalogo-category-tabs');
    document.getElementById('ctg-hero-sub').textContent = `${allProducts.length} producto${allProducts.length === 1 ? '' : 's'} · Sistemas de filtración y tratamiento de agua`;

    const cats = ['Todos', ...new Set(allProducts.map(p => p.categoria).filter(Boolean))];
    let activeCategory = 'Todos';
    let visibles = [];

    function renderCatTabs() {
      catTabs.innerHTML = cats.map(c => {
        const n = c === 'Todos' ? allProducts.length : allProducts.filter(p => p.categoria === c).length;
        return `<button type="button" class="ctg-cat ${c === activeCategory ? 'active' : ''}" data-cat="${esc(c)}">${esc(c.replace(/^l[ií]nea\s+/i, ''))}<b>${n}</b></button>`;
      }).join('');
      catTabs.querySelectorAll('.ctg-cat').forEach(btn => btn.addEventListener('click', () => {
        activeCategory = btn.dataset.cat;
        renderCatTabs();
        renderCards(searchInput.value.trim());
        btn.scrollIntoView?.({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }));
    }

    function renderCards(query = '') {
      let filtered = allProducts;
      if (activeCategory !== 'Todos') filtered = filtered.filter(p => p.categoria === activeCategory);
      if (query) {
        const q = query.toLowerCase();
        filtered = filtered.filter(p => [p.nombre, p.codigo, p.descripcion, p.categoria].some(x => String(x || '').toLowerCase().includes(q)));
      }
      visibles = filtered;

      if (!filtered.length) {
        grid.innerHTML = `<div class="ctg-vacio"><i class="fas fa-box-open"></i><p><b>Sin productos</b></p><p>Intenta con otros términos.</p></div>`;
        return;
      }

      grid.innerHTML = filtered.map((p, i) => `
        <button type="button" class="ctg-card" data-idx="${i}" style="--d:${Math.min(i, 14) * 45}ms">
          <span class="ctg-card-img">
            ${p.foto_url ? `<img src="${esc(p.foto_url)}" alt="${esc(p.nombre)}" loading="lazy">` : '<i class="fa-solid fa-droplet ctg-sin-foto"></i>'}
            ${p.categoria ? `<span class="ctg-chip">${esc(p.categoria.replace(/^l[ií]nea\s+/i, ''))}</span>` : ''}
          </span>
          <span class="ctg-card-body">
            <span class="ctg-card-nombre">${esc(p.nombre)}</span>
            <span class="ctg-card-meta">${esc(p.codigo || '')}${specsDe(p).length ? ' · ' + specsDe(p).map(s => esc(s[1])).join(' · ') : ''}</span>
            <span class="ctg-card-pie">
              <span class="ctg-card-precio" id="card-price-${esc(p.id)}">${formatPrice(precioDe(p, activePriceKey))}</span>
              <span class="ctg-card-ver">Ver <i class="fa-solid fa-arrow-right"></i></span>
            </span>
          </span>
        </button>`).join('');

      grid.querySelectorAll('.ctg-card').forEach(card => card.addEventListener('click', () => {
        abrirDetalle(visibles, Number(card.dataset.idx), activePriceKey);
      }));
    }

    renderCatTabs();
    renderCards();

    searchInput.addEventListener('input', e => {
      btnLimpiar.hidden = !e.target.value;
      renderCards(e.target.value.trim());
    });
    btnLimpiar.addEventListener('click', () => {
      searchInput.value = ''; btnLimpiar.hidden = true; renderCards(''); searchInput.focus();
    });
  } catch (err) {
    console.error('[Catalogo]', err);
    const grid = document.getElementById('catalogo-grid');
    if (grid) grid.innerHTML = `<div class="ctg-vacio is-error"><i class="fas fa-exclamation-triangle"></i><p>Error al cargar el catálogo</p></div>`;
  }
}

// ── Detalle del producto: hoja inferior en celular, ventana en computadora.
//    Se puede pasar al siguiente/anterior con flechas, teclado o deslizando. ──
function abrirDetalle(lista, idx, priceKey) {
  document.getElementById('modal-catalogo-detail')?.remove();
  let actual = idx;

  const modal = document.createElement('div');
  modal.id = 'modal-catalogo-detail';
  modal.className = 'ctg-modal';
  modal.innerHTML = `
    <div class="ctg-sheet" role="dialog" aria-modal="true">
      <span class="ctg-sheet-asa" aria-hidden="true"></span>
      <button type="button" class="ctg-x" id="btn-close-catalogo-modal" aria-label="Cerrar"><i class="fas fa-times"></i></button>
      <div class="ctg-det" id="ctg-det"></div>
      ${lista.length > 1 ? `
      <div class="ctg-nav">
        <button type="button" class="ctg-nav-btn" id="ctg-prev" aria-label="Anterior"><i class="fa-solid fa-chevron-left"></i></button>
        <span class="ctg-nav-pos" id="ctg-pos"></span>
        <button type="button" class="ctg-nav-btn" id="ctg-next" aria-label="Siguiente"><i class="fa-solid fa-chevron-right"></i></button>
      </div>` : ''}
    </div>`;
  document.body.appendChild(modal);
  document.body.classList.add('ctg-bloqueo');

  const det = modal.querySelector('#ctg-det');

  function pintar(dir = 0) {
    const prod = lista[actual];
    const precioIni = precioDe(prod, priceKey);
    const specs = specsDe(prod);
    det.classList.remove('entra-izq', 'entra-der');
    void det.offsetWidth;
    if (dir) det.classList.add(dir > 0 ? 'entra-der' : 'entra-izq');
    det.innerHTML = `
      <div class="ctg-det-img">
        ${prod.foto_url ? `<img src="${esc(prod.foto_url)}" alt="${esc(prod.nombre)}">` : '<i class="fa-solid fa-droplet ctg-sin-foto"></i>'}
      </div>
      <div class="ctg-det-info">
        ${prod.categoria ? `<span class="ctg-det-cat">${esc(prod.categoria)}</span>` : ''}
        <h2>${esc(prod.nombre)}</h2>
        ${prod.codigo ? `<p class="ctg-det-cod">Código ${esc(prod.codigo)}</p>` : ''}
        ${specs.length ? `<div class="ctg-specs">${specs.map(s => `<div><small>${s[0]}</small><b>${esc(s[1])}</b></div>`).join('')}</div>` : ''}
        ${(prod.garantia || prod.unidad) ? `<div class="ctg-badges">
          ${prod.garantia ? `<span class="is-ok"><i class="fas fa-shield-alt"></i> Garantía: ${esc(prod.garantia)}</span>` : ''}
          ${prod.unidad ? `<span><i class="fas fa-box"></i> ${esc(prod.unidad)}</span>` : ''}
        </div>` : ''}
        ${prod.descripcion ? `<p class="ctg-det-desc">${esc(prod.descripcion)}</p>` : ''}

        <div class="ctg-precio">
          <span class="ctg-precio-lbl">Precio</span>
          <label class="ctg-precio-campo">
            <span>$</span>
            <input type="number" id="catalogo-precio-input" value="${esc(precioIni)}" inputmode="decimal" step="any">
            <i class="fa-solid fa-pen" aria-hidden="true"></i>
          </label>
          <p class="ctg-precio-err" id="catalogo-precio-error" hidden><i class="fas fa-exclamation-circle"></i> Precio fuera del rango permitido.</p>
          ${prod.unidad ? `<small class="ctg-precio-uni">precio por ${esc(prod.unidad)}</small>` : ''}
        </div>

        ${prod.pdf_url ? `<a class="ctg-pdf" href="${esc(prod.pdf_url)}" target="_blank" rel="noopener"><i class="fa-solid fa-file-pdf"></i> Ficha técnica (PDF)</a>` : ''}
      </div>`;

    const pos = modal.querySelector('#ctg-pos');
    if (pos) pos.textContent = `${actual + 1} de ${lista.length}`;

    // Precio editable: solo se guarda si queda dentro del rango del producto
    const inputEl = det.querySelector('#catalogo-precio-input');
    const errorEl = det.querySelector('#catalogo-precio-error');
    if (inputEl && (prod.precio_minimo || prod.precio_maximo)) {
      inputEl.addEventListener('input', () => {
        const val = parseFloat(inputEl.value) || 0;
        const fuera = (prod.precio_minimo && val < prod.precio_minimo) || (prod.precio_maximo && val > prod.precio_maximo);
        inputEl.closest('.ctg-precio-campo').classList.toggle('is-error', !!fuera);
        errorEl.hidden = !fuera;
        if (!fuera && !isNaN(val)) {
          const cp = preciosGuardados();
          cp[prod.id] = val;
          localStorage.setItem('catalogo_custom_prices', JSON.stringify(cp));
          const cardPriceEl = document.getElementById(`card-price-${prod.id}`);
          if (cardPriceEl) cardPriceEl.textContent = formatPrice(val);
        }
      });
    }
  }

  const ir = (d) => {
    if (lista.length < 2) return;
    actual = (actual + d + lista.length) % lista.length;
    pintar(d);
  };
  const cerrar = () => {
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('ctg-bloqueo');
    modal.classList.add('saliendo');
    setTimeout(() => modal.remove(), 220);
  };
  const onKey = (e) => {
    if (e.target && e.target.tagName === 'INPUT') { if (e.key === 'Escape') cerrar(); return; }
    if (e.key === 'Escape') cerrar();
    else if (e.key === 'ArrowRight') ir(1);
    else if (e.key === 'ArrowLeft') ir(-1);
  };
  document.addEventListener('keydown', onKey);
  modal.querySelector('#ctg-prev')?.addEventListener('click', () => ir(-1));
  modal.querySelector('#ctg-next')?.addEventListener('click', () => ir(1));
  modal.querySelector('#btn-close-catalogo-modal').addEventListener('click', cerrar);
  modal.addEventListener('click', e => { if (e.target === modal) cerrar(); });

  // Deslizar a los lados sobre la foto para cambiar de producto
  let x0 = null, y0 = null;
  det.addEventListener('touchstart', e => {
    if (!e.target.closest('.ctg-det-img')) { x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  det.addEventListener('touchend', e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) ir(dx < 0 ? 1 : -1);
    x0 = null;
  }, { passive: true });

  pintar(0);
}
