/* ============================================================
   RENEW OS – js/select-bonito.js
   Menú propio para TODOS los <select> de la plataforma.
   Al abrir un dropdown, en lugar de la lista del navegador sale un
   menú con el diseño de Renew (bordes redondeados, color de marca,
   check en la opción elegida y buscador si hay muchas opciones).
   El <select> original sigue siendo el que guarda el valor: al elegir
   se cambia su valor y se disparan "input" y "change", así que ningún
   formulario tiene que cambiar.
   - En celulares sale como una hoja desde abajo, con opciones grandes.
   - Para dejar un select con la lista del navegador: data-nativo.
   - Ícono en una opción: <option data-icono="fa-solid fa-bolt" data-icono-color="#f59e0b">.
   - z-index máximo: algunos modales de Renew OS usan 2147483647; como el menú
     se agrega al final del body, con el mismo valor queda encima.
   ============================================================ */
(function () {
    if (window.__rsSelectBonito) return;
    window.__rsSelectBonito = true;

    var CSS = '' +
        '.rs-sel{--sb-bg:var(--surface,#fff);--sb-alt:var(--surface-alt,#f1f5f9);--sb-bd:var(--border,#e2e8f0);--sb-tx:var(--text-primary,#0f172a);--sb-mu:var(--text-muted,#94a3b8);--sb-pr:var(--primary,#00dfbf);' +
        'position:fixed;z-index:2147483647;background:var(--sb-bg);color:var(--sb-tx);border:1px solid var(--sb-bd);border-radius:14px;box-shadow:0 18px 44px rgba(2,6,23,.18),0 2px 8px rgba(2,6,23,.06);padding:6px;display:flex;flex-direction:column;font-family:inherit;font-size:.9rem;animation:rsSelIn .14s ease both;box-sizing:border-box;}' +
        'html.dark .rs-sel,body.dark-theme .rs-sel,.dark .rs-sel{--sb-bg:#121a2b;--sb-alt:#1b2438;--sb-bd:rgba(255,255,255,.09);--sb-tx:#f1f5f9;--sb-mu:#7c8aa5;box-shadow:0 18px 44px rgba(0,0,0,.55);}' +
        'body.dark-theme .rs-sel{--sb-bg:var(--surface,#121212);--sb-alt:var(--surface-alt,#1e1e1e);--sb-bd:var(--border,#2a2a2a);}' +
        '.rs-sel.arriba{animation-name:rsSelUp;}' +
        '@keyframes rsSelIn{from{opacity:0;transform:translateY(-4px) scale(.985);}to{opacity:1;transform:none;}}' +
        '@keyframes rsSelUp{from{opacity:0;transform:translateY(4px) scale(.985);}to{opacity:1;transform:none;}}' +
        '.rs-sel-buscar{position:relative;margin:2px 2px 6px;}' +
        '.rs-sel-buscar input{width:100%;box-sizing:border-box;height:36px;border-radius:10px;border:1.5px solid var(--sb-bd);background:var(--sb-alt);color:var(--sb-tx);padding:0 12px 0 32px;font:inherit;font-size:.85rem;outline:none;}' +
        '.rs-sel-buscar input:focus{border-color:var(--sb-pr);}' +
        '.rs-sel-buscar svg{position:absolute;left:11px;top:50%;transform:translateY(-50%);opacity:.5;}' +
        '.rs-sel-lista{overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;}' +
        '.rs-sel-op{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:9px;cursor:pointer;line-height:1.3;font-weight:500;user-select:none;}' +
        '.rs-sel-op span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
        '.rs-sel-op.on{background:var(--sb-alt);}' +
        '.rs-sel-op.sel{color:color-mix(in srgb,var(--sb-pr) 55%,var(--sb-tx));font-weight:750;background:color-mix(in srgb,var(--sb-pr) 11%,transparent);}' +
        '.rs-sel-op.sel.on{background:color-mix(in srgb,var(--sb-pr) 18%,transparent);}' +
        '.rs-sel-op.vacio{color:var(--sb-mu);}' +
        '.rs-sel-op.off{opacity:.4;cursor:not-allowed;}' +
        '.rs-sel-op svg{flex-shrink:0;visibility:hidden;}' +
        '.rs-sel-ico{width:16px;text-align:center;flex-shrink:0;font-size:.85rem;}' +
        '.rs-sel-op.sel svg{visibility:visible;}' +
        '.rs-sel-grupo{padding:10px 12px 4px;font-size:.66rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--sb-mu);}' +
        '.rs-sel-nada{padding:14px 12px;text-align:center;color:var(--sb-mu);font-size:.82rem;}' +
        /* Celular: hoja desde abajo */
        '.rs-sel-fondo{position:fixed;inset:0;z-index:2147483647;background:rgba(2,6,23,.45);animation:rsSelFondo .18s ease both;}' +
        '@keyframes rsSelFondo{from{opacity:0;}to{opacity:1;}}' +
        '.rs-sel.hoja{left:0 !important;right:0;bottom:0 !important;top:auto !important;width:auto !important;border-radius:22px 22px 0 0;border-bottom:0;padding:8px 10px calc(14px + env(safe-area-inset-bottom,0px));font-size:1rem;animation:rsSelHoja .22s cubic-bezier(.2,.8,.2,1) both;box-shadow:0 -12px 40px rgba(2,6,23,.25);}' +
        '@keyframes rsSelHoja{from{transform:translateY(100%);}to{transform:none;}}' +
        '.rs-sel-asa{width:40px;height:5px;border-radius:99px;background:var(--sb-bd);margin:2px auto 8px;flex-shrink:0;}' +
        '.rs-sel-titulo{font-weight:800;font-size:1rem;padding:2px 8px 10px;flex-shrink:0;}' +
        '.rs-sel.hoja .rs-sel-op{padding:14px 14px;font-size:1rem;border-radius:12px;}' +
        '.rs-sel.hoja .rs-sel-op span{white-space:normal;}' +
        '.rs-sel.hoja .rs-sel-buscar input{height:44px;font-size:16px;}';
    var CHECK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
    var LUPA = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

    function ponerEstilos() {
        if (document.getElementById('rs-sel-css')) return;
        var st = document.createElement('style');
        st.id = 'rs-sel-css';
        st.textContent = CSS;
        (document.head || document.documentElement).appendChild(st);
    }

    var ultimoPuntero = 'mouse';
    document.addEventListener('pointerdown', function (e) { ultimoPuntero = e.pointerType || 'mouse'; }, true);

    var abierto = null; // { select, caja, filas, activo }

    function aplica(sel) {
        return sel && sel.tagName === 'SELECT' && !sel.multiple && !(sel.size > 1) && !sel.disabled &&
            !sel.hasAttribute('data-nativo') && !sel.closest('[data-nativo]');
    }

    function cerrar(devolverFoco) {
        if (!abierto) return;
        var a = abierto;
        abierto = null;
        a.caja.remove();
        if (a.fondo) a.fondo.remove();
        window.removeEventListener('resize', alMover, true);
        window.removeEventListener('resize', alGirar, true);
        window.removeEventListener('scroll', alDesplazar, true);
        if (devolverFoco) try { a.select.focus({ preventScroll: true }); } catch (e) { /* nada */ }
    }
    function alMover() { cerrar(false); }
    var anchoAntes = window.innerWidth;
    function alGirar() { if (window.innerWidth !== anchoAntes) { anchoAntes = window.innerWidth; cerrar(false); } } // el teclado del celular no la cierra
    function alDesplazar(e) { if (abierto && !abierto.caja.contains(e.target)) cerrar(false); }

    function elegir(sel, idx) {
        var op = sel.options[idx];
        if (!op || op.disabled) return;
        var tactil = abierto && abierto.tactil;
        cerrar(!tactil);
        if (sel.selectedIndex === idx) return;
        sel.selectedIndex = idx;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function pintarLista(texto) {
        var a = abierto, sel = a.select, q = (texto || '').trim().toLowerCase();
        var html = '', grupo = null, n = 0;
        a.filas = [];
        for (var i = 0; i < sel.options.length; i++) {
            var op = sel.options[i];
            if (op.hidden || op.style.display === 'none') continue;
            var txt = op.textContent.trim();
            if (q && txt.toLowerCase().indexOf(q) === -1) continue;
            var g = op.parentElement && op.parentElement.tagName === 'OPTGROUP' ? op.parentElement : null;
            if (g !== grupo) { grupo = g; if (g) html += '<div class="rs-sel-grupo">' + esc(g.label) + '</div>'; }
            var cls = 'rs-sel-op' + (i === sel.selectedIndex ? ' sel' : '') + (op.disabled || (g && g.disabled) ? ' off' : '') + (op.value === '' ? ' vacio' : '');
            // Ícono opcional: <option data-icono="fa-solid fa-bolt" data-icono-color="#f59e0b">
            var ico = op.getAttribute('data-icono'), icoCol = op.getAttribute('data-icono-color');
            var icoHtml = ico ? '<i class="rs-sel-ico ' + esc(ico) + '"' + (icoCol ? ' style="color:' + esc(icoCol) + '"' : '') + '></i>' : '';
            html += '<div class="' + cls + '" data-i="' + i + '" role="option">' + CHECK + icoHtml + '<span>' + esc(txt || ' ') + '</span></div>';
            n++;
        }
        a.lista.innerHTML = n ? html : '<div class="rs-sel-nada">Sin resultados</div>';
        a.filas = Array.prototype.slice.call(a.lista.querySelectorAll('.rs-sel-op:not(.off)'));
        var actual = a.lista.querySelector('.rs-sel-op.sel:not(.off)');
        marcar(q ? 0 : Math.max(0, a.filas.indexOf(actual)), !q);
    }

    function marcar(k, centrar) {
        var a = abierto;
        if (!a || !a.filas.length) { if (a) a.activo = -1; return; }
        k = (k + a.filas.length) % a.filas.length;
        a.filas.forEach(function (f, j) { f.classList.toggle('on', j === k); });
        a.activo = k;
        var f = a.filas[k], l = a.lista;
        if (centrar) l.scrollTop = f.offsetTop - l.clientHeight / 2 + f.offsetHeight / 2;
        else if (f.offsetTop < l.scrollTop) l.scrollTop = f.offsetTop;
        else if (f.offsetTop + f.offsetHeight > l.scrollTop + l.clientHeight) l.scrollTop = f.offsetTop + f.offsetHeight - l.clientHeight;
    }

    // Texto de la etiqueta del campo (para el título de la hoja en el celular)
    function tituloDe(sel) {
        var lbl = (sel.id && document.querySelector('label[for="' + (window.CSS && window.CSS.escape ? window.CSS.escape(sel.id) : sel.id) + '"]')) || sel.closest('label');
        if (!lbl) {
            var p = sel.parentElement;
            for (var k = 0; p && k < 3 && !lbl; k++, p = p.parentElement) lbl = p.querySelector('label');
            if (lbl && lbl.contains(sel)) lbl = null;
        }
        var t = lbl ? lbl.textContent.replace(/\*/g, '').replace(/\s+/g, ' ').trim() : '';
        return t || sel.getAttribute('aria-label') || sel.getAttribute('title') || 'Elige una opción';
    }

    function abrir(sel, tactil) {
        cerrar(false);
        ponerEstilos();
        var conBuscador = sel.options.length > 9;
        var caja = document.createElement('div');
        caja.className = 'rs-sel' + (tactil ? ' hoja' : '');
        caja.setAttribute('role', 'listbox');
        caja.innerHTML = (tactil ? '<div class="rs-sel-asa"></div><div class="rs-sel-titulo">' + esc(tituloDe(sel)) + '</div>' : '') +
            (conBuscador ? '<div class="rs-sel-buscar">' + LUPA + '<input type="text" placeholder="Buscar…" autocomplete="off"></div>' : '') + '<div class="rs-sel-lista"></div>';
        var fondo = null;
        if (tactil) {
            fondo = document.createElement('div');
            fondo.className = 'rs-sel-fondo';
            fondo.addEventListener('click', function () { cerrar(false); });
            document.body.appendChild(fondo);
        }
        document.body.appendChild(caja);
        abierto = { select: sel, caja: caja, fondo: fondo, tactil: !!tactil, lista: caja.querySelector('.rs-sel-lista'), filas: [], activo: -1 };

        if (tactil) {
            var altoHoja = Math.round(window.innerHeight * 0.75);
            caja.style.maxHeight = altoHoja + 'px';
            abierto.lista.style.maxHeight = (altoHoja - 70 - (conBuscador ? 52 : 0)) + 'px';
            pintarLista('');
            var bus = caja.querySelector('input');
            if (bus) bus.addEventListener('input', function () { pintarLista(bus.value); });
            caja.addEventListener('click', function (e) {
                var f = e.target.closest('.rs-sel-op');
                if (f && !f.classList.contains('off')) elegir(sel, Number(f.dataset.i));
            });
            window.addEventListener('resize', alGirar, true);
            return;
        }

        // Posición: debajo del select (o encima si no cabe)
        var r = sel.getBoundingClientRect(), vh = window.innerHeight, vw = window.innerWidth;
        var ancho = Math.min(Math.max(r.width, 200), vw - 16);
        var abajo = vh - r.bottom - 12, arriba = r.top - 12;
        var haciaArriba = abajo < 240 && arriba > abajo;
        var alto = Math.max(140, Math.min(360, haciaArriba ? arriba : abajo));
        caja.style.width = ancho + 'px';
        caja.style.left = Math.max(8, Math.min(r.left, vw - ancho - 8)) + 'px';
        caja.style.maxHeight = alto + 'px';
        if (haciaArriba) { caja.classList.add('arriba'); caja.style.bottom = (vh - r.top + 6) + 'px'; }
        else caja.style.top = (r.bottom + 6) + 'px';
        abierto.lista.style.maxHeight = (alto - 12 - (conBuscador ? 44 : 0)) + 'px';

        pintarLista('');

        caja.addEventListener('mousedown', function (e) { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
        caja.addEventListener('click', function (e) {
            var f = e.target.closest('.rs-sel-op');
            if (f && !f.classList.contains('off')) elegir(sel, Number(f.dataset.i));
        });
        caja.addEventListener('mousemove', function (e) {
            var f = e.target.closest('.rs-sel-op');
            var k = f ? abierto.filas.indexOf(f) : -1;
            if (k > -1 && k !== abierto.activo) marcar(k, false);
        });
        var buscar = caja.querySelector('input');
        if (buscar) {
            buscar.addEventListener('input', function () { pintarLista(buscar.value); });
            buscar.addEventListener('keydown', teclas);
            setTimeout(function () { buscar.focus({ preventScroll: true }); }, 0);
        }
        window.addEventListener('resize', alMover, true);
        window.addEventListener('scroll', alDesplazar, true);
    }

    function teclas(e) {
        var a = abierto;
        if (!a) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); marcar(a.activo + (e.key === 'ArrowDown' ? 1 : -1), false); }
        else if (e.key === 'Enter') { e.preventDefault(); var f = a.filas[a.activo]; if (f) elegir(a.select, Number(f.dataset.i)); }
        else if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') e.preventDefault(); cerrar(e.key === 'Escape'); }
    }

    // Abrir con el mouse (en pantallas táctiles se deja el selector del teléfono)
    document.addEventListener('mousedown', function (e) {
        var sel = e.target && e.target.closest ? e.target.closest('select') : null;
        if (abierto && !abierto.caja.contains(e.target)) {
            var mismo = sel === abierto.select;
            cerrar(false);
            if (mismo) { e.preventDefault(); return; }
        }
        if (ultimoPuntero === 'touch') { if (aplica(sel)) e.preventDefault(); return; }
        if (e.button !== 0 || !aplica(sel)) return;
        e.preventDefault();
        try { sel.focus({ preventScroll: true }); } catch (err) { /* nada */ }
        abrir(sel);
    }, true);

    // Celular: el toque abre la hoja (se cancela el selector del teléfono)
    var toque = null;
    document.addEventListener('touchstart', function (e) {
        var sel = e.target && e.target.closest ? e.target.closest('select') : null;
        toque = aplica(sel) ? { sel: sel, x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    }, { capture: true, passive: true });
    document.addEventListener('touchmove', function (e) {
        if (toque && (Math.abs(e.touches[0].clientX - toque.x) > 8 || Math.abs(e.touches[0].clientY - toque.y) > 8)) toque = null;
    }, { capture: true, passive: true });
    document.addEventListener('touchend', function (e) {
        if (!toque) return;
        var sel = toque.sel;
        toque = null;
        if (!aplica(sel)) return;
        e.preventDefault(); // evita que se abra la lista del teléfono
        if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) document.activeElement.blur();
        abrir(sel, true);
    }, { capture: true, passive: false });

    // Teclado: con el menú abierto se navega en él; Alt+↓, Espacio o F4 lo abren desde el select
    document.addEventListener('keydown', function (e) {
        if (abierto && (e.target === abierto.select || abierto.caja.contains(e.target))) {
            if (e.target.tagName !== 'INPUT') teclas(e);
            return;
        }
        var sel = e.target;
        if (!aplica(sel) || ultimoPuntero === 'touch') return;
        if ((e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) || e.key === ' ' || e.key === 'F4') {
            e.preventDefault();
            abrir(sel);
        }
    }, true);

    document.addEventListener('focusin', function (e) {
        if (abierto && e.target !== abierto.select && !abierto.caja.contains(e.target)) cerrar(false);
    });
    window.addEventListener('blur', function () { cerrar(false); });
})();
