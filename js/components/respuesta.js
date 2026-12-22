/* ============================================================
   RENEW OS – components/respuesta.js
   "¿Lo aceptas? Sí / No" al recibir una asignación (Clientes, Servicios y Tareas).
   Si la respuesta es No, se pide el motivo; el servidor la guarda y avisa a administración.
   respuesta: null (no se le preguntó) | { acepta: true | false | null (aún no responde), motivo, fecha }
   ============================================================ */
import { showToast } from './toast.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fechaHora = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('es-US', { day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };

export function estilosRespuesta() {
    if (document.getElementById('rep-resp-css')) return;
    const st = document.createElement('style');
    st.id = 'rep-resp-css';
    st.textContent = `
  .rep-resp{display:inline-block;font-size:12px;font-weight:700;line-height:1.4;overflow-wrap:anywhere}
  .rep-asignado .rep-resp{margin-left:6px}
  .rep-resp.espera{color:#b45309}.rep-resp.si{color:#15803d}.rep-resp.no{color:#dc2626}
  body.dark-theme .rep-resp.espera,html.dark .rep-resp.espera{color:#fbbf24}body.dark-theme .rep-resp.si,html.dark .rep-resp.si{color:#4ade80}body.dark-theme .rep-resp.no,html.dark .rep-resp.no{color:#f87171}
  .rep-resumen{display:flex;flex-direction:column;align-items:flex-start;gap:4px;margin-top:10px}
  .rep-responder{min-height:32px;padding:4px 14px;border:0;border-radius:999px;background:#b45309;color:#fff;font:inherit;font-size:12px;font-weight:800;cursor:pointer}
  .rep-asignado .rep-responder{margin-left:6px}
  .rep-preg{border:1.5px solid #f59e0b;background:rgba(245,158,11,.1);border-radius:16px;padding:16px}
  .rep-preg strong{font-size:1.05rem;color:var(--text-primary)}
  .rep-preg p{margin:4px 0 14px;font-size:13px;color:var(--text-secondary,var(--text-muted))}
  .rep-preg-btns{display:flex;gap:10px}.rep-preg [hidden]{display:none}
  .rep-preg button{flex:1;min-height:48px;border:1px solid var(--border);border-radius:12px;background:var(--surface);color:var(--text-primary);font:inherit;font-weight:800;cursor:pointer}
  .rep-preg button:disabled{opacity:.6;cursor:default}
  .rep-preg button.si{background:#15803d;border-color:#15803d;color:#fff}.rep-preg button.no{background:#dc2626;border-color:#dc2626;color:#fff}
  .rep-preg label{display:block;margin-bottom:6px;font-size:13px;font-weight:700;color:var(--text-primary)}
  .rep-preg textarea{width:100%;box-sizing:border-box;margin-bottom:12px;padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--surface);color:var(--text-primary);font:inherit;font-size:16px;resize:vertical}`;
    document.head.appendChild(st);
}

// Estado de una respuesta. nombre: a quién se refiere, si hace falta decirlo
export function estadoRespuesta(r, nombre = '') {
    if (!r) return '';
    const n = nombre ? esc(nombre) + ': ' : '';
    if (r.acepta === true) return `<span class="rep-resp si"><i class="fa-solid fa-circle-check"></i> ${n}Aceptó · ${fechaHora(r.fecha)}</span>`;
    if (r.acepta === false) return `<span class="rep-resp no"><i class="fa-solid fa-circle-xmark"></i> ${n}No aceptó: ${esc(r.motivo)} · ${fechaHora(r.fecha)}</span>`;
    return `<span class="rep-resp espera"><i class="fa-solid fa-hourglass-half"></i> ${n}Esperando su respuesta</span>`;
}

// Resumen para una tarjeta: botón si le toca responder a quien mira, y quién falta o dijo que no
export function resumenRespuestas(personas, porResponder) {
    const lineas = (personas || []).filter(p => p.respuesta && p.respuesta.acepta !== true && !(porResponder && p.respuesta.acepta == null)).map(p => estadoRespuesta(p.respuesta, p.nombre));
    if (porResponder) lineas.unshift('<button type="button" class="rep-responder">¿Aceptas? Responder</button>');
    if (lineas.length) estilosRespuesta();
    return lineas.length ? `<div class="rep-resumen">${lineas.join('')}</div>` : '';
}

export function preguntaRespuesta(titulo, detalle) {
    estilosRespuesta();
    return `<div class="rep-preg">
    <strong>${esc(titulo)}</strong>
    <p>${esc(detalle)}</p>
    <div class="rep-preg-btns"><button type="button" class="si" data-resp="si"><i class="fa-solid fa-check"></i> Sí</button><button type="button" class="no" data-resp="no"><i class="fa-solid fa-xmark"></i> No</button></div>
    <div class="rep-preg-motivo" hidden>
      <label for="rep-motivo">¿Por qué no?</label>
      <textarea id="rep-motivo" maxlength="500" rows="3" placeholder="Ej. No tengo disponibilidad ese día"></textarea>
      <div class="rep-preg-btns"><button type="button" class="no" data-resp="enviar">Enviar respuesta</button><button type="button" data-resp="volver">Volver</button></div>
    </div>
  </div>`;
}

// ruta: a dónde se manda { acepta, motivo }. alTerminar(respuesta del servidor): volver a pintar
export function activarRespuesta(raiz, ruta, alTerminar) {
    const caja = raiz.querySelector('.rep-preg');
    if (!caja) return;
    const botones = caja.querySelector('.rep-preg-btns'), motivo = caja.querySelector('.rep-preg-motivo'), texto = caja.querySelector('textarea');
    const verMotivo = (si) => { motivo.hidden = !si; botones.hidden = si; if (si) texto.focus(); };
    caja.addEventListener('click', async (e) => {
        const accion = e.target.closest('[data-resp]')?.dataset.resp;
        if (!accion) return;
        if (accion === 'no') return verMotivo(true);
        if (accion === 'volver') return verMotivo(false);
        if (accion === 'enviar' && texto.value.trim().length < 3) { showToast('Escribe por qué no aceptas', 'warning'); return texto.focus(); }
        const btns = caja.querySelectorAll('button');
        btns.forEach(b => { b.disabled = true; });
        try {
            const r = await fetch(ruta, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acepta: accion === 'si', motivo: texto.value.trim() }),
            });
            const out = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(out.error || `Error ${r.status}`);
            if (accion === 'si') showToast('Listo, quedó aceptado', 'success');
            else if (out.aviso?.enviado) showToast('Respuesta enviada. Se avisó a administración', 'success');
            else showToast('Tu respuesta quedó guardada, pero no se pudo avisar a administración por WhatsApp', 'warning');
            await alTerminar(out);
        } catch (err) {
            btns.forEach(b => { b.disabled = false; });
            showToast(err.message || 'No se pudo enviar tu respuesta', 'error');
        }
    });
}

// Lo que pide un enlace de WhatsApp (?deepScreen=servicios&abrir=ID); se entrega una sola vez
const enlace = new URLSearchParams(window.location.search);
export function tomarEnlace(pantalla) {
    if (enlace.get('deepScreen') !== pantalla) return null;
    const id = enlace.get('abrir');
    enlace.delete('abrir');
    return id;
}
