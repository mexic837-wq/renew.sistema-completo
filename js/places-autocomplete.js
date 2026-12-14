/* ============================================================
   RENEW OS – js/places-autocomplete.js
   Autocompletado de direcciones con "Places API (New)".
   Google ya no ofrece la versión clásica en proyectos nuevos, así que este
   archivo reemplaza google.maps.places.Autocomplete por una versión propia
   que se usa igual (new Autocomplete(input, opciones), addListener('place_changed'),
   getPlace()) y devuelve el lugar con el formato clásico:
   { formatted_address, name, geometry: { location }, address_components: [...] }
   Así ningún formulario de la app tiene que cambiar.
   ============================================================ */
(function () {
    const CSS = `
    .rs-pac{position:fixed;z-index:100500;background:var(--surface,#fff);border:1px solid var(--border,#e2e8f0);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.18);overflow:hidden;font-family:inherit;display:none;}
    .rs-pac-item{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;cursor:pointer;font-size:.85rem;line-height:1.3;color:var(--text-primary,#0f172a);border-bottom:1px solid var(--border,#f1f5f9);}
    .rs-pac-item:last-of-type{border-bottom:0;}
    .rs-pac-item.on,.rs-pac-item:hover{background:var(--surface-alt,#f1f5f9);}
    .rs-pac-item svg{flex-shrink:0;margin-top:2px;opacity:.55;}
    .rs-pac-item b{font-weight:700;}
    .rs-pac-item small{display:block;color:var(--text-muted,#64748b);font-size:.75rem;margin-top:1px;}
    .rs-pac-pie{padding:6px 12px;text-align:right;font-size:.65rem;color:var(--text-muted,#94a3b8);background:var(--surface,#fff);}`;
    const PIN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C8 2 5 5 5 9c0 5.3 7 13 7 13s7-7.7 7-13c0-4-3-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>';
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    let lib = null;
    const cargarLib = async () => lib || (lib = await google.maps.importLibrary('places'));

    function ponerEstilos() {
        if (document.getElementById('rs-pac-css')) return;
        const st = document.createElement('style');
        st.id = 'rs-pac-css';
        st.textContent = CSS;
        document.head.appendChild(st);
    }

    class RenewAutocomplete {
        constructor(input, opciones = {}) {
            this.input = input;
            this.opciones = opciones || {};
            this.oyentes = {};
            this.lugar = {};
            this.items = [];
            this.activo = -1;
            this.token = null;
            this.turno = 0;
            ponerEstilos();
            input.setAttribute('autocomplete', 'off');
            this.caja = document.createElement('div');
            this.caja.className = 'rs-pac';
            document.body.appendChild(this.caja);

            let t = null;
            input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => this.buscar(), 220); });
            input.addEventListener('keydown', (e) => this.teclas(e));
            input.addEventListener('blur', () => setTimeout(() => this.ocultar(), 180));
            input.addEventListener('focus', () => { if (this.items.length) this.mostrar(); });
            this.caja.addEventListener('mousedown', (e) => e.preventDefault()); // no perder el foco al hacer clic
            this.caja.addEventListener('click', (e) => {
                const it = e.target.closest('.rs-pac-item');
                if (it) this.elegir(Number(it.dataset.i));
            });
            const reubicar = () => { if (this.caja.style.display === 'block') this.ubicar(); };
            window.addEventListener('resize', reubicar);
            window.addEventListener('scroll', reubicar, true);
        }

        addListener(evento, fn) {
            (this.oyentes[evento] = this.oyentes[evento] || []).push(fn);
            return { remove: () => { this.oyentes[evento] = (this.oyentes[evento] || []).filter(f => f !== fn); } };
        }
        getPlace() { return this.lugar; }
        setFields() { /* compatibilidad */ }
        setComponentRestrictions() { /* compatibilidad */ }
        setTypes() { /* compatibilidad */ }
        setBounds() { /* compatibilidad */ }
        bindTo() { /* compatibilidad */ }

        async buscar() {
            const texto = this.input.value.trim();
            const mio = ++this.turno;
            if (texto.length < 3) { this.items = []; this.ocultar(); return; }
            try {
                const { AutocompleteSuggestion, AutocompleteSessionToken } = await cargarLib();
                if (!this.token) this.token = new AutocompleteSessionToken();
                const pedido = { input: texto, sessionToken: this.token, includedRegionCodes: ['us', 'pr'] };
                const tipos = this.opciones.types || [];
                if (tipos.includes('address')) pedido.includedPrimaryTypes = ['street_address', 'premise', 'subpremise', 'route'];
                const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions(pedido);
                if (mio !== this.turno) return; // llegó una búsqueda más nueva
                this.items = (suggestions || []).map(s => s.placePrediction).filter(Boolean);
                this.pintar();
            } catch (err) {
                console.warn('[Direcciones] No se pudo buscar:', err);
                this.items = []; this.ocultar();
            }
        }

        pintar() {
            this.activo = -1;
            if (!this.items.length) { this.ocultar(); return; }
            this.caja.innerHTML = this.items.map((p, i) => {
                const principal = p.mainText ? p.mainText.toString() : p.text.toString();
                const secundario = p.secondaryText ? p.secondaryText.toString() : '';
                return `<div class="rs-pac-item" data-i="${i}">${PIN}<div><b>${esc(principal)}</b>${secundario ? `<small>${esc(secundario)}</small>` : ''}</div></div>`;
            }).join('') + '<div class="rs-pac-pie">Google</div>';
            this.mostrar();
        }

        ubicar() {
            const r = this.input.getBoundingClientRect();
            this.caja.style.left = r.left + 'px';
            this.caja.style.top = (r.bottom + 4) + 'px';
            this.caja.style.width = Math.max(r.width, 260) + 'px';
        }
        mostrar() { this.ubicar(); this.caja.style.display = 'block'; }
        ocultar() { this.caja.style.display = 'none'; }

        teclas(e) {
            if (this.caja.style.display !== 'block' || !this.items.length) return;
            const filas = this.caja.querySelectorAll('.rs-pac-item');
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                this.activo = (this.activo + (e.key === 'ArrowDown' ? 1 : -1) + filas.length) % filas.length;
                filas.forEach((f, i) => f.classList.toggle('on', i === this.activo));
            } else if (e.key === 'Enter' && this.activo >= 0) {
                e.preventDefault();
                this.elegir(this.activo);
            } else if (e.key === 'Escape') {
                this.ocultar();
            }
        }

        async elegir(i) {
            const pred = this.items[i];
            if (!pred) return;
            this.ocultar();
            this.input.value = pred.text.toString();
            try {
                const lugar = pred.toPlace();
                await lugar.fetchFields({ fields: ['formattedAddress', 'addressComponents', 'location', 'displayName'] });
                this.lugar = {
                    formatted_address: lugar.formattedAddress || pred.text.toString(),
                    name: lugar.displayName || '',
                    geometry: lugar.location ? { location: lugar.location } : undefined,
                    address_components: (lugar.addressComponents || []).map(c => ({ long_name: c.longText, short_name: c.shortText, types: c.types })),
                    place_id: lugar.id,
                };
            } catch (err) {
                console.warn('[Direcciones] No se pudo obtener el detalle:', err);
                this.lugar = { formatted_address: pred.text.toString(), name: pred.text.toString() };
            }
            this.token = null; // la sesión termina al elegir
            this.items = [];
            (this.oyentes.place_changed || []).forEach(fn => { try { fn(); } catch (err) { console.error(err); } });
        }
    }

    function instalar(intentos = 0) {
        if (!(window.google && google.maps && google.maps.importLibrary)) {
            if (intentos < 100) setTimeout(() => instalar(intentos + 1), 200);
            return;
        }
        google.maps.places = google.maps.places || {};
        try { google.maps.places.Autocomplete = RenewAutocomplete; } catch (e) { /* solo lectura */ }
        if (google.maps.places.Autocomplete !== RenewAutocomplete) {
            try { Object.defineProperty(google.maps.places, 'Autocomplete', { value: RenewAutocomplete, configurable: true, writable: true }); } catch (e) { console.warn('[Direcciones] No se pudo instalar el autocompletado nuevo', e); }
        }
        window.RenewAutocomplete = RenewAutocomplete;
    }
    instalar();
})();
