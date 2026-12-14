/* ============================================================
   RENEW OS – components/encabezado.js
   Encabezado único para todas las secciones de la app:
   [volver] [ícono de la sección] Título / subtítulo ........ [derecha]
   Los estilos están en css/styles.css (.rs-head).
   ============================================================ */

const escH = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * @param {object} o
 * @param {string} o.titulo        Título de la sección
 * @param {string} [o.subtitulo]   Línea pequeña debajo del título (texto plano)
 * @param {string} [o.icono]       Clase de Font Awesome, p. ej. 'fa-users'
 * @param {string} [o.color]       Color de la sección (hex)
 * @param {string|null} [o.atras]  Pantalla a la que vuelve la flecha (null = sin flecha)
 * @param {string} [o.derecha]     HTML a la derecha (contadores, filtros, botones)
 * @param {string} [o.debajo]      HTML en una segunda fila (pestañas, buscador…)
 * @param {string} [o.id]          id del <header>
 * @param {string} [o.idTitulo]    id del <h1> (para pantallas que cambian el título)
 * @param {string} [o.idAtras]     id para la flecha cuando la pantalla maneja su propio "volver"
 */
export function encabezado(o = {}) {
    const color = o.color || '#00dfbf';
    const atras = o.idAtras ? true : (o.atras === undefined ? 'dashboard' : o.atras);
    return `
    <header class="rs-head"${o.id ? ` id="${escH(o.id)}"` : ''} style="--rs-c:${escH(color)};">
        <div class="rs-head-in">
            <div class="rs-head-fila">
                ${atras ? `<button type="button" class="rs-head-atras" ${o.idAtras ? `id="${escH(o.idAtras)}"` : `data-rs-atras="${escH(atras)}"`} aria-label="Volver">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg>
                </button>` : ''}
                ${o.icono ? `<div class="rs-head-icono"><i class="fa-solid ${escH(o.icono)}"></i></div>` : ''}
                <div class="rs-head-textos">
                    <h1 class="rs-head-titulo"${o.idTitulo ? ` id="${escH(o.idTitulo)}"` : ''}>${escH(o.titulo || '')}</h1>
                    ${o.subtitulo ? `<p class="rs-head-sub">${escH(o.subtitulo)}</p>` : ''}
                </div>
                ${o.derecha ? `<div class="rs-head-der">${o.derecha}</div>` : ''}
            </div>
            ${o.debajo ? `<div class="rs-head-debajo">${o.debajo}</div>` : ''}
        </div>
    </header>`;
}

// Un solo manejador para todas las flechas de volver
if (!window.__rsHeadAtras) {
    window.__rsHeadAtras = true;
    document.addEventListener('click', (e) => {
        const b = e.target.closest('[data-rs-atras]');
        if (b && window.appNavigate) window.appNavigate(b.dataset.rsAtras);
    });
}

// Chip pequeño para la zona derecha (contadores)
export function chipHead(texto, destacado = false) {
    return `<span class="rs-head-chip${destacado ? ' on' : ''}">${texto}</span>`;
}
