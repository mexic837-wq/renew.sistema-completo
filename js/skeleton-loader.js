/* ============================================================
   RENEW OS – js/skeleton-loader.js
   Animación "skeleton loading" al cambiar de sección o pantalla.
   Se usa en la app (index.html) y en el panel (admin.html).

   Uso:  window.RenewSkeleton.show(elementoDestino, 'list' | 'grid' | 'table' |
                                   'form' | 'kanban' | 'calendar' | 'map')
   Se oculta solo cuando el contenido del destino deja de cambiar
   (mínimo ~350 ms, máximo ~2.5 s), o con window.RenewSkeleton.hide().
   ============================================================ */
(function () {
    if (window.RenewSkeleton) return;

    var MIN_MS = 350;      // tiempo mínimo visible (para que no parpadee)
    var QUIET_MS = 140;    // el destino debe quedarse sin cambios este tiempo
    var MAX_MS = 2500;     // nunca más de esto, pase lo que pase

    var CSS = '' +
        '.rsk-overlay{position:fixed;z-index:900;overflow:hidden;pointer-events:none;opacity:1;transition:opacity .22s ease;box-sizing:border-box;}' +
        '.rsk-overlay.rsk-out{opacity:0;}' +
        '.rsk-overlay *{box-sizing:border-box;}' +
        '.rsk-b{background:linear-gradient(90deg,var(--rsk-a) 25%,var(--rsk-b) 50%,var(--rsk-a) 75%);background-size:200% 100%;animation:rsk-shimmer 1.3s ease-in-out infinite;border-radius:10px;}' +
        '@keyframes rsk-shimmer{0%{background-position:150% 0}100%{background-position:-50% 0}}' +
        '@media (prefers-reduced-motion:reduce){.rsk-b{animation:none}}' +
        '.rsk-pad{padding:16px;}' +
        '.rsk-row{display:flex;align-items:center;gap:12px;}' +
        '.rsk-col{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px;}' +
        '.rsk-card{border:1px solid var(--rsk-line);border-radius:18px;padding:14px;margin-bottom:12px;}' +
        '.rsk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;}' +
        '.rsk-kan{display:flex;gap:14px;}' +
        '.rsk-kan>div{flex:0 0 260px;border:1px solid var(--rsk-line);border-radius:18px;padding:12px;}' +
        '.rsk-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;}';

    function injectCSS() {
        if (document.getElementById('rsk-style')) return;
        var st = document.createElement('style');
        st.id = 'rsk-style';
        st.textContent = CSS;
        (document.head || document.documentElement).appendChild(st);
    }

    function esOscuro() {
        var b = document.body, h = document.documentElement;
        return (b && b.classList.contains('dark-theme')) || h.classList.contains('dark') || (b && b.classList.contains('dark'));
    }

    // Color de fondo real del destino (sube por los padres si es transparente)
    function fondoDe(el) {
        while (el && el.nodeType === 1) {
            var c = getComputedStyle(el).backgroundColor;
            if (c && c !== 'transparent' && !/rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(c)) {
                // Fondos con transparencia: se vuelven opacos para tapar el contenido de abajo
                var m = c.match(/rgba?\(([^)]+)\)/);
                if (m) {
                    var p = m[1].split(',').map(function (x) { return x.trim(); });
                    if (p.length === 4 && parseFloat(p[3]) < 1) { el = el.parentElement; continue; }
                }
                return c;
            }
            el = el.parentElement;
        }
        return esOscuro() ? '#050505' : '#f8fafc';
    }

    function b(w, h, extra) {
        return '<div class="rsk-b" style="width:' + w + ';height:' + h + 'px;' + (extra || '') + '"></div>';
    }
    function repetir(n, fn) { var s = ''; for (var i = 0; i < n; i++) s += fn(i); return s; }

    // Cabecera común: título + subtítulo + botón
    function cabecera() {
        return '<div class="rsk-row" style="margin-bottom:18px;">' +
            '<div class="rsk-col">' + b('45%', 20) + b('28%', 11) + '</div>' +
            b('110px', 38, 'border-radius:12px;flex-shrink:0;') +
            '</div>';
    }

    var PLANTILLAS = {
        list: function () {
            return cabecera() +
                b('100%', 92, 'border-radius:20px;margin-bottom:14px;') +
                b('100%', 42, 'border-radius:14px;margin-bottom:16px;') +
                repetir(6, function (i) {
                    return '<div class="rsk-card"><div class="rsk-row">' +
                        b('44px', 44, 'border-radius:14px;flex-shrink:0;') +
                        '<div class="rsk-col">' + b((60 - (i % 3) * 10) + '%', 13) + b((35 + (i % 2) * 15) + '%', 10) + '</div>' +
                        b('54px', 12, 'flex-shrink:0;') +
                        '</div></div>';
                });
        },
        grid: function () {
            return cabecera() +
                b('100%', 120, 'border-radius:22px;margin-bottom:18px;') +
                '<div class="rsk-grid">' + repetir(8, function () {
                    return '<div class="rsk-card" style="margin:0;"><div class="rsk-col">' +
                        b('42px', 42, 'border-radius:14px;') + b('70%', 13) + b('45%', 10) +
                        '</div></div>';
                }) + '</div>';
        },
        table: function () {
            return cabecera() +
                '<div class="rsk-row" style="margin-bottom:16px;">' + repetir(4, function () {
                    return '<div class="rsk-card" style="flex:1;margin:0;"><div class="rsk-col">' + b('50%', 10) + b('70%', 20) + '</div></div>';
                }) + '</div>' +
                '<div class="rsk-card" style="padding:0;overflow:hidden;">' +
                '<div class="rsk-row" style="padding:14px 16px;border-bottom:1px solid var(--rsk-line);">' +
                repetir(5, function () { return b('16%', 10, 'flex:1;'); }) + '</div>' +
                repetir(8, function (i) {
                    return '<div class="rsk-row" style="padding:14px 16px;border-bottom:1px solid var(--rsk-line);">' +
                        b('32px', 32, 'border-radius:50%;flex-shrink:0;') +
                        b((18 + (i % 3) * 4) + '%', 12, 'flex:1.4;') +
                        b('12%', 12, 'flex:1;') + b('12%', 12, 'flex:1;') + b('20%', 12, 'flex:1.4;') +
                        b('70px', 22, 'border-radius:8px;flex-shrink:0;') +
                        '</div>';
                }) + '</div>';
        },
        form: function () {
            return cabecera() +
                repetir(2, function () {
                    return '<div class="rsk-card">' + b('35%', 14, 'margin-bottom:16px;') +
                        repetir(3, function () {
                            return '<div style="margin-bottom:14px;">' + b('25%', 10, 'margin-bottom:8px;') + b('100%', 44, 'border-radius:12px;') + '</div>';
                        }) + '</div>';
                }) +
                b('100%', 50, 'border-radius:16px;');
        },
        kanban: function () {
            return cabecera() +
                '<div class="rsk-kan">' + repetir(5, function (c) {
                    return '<div>' + b('60%', 14, 'margin-bottom:14px;') +
                        repetir(4 - (c % 3), function () {
                            return '<div class="rsk-card" style="margin-bottom:10px;"><div class="rsk-col">' + b('75%', 12) + b('50%', 10) + b('35%', 10) + '</div></div>';
                        }) + '</div>';
                }) + '</div>';
        },
        calendar: function () {
            return cabecera() +
                '<div class="rsk-row" style="margin-bottom:14px;justify-content:space-between;">' + b('160px', 18) + b('120px', 32, 'border-radius:10px;') + '</div>' +
                '<div class="rsk-cal">' + repetir(35, function () { return b('100%', 68, 'border-radius:12px;'); }) + '</div>';
        },
        map: function () {
            return cabecera() +
                b('100%', 42, 'border-radius:14px;margin-bottom:14px;') +
                b('100%', 420, 'border-radius:22px;');
        }
    };

    var actual = null; // { overlay, observer, timers, start, target }

    function limpiar(estado) {
        if (!estado) return;
        if (estado.observer) estado.observer.disconnect();
        clearTimeout(estado.quiet);
        clearTimeout(estado.max);
        clearTimeout(estado.min);
        window.removeEventListener('resize', estado.reubicar);
    }

    function ocultar(estado) {
        estado = estado || actual;
        if (!estado || estado.cerrado) return;
        estado.cerrado = true;
        limpiar(estado);
        var ov = estado.overlay;
        ov.classList.add('rsk-out');
        setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 240);
        if (actual === estado) actual = null;
    }

    function ubicar(ov, target) {
        var r = target.getBoundingClientRect();
        var top = Math.max(r.top, 0);
        var left = Math.max(r.left, 0);
        var right = Math.min(r.right, window.innerWidth);
        var bottom = Math.min(r.bottom > top + 40 ? r.bottom : window.innerHeight, window.innerHeight);
        ov.style.top = top + 'px';
        ov.style.left = left + 'px';
        ov.style.width = Math.max(right - left, 0) + 'px';
        ov.style.height = Math.max(bottom - top, 0) + 'px';
    }

    function show(target, variante, opciones) {
        if (!target || !document.body) return;
        opciones = opciones || {};
        injectCSS();
        // Una navegación nueva reemplaza al skeleton anterior al instante
        if (actual) {
            limpiar(actual);
            if (actual.overlay.parentNode) actual.overlay.parentNode.removeChild(actual.overlay);
            actual = null;
        }

        var oscuro = esOscuro();
        var ov = document.createElement('div');
        ov.className = 'rsk-overlay';
        ov.setAttribute('aria-hidden', 'true');
        ov.style.setProperty('--rsk-a', oscuro ? 'rgba(255,255,255,0.06)' : '#e9eef4');
        ov.style.setProperty('--rsk-b', oscuro ? 'rgba(255,255,255,0.13)' : '#f6f8fb');
        ov.style.setProperty('--rsk-line', oscuro ? 'rgba(255,255,255,0.07)' : '#e5eaf0');
        ov.style.background = fondoDe(target);
        if (opciones.zIndex) ov.style.zIndex = opciones.zIndex;
        var plantilla = PLANTILLAS[variante] || PLANTILLAS.list;
        ov.innerHTML = '<div class="rsk-pad" style="' + (opciones.padding || '') + '">' + plantilla() + '</div>';
        ubicar(ov, target);
        document.body.appendChild(ov);

        var estado = { overlay: ov, target: target, start: Date.now(), cerrado: false, listoMin: false, quieto: false };
        estado.reubicar = function () { ubicar(ov, target); };
        window.addEventListener('resize', estado.reubicar);

        var intentar = function () { if (estado.listoMin && estado.quieto) ocultar(estado); };
        var marcarCambio = function () {
            estado.quieto = false;
            clearTimeout(estado.quiet);
            estado.quiet = setTimeout(function () { estado.quieto = true; ubicar(ov, target); intentar(); }, QUIET_MS);
        };

        if (window.MutationObserver) {
            estado.observer = new MutationObserver(marcarCambio);
            estado.observer.observe(target, { childList: true, subtree: true });
        }
        marcarCambio();
        estado.min = setTimeout(function () { estado.listoMin = true; intentar(); }, opciones.minMs || MIN_MS);
        estado.max = setTimeout(function () { ocultar(estado); }, opciones.maxMs || MAX_MS);

        actual = estado;
        return estado;
    }

    window.RenewSkeleton = { show: show, hide: function () { ocultar(actual); } };
})();
