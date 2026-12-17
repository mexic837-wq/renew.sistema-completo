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

// ── Fotos: recorte automático ──
// Muchas fotos traen un margen blanco grande y el producto queda chico o corrido.
// Se busca dónde está el producto (lo que no es blanco), se recorta con un margen
// parejo y así queda centrado y del mismo tamaño en la tarjeta y en el detalle.
const _recortes = new Map();
function recortarFoto(url) {
  if (!url) return Promise.resolve(url);
  if (_recortes.has(url)) return _recortes.get(url);
  const tarea = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const listo = (v) => resolve(v || url);
    img.onerror = () => listo(url);
    img.onload = () => {
      try {
        const W = img.naturalWidth, H = img.naturalHeight;
        if (!W || !H) return listo(url);
        // Buscar el contorno del producto en una copia pequeña
        const esc1 = Math.min(1, 300 / Math.max(W, H));
        const w = Math.max(1, Math.round(W * esc1)), h = Math.max(1, Math.round(H * esc1));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const d = ctx.getImageData(0, 0, w, h).data;
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const k = (y * w + x) * 4;
          if (d[k] < 236 || d[k + 1] < 236 || d[k + 2] < 236) {
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          }
        }
        if (x1 < 0) return listo(url);
        // Pasar a tamaño real, con un margen del 6% y en un lienzo cuadrado blanco
        const bx = x0 / esc1, by = y0 / esc1, bw = (x1 - x0 + 1) / esc1, bh = (y1 - y0 + 1) / esc1;
        const lado = Math.max(bw, bh) * 1.12;
        const salida = Math.min(900, Math.round(lado));
        const k2 = salida / lado;
        const o = document.createElement('canvas'); o.width = salida; o.height = salida;
        const octx = o.getContext('2d');
        octx.fillStyle = '#fff'; octx.fillRect(0, 0, salida, salida);
        octx.imageSmoothingQuality = 'high';
        octx.drawImage(img, bx, by, bw, bh, (salida - bw * k2) / 2, (salida - bh * k2) / 2, bw * k2, bh * k2);
        listo(o.toDataURL('image/jpeg', 0.9));
      } catch (e) {
        listo(url); // la foto no permite leerse (otro dominio): se muestra tal cual
      }
    };
    img.src = url;
  });
  _recortes.set(url, tarea);
  return tarea;
}
// Aplica el recorte a las <img data-foto> que haya dentro de un contenedor
function aplicarRecortes(raiz) {
  raiz.querySelectorAll('img[data-foto]').forEach(im => {
    const url = im.dataset.foto;
    im.removeAttribute('data-foto');
    const mostrar = () => im.classList.add('ok');
    const seguro = setTimeout(mostrar, 2500);
    recortarFoto(url).then(src => {
      if (src !== url) im.src = src;
      if (im.complete && im.naturalWidth) { clearTimeout(seguro); mostrar(); }
      else { im.onload = () => { clearTimeout(seguro); mostrar(); }; im.onerror = mostrar; }
    });
  });
}

// ── Carrito de suplementos ──
// El vendedor arma el pedido del cliente como un carrito de mercado: elige el
// sistema (ej. Pozo) y le suma los suplementos (Big Blue, Rusco, tanque...). Se guarda en este navegador y se puede compartir por WhatsApp.
const CARRO_KEY = 'catalogo_carrito';
const esSuplemento = (p) => /suplement/i.test(p?.categoria || '');
const esAgregable = (p) => !!p;
let carro = (() => { try { return JSON.parse(localStorage.getItem(CARRO_KEY) || '{}') || {}; } catch (e) { return {}; } })();
let _kitHook = null; // el detalle abierto escucha los cambios del carrito
let _ctx = { porId: new Map(), priceKey: null, onCambio: () => {}, verSuplementos: () => {} };
const cantDe = (id) => carro[String(id)] || 0;
const itemsCarro = () => Object.entries(carro).map(([id, n]) => ({ p: _ctx.porId.get(id), n })).filter(x => x.p && x.n > 0)
  .sort((a, b) => esSuplemento(a.p) - esSuplemento(b.p)); // primero los sistemas, luego los suplementos
const totalCarro = () => itemsCarro().reduce((t, x) => t + (Number(precioDe(x.p, _ctx.priceKey)) || 0) * x.n, 0);
const unidadesCarro = () => itemsCarro().reduce((t, x) => t + x.n, 0);
function setCant(id, n) {
  id = String(id);
  const antes = cantDe(id);
  if (n <= 0) delete carro[id]; else carro[id] = Math.min(99, n);
  localStorage.setItem(CARRO_KEY, JSON.stringify(carro));
  _ctx.onCambio(id, antes, cantDe(id));
}

// HTML del control de una tarjeta / detalle: botón "Agregar" o − n +
function controlCarro(p, tam = '') {
  const grande = tam === 'grande' || tam === true;
  const n = cantDe(p.id);
  if (tam === 'mini') {
    if (!n) return `<span class="ctg-mini-add" role="button" tabindex="0" data-act="mas" data-id="${esc(p.id)}" aria-label="Agregar"><i class="fa-solid fa-plus"></i></span>`;
    return `<span class="ctg-step is-mini">
      <span role="button" tabindex="0" data-act="menos" data-id="${esc(p.id)}" aria-label="Quitar uno"><i class="fa-solid ${n === 1 ? 'fa-trash-can' : 'fa-minus'}"></i></span>
      <b>${n}</b>
      <span role="button" tabindex="0" data-act="mas" data-id="${esc(p.id)}" aria-label="Agregar uno"><i class="fa-solid fa-plus"></i></span>
    </span>`;
  }
  if (!n) return `<span class="ctg-add${grande ? ' is-grande' : ''}" role="button" tabindex="0" data-act="mas" data-id="${esc(p.id)}"><i class="fa-solid fa-cart-plus"></i> ${grande ? 'Agregar al carrito' : 'Agregar'}</span>`;
  return `<span class="ctg-step${grande ? ' is-grande' : ''}" data-id="${esc(p.id)}">
    <span role="button" tabindex="0" data-act="menos" data-id="${esc(p.id)}" aria-label="Quitar uno"><i class="fa-solid ${n === 1 ? 'fa-trash-can' : 'fa-minus'}"></i></span>
    <b>${n}</b>
    <span role="button" tabindex="0" data-act="mas" data-id="${esc(p.id)}" aria-label="Agregar uno"><i class="fa-solid fa-plus"></i></span>
  </span>`;
}

// La foto "vuela" hasta el botón del carrito
function volarAlCarrito(desde, hacia = null, alLlegar = null) {
  const fab = document.getElementById('ctg-fab');
  const meta = hacia || fab;
  if (!meta || !desde) return;
  const a = desde.getBoundingClientRect(), b = meta.getBoundingClientRect();
  const src = desde.querySelector('img')?.src;
  const bola = document.createElement('div');
  bola.className = 'ctg-vuelo';
  if (src) bola.style.backgroundImage = `url("${src}")`; else bola.innerHTML = '<i class="fa-solid fa-droplet"></i>';
  const lado = Math.min(a.width, a.height, 140);
  Object.assign(bola.style, { width: lado + 'px', height: lado + 'px', left: (a.left + a.width / 2 - lado / 2) + 'px', top: (a.top + a.height / 2 - lado / 2) + 'px' });
  document.body.appendChild(bola);
  const bx = hacia ? b.left + b.width / 2 : b.left + 26;
  const dx = bx - (a.left + a.width / 2), dy = (b.top + b.height / 2) - (a.top + a.height / 2);
  const fin = hacia ? Math.max(.2, Math.min(1, Math.min(b.width, b.height) / lado)) : .12;
  const anim = bola.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * .5}px, ${dy * .5 - 90}px) scale(${(1 + fin) / 2})`, opacity: 1, offset: .55 },
    { transform: `translate(${dx}px, ${dy}px) scale(${fin})`, opacity: hacia ? 1 : .3 }
  ], { duration: hacia ? 650 : 720, easing: 'cubic-bezier(.5,0,.3,1)' });
  anim.onfinish = () => {
    bola.remove();
    if (alLlegar) alLlegar();
    if (fab) { fab.classList.remove('rebota'); void fab.offsetWidth; fab.classList.add('rebota'); }
  };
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
  montarFab(screen);

  document.getElementById('btn-catalogo-back')?.addEventListener('click', () => navigate('menu'));

  try {
    const allProducts = (await getListaPrecios()).filter(p => p.es_activo !== false);
    const grid = document.getElementById('catalogo-grid');
    const searchInput = document.getElementById('catalogo-search');
    const btnLimpiar = document.getElementById('ctg-limpiar');
    const catTabs = document.getElementById('catalogo-category-tabs');
    document.getElementById('ctg-hero-sub').textContent = `${allProducts.length} producto${allProducts.length === 1 ? '' : 's'} · Sistemas de filtración y tratamiento de agua`;

    _ctx = {
      porId: new Map(allProducts.map(p => [String(p.id), p])),
      priceKey: activePriceKey,
      onCambio: (id, antes, ahora) => {
        document.querySelectorAll(`.ctg-ctrl[data-ctrl="${CSS.escape(id)}"]`).forEach(el => {
          el.innerHTML = controlCarro(_ctx.porId.get(id), el.dataset.tam || '');
        });
        pintarFab(ahora > antes);
        refrescarCarrito();
        _kitHook?.(id, antes, ahora);
      },
      verSuplementos: () => {
        const c = cats.find(x => /suplement/i.test(x));
        if (c) { activeCategory = c; renderCatTabs(); renderCards(''); searchInput.value = ''; btnLimpiar.hidden = true; }
      }
    };
    // Carritos viejos: quitar productos que ya no existen
    Object.keys(carro).forEach(id => { if (!_ctx.porId.has(id)) delete carro[id]; });
    document.getElementById('ctg-fab').addEventListener('click', abrirCarrito);
    pintarFab(false);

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
            ${p.foto_url ? `<img data-foto="${esc(p.foto_url)}" alt="${esc(p.nombre)}">` : '<i class="fa-solid fa-droplet ctg-sin-foto"></i>'}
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

      aplicarRecortes(grid);
    }

    // Un solo manejador: botones del carrito o abrir el detalle
    grid.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]');
      const card = e.target.closest('.ctg-card');
      if (act) {
        e.stopPropagation();
        accionCarro(act, card?.querySelector('.ctg-card-img'));
        return;
      }
      if (card) abrirDetalle(visibles, Number(card.dataset.idx), activePriceKey);
    });
    grid.addEventListener('keydown', (e) => {
      const act = e.target.closest?.('[data-act]');
      if (act && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); accionCarro(act, act.closest('.ctg-card')?.querySelector('.ctg-card-img')); }
    });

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
    const extras = [..._ctx.porId.values()].filter(esSuplemento);
    det.classList.remove('entra-izq', 'entra-der');
    void det.offsetWidth;
    if (dir) det.classList.add(dir > 0 ? 'entra-der' : 'entra-izq');
    det.innerHTML = `
      <div class="ctg-det-izq">
        <div class="ctg-det-img">
          ${prod.foto_url ? `<img data-foto="${esc(prod.foto_url)}" alt="${esc(prod.nombre)}">` : '<i class="fa-solid fa-droplet ctg-sin-foto"></i>'}
        </div>
        ${!esSuplemento(prod) && extras.length ? `
        <div class="ctg-kit" id="ctg-kit">
          <div class="ctg-kit-cab"><span><i class="fa-solid fa-plus"></i> Extras del sistema</span><strong id="ctg-kit-total"></strong></div>
          <div class="ctg-kit-fila" id="ctg-kit-fila"></div>
          <p class="ctg-kit-vacio" id="ctg-kit-vacio">Toca <b>+</b> en un extra y aparecerá aquí</p>
        </div>` : ''}
      </div>
      <div class="ctg-det-info">
        <div class="ctg-det-fijo">
        ${prod.categoria ? `<span class="ctg-det-cat">${esc(prod.categoria)}</span>` : ''}
        <h2>${esc(prod.nombre)}</h2>
        ${prod.codigo ? `<p class="ctg-det-cod">Código ${esc(prod.codigo)}</p>` : ''}
        <div class="ctg-precio">
          <span class="ctg-precio-lbl">Precio</span>
          <label class="ctg-precio-campo">
            <span>$</span>
            <input type="number" id="catalogo-precio-input" value="${esc(precioIni)}" inputmode="decimal" step="any">
          </label>
          <p class="ctg-precio-err" id="catalogo-precio-error" hidden><i class="fas fa-exclamation-circle"></i> Precio fuera del rango permitido.</p>
          ${prod.unidad ? `<small class="ctg-precio-uni">precio por ${esc(prod.unidad)}</small>` : ''}
          ${!esSuplemento(prod) && extras.length ? `
          <div class="ctg-precio-suma" id="ctg-precio-suma" hidden>
            <div class="ctg-ps-fila"><span>Extras <b id="ctg-ps-n"></b></span><span id="ctg-ps-extras"></span></div>
            <div class="ctg-ps-total"><span>Total con extras</span><strong id="ctg-ps-total"></strong></div>
          </div>` : ''}
        </div>

        </div>
        <div class="ctg-det-resto">
        ${specs.length ? `<div class="ctg-specs">${specs.map(s => `<div><small>${s[0]}</small><b>${esc(s[1])}</b></div>`).join('')}</div>` : ''}
        ${(prod.garantia || prod.unidad) ? `<div class="ctg-badges">
          ${prod.garantia ? `<span class="is-ok"><i class="fas fa-shield-alt"></i> Garantía: ${esc(prod.garantia)}</span>` : ''}
          ${prod.unidad ? `<span><i class="fas fa-box"></i> ${esc(prod.unidad)}</span>` : ''}
        </div>` : ''}
        ${prod.descripcion ? `<p class="ctg-det-desc">${esc(prod.descripcion)}</p>` : ''}

        ${!esSuplemento(prod) && extras.length ? `
        <div class="ctg-extras">
          <p class="ctg-sug-tit"><i class="fa-solid fa-puzzle-piece"></i> Agrega extras a este sistema</p>
          <div class="ctg-extras-lista">${extras.map(x => `
            <div class="ctg-extra">
              <span class="ctg-extra-img">${x.foto_url ? `<img data-foto="${esc(x.foto_url)}" alt="">` : '<i class="fa-solid fa-droplet ctg-sin-foto"></i>'}</span>
              <span class="ctg-extra-txt"><b>${esc(x.nombre)}</b><small>${formatPrice(precioDe(x, priceKey))}</small></span>
              <span class="ctg-ctrl" data-tam="mini" data-ctrl="${esc(x.id)}">${controlCarro(x, 'mini')}</span>
            </div>`).join('')}</div>
        </div>` : ''}

        ${prod.pdf_url ? `<a class="ctg-pdf" href="${esc(prod.pdf_url)}" target="_blank" rel="noopener"><i class="fa-solid fa-file-pdf"></i> Ficha técnica (PDF)</a>` : ''}
        </div>
      </div>`;

    modal.querySelector('.ctg-sheet').classList.toggle('con-extras', !esSuplemento(prod) && extras.length > 0);
    aplicarRecortes(det);
    pintarKit();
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
          pintarFab(false); refrescarCarrito(); pintarSuma();
        }
      });
    }
  }

  // Extras agregados: aparecen debajo de la foto del sistema, uno por uno
  function pintarKit(nuevoId = null) {
    const fila = det.querySelector('#ctg-kit-fila');
    if (!fila) return;
    const prod = lista[actual];
    const extrasEnCarro = itemsCarro().filter(x => esSuplemento(x.p));
    const ids = new Set(extrasEnCarro.map(x => String(x.p.id)));
    fila.querySelectorAll('.ctg-kit-item').forEach(el => {
      if (!ids.has(el.dataset.kit) && !el.classList.contains('sale')) { el.classList.add('sale'); setTimeout(() => el.remove(), 300); }
    });
    extrasEnCarro.forEach(({ p, n }) => {
      const id = String(p.id);
      let el = fila.querySelector(`.ctg-kit-item[data-kit="${CSS.escape(id)}"]:not(.sale)`);
      if (!el) {
        el = document.createElement('div');
        el.className = 'ctg-kit-item' + (id === nuevoId ? ' espera' : ' llega');
        el.dataset.kit = id;
        el.title = p.nombre;
        el.innerHTML = `<span class="ctg-kit-img">${p.foto_url ? `<img data-foto="${esc(p.foto_url)}" alt="">` : '<i class="fa-solid fa-droplet ctg-sin-foto"></i>'}</span><b class="ctg-kit-n"></b><small>${esc(p.nombre)}</small>`;
        fila.appendChild(el);
        aplicarRecortes(el);
      }
      const nEl = el.querySelector('.ctg-kit-n');
      if (nEl.textContent !== '×' + n) {
        nEl.textContent = '×' + n;
        nEl.classList.toggle('uno', n === 1);
        if (nEl.dataset.listo) { nEl.classList.remove('pulso'); void nEl.offsetWidth; nEl.classList.add('pulso'); }
        nEl.dataset.listo = '1';
      }
    });
    det.querySelector('#ctg-kit').classList.toggle('con-items', extrasEnCarro.length > 0);
    const totalExtras = extrasEnCarro.reduce((t, x) => t + (Number(precioDe(x.p, priceKey)) || 0) * x.n, 0);
    const tot = det.querySelector('#ctg-kit-total');
    tot.textContent = extrasEnCarro.length ? `+ ${formatPrice(totalExtras)}` : '';
    pintarSuma();
  }

  // El precio del sistema se edita solo (respetando su rango); los extras se
  // suman aparte, así el rango permitido nunca se mezcla con los extras.
  function pintarSuma() {
    const caja = det.querySelector('#ctg-precio-suma');
    if (!caja) return;
    const prod = lista[actual];
    const extrasEnCarro = itemsCarro().filter(x => esSuplemento(x.p));
    const totalExtras = extrasEnCarro.reduce((t, x) => t + (Number(precioDe(x.p, priceKey)) || 0) * x.n, 0);
    const unidades = extrasEnCarro.reduce((t, x) => t + x.n, 0);
    const antes = caja.hidden;
    caja.hidden = !unidades;
    if (!unidades) return;
    if (antes) { caja.classList.remove('entra'); void caja.offsetWidth; caja.classList.add('entra'); }
    det.querySelector('#ctg-ps-n').textContent = `(${unidades})`;
    det.querySelector('#ctg-ps-extras').textContent = '+ ' + formatPrice(totalExtras);
    const totEl = det.querySelector('#ctg-ps-total');
    const nuevo = formatPrice((Number(precioDe(prod, priceKey)) || 0) + totalExtras);
    if (totEl.textContent !== nuevo) { totEl.textContent = nuevo; totEl.classList.remove('pulso'); void totEl.offsetWidth; totEl.classList.add('pulso'); }
  }
  _kitHook = (id, antes, ahora) => pintarKit(antes === 0 && ahora > 0 ? id : null);

  const ir = (d) => {
    if (lista.length < 2) return;
    actual = (actual + d + lista.length) % lista.length;
    pintar(d);
  };
  const cerrar = () => {
    _kitHook = null;
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('ctg-bloqueo');
    modal.classList.add('saliendo');
    setTimeout(() => modal.remove(), 220);
  };
  const onKey = (e) => {
    if (document.getElementById('ctg-cart')) return; // el carrito abierto maneja sus teclas
    if (e.target && e.target.tagName === 'INPUT') { if (e.key === 'Escape') cerrar(); return; }
    if (e.key === 'Escape') cerrar();
    else if (e.key === 'ArrowRight') ir(1);
    else if (e.key === 'ArrowLeft') ir(-1);
  };
  document.addEventListener('keydown', onKey);
  modal.querySelector('#ctg-prev')?.addEventListener('click', () => ir(-1));
  modal.querySelector('#ctg-next')?.addEventListener('click', () => ir(1));
  modal.querySelector('#btn-close-catalogo-modal').addEventListener('click', cerrar);
  modal.addEventListener('click', e => {
    if (e.target === modal) return cerrar();
    const act = e.target.closest('[data-act]');
    if (act) {
      // Al sumar el primer extra, el sistema que se está viendo entra al carrito
      const sistema = lista[actual];
      if (act.dataset.act === 'mas' && !esSuplemento(sistema) && !cantDe(sistema.id)) setCant(sistema.id, 1);
      const origen = act.closest('.ctg-extra')?.querySelector('.ctg-extra-img');
      // Primer clic en un extra: su foto vuela hasta debajo de la foto del sistema
      if (act.dataset.act === 'mas' && origen && !cantDe(act.dataset.id) && det.querySelector('#ctg-kit')) {
        setCant(act.dataset.id, 1);
        const destino = det.querySelector(`.ctg-kit-item[data-kit="${CSS.escape(act.dataset.id)}"]`);
        if (destino) {
          const fila = destino.parentElement; fila.scrollLeft = fila.scrollWidth;
          const aterrizar = () => { destino.classList.remove('espera'); destino.classList.add('llega'); };
          // Si la fila de extras no se ve (celular, más abajo en la lista), aparece sin vuelo
          const r = destino.getBoundingClientRect(), hoja = modal.querySelector('.ctg-sheet').getBoundingClientRect();
          if (r.top >= hoja.top && r.bottom <= hoja.bottom) volarAlCarrito(origen, destino.querySelector('.ctg-kit-img'), aterrizar);
          else aterrizar();
        }
        return;
      }
      accionCarro(act, origen || det.querySelector('.ctg-det-img'));
    }
  });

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


// El botón flotante vive en <body> (la pantalla tiene transform y lo "encerraría")
// y solo se ve mientras la pantalla del catálogo está activa.
let _fabObs = null;
function montarFab(screen) {
  document.getElementById('ctg-fab')?.remove();
  const fab = document.createElement('button');
  fab.type = 'button'; fab.className = 'ctg-fab'; fab.id = 'ctg-fab'; fab.setAttribute('aria-label', 'Ver carrito');
  fab.innerHTML = `
    <span class="ctg-fab-ic"><i class="fa-solid fa-cart-shopping"></i><b id="ctg-fab-n">0</b></span>
    <span class="ctg-fab-txt"><small>Mi carrito</small><strong id="ctg-fab-total">$0.00</strong></span>
    <i class="fa-solid fa-chevron-up ctg-fab-flecha"></i>`;
  document.body.appendChild(fab);
  const sync = () => fab.classList.toggle('fuera', !screen.classList.contains('active') || getComputedStyle(screen).display === 'none');
  _fabObs?.disconnect();
  _fabObs = new MutationObserver(sync);
  _fabObs.observe(screen, { attributes: true, attributeFilter: ['class', 'style'] });
  sync();
}

// ── Acciones de los botones + / − ──
function accionCarro(el, origen) {
  const id = el.dataset.id;
  const n = cantDe(id);
  if (el.dataset.act === 'mas') {
    setCant(id, n + 1);
    if (n === 0 && origen) volarAlCarrito(origen);
    else { const fab = document.getElementById('ctg-fab'); fab?.classList.remove('rebota'); void fab?.offsetWidth; fab?.classList.add('rebota'); }
  } else if (el.dataset.act === 'menos') setCant(id, n - 1);
  else if (el.dataset.act === 'quitar') setCant(id, 0);
}

// Botón flotante con el número de artículos y el total
function pintarFab(animarNumero) {
  const fab = document.getElementById('ctg-fab');
  if (!fab) return;
  const u = unidadesCarro();
  fab.classList.toggle('show', u > 0);
  const nEl = document.getElementById('ctg-fab-n');
  nEl.textContent = u;
  if (animarNumero) { nEl.classList.remove('pulso'); void nEl.offsetWidth; nEl.classList.add('pulso'); }
  document.getElementById('ctg-fab-total').textContent = formatPrice(totalCarro());
}

// ── Panel del carrito (lateral en computadora, hoja inferior en celular) ──
function abrirCarrito() {
  if (document.getElementById('ctg-cart')) return;
  const el = document.createElement('div');
  el.id = 'ctg-cart';
  el.className = 'ctg-cart';
  el.innerHTML = `
    <aside class="ctg-cart-panel" role="dialog" aria-modal="true" aria-label="Carrito">
      <span class="ctg-sheet-asa" aria-hidden="true"></span>
      <header class="ctg-cart-head">
        <span class="ctg-cart-ic"><i class="fa-solid fa-cart-shopping"></i></span>
        <div><h3>Mi carrito</h3><p id="ctg-cart-sub"></p></div>
        <button type="button" class="ctg-x ctg-cart-x" aria-label="Cerrar"><i class="fas fa-times"></i></button>
      </header>
      <div class="ctg-cart-body" id="ctg-cart-body"></div>
      <footer class="ctg-cart-foot" id="ctg-cart-foot"></footer>
    </aside>`;
  document.body.appendChild(el);
  document.body.classList.add('ctg-bloqueo');

  const cerrar = () => {
    document.removeEventListener('keydown', onKey, true);
    el.classList.add('saliendo');
    setTimeout(() => {
      el.remove();
      if (!document.getElementById('modal-catalogo-detail')) document.body.classList.remove('ctg-bloqueo');
    }, 280);
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar(); } };
  document.addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('.ctg-cart-x')) return cerrar();
    const act = e.target.closest('[data-act]');
    if (act) {
      if (act.dataset.act === 'quitar') {
        const fila = act.closest('.ctg-ci');
        if (fila) { fila.classList.add('sale'); setTimeout(() => setCant(act.dataset.id, 0), 260); }
        return;
      }
      if (act.dataset.act === 'mas' && cantDe(act.dataset.id) === 0) { setCant(act.dataset.id, 1); return; }
      return accionCarro(act);
    }
    if (e.target.closest('#ctg-cart-vaciar')) {
      el.querySelectorAll('.ctg-ci').forEach((f, i) => { f.style.transitionDelay = (i * 40) + 'ms'; f.classList.add('sale'); });
      setTimeout(() => { carro = {}; localStorage.setItem(CARRO_KEY, '{}'); _ctx.onCambio('', 0, 0); document.querySelectorAll('.ctg-ctrl').forEach(c => { const p = _ctx.porId.get(c.dataset.ctrl); if (p) c.innerHTML = controlCarro(p, c.dataset.tam || ''); }); }, 300);
      return;
    }
    if (e.target.closest('#ctg-cart-wa')) return compartirWhatsApp();
    if (e.target.closest('#ctg-cart-ver')) { cerrar(); document.getElementById('modal-catalogo-detail')?.querySelector('#btn-close-catalogo-modal')?.click(); _ctx.verSuplementos(); }
  });
  refrescarCarrito(true);
}

function refrescarCarrito(primeraVez = false) {
  const body = document.getElementById('ctg-cart-body');
  if (!body) return;
  const items = itemsCarro();
  const u = unidadesCarro();
  document.getElementById('ctg-cart-sub').textContent = u ? `${u} artículo${u === 1 ? '' : 's'}` : 'Vacío';
  const foot = document.getElementById('ctg-cart-foot');

  // Sugerencias: suplementos que todavía no están en el carrito
  const sugeridos = [..._ctx.porId.values()].filter(p => esAgregable(p) && !cantDe(p.id)).slice(0, 8);
  const htmlSug = sugeridos.length ? `
    <div class="ctg-sug">
      <p class="ctg-sug-tit"><i class="fa-solid fa-wand-magic-sparkles"></i> ${items.length ? 'Agrega suplementos' : 'Suplementos disponibles'}</p>
      <div class="ctg-sug-fila">${sugeridos.map(p => `
        <div class="ctg-sug-item">
          <span class="ctg-sug-img">${p.foto_url ? `<img data-foto="${esc(p.foto_url)}" alt="">` : '<i class="fa-solid fa-droplet ctg-sin-foto"></i>'}</span>
          <b>${esc(p.nombre)}</b>
          <small>${formatPrice(precioDe(p, _ctx.priceKey))}</small>
          <span class="ctg-sug-add" role="button" tabindex="0" data-act="mas" data-id="${esc(p.id)}" aria-label="Agregar"><i class="fa-solid fa-plus"></i></span>
        </div>`).join('')}</div>
    </div>` : '';

  if (!items.length) {
    body.innerHTML = `
      <div class="ctg-cart-vacio">
        <span class="ctg-cart-vacio-ic"><i class="fa-solid fa-basket-shopping"></i></span>
        <b>Tu carrito está vacío</b>
        <p>Agrega el sistema y sus suplementos para armar el pedido del cliente.</p>
        <button type="button" class="ctg-btn-sec" id="ctg-cart-ver"><i class="fa-solid fa-store"></i> Ver suplementos</button>
      </div>${htmlSug}`;
    foot.innerHTML = '';
    aplicarRecortes(body);
    return;
  }

  body.innerHTML = `<div class="ctg-ci-lista">${items.map(({ p, n }, i) => {
    const unit = Number(precioDe(p, _ctx.priceKey)) || 0;
    return `
    <div class="ctg-ci${primeraVez ? ' entra' : ''}" style="--d:${i * 50}ms">
      <span class="ctg-ci-img">${p.foto_url ? `<img data-foto="${esc(p.foto_url)}" alt="">` : '<i class="fa-solid fa-droplet ctg-sin-foto"></i>'}</span>
      <div class="ctg-ci-info">
        <b>${esc(p.nombre)}</b>
        <small>${esc(p.codigo || '')}${p.codigo ? ' · ' : ''}${formatPrice(unit)} c/u</small>
        <div class="ctg-ci-pie">
          <span class="ctg-step is-mini">
            <span role="button" tabindex="0" data-act="menos" data-id="${esc(p.id)}" aria-label="Quitar uno"><i class="fa-solid fa-minus"></i></span>
            <b>${n}</b>
            <span role="button" tabindex="0" data-act="mas" data-id="${esc(p.id)}" aria-label="Agregar uno"><i class="fa-solid fa-plus"></i></span>
          </span>
          <strong>${formatPrice(unit * n)}</strong>
        </div>
      </div>
      <span class="ctg-ci-x" role="button" tabindex="0" data-act="quitar" data-id="${esc(p.id)}" aria-label="Quitar del carrito"><i class="fa-solid fa-xmark"></i></span>
    </div>`;
  }).join('')}</div>${htmlSug}`;

  foot.innerHTML = `
    <div class="ctg-cart-tot"><span>Total</span><strong>${formatPrice(totalCarro())}</strong></div>
    <div class="ctg-cart-btns">
      <button type="button" class="ctg-btn-sec" id="ctg-cart-vaciar"><i class="fa-solid fa-trash-can"></i> Vaciar</button>
      <button type="button" class="ctg-btn-wa" id="ctg-cart-wa"><i class="fa-brands fa-whatsapp"></i> Compartir pedido</button>
    </div>`;
  aplicarRecortes(body);
}

function compartirWhatsApp() {
  const items = itemsCarro();
  if (!items.length) return;
  const linea = ({ p, n }) => `• ${n} × ${p.nombre} — ${formatPrice((Number(precioDe(p, _ctx.priceKey)) || 0) * n)}`;
  const sis = items.filter(x => !esSuplemento(x.p)), sup = items.filter(x => esSuplemento(x.p));
  const partes = [];
  if (sis.length) partes.push(`*Sistema*\n${sis.map(linea).join('\n')}`);
  if (sup.length) partes.push(`*Suplementos*\n${sup.map(linea).join('\n')}`);
  const txt = `*Pedido Renew Water*\n\n${partes.join('\n\n')}\n\n*Total: ${formatPrice(totalCarro())}*`;
  window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
}
