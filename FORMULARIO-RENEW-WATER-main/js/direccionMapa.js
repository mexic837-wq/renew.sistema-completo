/* ============================================================
   Direcciones con Google Maps en los formularios de Renew Water.
   - Autocompletado de Google en los campos de dirección.
   - En la dirección del aplicante sale un mapa con un pin que se puede
     mover para dejar la ubicación exacta.
   - Las coordenadas se guardan en el servidor (/api/geo-clientes) para que
     el Mapa de Clientes ponga al cliente justo ahí y no en otra ubicación.
   ============================================================ */
(function () {
    var CAMPOS = ['ca_address', 'cb_address', 'ca_work_address', 'cb_work_address', 'wo_address'];
    var CON_MAPA = { ca_address: true };

    function guardarUbicacion(direccion, lat, lng) {
        direccion = String(direccion || '').trim();
        if (!direccion || typeof lat !== 'number' || typeof lng !== 'number') return;
        fetch('/api/geo-clientes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: [{ address: direccion, lat: lat, lng: lng, exacta: true }] })
        }).catch(function () { /* sin red: el servidor la ubicará por texto */ });
    }

    function crearMapa(input) {
        var caja = document.createElement('div');
        caja.style.cssText = 'display:none;margin-top:10px;';
        caja.innerHTML =
            '<div class="rw-mapa" style="height:220px;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;"></div>' +
            '<p style="margin:6px 2px 0;font-size:12px;color:#64748b;">📍 Si el pin no está justo en la casa, arrástralo al lugar exacto.</p>';
        input.parentNode.appendChild(caja);
        var mapa = null, pin = null;
        return function mostrar(pos) {
            caja.style.display = 'block';
            if (!mapa) {
                mapa = new google.maps.Map(caja.querySelector('.rw-mapa'), {
                    center: pos, zoom: 19, mapTypeId: 'hybrid', tilt: 0,
                    streetViewControl: false, fullscreenControl: false, mapTypeControl: false
                });
                pin = new google.maps.Marker({ position: pos, map: mapa, draggable: true });
                pin.addListener('dragend', function () {
                    var p = pin.getPosition();
                    guardarUbicacion(input.value, p.lat(), p.lng());
                });
            } else {
                mapa.setCenter(pos); mapa.setZoom(19); pin.setPosition(pos);
            }
        };
    }

    function preparar(id) {
        var input = document.getElementById(id);
        if (!input || input._rwDir) return;
        input._rwDir = true;
        var ayuda = document.createElement('small');
        ayuda.style.cssText = 'display:block;margin-top:5px;font-size:12px;color:#64748b;';
        ayuda.textContent = 'Escribe y elige la dirección de la lista de Google para que quede exacta.';
        input.parentNode.appendChild(ayuda);
        var mostrarMapa = CON_MAPA[id] ? crearMapa(input) : null;

        var ac = new google.maps.places.Autocomplete(input, { types: ['address'], componentRestrictions: { country: 'us' } });
        ac.addListener('place_changed', function () {
            var lugar = ac.getPlace() || {};
            if (lugar.formatted_address) input.value = lugar.formatted_address;
            input.dispatchEvent(new Event('change', { bubbles: true }));
            var loc = lugar.geometry && lugar.geometry.location;
            if (!loc) return;
            var lat = typeof loc.lat === 'function' ? loc.lat() : loc.lat;
            var lng = typeof loc.lng === 'function' ? loc.lng() : loc.lng;
            ayuda.textContent = '✅ Dirección verificada en Google Maps.';
            ayuda.style.color = '#059669';
            if (mostrarMapa) mostrarMapa({ lat: lat, lng: lng });
            guardarUbicacion(input.value, lat, lng);
        });
        // Si se vuelve a escribir a mano, deja de estar verificada
        input.addEventListener('input', function () {
            ayuda.textContent = 'Escribe y elige la dirección de la lista de Google para que quede exacta.';
            ayuda.style.color = '#64748b';
        });
    }

    function iniciar(intentos) {
        var listo = window.google && google.maps && google.maps.places && google.maps.places.Autocomplete === window.RenewAutocomplete && google.maps.Map;
        if (!listo) {
            if ((intentos || 0) < 150) setTimeout(function () { iniciar((intentos || 0) + 1); }, 200);
            return;
        }
        CAMPOS.forEach(preparar);
    }
    iniciar(0);
})();
