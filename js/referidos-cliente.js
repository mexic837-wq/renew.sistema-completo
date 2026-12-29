/* Renew Referidos: página pública y dashboard de quien refiere (referidos.html).
   Usa su propio pase (rs_referidos), separado del pase del personal. */
(() => {
  const TX = {
    es: {
      salir: 'Salir', gana: 'Recomienda la mejor agua y gana', ganaSub: 'Comparte tu enlace. Cuando alguien instala su sistema Renew Water, tú recibes un premio.',
      invita: (n) => `${n} te invita a ganar con Renew`, telefono: 'Tu teléfono', enviar: 'Enviarme el código', entrarT: 'Entra con tu teléfono', entrarS: 'Te mandamos un código por WhatsApp. No necesitas contraseña ni ser cliente.',
      codigoT: 'Escribe tu código', codigoS: (t) => `Lo enviamos por WhatsApp al ${t}.`, codigo: 'Código de 6 números', entrar: 'Entrar', otro: 'Usar otro teléfono',
      perfilT: 'Ya casi está', perfilS: 'Solo faltan tus datos para crear tu enlace.', nombre: 'Nombre completo', direccion: 'Dirección completa', dirEj: 'Calle, ciudad y código postal', crear: 'Crear mi enlace',
      recomienda: (n) => `${n} te recomienda Renew Water`, recomiendaS: 'Agua más limpia para tu casa. Deja tus datos y el equipo Renew te llama en menos de 24 horas.', formT: 'Pide que te contacten', correo: 'Correo (opcional)',
      acepto: 'Acepto que Renew me contacte por llamada, mensaje de texto o WhatsApp a este número. Aceptar no me obliga a comprar.', pedir: 'Quiero que me contacten',
      listoT: 'Recibimos tus datos', listoS: 'El equipo Renew te va a contactar pronto. Mientras tanto, tú también puedes recomendar y ganar.', tambien: 'Quiero mi propio enlace',
      cadaUno: 'por cada referido que instala, según cuántos lleves', hola: (n) => `Hola, ${n}`, vale: 'Tu próximo referido vale', falta: (n, m) => `Te ${n === 1 ? 'falta 1 instalación' : `faltan ${n} instalaciones`} para que cada referido valga ${m}.`, tope: 'Llegaste al nivel más alto. Todos tus próximos referidos valen lo mismo.',
      hechas: (n) => `${n} ${n === 1 ? 'instalación' : 'instalaciones'}`,
      compT: 'Comparte tu enlace', compS: 'Tu amigo deja sus propios datos y queda registrado a tu nombre.', copiar: 'Copiar', copiado: 'Enlace copiado', wa: 'Compartir por WhatsApp', tuEnlace: 'O copia tu enlace',
      waTxt: (l) => `Hola, te recomiendo Renew Water para mejorar el agua de tu casa. Deja tus datos aquí y te contactan: ${l}`,
      mesT: 'Premio de este mes', mesS: (m) => `Si la instalación de tu referido termina en ${m}, puedes escogerlo en lugar del dinero.`,
      ganT: 'Tus premios', recibido: 'Recibido', pendiente: 'Por recibir', escoge: (n) => `¿Cómo quieres tu premio por ${n}?`, dinero: 'Dinero', guardar: 'Guardar mi elección', cambiar: 'Cambiar', todos: (n) => `Ver los ${n}`, guardado: 'Listo, guardamos tu elección',
      est: { 'Por aprobar': 'En revisión', 'Aprobado': 'Aprobado, en camino', 'Pagado': 'Entregado' }, osm: 'Ósmosis inversa', sinPremios: 'Tu primer premio aparece aquí cuando termine la instalación de un referido.',
      refT: 'Tus referidos', sinRef: 'Aún no tienes referidos. Comparte tu enlace con alguien que quiera mejorar su agua.', eta: { 'Registrado': 'Registrado', 'En proceso': 'En proceso', 'Instalado': 'Instalado', 'Premio ganado': 'Premio ganado', 'Cerrado': 'No continúa' },
      nivT: 'Cuánto ganas', rango: (a, b) => (b ? `Referidos ${a} a ${b}` : `Del ${a} en adelante`), osmFila: 'Solo ósmosis inversa',
      regT: 'Cómo funciona', reglas: ['El premio se gana cuando la instalación de tu referido queda terminada.', 'Tu referido debe ser nuevo para Renew y no vivir en tu misma casa.', 'Si dos personas refieren a alguien, cuenta quien lo refirió primero.', 'Cada referido es válido por 12 meses.', 'Subir de nivel no cambia los premios que ya ganaste.'],
      fiestaT: (n) => `¡Nivel ${n}!`, fiestaS: (m) => `Desde ahora, cada referido vale ${m}.`, fiestaB: 'Seguir compartiendo',
      malAcceso: 'Este acceso ya se usó o venció. Entra con tu teléfono.', malEnlace: 'Este enlace no es válido. Pide a quien te lo mandó que lo comparta de nuevo.', red: 'No hay conexión. Revisa tu internet e intenta de nuevo.', reintentar: 'Intentar de nuevo',
      err: {},
    },
    en: {
      salir: 'Sign out', gana: 'Recommend the best water and earn', ganaSub: 'Share your link. When someone installs their Renew Water system, you get a reward.',
      invita: (n) => `${n} invites you to earn with Renew`, telefono: 'Your phone number', enviar: 'Send me the code', entrarT: 'Sign in with your phone', entrarS: 'We send you a code on WhatsApp. No password needed, and you do not have to be a customer.',
      codigoT: 'Enter your code', codigoS: (t) => `We sent it on WhatsApp to ${t}.`, codigo: '6-digit code', entrar: 'Sign in', otro: 'Use another number',
      perfilT: 'Almost there', perfilS: 'We just need your details to create your link.', nombre: 'Full name', direccion: 'Full address', dirEj: 'Street, city and ZIP code', crear: 'Create my link',
      recomienda: (n) => `${n} recommends Renew Water`, recomiendaS: 'Cleaner water for your home. Leave your details and the Renew team will call you within 24 hours.', formT: 'Ask us to contact you', correo: 'Email (optional)',
      acepto: 'I agree that Renew may contact me by call, text message or WhatsApp at this number. Agreeing does not require me to buy anything.', pedir: 'Please contact me',
      listoT: 'We got your details', listoS: 'The Renew team will contact you soon. In the meantime, you can recommend Renew and earn too.', tambien: 'Get my own link',
      cadaUno: 'for each referral who installs, based on how many you have', hola: (n) => `Hi, ${n}`, vale: 'Your next referral is worth', falta: (n, m) => `${n} more ${n === 1 ? 'installation' : 'installations'} until each referral is worth ${m}.`, tope: 'You reached the top level. All your next referrals are worth the same.',
      hechas: (n) => `${n} ${n === 1 ? 'installation' : 'installations'}`,
      compT: 'Share your link', compS: 'Your friend enters their own details and is registered under your name.', copiar: 'Copy', copiado: 'Link copied', wa: 'Share on WhatsApp', tuEnlace: 'Or copy your link',
      waTxt: (l) => `Hi, I recommend Renew Water to improve the water in your home. Leave your details here and they will contact you: ${l}`,
      mesT: 'This month\'s reward', mesS: (m) => `If your referral\'s installation is finished in ${m}, you can choose it instead of cash.`,
      ganT: 'Your rewards', recibido: 'Received', pendiente: 'On the way', escoge: (n) => `How would you like your reward for ${n}?`, dinero: 'Cash', guardar: 'Save my choice', cambiar: 'Change', todos: (n) => `See all ${n}`, guardado: 'Done, your choice is saved',
      est: { 'Por aprobar': 'Under review', 'Aprobado': 'Approved, on the way', 'Pagado': 'Delivered' }, osm: 'Reverse osmosis', sinPremios: 'Your first reward shows up here once a referral has their system installed.',
      refT: 'Your referrals', sinRef: 'You have no referrals yet. Share your link with someone who wants better water.', eta: { 'Registrado': 'Registered', 'En proceso': 'In progress', 'Instalado': 'Installed', 'Premio ganado': 'Reward earned', 'Cerrado': 'Not continuing' },
      nivT: 'How much you earn', rango: (a, b) => (b ? `Referrals ${a} to ${b}` : `From ${a} on`), osmFila: 'Reverse osmosis only',
      regT: 'How it works', reglas: ['You earn the reward when your referral\'s installation is complete.', 'Your referral must be new to Renew and not live in your home.', 'If two people refer the same person, the first one counts.', 'Each referral is valid for 12 months.', 'Moving up a level does not change rewards you already earned.'],
      fiestaT: (n) => `Level ${n}!`, fiestaS: (m) => `From now on, each referral is worth ${m}.`, fiestaB: 'Keep sharing',
      malAcceso: 'This access was already used or has expired. Sign in with your phone.', malEnlace: 'This link is not valid. Ask the person who sent it to share it again.', red: 'You are offline. Check your connection and try again.', reintentar: 'Try again',
      err: {
        telefono: 'Enter a valid 10-digit phone number.', espera: 'Wait one minute before asking for another code.', limite: 'Too many attempts. Wait a while and try again.', whatsapp: 'We could not send the code on WhatsApp. Try again in a moment.',
        codigo: 'The code is wrong or has expired.', nombre: 'Enter the full name.', direccion: 'Enter the full address.', email: 'The email is not valid.', acepta: 'Please check the box so we can contact you.', enlace: 'This link is not valid.',
        sesion: 'Your session expired. Sign in again with your phone.', cerrado: 'This reward is already being delivered and cannot be changed.', servidor: 'Something went wrong. Please try again.',
      },
    },
  };
  const $ = (s) => document.querySelector(s), vista = $('#vista');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = (n) => '$' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const guardado = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } } };
  const LLAVE = 'rs_referidos';
  let pase = guardado.get(LLAVE), lang = guardado.get('rs_ref_lang') || (/^en/i.test(navigator.language || '') ? 'en' : 'es');
  let enlace = (new URLSearchParams(location.search).get('r') || '').slice(0, 20), pintar = () => {};
  const acceso1 = (new URLSearchParams(location.search).get('acceso') || '').slice(0, 64); // acceso personal que envía Renew a un cliente
  const t = () => TX[lang];

  const GOTA = 'M0 6 C 25 0 25 0 50 6 S 75 12 100 6 S 125 0 150 6 S 175 12 200 6 V 12 H 0 Z';
  const ola = (clase) => `<svg class="${clase}" viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden="true"><path d="${GOTA}"/></svg>`;
  const WA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-3-.2-.3A8.2 8.2 0 1 1 12 20.200Zm4.500-6.100c-.2-.1-1.500-.7-1.700-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.700 6.700 0 0 1-3.400-2.900c-.2-.4.2-.4.7-1.300a.4.4 0 0 0 0-.4L9.400 8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.200 5.200 5.200 0 0 0 1.100 2.700 11.900 11.900 0 0 0 4.500 4c1.700.7 2.300.8 3.200.6a2.700 2.700 0 0 0 1.800-1.200 2.200 2.200 0 0 0 .1-1.300c0-.1-.2-.2-.4-.3Z"/></svg>';

  async function api(ruta, body, token = pase, metodo = body ? 'POST' : 'GET') {
    let r;
    try {
      r = await fetch('/api/referidos' + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    } catch (e) { throw new Error(t().red); }
    const j = await r.json().catch(() => ({ codigo: 'servidor' }));
    if (!r.ok) throw Object.assign(new Error((lang === 'en' && (t().err[j.codigo] || t().err.servidor)) || j.error || TX.es.red), { codigo: j.codigo });
    return j;
  }
  let reloj;
  function aviso(m) { const a = $('#aviso'); a.textContent = m; a.classList.add('on'); clearTimeout(reloj); reloj = setTimeout(() => a.classList.remove('on'), 2600); }
  function entrarCon(token) { pase = token; guardado.set(LLAVE, token); enlace = ''; history.replaceState(null, '', location.pathname); tablero(); }
  async function salir() { pase = null; guardado.set(LLAVE, null); if (!montos.length) await cargarNiveles(); acceso(); }

  // Pinta una vista y la recuerda para repintarla al cambiar de idioma (sin perder lo escrito)
  function mostrar(fn) {
    pintar = () => {
      const previo = {}; vista.querySelectorAll('input[name]').forEach(i => { previo[i.name] = i.type === 'checkbox' ? i.checked : i.value; });
      fn();
      vista.querySelectorAll('form input[name]').forEach(i => { if (i.type === 'radio' || !(i.name in previo)) return; if (i.type === 'checkbox') i.checked = previo[i.name]; else if (previo[i.name]) i.value = previo[i.name]; });
    };
    vista.innerHTML = ''; pintar(); scrollTo(0, 0); marco();
  }
  function marco() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
    $('.marca em').textContent = lang === 'en' ? 'Referrals' : 'Referidos';
    $('#salir').textContent = t().salir; $('#salir').hidden = !pase;
  }
  function enviarForm(fn) {
    const f = vista.querySelector('form');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = f.querySelector('.boton'), er = f.querySelector('.error');
      b.disabled = true; er.textContent = '';
      try { await fn(Object.fromEntries([...f.elements].filter(i => i.name).map(i => [i.name, i.type === 'checkbox' ? i.checked : i.value.trim()]))); } catch (x) { er.textContent = x.message; }
      b.disabled = false;
    });
  }
  const campo = (nombre, etiqueta, attrs = '', clase = '') => `<label class="campo ${clase}"><span>${etiqueta}</span><input name="${nombre}" ${attrs}></label>`;
  const puerta = (titulo, sub, extra, hoja, tipo = 'entrada', paso = '') => {
    document.body.dataset.paso = paso; // código y perfil van compactos: caben sin bajar
    escena(tipo);
    return `<div class="puerta"><div class="puerta-in"><div><h1>${titulo}</h1><p class="entrada">${sub}</p>${extra}</div><div class="hoja">${hoja}</div></div></div>`;
  };
  // Fondo de partículas: logo grande en la entrada, solo puntitos de luz en el tablero
  let motor = null, puesta = '';
  async function escena(tipo) {
    document.body.dataset.vista = tipo;
    const lienzo = $('#logo'), conLogo = tipo !== 'tablero', clave = conLogo ? `${lienzo.clientWidth}x${lienzo.clientHeight}` : tipo;
    if (clave === puesta) return;
    puesta = clave; motor?.destruir(); motor = null;
    const m = await import('./components/logo-particulas.js?v=3').catch(() => null);
    if (clave !== puesta) return;
    const chico = innerWidth < 860;
    motor = m && m.montarLogoParticulas({ tarjeta: $('#fondo'), lienzoFondo: $('#luces'), lienzoLogo: lienzo, zona: document.documentElement, logo: conLogo, cantidad: chico ? 1100 : 4200, brillo: !chico, tamano: chico ? 1 : 1.25 });
    document.body.classList.toggle('quieto', !motor); // sin animación: el logo fijo
  }
  let giro;
  addEventListener('resize', () => { clearTimeout(giro); giro = setTimeout(() => document.body.dataset.vista && escena(document.body.dataset.vista), 250); });
  let montos = [], venezuela = false, pais = guardado.get('rs_ref_pais') === '58' ? '58' : '1';
  const cargarNiveles = () => api('/niveles', null, null).then(r => { montos = r.niveles; venezuela = !!r.venezuela; }, () => { montos = []; });
  // Teléfono con país: el +58 solo aparece mientras el servidor lo permite (pruebas)
  const campoTel = (attrs) => (venezuela ? `<div class="campo"><span id="et-tel">${t().telefono}</span><div class="con-pais"><select id="pais" aria-label="${lang === 'en' ? 'Country' : 'País'}"><option value="1" ${pais === '1' ? 'selected' : ''}>US +1</option><option value="58" ${pais === '58' ? 'selected' : ''}>VE +58</option></select><input name="telefono" aria-labelledby="et-tel" ${attrs}></div></div>` : campo('telefono', t().telefono, attrs));
  function oirPais() {
    const s = $('#pais'); if (!s) return;
    const i = vista.querySelector('[name=telefono]'), ej = () => { i.placeholder = pais === '58' ? '0414 123 4567' : '(813) 555-0123'; };
    s.onchange = () => { pais = s.value; guardado.set('rs_ref_pais', pais); ej(); }; ej();
  }
  const escala = () => `<ul class="escala">${montos.slice(0, 4).map((n, i) => `<li class="n${Math.min(3, i + 1)}"><b>${usd(n.monto)}</b>${montos[i + 1] ? `${n.desde} – ${montos[i + 1].desde - 1}` : `${n.desde}+`}</li>`).join('')}</ul><p class="escala-pie">${montos.length ? t().cadaUno : ''}</p>`;
  const legible = (d) => (d.length === 12 ? d.replace(/^58(\d{3})(\d{3})(\d{4})$/, '+58 $1 $2 $3') : d).replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
  const diez = (v) => { const d = v.replace(/\D/g, ''); if (venezuela && pais === '58') return '58' + d.replace(/^(58)?0?/, ''); return d.length === 11 && d[0] === '1' ? d.slice(1) : d; };

  /* ---------- Entrar ---------- */
  function acceso(invita = '') {
    let tel = '';
    const titulo = () => (invita ? t().invita(esc(invita)) : t().gana);
    const pedirCodigo = () => mostrar(() => {
      vista.innerHTML = puerta(titulo(), t().ganaSub, escala(), `<h2>${t().entrarT}</h2><p class="nota">${t().entrarS}</p>
        <form class="linea" novalidate>${campoTel('type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(813) 555-0123" required')}<p class="error" role="alert"></p><button class="boton">${t().enviar}</button></form>`);
      oirPais();
      enviarForm(async (d) => { tel = diez(d.telefono); await api('/codigo', { telefono: tel, idioma: lang }, null); escribirCodigo(); });
    });
    const escribirCodigo = () => {
      mostrar(() => {
        vista.innerHTML = puerta(titulo(), t().ganaSub, escala(), `<h2>${t().codigoT}</h2><p class="nota">${t().codigoS(legible(tel))}</p>
          <form class="linea" novalidate>${campo('codigo', t().codigo, 'inputmode="numeric" autocomplete="one-time-code" maxlength="6" required', 'codigo')}<p class="error" role="alert"></p><button class="boton">${t().entrar}</button></form><button type="button" class="sutil" id="otro">${t().otro}</button>`, 'entrada', 'codigo');
        $('#otro').onclick = pedirCodigo;
        enviarForm(async (d) => {
          const r = await api('/entrar', { telefono: tel, codigo: d.codigo }, null);
          if (r.token) entrarCon(r.token); else perfil(r.registro, r.nombre);
        });
      });
      vista.querySelector('input').focus({ preventScroll: true });
    };
    const perfil = (registro, nombre) => { mostrar(() => {
      vista.innerHTML = puerta(titulo(), t().ganaSub, escala(), `<h2>${t().perfilT}</h2><p class="nota">${t().perfilS}</p>
        <form novalidate>${campo('nombre', t().nombre, `autocomplete="name" value="${esc(nombre)}" required`)}${campo('direccion', t().direccion, `autocomplete="street-address" placeholder="${t().dirEj}" required`)}<p class="error" role="alert"></p><button class="boton">${t().crear}</button></form>`, 'entrada', 'perfil');
      enviarForm(async (d) => entrarCon((await api('/perfil', { ...d, enlace, idioma: lang }, registro)).token));
    }); vista.querySelector('input').focus({ preventScroll: true }); };
    pedirCodigo();
  }

  /* ---------- Quien llega recomendado ---------- */
  function formulario(quien) {
    mostrar(() => {
      vista.innerHTML = puerta(t().recomienda(esc(quien)), t().recomiendaS, '', `<h2>${t().formT}</h2>
        <form class="pares" novalidate>${campo('nombre', t().nombre, 'autocomplete="name" required')}${campoTel('type="tel" inputmode="tel" autocomplete="tel-national" required')}
        ${campo('direccion', t().direccion, `autocomplete="street-address" placeholder="${t().dirEj}" required`)}${campo('email', t().correo, 'type="email" autocomplete="email"')}
        <label class="trampa" aria-hidden="true">Web<input name="sitio" tabindex="-1" autocomplete="off"></label>
        <label class="casilla"><input type="checkbox" name="acepta"><span>${t().acepto}</span></label><p class="error" role="alert"></p><button class="boton">${t().pedir}</button></form>`, 'amigo');
      oirPais();
      enviarForm(async (d) => {
        await api('/registrar', { ...d, telefono: diez(d.telefono), enlace }, null);
        mostrar(() => {
          vista.innerHTML = puerta(t().listoT, t().listoS, '', `<h2>${t().gana}</h2><p class="nota">${t().ganaSub}</p><form><button class="boton" type="button" id="tambien">${t().tambien}</button></form>`, 'amigo');
          $('#tambien').onclick = () => (pase ? entrarCon(pase) : acceso());
        });
      });
    });
  }

  /* ---------- Tablero ---------- */
  function qr(texto) { const q = qrcode(0, 'M'); q.addData(texto); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).replace(/fill="black"/g, 'fill="#04283a"'); }
  const enIdioma = (o, k) => (lang === 'en' && o[k + '_en']) || o[k] || '';
  const mesHtml = (m) => {
    if (!m) return '';
    const mes = new Date(m.mes + '-15T12:00:00Z').toLocaleDateString(lang === 'en' ? 'en-US' : 'es-ES', { month: 'long', timeZone: 'UTC' });
    return `<section class="hoja mes o1"><img src="${esc(m.foto)}" alt=""><div><h2>${t().mesT}</h2><p class="mes-n">${esc(enIdioma(m, 'nombre'))}</p>${enIdioma(m, 'descripcion') ? `<p>${esc(enIdioma(m, 'descripcion'))}</p>` : ''}<p class="nota">${t().mesS(mes)}</p></div></section>`;
  };
  function premioHtml(p) {
    const escogido = p.puede.find(o => o.nombre === p.opcion_nombre) || { nombre: p.opcion_nombre }; // lo que escogió, aunque Renew haya cambiado el premio
    const quien = `${esc(p.nombre)}${p.equipo === 'osmosis' ? ` · ${t().osm}` : ''}`;
    if (p.estado !== 'Por aprobar' || (p.opcion && editando !== p.id)) {
      return `<li><div class="fila"><strong>${p.opcion && p.opcion !== 'dinero' ? esc(enIdioma(escogido, 'nombre')) : usd(p.monto)}</strong><span class="der">${t().est[p.estado]}</span></div><div class="fila"><span class="nota">${quien}</span>${p.estado === 'Por aprobar' && p.puede.length > 1 ? `<button type="button" class="sutil" data-editar="${esc(p.id)}">${t().cambiar}</button>` : ''}</div></li>`;
    }
    return `<li class="premio-abierto"><h3>${t().escoge(esc(p.nombre))}</h3><fieldset class="opciones" data-premio="${esc(p.id)}">${p.puede.map((o, i) => {
      const k = o.clave, desc = enIdioma(o, 'descripcion');
      return `<label class="opcion"><input type="radio" name="op-${esc(p.id)}" value="${k}" ${(p.opcion ? p.opcion === k : !i) ? 'checked' : ''}><span>${k === 'dinero' ? `${t().dinero}: <strong>${usd(p.monto)}</strong>` : `<strong>${esc(enIdioma(o, 'nombre'))}</strong>`}${desc ? `<small>${esc(desc)}</small>` : ''}</span>${o.foto ? `<img src="${esc(o.foto)}" alt="">` : ''}</label>`;
    }).join('')}</fieldset><button type="button" class="boton" data-guardar="${esc(p.id)}">${t().guardar}</button></li>`;
  }
  let editando = null;
  const abiertas = new Set(); // listas largas que la persona desplegó
  const recorte = (clave, items, max) => (items.length > max + 1 && !abiertas.has(clave) ? items.slice(0, max).join('') + `<li><button type="button" class="sutil" data-todos="${clave}">${t().todos(items.length)}</button></li>` : items.join(''));
  let vigia = null;
  async function tablero(callado = false) {
    if (!callado) vista.innerHTML = '<div class="carga">…</div>';
    marco();
    let d;
    try { d = await api('/mi'); } catch (e) {
      if (e.codigo === 'sesion') { salir(); aviso(e.message); return; }
      vista.innerHTML = `<div class="carga"><div><p>${esc(e.message)}</p><button class="sutil" id="re">${t().reintentar}</button></div></div>`; $('#re').onclick = () => tablero(); return;
    }
    escena('tablero');
    const tope = d.niveles.at(-1).desde, clase = (i) => 'n' + Math.min(3, i), color = (i) => ['--turquesa', '--verde', '--dorado'][Math.min(2, i)];
    const alto = Math.max(4, Math.min(1, d.ganados / tope) * 88);
    // Primero lo que espera una decisión de la persona
    const ordenados = [...d.premios].sort((a, b) => (b.estado === 'Por aprobar' && !b.opcion) - (a.estado === 'Por aprobar' && !a.opcion));
    const pasos = ['Registrado', 'En proceso', 'Instalado', 'Premio ganado'];
    mostrar(() => {
      const boton = `<a class="boton" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(t().waTxt(d.enlace))}">${WA}${t().wa}</a>`;
      vista.innerHTML = `<section class="hero ${clase(d.nivel)}"><div class="hero-in">
          <div><h1 class="hola">${t().hola(esc(d.nombre.split(' ')[0]))}</h1><p class="vale">${t().vale}</p><p class="cifra">${usd(d.proximoMonto)}</p>
            <p class="falta">${d.siguienteNivel ? t().falta(d.siguienteNivel.faltan, usd(d.siguienteNivel.monto)) : t().tope}</p></div>
          <div><div class="tanque" role="img" aria-label="${t().hechas(d.ganados)}"><div class="vaso"><div class="agua" style="--alto:4%">${ola('ola')}</div></div>
            <div class="marcas">${d.niveles.slice(1).map((n, i) => `<div class="marca-n ${d.ganados + 1 >= n.desde ? 'ya' : ''}" style="bottom:${(n.desde - 1) / tope * 88}%;--c:var(${color(i + 1)})"><b>${usd(n.monto)}</b></div>`).join('')}</div></div>
            <p class="tanque-pie">${t().hechas(d.ganados)}</p></div></div></section>
        <div class="cuerpo"><div class="col">
          <section class="hoja compartir o1"><div><h2>${t().compT}</h2><p class="nota">${t().compS}</p>${boton}<p class="nota sep">${t().tuEnlace}</p><div class="enlace"><input readonly value="${esc(d.enlace.replace(/^https?:\/\//, ''))}" aria-label="${t().compT}"><button type="button" id="copiar">${t().copiar}</button></div></div><div class="qr">${qr(d.enlace)}</div></section>
          ${mesHtml(d.premioMes)}
          <section class="hoja o3"><h2>${t().refT}</h2>${d.referidos.length ? `<ul class="lista">${recorte('ref', d.referidos.map(r => {
            const n = pasos.indexOf(r.etapa) + 1;
            return `<li><div class="fila"><strong>${esc(r.nombre)}</strong><span class="der">${t().eta[r.etapa]}</span></div>${n ? `<div class="pasos" data-n="${n}" aria-hidden="true">${pasos.map((_, i) => `<i class="${i < n ? 'si' : ''}"></i>`).join('')}</div>` : ''}</li>`;
          }), 6)}</ul>` : `<p class="vacio">${t().sinRef}</p>`}</section>
          <section class="hoja o5"><h2>${t().regT}</h2><ul class="reglas">${t().reglas.map(r => `<li>${r}</li>`).join('')}</ul></section>
        </div><div class="col">
          <section class="hoja o2"><h2>${t().ganT}</h2><dl class="saldos"><div><dt>${t().pendiente}</dt><dd>${usd(d.pendiente)}</dd></div><div><dt>${t().recibido}</dt><dd>${usd(d.pagado)}</dd></div></dl>
            ${d.premios.length ? `<ul class="lista">${recorte('pre', ordenados.map(p => premioHtml(p)), 4)}</ul>` : `<p class="vacio">${t().sinPremios}</p>`}</section>
          <section class="hoja o4"><h2>${t().nivT}</h2><table class="niveles">${d.niveles.map((n, i) => `<tr class="${clase(i + 1)} ${d.nivel === i + 1 ? 'actual' : ''}"><th scope="row"><span></span>${t().rango(n.desde, d.niveles[i + 1] && d.niveles[i + 1].desde - 1)}</th><td>${usd(n.monto)}</td></tr>`).join('')}<tr><th scope="row">${t().osmFila}</th><td>${usd(d.osmosis)}</td></tr></table></section>
        </div></div><div class="fijo">${boton}</div>`;
      // En celular, al pasar la tarjeta de compartir, su botón queda fijo abajo
      vigia?.disconnect();
      vigia = new IntersectionObserver(([x]) => vista.querySelector('.fijo')?.classList.toggle('on', !x.isIntersecting && x.boundingClientRect.top < 0));
      vigia.observe(vista.querySelector('.compartir .boton'));
      vista.querySelectorAll('[data-todos]').forEach(b => { b.onclick = () => { abiertas.add(b.dataset.todos); pintar(); }; });
      requestAnimationFrame(() => requestAnimationFrame(() => vista.querySelector('.agua')?.style.setProperty('--alto', alto + '%')));
      $('#copiar').onclick = async () => {
        try { await navigator.clipboard.writeText(d.enlace); } catch (e) { const i = vista.querySelector('.enlace input'); i.value = d.enlace; i.select(); document.execCommand('copy'); }
        aviso(t().copiado);
      };
      vista.querySelectorAll('[data-editar]').forEach(b => { b.onclick = () => { editando = b.dataset.editar; pintar(); }; });
      vista.querySelectorAll('[data-guardar]').forEach(b => {
        b.onclick = async () => {
          b.disabled = true;
          const id = b.dataset.guardar, opcion = vista.querySelector(`[name="op-${id}"]:checked`).value, y = scrollY;
          try { await api(`/premios/${id}/elegir`, { opcion }); editando = null; aviso(t().guardado); await tablero(true); scrollTo(0, y); } catch (e) { aviso(e.message); b.disabled = false; }
        };
      });
    });
    const visto = Number(guardado.get('rs_ref_nivel') || 1);
    if (d.nivel > visto) fiesta(d, clase(d.nivel));
    guardado.set('rs_ref_nivel', d.nivel);
  }
  function fiesta(d, clase) {
    const m = document.createElement('dialog');
    m.className = 'fiesta ' + clase;
    m.innerHTML = Array.from({ length: 18 }, (_, i) => { const s = 12 + (i * 37) % 44; return `<i class="burbuja" style="left:${(i * 53) % 100}%;width:${s}px;height:${s}px;animation-duration:${4 + (i % 5)}s;animation-delay:-${i * .7}s"></i>`; }).join('')
      + `<h2>${t().fiestaT(d.nivel)}</h2><p>${t().fiestaS(usd(d.proximoMonto))}</p><button class="boton">${t().fiestaB}</button>`;
    document.body.append(m); m.onclose = () => m.remove(); m.querySelector('button').onclick = () => m.close(); m.showModal();
  }

  document.querySelectorAll('[data-lang]').forEach(b => {
    b.onclick = () => { lang = b.dataset.lang; guardado.set('rs_ref_lang', lang); marco(); pintar(); if (pase) api('/idioma', { idioma: lang }, pase, 'PUT').catch(() => {}); };
  });
  $('#salir').onclick = salir;
  const sinCarga = (e) => { vista.innerHTML = `<div class="carga"><div><p>${esc(e.message)}</p><button class="sutil" id="re">${t().reintentar}</button></div></div>`; $('#re').onclick = () => location.reload(); };

  (async () => {
    marco();
    if (acceso1) {
      history.replaceState(null, '', location.pathname); // sirve una vez: no se queda en la dirección
      try {
        const r = await api('/acceso', { acceso: acceso1 }, null);
        if (!guardado.get('rs_ref_lang')) lang = r.idioma;
        return entrarCon(r.token);
      } catch (e) {
        if (e.codigo !== 'acceso') { history.replaceState(null, '', `${location.pathname}?acceso=${encodeURIComponent(acceso1)}`); return sinCarga(e); }
        if (pase) return tablero(); // en este teléfono ya había entrado
        await cargarNiveles(); acceso(); return aviso(t().malAcceso);
      }
    }
    if (!pase || enlace) await cargarNiveles();
    if (!enlace) return pase ? tablero() : acceso();
    try {
      const e = await api('/enlace/' + encodeURIComponent(enlace), null, null);
      if (e.tipo === 'vendedor') return pase ? entrarCon(pase) : acceso(e.nombre);
      formulario(e.nombre);
    } catch (e) {
      if (e.codigo === 'enlace') { enlace = ''; if (pase) tablero(); else acceso(); aviso(t().malEnlace); } else sinCarga(e);
    }
  })();
})();
