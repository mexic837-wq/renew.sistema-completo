/* Confirmación de Instalación y Orden de Trabajo enviadas al cliente por WhatsApp: estado de la firma en la fase */
import { getDB } from './api.js';
import { showToast } from './components/toast.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fecha = (v) => { const d = new Date(v); return isNaN(d) ? '' : d.toLocaleString('es-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };

async function copiar(url) {
  try { await navigator.clipboard.writeText(url); showToast('Enlace copiado', 'success'); }
  catch (e) { window.prompt('Copia el enlace:', url); }
}

// Cuando n8n no pudo mandar el WhatsApp: el enlace ya existe y se puede enviar a mano
export async function mostrarEnlaceFirma(url) {
  showToast('No se pudo enviar el WhatsApp. Copia el enlace y mándaselo al cliente.', 'warning');
  window.prompt('No se pudo enviar por WhatsApp. Copia este enlace y mándaselo al cliente:', url);
}

export async function pintarEstadoFirma(proyectoId, caja, tipo = 'confirmacion_instalacion') {
  if (!caja) return;
  let s = null;
  try {
    const r = await fetch(`/api/firmas-cliente/proyecto/${encodeURIComponent(proyectoId)}?tipo=${tipo}`);
    if (!r.ok) return;
    const j = await r.json();
    s = j.solicitud;
    // Con una firmada, solo administración puede enviar otra (el servidor también lo exige)
    const btnEnviar = document.getElementById('pd-firma-enviar');
    if (btnEnviar && !j.puede_enviar) btnEnviar.style.display = 'none';
    else if (btnEnviar && j.ya_firmada) btnEnviar.querySelector('span').textContent = 'Enviar otra confirmación (ya hay una firmada)';
  } catch (e) { return; }
  if (!s || !caja.isConnected) return;

  if (tipo === 'orden_trabajo' && s.estado !== 'firmado') {
    // Enviada y sin firmar: la fase pasa a "Esperando firma" y deja avanzar
    const db = getDB() || {}, n = (s.respuestas || [])[0];
    db.Respuestas_Dinamicas = db.Respuestas_Dinamicas || [];
    const l = n && db.Respuestas_Dinamicas.find((x) => String(x.proyecto_id) === String(proyectoId) && String(x.campo_id) === String(n.campo_id));
    if (n && (!l || !l.valor || /^(no|si|si_sin_doc|no (subido|provisto))$/i.test(l.valor))) {
      if (l) l.valor = n.valor; else db.Respuestas_Dinamicas.push({ ...n });
      window.appNavigate('detail', proyectoId);
      return;
    }
  }
  if (s.estado === 'firmado') {
    // Lo guardó el servidor: se refleja aquí sin tener que recargar la página
    const db = getDB() || {};
    let cambio = false;
    db.Respuestas_Dinamicas = db.Respuestas_Dinamicas || [];
    (s.respuestas || []).forEach((n) => {
      const l = db.Respuestas_Dinamicas.find((x) => String(x.proyecto_id) === String(proyectoId) && String(x.campo_id) === String(n.campo_id));
      if (!l) { db.Respuestas_Dinamicas.push({ ...n }); cambio = true; }
      else if (!l.valor || /^(no|si|si_sin_doc|esperando_firma|no (subido|provisto))$/i.test(l.valor)) { l.valor = n.valor; cambio = true; }
    });
    const proy = (db.Proyectos_Dinamicos || []).find((p) => String(p.id) === String(proyectoId));
    const cli = proy && (db.Clientes_Maestro || []).find((c) => String(c.id) === String(proy.cliente_id));
    if (cli && tipo === 'orden_trabajo') {
      // Solo si la copia de esta pantalla es más vieja que la guardada en el servidor
      if (!cli.adjuntos_oficina || Array.isArray(cli.adjuntos_oficina)) cli.adjuntos_oficina = {};
      const a = s.adjuntos || {}, l = cli.adjuntos_oficina;
      if (a.orden_trabajo_url && l.orden_trabajo_url !== a.orden_trabajo_url && !(new Date(l.ultima_orden_fecha) > new Date(a.ultima_orden_fecha))) {
        Object.assign(l, a);
        cli.orden_trabajo_url = proy.orden_trabajo_url = a.orden_trabajo_url;
        cambio = true;
      }
    } else if (cli && s.pdf_url) {
      if (!cli.adjuntos_oficina || Array.isArray(cli.adjuntos_oficina)) cli.adjuntos_oficina = {};
      const ev = s.adjuntos?.evidencia_confirmacion_url;
      if (ev && cli.adjuntos_oficina.evidencia_confirmacion_url !== ev) { cli.adjuntos_oficina.evidencia_confirmacion_url = ev; cambio = true; }
      if (!cli.adjuntos_oficina.confirmacion_instalacion_url) { cli.adjuntos_oficina.confirmacion_instalacion_url = s.pdf_url; cambio = true; }
    }
    if (cambio) { document.getElementById('fase-preview-drawer')?.remove(); window.appNavigate('detail', proyectoId); return; }
  }

  const INFO = {
    pendiente: ['#f59e0b', 'fa-clock', 'Esperando la firma del cliente', `Enviada ${fecha(s.enviado_en)} al ${s.telefono}`],
    procesando: ['#0ea5e9', 'fa-spinner', 'El cliente está firmando', 'Vuelve a abrir el proyecto en un momento'],
    vencida: ['#ef4444', 'fa-triangle-exclamation', 'El enlace venció sin firmarse', 'Los enlaces duran 2 horas. Reenvíalo para darle otras 2.'],
    firmado: ['#22c55e', 'fa-circle-check', 'Firmada por el cliente', fecha(s.firmado_en)],
  }[s.estado];
  if (!INFO) return;
  if (tipo === 'orden_trabajo' && s.estado === 'pendiente') INFO[3] += '. Puedes avanzar de fase: la orden se guarda sola cuando firme.';
  const btn = 'border:1px solid var(--border);background:var(--surface);color:var(--text-primary);border-radius:10px;padding:8px 12px;font-size:.78rem;font-weight:700;cursor:pointer;';
  caja.innerHTML = `
    <div style="border:1px solid ${INFO[0]}55;background:${INFO[0]}12;border-radius:12px;padding:12px 14px;margin-bottom:12px;display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
      <i class="fa-solid ${INFO[1]}" style="color:${INFO[0]};font-size:1.1rem;"></i>
      <div style="flex:1;min-width:170px;"><strong style="display:block;font-size:.85rem;color:var(--text-primary);">${esc(INFO[2])}</strong><small style="color:var(--text-secondary);">${esc(INFO[3])}</small></div>
      ${['pendiente', 'vencida'].includes(s.estado) ? `<button type="button" data-f="reenviar" style="${btn}"><i class="fa-brands fa-whatsapp"></i> Reenviar</button>` : ''}
      ${s.estado === 'pendiente' ? `<button type="button" data-f="copiar" style="${btn}"><i class="fa-solid fa-link"></i> Copiar enlace</button>` : ''}
      ${s.estado === 'firmado' && s.pdf_url ? `<a href="${esc(s.pdf_url)}" target="_blank" rel="noopener" style="${btn}text-decoration:none;"><i class="fa-solid fa-file-pdf"></i> Ver PDF</a>` : ''}
    </div>`;
  caja.querySelector('[data-f="copiar"]')?.addEventListener('click', () => copiar(s.url));
  caja.querySelector('[data-f="reenviar"]')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const r = await fetch(`/api/firmas-cliente/${s.token}/reenviar`, { method: 'POST' });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || `HTTP ${r.status}`);
      if (out.enviado) showToast('Enlace reenviado al WhatsApp del cliente', 'success');
      else await mostrarEnlaceFirma(out.url);
      return pintarEstadoFirma(proyectoId, caja, tipo);
    } catch (err) { showToast('No se pudo reenviar: ' + err.message, 'error'); }
    b.disabled = false;
  });
}
