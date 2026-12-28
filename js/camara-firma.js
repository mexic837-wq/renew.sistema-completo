/* Foto de evidencia automática: abre la cámara frontal al firmar y toma la foto durante el trazo.
   Siempre a la vista del cliente: avisa antes, muestra la cámara y enseña la foto tomada.
   camaraFirma({ lienzo, limpiar, manual, alTomar, alBorrar })
     lienzo   canvas donde firma el cliente
     limpiar  botón que borra esa firma (repetir la foto también repite la firma)
     manual   bloque con la foto a mano: solo aparece si la cámara no se puede usar
     alTomar(foto) / alBorrar()  reciben la foto en base64 (JPEG) o avisan que se quitó */
(function () {
  if (window.camaraFirma) return;
  const CSS = `
    .cf-caja { display:flex; align-items:center; gap:12px; width:100%; max-width:420px; box-sizing:border-box; margin:0 auto 10px; padding:10px 12px; border:1px solid rgba(14,165,233,.35); border-radius:14px; background:rgba(14,165,233,.08); text-align:left; font-size:.84rem; line-height:1.4; }
    .cf-caja p { flex:1; margin:0; font-weight:600; }
    .cf-caja.lista { border-color:rgba(34,197,94,.45); background:rgba(34,197,94,.08); }
    .cf-caja.mal { border-color:rgba(245,158,11,.5); background:rgba(245,158,11,.1); }
    .cf-caja video, .cf-caja img { width:92px; height:92px; flex-shrink:0; object-fit:cover; border-radius:12px; background:#0b1120; transform:scaleX(-1); }
    .cf-caja [hidden], .cf-tapa[hidden] { display:none !important; }
    .cf-caja button { border:1px solid currentColor; border-radius:10px; padding:7px 10px; background:transparent; color:inherit; font:inherit; font-size:.78rem; font-weight:700; cursor:pointer; }
    .cf-tapa { position:absolute; inset:0; z-index:5; display:flex; align-items:center; justify-content:center; padding:10px; border:0; border-radius:inherit; background:rgba(255,255,255,.94); cursor:pointer; font:inherit; }
    .cf-tapa span { padding:12px 18px; border-radius:12px; background:#0e7fab; color:#fff; font-size:.92rem; font-weight:800; }
    .cf-tapa:disabled { cursor:progress; }`;
  const ESPERA = 1500, SIN_FIRMAR = 90000, MAX_LADO = 960;
  const activas = new Set();
  const soportada = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  window.camaraFirma = function ({ lienzo, limpiar, manual, alTomar, alBorrar }) {
    if (!lienzo) return null;
    if (!document.getElementById('cf-css')) {
      const s = document.createElement('style');
      s.id = 'cf-css'; s.textContent = CSS; document.head.appendChild(s);
    }
    const marco = lienzo.parentElement;
    if (getComputedStyle(marco).position === 'static') marco.style.position = 'relative';
    const caja = document.createElement('div');
    caja.className = 'cf-caja';
    caja.innerHTML = '<video playsinline muted hidden></video><img alt="Foto tomada al firmar" hidden><p></p><button type="button" hidden>Repetir</button>';
    marco.before(caja);
    const tapa = document.createElement('button');
    tapa.type = 'button'; tapa.className = 'cf-tapa';
    tapa.innerHTML = '<span></span>';
    marco.appendChild(tapa);
    const [video, img, texto, repetir] = caja.children, rotulo = tapa.firstChild;

    let flujo = null, tomas = [], cada = 300, ultima = 0, reloj = null, modo = '', turno = 0;
    const mostrarManual = (si) => { if (manual) manual.style.display = si ? '' : 'none'; };
    const apagar = () => {
      clearTimeout(reloj);
      if (flujo) flujo.getTracks().forEach((t) => t.stop());
      flujo = null; video.srcObject = null; video.hidden = true; tomas = [];
      activas.delete(api);
    };
    const poner = (m, msg) => {
      modo = m;
      caja.className = 'cf-caja' + (m === 'lista' ? ' lista' : m === 'manual' ? ' mal' : '');
      texto.textContent = msg;
      img.hidden = repetir.hidden = m !== 'lista';
      tapa.hidden = m !== 'inicio' && m !== 'abriendo';
      tapa.disabled = m === 'abriendo';
      rotulo.textContent = m === 'abriendo' ? 'Abriendo la cámara…' : 'Activar cámara y firmar';
      mostrarManual(m === 'manual');
    };
    const inicio = () => {
      turno++; apagar(); img.removeAttribute('src');
      if (soportada()) poner('inicio', 'Al firmar se tomará una foto tuya con la cámara frontal, como evidencia de tu firma.');
      else aMano();
    };
    const aMano = () => { turno++; apagar(); poner('manual', 'No se pudo usar la cámara automática. Firma aquí y toma la foto con el botón de abajo.'); };

    async function abrir() {
      const mio = ++turno;
      poner('abriendo', 'Si el teléfono pregunta, permite usar la cámara.');
      let f = null;
      try {
        f = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } } });
        if (mio !== turno || !lienzo.isConnected) { f.getTracks().forEach((t) => t.stop()); return; }
        flujo = f; activas.add(api);
        video.srcObject = f; video.hidden = false;
        await video.play();
        await new Promise((r) => setTimeout(r, 600)); // la primera imagen suele salir oscura
        if (mio !== turno) return;
        if (!video.videoWidth) throw new Error('sin imagen');
        poner('firmando', 'Mira la cámara un momento y firma: que se vea tu cara. La foto se toma sola.');
        reloj = setTimeout(inicio, SIN_FIRMAR);
      } catch (e) {
        if (f) f.getTracks().forEach((t) => t.stop());
        if (mio === turno) aMano();
      }
    }
    const capturar = () => {
      const k = Math.min(1, MAX_LADO / Math.max(video.videoWidth, video.videoHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k);
      c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
      tomas.push(c);
      if (tomas.length > 8) { tomas = tomas.filter((_, i) => i % 2 === 0); cada *= 2; }
    };
    const terminar = () => {
      if (modo !== 'firmando' || !tomas.length) return;
      const foto = tomas[Math.floor(tomas.length / 2)].toDataURL('image/jpeg', 0.8);
      turno++; apagar();
      img.src = foto;
      poner('lista', 'Foto tomada mientras firmabas.');
      alTomar(foto);
    };
    let trazando = false;
    lienzo.addEventListener('pointerdown', () => { if (modo === 'firmando') { trazando = true; clearTimeout(reloj); if (!tomas.length) { cada = 300; ultima = 0; } } });
    lienzo.addEventListener('pointermove', () => {
      if (!trazando || modo !== 'firmando' || Date.now() - ultima < cada) return;
      ultima = Date.now(); capturar();
    });
    ['pointerup', 'pointercancel'].forEach((ev) => window.addEventListener(ev, () => {
      if (!trazando) return;
      trazando = false; clearTimeout(reloj);
      if (modo === 'firmando') reloj = setTimeout(tomas.length ? terminar : inicio, tomas.length ? ESPERA : SIN_FIRMAR);
    }));
    // Al borrar la firma se borra su foto; la tomada a mano se conserva
    const reiniciar = () => { if (modo === 'manual' && soportada()) return; const habia = modo === 'lista'; inicio(); if (habia) alBorrar(); };
    tapa.addEventListener('click', abrir);
    repetir.addEventListener('click', () => limpiar.click());
    limpiar.addEventListener('click', reiniciar);

    const api = {
      terminar, manual: aMano, reiniciar: inicio,
      ocultar() { if (modo === 'firmando' || modo === 'abriendo') { limpiar.click(); inicio(); } },
    };
    inicio();
    return api;
  };
  // Si envían antes de que pase la espera, la foto se cierra en ese momento
  window.camaraFirma.terminarTodas = () => [...activas].forEach((a) => a.terminar());
  const soltar = () => [...activas].forEach((a) => a.ocultar());
  document.addEventListener('visibilitychange', () => { if (document.hidden) soltar(); });
  window.addEventListener('pagehide', soltar);
  window.addEventListener('hashchange', soltar);
})();
