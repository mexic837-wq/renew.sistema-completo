/* ============================================================
   Información de pago del trabajador (Zelle / banco, dirección,
   contacto de emergencia, W-9 y carnet).
   Se abre con un enlace que comparte administración. Si no hay
   sesión, primero inicia sesión y luego se abre sola.
   Solo pide lo que le falta; lo que ya tiene no lo puede cambiar.
   ============================================================ */
import { uploadFile } from '../api.js';

// Enlace para compartir: https://renewgroup.site/?completar=pago
const PARAM = 'completar';
const MARCA = 'rs_completar_pago';  // recuerda el enlace mientras inicia sesión
const W9_IRS = 'https://www.irs.gov/pub/irs-pdf/fw9.pdf';

const esIngles = () => localStorage.getItem('app_lang') === 'en';
const T = (es, en) => (esIngles() ? en : es);
const usuarioId = () => { try { return JSON.parse(localStorage.getItem('rs_user') || '{}').id || ''; } catch (e) { return ''; } };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let abierta = false;
let consultando = false;
let vigilando = null;

function estilos() {
  if (document.getElementById('dp-estilos')) return;
  const st = document.createElement('style');
  st.id = 'dp-estilos';
  st.textContent = `
  #dp-fondo{position:fixed;inset:0;z-index:9990;background:rgba(2,6,23,.55);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;animation:dpIn .25s ease}
  @keyframes dpIn{from{opacity:0}to{opacity:1}}
  @keyframes dpUp{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}
  #dp-caja{width:100%;max-width:620px;max-height:92vh;overflow:auto;background:var(--surface);color:var(--text-primary);border:1px solid var(--border);border-radius:var(--radius-lg);box-shadow:var(--shadow-lg);animation:dpUp .3s cubic-bezier(.4,0,.2,1)}
  #dp-caja .dp-cab{padding:22px 24px 14px;display:flex;gap:14px;align-items:flex-start;border-bottom:1px solid var(--border)}
  #dp-caja .dp-ico{width:46px;height:46px;flex:none;border-radius:14px;display:flex;align-items:center;justify-content:center;background:var(--primary-glow);color:var(--primary-dark);font-size:20px}
  #dp-caja h2{margin:0;font-size:18px;font-weight:800}
  #dp-caja .dp-sub{margin:4px 0 0;font-size:13px;color:var(--text-secondary);line-height:1.45}
  #dp-caja .dp-cuerpo{padding:18px 24px}
  #dp-caja .dp-sec{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--text-muted);margin:16px 0 8px;display:flex;align-items:center;gap:8px}
  #dp-caja .dp-sec:first-child{margin-top:0}
  #dp-caja .dp-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  #dp-caja .dp-grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}
  @media(max-width:560px){#dp-caja .dp-grid,#dp-caja .dp-grid3{grid-template-columns:1fr}}
  #dp-caja label{display:block;font-size:11px;font-weight:700;color:var(--text-secondary);margin-bottom:4px}
  #dp-caja input[type=text],#dp-caja input[type=tel],#dp-caja input[type=email]{width:100%;box-sizing:border-box;background:var(--surface-alt);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px 12px;font-size:14px;color:var(--text-primary);outline:none;transition:var(--transition)}
  #dp-caja input:focus{border-color:var(--primary);box-shadow:0 0 0 3px var(--primary-glow)}
  #dp-caja .dp-tabs{display:flex;gap:6px;background:var(--surface-alt);padding:4px;border-radius:12px;margin-bottom:10px}
  #dp-caja .dp-tab{flex:1;border:0;background:transparent;padding:8px;border-radius:9px;font-size:13px;font-weight:700;color:var(--text-secondary);cursor:pointer}
  #dp-caja .dp-tab.on{background:var(--surface);color:var(--text-primary);box-shadow:var(--shadow-sm)}
  #dp-caja .dp-doc{border:2px dashed var(--border);border-radius:var(--radius);padding:14px;text-align:center;cursor:pointer;transition:var(--transition);font-size:12px;font-weight:700;color:var(--text-secondary)}
  #dp-caja .dp-doc:hover{border-color:var(--primary)}
  #dp-caja .dp-doc.ok{border-style:solid;border-color:var(--primary);background:var(--primary-glow);color:var(--primary-dark)}
  #dp-caja .dp-doc i{display:block;font-size:20px;margin-bottom:6px}
  #dp-caja .dp-nota{font-size:12px;color:var(--text-secondary);background:var(--surface-alt);border-radius:12px;padding:10px 12px;margin-top:14px;line-height:1.45}
  #dp-caja .dp-nota a{color:var(--primary-dark);font-weight:700}
  #dp-caja .dp-error{display:none;margin-top:12px;font-size:13px;font-weight:700;color:var(--danger)}
  #dp-caja .dp-pie{padding:14px 24px 20px;display:flex;gap:10px;justify-content:flex-end;border-top:1px solid var(--border)}
  #dp-caja .dp-btn{border:0;border-radius:12px;padding:11px 18px;font-size:14px;font-weight:800;cursor:pointer;transition:var(--transition)}
  #dp-caja .dp-luego{background:var(--surface-alt);color:var(--text-secondary)}
  #dp-caja .dp-enviar{background:linear-gradient(135deg,var(--primary),var(--primary-dark));color:#fff;box-shadow:var(--shadow-fab)}
  #dp-caja .dp-btn:disabled{opacity:.6;cursor:not-allowed}
  .dp-aviso{width:100%;max-width:1400px;box-sizing:border-box;margin:4px auto 14px;display:flex;align-items:center;gap:14px;padding:14px 18px;border-radius:18px;cursor:pointer;text-align:left;
    background:linear-gradient(135deg,rgba(245,158,11,.10),rgba(245,158,11,.04));border:1px solid rgba(245,158,11,.30);color:var(--text-primary);font:inherit;transition:var(--transition);animation:dpUp .45s cubic-bezier(.4,0,.2,1) both}
  .dp-aviso:hover{border-color:rgba(245,158,11,.55);transform:translateY(-1px);box-shadow:0 8px 24px rgba(245,158,11,.14)}
  .dp-aviso .dp-av-ico{width:40px;height:40px;flex:none;border-radius:12px;display:flex;align-items:center;justify-content:center;background:rgba(245,158,11,.16);color:#d97706;font-size:17px;position:relative}
  .dp-aviso .dp-av-ico::after{content:'';position:absolute;top:-3px;right:-3px;width:10px;height:10px;border-radius:50%;background:#f59e0b;box-shadow:0 0 0 0 rgba(245,158,11,.6);animation:dpPulso 1.8s infinite}
  @keyframes dpPulso{0%{box-shadow:0 0 0 0 rgba(245,158,11,.55)}70%{box-shadow:0 0 0 9px rgba(245,158,11,0)}100%{box-shadow:0 0 0 0 rgba(245,158,11,0)}}
  .dp-aviso .dp-av-txt{flex:1;min-width:0}
  .dp-aviso b{display:block;font-size:14px;font-weight:800}
  .dp-aviso small{display:block;font-size:12.5px;color:var(--text-secondary);margin-top:2px;overflow:hidden;text-overflow:ellipsis}
  .dp-aviso .dp-av-ir{flex:none;font-size:12px;font-weight:800;color:#d97706;display:flex;align-items:center;gap:6px;white-space:nowrap}
  @media(max-width:600px){.dp-aviso .dp-av-ir span{display:none}}
  @keyframes dpUp{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}
  `;
  document.head.appendChild(st);
}

// Quita ?completar=pago de la dirección y olvida el enlace
function terminarEnlace() {
  sessionStorage.removeItem(MARCA);
  clearInterval(vigilando);
  try {
    const u = new URL(location.href);
    if (u.searchParams.has(PARAM)) { u.searchParams.delete(PARAM); history.replaceState(null, '', u.pathname + u.search + u.hash); }
  } catch (e) { /* nada */ }
}

function cerrar() {
  document.getElementById('dp-fondo')?.remove();
  abierta = false;
  terminarEnlace();
}

function armarFondo(html) {
  estilos();
  const fondo = document.createElement('div');
  fondo.id = 'dp-fondo';
  fondo.innerHTML = `<div id="dp-caja" role="dialog" aria-modal="true" aria-labelledby="dp-titulo">${html}</div>`;
  document.body.appendChild(fondo);
  fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(); });
  return fondo;
}

// Ya tiene todo: solo un aviso
function mostrarCompleta(nombre) {
  abierta = true;
  const fondo = armarFondo(`
    <div class="dp-cab">
      <div class="dp-ico"><i class="fa-solid fa-circle-check"></i></div>
      <div>
        <h2 id="dp-titulo">${T('Tu información está completa', 'Your information is complete')}</h2>
        <p class="dp-sub">${T(`Gracias ${esc(nombre)}, ya tenemos todos tus datos de pago y documentos. Si necesitas cambiar algo, contacta a administración.`,
                               `Thanks ${esc(nombre)}, we already have all your payment details and documents. To change anything, contact the office.`)}</p>
      </div>
    </div>
    <div class="dp-pie"><button type="button" class="dp-btn dp-enviar" id="dp-ok">${T('Entendido', 'Got it')}</button></div>`);
  fondo.querySelector('#dp-ok').addEventListener('click', cerrar);
}

function mostrar(nombre, faltan) {
  if (abierta) return;
  abierta = true;
  const pide = (k) => faltan.includes(k);
  const docs = { w9_url: '', carnet_url: '', contrato_url: '' };
  let metodo = 'zelle';
  const nDocs = ['w9', 'carnet', 'contrato'].filter(pide).length;

  const fondo = armarFondo(`
    <div class="dp-cab">
      <div class="dp-ico"><i class="fa-solid fa-wallet"></i></div>
      <div>
        <h2 id="dp-titulo">${T('Completa tu información', 'Complete your information')}</h2>
        <p class="dp-sub">${T(`Hola ${esc(nombre)}, solo te falta lo que ves abajo. Revisa bien antes de enviar: después solo administración lo puede cambiar.`,
                               `Hi ${esc(nombre)}, you're only missing what you see below. Double-check before sending: after this only the office can change it.`)}</p>
      </div>
    </div>
    <div class="dp-cuerpo">
      ${pide('pago') ? `
      <div class="dp-sec"><i class="fa-solid fa-money-bill-transfer"></i> ${T('¿Cómo quieres recibir tus pagos?', 'How do you want to get paid?')}</div>
      <div class="dp-tabs">
        <button type="button" class="dp-tab on" data-metodo="zelle">Zelle</button>
        <button type="button" class="dp-tab" data-metodo="banco">${T('Cuenta bancaria', 'Bank account')}</button>
      </div>
      <div data-panel="zelle" class="dp-grid3">
        <div><label>${T('Nombre en Zelle', 'Zelle name')}</label><input type="text" id="dp-zelle_nombre" autocomplete="name"></div>
        <div><label>${T('Correo de Zelle', 'Zelle email')}</label><input type="email" id="dp-zelle_cuenta" autocomplete="email"></div>
        <div><label>${T('Teléfono de Zelle', 'Zelle phone')}</label><input type="tel" id="dp-zelle_tel" autocomplete="tel"></div>
      </div>
      <div data-panel="banco" class="dp-grid3" style="display:none">
        <div><label>${T('Banco', 'Bank')}</label><input type="text" id="dp-banco_nombre" placeholder="Bank of America"></div>
        <div><label>${T('Nº de cuenta', 'Account #')}</label><input type="text" id="dp-banco_cuenta" inputmode="numeric" autocomplete="off"></div>
        <div><label>${T('Nº de ruta', 'Routing #')}</label><input type="text" id="dp-banco_ruta" inputmode="numeric" autocomplete="off"></div>
      </div>` : ''}

      ${pide('direccion') ? `
      <div class="dp-sec"><i class="fa-solid fa-house"></i> ${T('Dirección personal', 'Home address')}</div>
      <input type="text" id="dp-direccion" placeholder="${T('Calle, ciudad, estado y código postal', 'Street, city, state and ZIP')}" autocomplete="street-address">` : ''}

      ${pide('emergencia') ? `
      <div class="dp-sec"><i class="fa-solid fa-heart-pulse"></i> ${T('Contacto de emergencia', 'Emergency contact')}</div>
      <div class="dp-grid">
        <div><label>${T('Nombre', 'Name')}</label><input type="text" id="dp-contacto_emergencia_nombre"></div>
        <div><label>${T('Teléfono', 'Phone')}</label><input type="tel" id="dp-tel_emergencia"></div>
      </div>` : ''}

      ${nDocs ? `
      <div class="dp-sec"><i class="fa-solid fa-folder-open"></i> ${T('Documentos (PDF o foto)', 'Documents (PDF or photo)')}</div>
      <div class="${nDocs === 3 ? 'dp-grid3' : nDocs === 2 ? 'dp-grid' : ''}">
        ${pide('w9') ? `<div class="dp-doc" data-doc="w9_url"><i class="fa-solid fa-file-invoice"></i><span>${T('Subir W-9', 'Upload W-9')}</span></div>` : ''}
        ${pide('carnet') ? `<div class="dp-doc" data-doc="carnet_url"><i class="fa-solid fa-id-card"></i><span>${T('Subir carnet / ID', 'Upload ID')}</span></div>` : ''}
        ${pide('contrato') ? `<div class="dp-doc" data-doc="contrato_url"><i class="fa-solid fa-file-signature"></i><span>${T('Subir contrato firmado', 'Upload signed contract')}</span></div>` : ''}
      </div>
      <input type="file" id="dp-archivo" accept=".pdf,image/*" hidden>
      ${pide('w9') ? `<div class="dp-nota">${T(`¿No tienes el W-9? <a href="${W9_IRS}" target="_blank" rel="noopener">Descárgalo aquí</a>, llénalo y súbelo (también sirve una foto clara).`,
                               `Don't have a W-9? <a href="${W9_IRS}" target="_blank" rel="noopener">Download it here</a>, fill it out and upload it (a clear photo works too).`)}</div>` : ''}` : ''}
      <div class="dp-error" id="dp-error"></div>
    </div>
    <div class="dp-pie">
      <button type="button" class="dp-btn dp-luego" id="dp-luego">${T('Ahora no', 'Not now')}</button>
      <button type="button" class="dp-btn dp-enviar" id="dp-enviar"><i class="fa-solid fa-paper-plane"></i> ${T('Enviar', 'Submit')}</button>
    </div>`);

  const $ = (q) => fondo.querySelector(q);
  const val = (k) => ($('#dp-' + k)?.value || '').trim();
  const error = (msg) => { const e = $('#dp-error'); e.textContent = msg || ''; e.style.display = msg ? 'block' : 'none'; };

  fondo.querySelectorAll('.dp-tab').forEach(b => b.addEventListener('click', () => {
    metodo = b.dataset.metodo;
    fondo.querySelectorAll('.dp-tab').forEach(x => x.classList.toggle('on', x === b));
    fondo.querySelectorAll('[data-panel]').forEach(p => { p.style.display = p.dataset.panel === metodo ? '' : 'none'; });
  }));

  // Documentos
  let docActual = null;
  const archivo = $('#dp-archivo');
  fondo.querySelectorAll('.dp-doc').forEach(z => z.addEventListener('click', () => {
    if (z.dataset.subiendo) return;
    docActual = z;
    archivo.value = '';
    archivo.click();
  }));
  archivo?.addEventListener('change', async () => {
    const f = archivo.files[0];
    const z = docActual;
    if (!f || !z) return;
    if (f.size > 15 * 1024 * 1024) return error(T('El archivo es muy pesado (máx. 15 MB).', 'File is too large (max 15 MB).'));
    error('');
    const span = z.querySelector('span');
    const antes = span.textContent;
    z.dataset.subiendo = '1';
    span.textContent = T('Subiendo...', 'Uploading...');
    try {
      const url = await uploadFile(f, 'rrhh_docs');
      if (!url) throw new Error('sin url');
      docs[z.dataset.doc] = url;
      z.classList.add('ok');
      z.querySelector('i').className = 'fa-solid fa-circle-check';
      span.textContent = f.name.length > 28 ? f.name.slice(0, 25) + '…' : f.name;
    } catch (e) {
      span.textContent = antes;
      error(T('No se pudo subir el archivo. Intenta de nuevo.', 'Upload failed. Please try again.'));
    } finally {
      delete z.dataset.subiendo;
    }
  });

  $('#dp-luego').addEventListener('click', cerrar);

  $('#dp-enviar').addEventListener('click', async () => {
    error('');
    const datos = {};
    const falta = [];
    if (pide('pago')) {
      if (metodo === 'zelle') {
        Object.assign(datos, { zelle_nombre: val('zelle_nombre'), zelle_cuenta: val('zelle_cuenta'), zelle_tel: val('zelle_tel') });
        if (!(datos.zelle_nombre && (datos.zelle_cuenta || datos.zelle_tel))) falta.push(T('Zelle (nombre y correo o teléfono)', 'Zelle (name and email or phone)'));
      } else {
        Object.assign(datos, { banco_nombre: val('banco_nombre'), banco_cuenta: val('banco_cuenta'), banco_ruta: val('banco_ruta') });
        if (!(datos.banco_nombre && datos.banco_cuenta && datos.banco_ruta)) falta.push(T('datos del banco', 'bank details'));
      }
    }
    if (pide('direccion')) { datos.direccion = val('direccion'); if (!datos.direccion) falta.push(T('dirección', 'address')); }
    if (pide('emergencia')) {
      datos.contacto_emergencia_nombre = val('contacto_emergencia_nombre');
      datos.tel_emergencia = val('tel_emergencia');
      if (!datos.contacto_emergencia_nombre || !datos.tel_emergencia) falta.push(T('contacto de emergencia', 'emergency contact'));
    }
    if (pide('w9')) { datos.w9_url = docs.w9_url; if (!datos.w9_url) falta.push('W-9'); }
    if (pide('carnet')) { datos.carnet_url = docs.carnet_url; if (!datos.carnet_url) falta.push(T('carnet / ID', 'ID')); }
    if (pide('contrato')) { datos.contrato_url = docs.contrato_url; if (!datos.contrato_url) falta.push(T('contrato', 'contract')); }
    if (falta.length) return error(T('Falta: ', 'Missing: ') + falta.join(', '));
    if (!confirm(T('¿Confirmas que todo está correcto? Después solo administración podrá cambiarlo.',
                   'Is everything correct? After this only the office can change it.'))) return;

    const btn = $('#dp-enviar');
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${T('Enviando...', 'Sending...')}`;
    try {
      const r = await fetch('/api/mi-perfil/pago', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok && r.status !== 409) throw new Error(j.error || 'Error');
      cerrar();
      document.querySelectorAll('.dp-aviso').forEach(x => x.remove());
      cacheFaltan = null;
      if (window.showToast) window.showToast(r.ok ? T('¡Listo! Tu información fue enviada.', 'Done! Your information was sent.') : j.error, r.ok ? 'success' : 'info');
    } catch (e) {
      error(e.message || T('No se pudo enviar. Intenta de nuevo.', 'Could not send. Try again.'));
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> ${T('Enviar', 'Submit')}`;
    }
  });
}

// Abre el formulario en cuanto haya sesión (si llegó sin sesión, espera a que inicie)
async function revisar() {
  if (abierta || consultando || !sessionStorage.getItem(MARCA)) return;
  if (!localStorage.getItem('rs_token') || !usuarioId()) return;
  if (document.getElementById('screen-login')?.classList.contains('active')) return;
  consultando = true;
  try {
    const r = await fetch('/api/mi-perfil/pago');
    if (!r.ok) return;
    const j = await r.json();
    if (!Array.isArray(j.faltan)) return;
    clearInterval(vigilando);
    if (j.faltan.length) mostrar(j.nombre || '', j.faltan);
    else mostrarCompleta(j.nombre || '');
  } catch (e) { /* sin conexión: se intenta de nuevo */ }
  finally { consultando = false; }
}

// Aviso discreto (en Inicio) para quien tiene algo pendiente. Lo que falta se pide al servidor.
const NOMBRES = { pago: ['Zelle o banco', 'Zelle or bank'], direccion: ['dirección', 'address'], emergencia: ['contacto de emergencia', 'emergency contact'],
                  w9: ['W-9', 'W-9'], carnet: ['carnet', 'ID'], contrato: ['contrato', 'contract'] };
const lista = (arr) => {
  const n = arr.map(k => T(...(NOMBRES[k] || [k, k])));
  return n.length > 1 ? n.slice(0, -1).join(', ') + T(' y ', ' and ') + n[n.length - 1] : n.join('');
};
let cacheFaltan = null; // { t, j }
async function pedirFaltan(fresco) {
  if (!fresco && cacheFaltan && Date.now() - cacheFaltan.t < 60e3) return cacheFaltan.j;
  const r = await fetch('/api/mi-perfil/pago');
  if (!r.ok) return null;
  const j = await r.json();
  cacheFaltan = { t: Date.now(), j };
  return j;
}

window.renewAvisoPago = async function (el) {
  if (!el || !localStorage.getItem('rs_token')) return;
  try {
    const j = await pedirFaltan(false);
    if (!j || !Array.isArray(j.faltan) || !j.faltan.length || !el.isConnected) { el.innerHTML = ''; return; }
    estilos();
    el.innerHTML = `
      <button type="button" class="dp-aviso">
        <span class="dp-av-ico"><i class="fa-solid fa-file-circle-exclamation"></i></span>
        <span class="dp-av-txt">
          <b>${T('Te falta completar tu información', 'Your information is incomplete')}</b>
          <small>${T('Falta', 'Missing')}: ${esc(lista(j.faltan))} · ${T('presiona aquí para subirla', 'tap here to upload it')}</small>
        </span>
        <span class="dp-av-ir"><span>${T('Completar', 'Complete')}</span> <i class="fa-solid fa-arrow-right"></i></span>
      </button>`;
    el.querySelector('.dp-aviso').addEventListener('click', async () => {
      const k = await pedirFaltan(true).catch(() => null);
      if (!k || !Array.isArray(k.faltan)) return;
      if (k.faltan.length) mostrar(k.nombre || '', k.faltan);
      else { el.innerHTML = ''; mostrarCompleta(k.nombre || ''); }
    });
  } catch (e) { /* sin conexión: no se muestra */ }
};

export function iniciarEnlacePago() {
  if (window.top !== window) return; // no dentro de los formularios embebidos
  try { if (new URL(location.href).searchParams.get(PARAM) === 'pago') sessionStorage.setItem(MARCA, '1'); } catch (e) { /* nada */ }
  if (!sessionStorage.getItem(MARCA)) return;
  setTimeout(revisar, 1500);
  vigilando = setInterval(revisar, 2000);
}
