/* ============================================================
   RENEW SOLAR – screens/projectDetail.js
   Screen 4: Vista Dinámica "Camaleón" del Proyecto
   ============================================================ */
import { 
  getDealById, advanceDealPhase, formatDate, syncKanbanActivity, 
  uploadFile, getAdminPipelines, getAdminFases, getRespuestasByProyecto,
  getAdminCampos, saveGranular, saveRecibo, getDB, inventarioDeSede
} from '../api.js';
import { showToast } from '../components/toast.js';
import { pedirDatosRecibo } from '../components/monto-recibo.js?v=3';
import { borrarRecibo, esCampoRecibo, reciboDeFicha } from '../components/borrar-recibo.js?v=1';

// Abre la plantilla con los datos del cliente; con enviar=true queda lista para mandarla a firmar
window._abrirOrdenTrabajo = (proyectoId, enviar) => {
  const iframe = document.getElementById('iframe-work-order');
  if (iframe) iframe.src = `FORMULARIO-RENEW-WATER-main/index.html?tab=workorder&v=4&proyectoId=${encodeURIComponent(proyectoId)}${enviar ? '&enviar=1' : ''}`;
  window.appNavigate('work-order');
};
import { editarFase } from '../components/editar-fase.js?v=1';
import { usaRango, htmlFechaRango, partesFechaRango } from '../fecha-rango.js?v=2';
import { navigate, getCurrentUser } from '../app.js';

// ─── WEBHOOK CONFIG ─────────────────────────────────────────
const WEBHOOK_URL = 'https://n8n.renewgroup.site/webhook/notificacion-flujo';

async function notifyWebhook(payload) {
  try {
    await fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (e) {
    console.error('[Webhook Error]', e);
  }
}

let _pdChecklistActual = null;

// Visor de fotos de los documentos del proyecto (flechas, teclado, miniaturas)
window._pdVerFotos = (gi, inicio = 0) => {
    const g = (window._pdGalerias || [])[gi];
    if (!g || !g.fotos.length) return;
    document.getElementById('pd-visor')?.remove();
    let idx = Math.min(Math.max(0, inicio), g.fotos.length - 1);
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const v = document.createElement('div');
    v.id = 'pd-visor';
    v.className = 'pd-visor';
    v.innerHTML = `
      <div class="pd-visor-top">
        <div><strong>${esc(g.titulo)}</strong><span id="pd-visor-cont"></span></div>
        <div class="pd-visor-acc">
          <button type="button" id="pd-visor-borrar" class="pd-visor-borrar" title="Eliminar esta foto"><i class="fa-solid fa-trash"></i> Eliminar</button>
          <a id="pd-visor-abrir" target="_blank" rel="noopener" title="Abrir original"><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
          <button type="button" id="pd-visor-cerrar" title="Cerrar"><i class="fa-solid fa-xmark"></i></button>
        </div>
      </div>
      <div class="pd-visor-centro">
        ${g.fotos.length > 1 ? '<button type="button" class="pd-visor-nav ant" id="pd-visor-ant" title="Anterior"><i class="fa-solid fa-chevron-left"></i></button>' : ''}
        <img id="pd-visor-img" alt="">
        ${g.fotos.length > 1 ? '<button type="button" class="pd-visor-nav sig" id="pd-visor-sig" title="Siguiente"><i class="fa-solid fa-chevron-right"></i></button>' : ''}
      </div>
      ${g.fotos.length > 1 ? `<div class="pd-visor-tira">${g.fotos.map((u, i) => `<button type="button" data-i="${i}"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}`;
    document.body.appendChild(v);
    const pintar = () => {
        v.querySelector('#pd-visor-img').src = g.fotos[idx];
        v.querySelector('#pd-visor-abrir').href = g.fotos[idx];
        v.querySelector('#pd-visor-borrar').hidden = !(g.borrar?.[idx] >= 0);
        v.querySelector('#pd-visor-cont').textContent = g.fotos.length > 1 ? `${idx + 1} de ${g.fotos.length}` : '';
        v.querySelectorAll('.pd-visor-tira button').forEach(b => b.classList.toggle('on', Number(b.dataset.i) === idx));
        v.querySelector('.pd-visor-tira button.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    };
    const mover = (d) => { idx = (idx + d + g.fotos.length) % g.fotos.length; pintar(); };
    const cerrar = () => { v.remove(); document.removeEventListener('keydown', teclas); };
    const teclas = (e) => { if (e.key === 'Escape') cerrar(); else if (e.key === 'ArrowLeft') mover(-1); else if (e.key === 'ArrowRight') mover(1); };
    document.addEventListener('keydown', teclas);
    v.querySelector('#pd-visor-cerrar').onclick = cerrar;
    v.querySelector('#pd-visor-borrar').onclick = () => { const i = g.borrar[idx]; cerrar(); window._pdBorrarArchivo(i); };
    v.querySelector('#pd-visor-ant')?.addEventListener('click', () => mover(-1));
    v.querySelector('#pd-visor-sig')?.addEventListener('click', () => mover(1));
    v.querySelectorAll('.pd-visor-tira button').forEach(b => b.onclick = () => { idx = Number(b.dataset.i); pintar(); });
    v.addEventListener('click', (e) => { if (e.target === v || e.target.classList.contains('pd-visor-centro')) cerrar(); });
    // Deslizar con el dedo en el celular
    let x0 = null;
    v.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    v.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) mover(dx < 0 ? 1 : -1); x0 = null; });
    pintar();
};

function renderDiscussion(discusion, pipelineColor) {
    if (!discusion) return '<div class="pd-empty"><i class="fa-regular fa-comments"></i><span>Todavía no hay mensajes</span><small>Escribe abajo para coordinar con el equipo. Usa @ para mencionar a alguien.</small></div>';
    let arr = discusion;
    if (typeof arr === 'string') {
        try { arr = JSON.parse(arr); } catch(e) { return '<div class="pd-empty"><i class="fa-regular fa-comments"></i><span>Todavía no hay mensajes</span><small>Escribe abajo para coordinar con el equipo. Usa @ para mencionar a alguien.</small></div>'; }
    }
    if (!Array.isArray(arr) || arr.length === 0) return '<div class="pd-empty"><i class="fa-regular fa-comments"></i><span>Todavía no hay mensajes</span><small>Escribe abajo para coordinar con el equipo. Usa @ para mencionar a alguien.</small></div>';
    
    let lastDateLabel = '';
    return arr.map(c => {
        if (c.type === 'system') {
            return `<div class="pd-sys" style="text-align:center;margin:8px 0;"><span style="display:inline-block;background:var(--surface);color:var(--text-muted);font-size:0.65rem;font-weight:700;padding:4px 12px;border-radius:99px;">${c.text}</span></div>`;
        }
        
        const dateObj = new Date(c.date);
        const dateLabel = dateObj.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' });
        let dateSeparator = '';
        if (dateLabel !== lastDateLabel) {
            lastDateLabel = dateLabel;
            dateSeparator = `<div class="pd-msg" style="text-align:center;margin:12px 0 8px;"><span style="display:inline-block;background:var(--surface-alt);border:1px solid var(--border);color:var(--text-muted);font-size:0.65rem;font-weight:800;padding:3px 12px;border-radius:99px;text-transform:capitalize;">${dateLabel}</span></div>`;
        }
        
        const isMe = getCurrentUser()?.id === c.user_id;
        const initials = ((c.user || '?')[0]).toUpperCase();
        const time = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        
        const avatar = `<div style="width:28px;height:28px;border-radius:50%;background:${pipelineColor}20;display:flex;align-items:center;justify-content:center;font-size:0.7rem;font-weight:900;color:${pipelineColor};flex-shrink:0;overflow:hidden;">
            ${c.foto ? `<img src="${c.foto}" style="width:100%;height:100%;object-fit:cover;" />` : initials}
        </div>`;
        
        let attachmentHtml = '';
        if (c.fileUrl) {
            const isImage = c.fileUrl.startsWith('data:image') || c.fileUrl.match(/\.(jpg|jpeg|png|gif|webp|svg)/i);
            if (isImage) {
                attachmentHtml = `<div style="margin-top:6px;border-radius:8px;overflow:hidden;border:1px solid rgba(0,0,0,0.1);max-width:200px;"><a href="${c.fileUrl}" target="_blank"><img src="${c.fileUrl}" style="width:100%;display:block;cursor:pointer;"></a></div>`;
            } else {
                attachmentHtml = `<div style="margin-top:6px;"><a href="${c.fileUrl}" target="_blank" style="display:inline-flex;align-items:center;gap:6px;background:rgba(0,0,0,0.05);padding:6px 12px;border-radius:8px;font-size:0.7rem;color:var(--text-primary);text-decoration:none;font-weight:700;"><i class="fas fa-file-alt"></i> ${c.fileName || 'Archivo adjunto'}</a></div>`;
            }
        }

        const msgBubble = `
        <div class="pd-msg" style="display:flex;align-items:flex-start;gap:8px;max-width:85%;${isMe ? 'flex-direction:row-reverse;margin-left:auto;' : ''}">
            ${avatar}
            <div style="display:flex;flex-direction:column;${isMe ? 'align-items:flex-end;' : 'align-items:flex-start;'}">
                <div style="display:flex;align-items:baseline;gap:6px;margin-bottom:2px;${isMe ? 'flex-direction:row-reverse;' : ''}">
                    <span style="font-size:0.7rem;font-weight:800;color:var(--text-primary);">${isMe ? 'Tú' : c.user}</span>
                    <span style="font-size:0.6rem;color:var(--text-muted);">${time}</span>
                </div>
                <div style="background:${isMe ? pipelineColor : 'var(--surface)'};color:${isMe ? 'white' : 'var(--text-primary)'};border-radius:${isMe ? '12px 0 12px 12px' : '0 12px 12px 12px'};padding:8px 12px;font-size:0.8rem;line-height:1.4;box-shadow:0 1px 2px rgba(0,0,0,0.05);${!isMe ? 'border:1px solid var(--border);' : ''}">${c.text}${attachmentHtml}</div>
            </div>
        </div>`;
        
        return dateSeparator + msgBubble;
    }).join('');
}

function renderProjectInventory(dealId) {
    const db = getDB();
    const historial = db.historialInventario || [];
    const used = historial.filter(h => h.proyecto_id === dealId && h.tipo_movimiento === 'Salida (Proyecto)');
    
    if (!used.length) return '<div style="background:var(--surface-alt); border-radius:12px; padding:16px; font-size:0.85rem; color:var(--text-muted); border:1px solid var(--border); text-align:center; font-style:italic;">No se han retirado materiales.</div>';
    
    return used.map(h => `
        <div style="display:flex; justify-content:space-between; align-items:center; background:var(--surface-alt); padding:12px; border-radius:12px; border:1px solid var(--border);">
           <div>
              <div style="font-weight:800; font-size:0.85rem; color:var(--text-primary); text-transform:uppercase;">${h.item_nombre}</div>
              <div style="font-size:0.7rem; color:var(--text-muted); margin-top:4px;"><i class="fa-solid fa-user text-[8px] mr-1"></i> ${h.tecnico_nombre} &nbsp;&bull;&nbsp; ${new Date(h.fecha).toLocaleDateString()}</div>
           </div>
           <div style="display:flex; align-items:center; gap:8px;">
               <div style="background:#ef444415; color:#ef4444; font-weight:900; font-size:0.85rem; padding:6px 10px; border-radius:8px; border:1px solid #ef444430;">-${h.cantidad_retirada}</div>
               <button onclick="window.deleteProjectMaterial('${h.id}', '${dealId}')" style="background:transparent; border:none; color:var(--text-muted); cursor:pointer; padding:6px;" title="Borrar material retirado y devolver stock">
                   <i class="fa-solid fa-trash-can hover:text-red-500 transition-colors"></i>
               </button>
           </div>
        </div>
    `).join('');
}

export async function renderDetail(dealId) {
  const screen = document.getElementById('screen-detail');
  if (!screen) return;

  screen.innerHTML = `
    <div class="screen-header slide-in-left">
      <button class="back-btn" id="pd-back-btn"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg></button>
      <h2>Cargando...</h2>
    </div>
    <div style="padding:24px 16px">
      <div class="skeleton" style="height:100px;border-radius:16px;margin-bottom:16px"></div>
      <div class="skeleton" style="height:150px;border-radius:16px"></div>
    </div>
  `;

  const backBtn = document.getElementById('pd-back-btn');
  if (backBtn) backBtn.addEventListener('click', () => (window.returnFromDetail ? window.returnFromDetail() : navigate('dashboard')));

  try {
    const deal = await getDealById(dealId);
    const pipelines = await getAdminPipelines();
    const fasesAll = await getAdminFases();
    const allCampos = await getAdminCampos();
    const respuestas = await getRespuestasByProyecto(dealId);
    
    const pipeline = pipelines.find(p => p.id === deal.pipeline_id);
    const fases = fasesAll.filter(f => f.pipeline_id === pipeline.id).sort((a,b) => a.orden - b.orden);
    const curFidx = fases.findIndex(f => f.id === deal.fase_id);
    
    const dbMock = { Admin_Campos_Formulario: allCampos };

    await buildDetailView(screen, deal, pipeline, fases, curFidx, dbMock, respuestas);
  } catch (err) {
    showToast(err.message, 'error');
    console.error(err);
    const headerTitle = screen.querySelector('h2');
    if(headerTitle) headerTitle.textContent = 'Error';
  }
}

// Nombre del técnico según lo respondido en la fase o, si no hay, el del proyecto. '' = sin asignar
function nombreTecnico(valor, tecnicoId, usuarios) {
  const completo = (id) => { const u = id && (usuarios || []).find(x => String(x.id) === String(id).trim()); return u ? `${u.nombre || ''} ${u.apellido || ''}`.trim() : ''; };
  const texto = String(valor || '').trim();
  // Respuestas antiguas guardaron el nombre escrito en lugar del usuario
  const escrito = /^[\p{L}][\p{L} .'-]+$/u.test(texto) && !/^(no|n\/a|sin |ningun|completado|pendiente|undefined|null)/i.test(texto) ? texto : '';
  return completo(texto) || escrito || completo(tecnicoId);
}

async function buildDetailView(screen, deal, pipeline, fases, curFidx, db, respuestas = []) {
  const isCompleted = curFidx === -1;
  const currentFaseObj = isCompleted ? fases[fases.length - 1] : fases[curFidx];
  const currentUser = getCurrentUser();
  const roleStr = window.getUserRoles(currentUser).join(' ');
  const isAdmin = window.getUserRoles(currentUser).some(r => ['admin','administrador','ceo','desarrollador'].includes(r));
  const isResponsable = currentUser?.id === deal.responsable_id || currentUser?.id === deal.asignado_a || (Array.isArray(deal.colaboradores) && deal.colaboradores.some(c => c.id === currentUser?.id));
  const isAssigned = deal.asignado_a === currentUser?.id || deal.responsable_id === currentUser?.id || (Array.isArray(deal.tecnicos) && deal.tecnicos.some(t => t.id === currentUser?.id)) || (Array.isArray(deal.colaboradores) && deal.colaboradores.some(c => c.id === currentUser?.id));
  const isPM = ['project manager', 'manager de ventas', 'account manager', 'supervisión', 'supervisor', 'manager', 'oficina'].some(r => roleStr.includes(r));
  const isTecnico = roleStr.includes('técnico') || roleStr.includes('tecnico');
  let discusionArray = [];
  try { discusionArray = typeof deal.discusion === 'string' ? JSON.parse(deal.discusion || '[]') : (deal.discusion || []); } catch(e) { discusionArray = []; }
  const isMentionedInChat = discusionArray.some(msg => (msg.mentions || []).includes(String(currentUser?.id)));
  const canSeeChat = true; // El usuario siempre tiene acceso al chat si puede ver el proyecto
  // La tarjeta Resumen (contacto, fecha límite, descripción y colaboradores) solo la editan Admin y CEO
  const puedeEditarResumen = window.getUserRoles(currentUser).some(r => ['admin', 'administrador', 'ceo'].includes(r));
  const dbFull = getDB();
  const allWorkers = dbFull.Usuarios || [];

  // Resolve the assigned seller: prefer the client's vendedor_asignado_id (set from admin panel),
  // then fall back to the project's own asignado_a / responsable_id fields.
  const allClientes = dbFull.Clientes_Maestro || [];
  const linkedCliente = allClientes.find(c => String(c.id) === String(deal.cliente_id));
  const assigneeId = linkedCliente?.vendedor_asignado_id || deal.asignado_a || deal.responsable_id || deal.vendedor_id;
  const assigneeUser = allWorkers.find(w => String(w.id) === String(assigneeId));
  const assigneeName = assigneeUser ? `${assigneeUser.nombre} ${assigneeUser.apellido || ''}`.trim() : 'Sin asignar';

  const pdLapiz = (campo, nombre) => (puedeEditarResumen && linkedCliente ? ` <button type="button" class="pd-lapiz" data-editar="${campo}" aria-label="Editar ${nombre}"><i class="fa-solid fa-pen"></i></button>` : '');
  const colaboradores = Array.isArray(deal.colaboradores) ? deal.colaboradores : [];
  const obsHtml = colaboradores.map(o => {
      const oi = ((o.nombre || '?')[0]).toUpperCase();
      return `<div class="obs-avatar" title="${o.nombre}" style="width:28px;height:28px;border-radius:50%;background:${pipeline.color}20;display:flex;align-items:center;justify-content:center;font-size:0.7rem;font-weight:900;color:${pipeline.color};border:2px solid var(--bg);margin-left:-8px;overflow:hidden;">
        ${o.foto ? `<img src="${o.foto}" style="width:100%;height:100%;object-fit:cover;" />` : oi}
      </div>`;
  }).join('');

  const isWater = (pipeline.nombre || '').toLowerCase().includes('water');
  const hideUndo = isWater && (curFidx >= 4 || curFidx === -1);
  const showUndoBtn = (isAdmin || (isResponsable && curFidx === 0)) && !hideUndo;
  // Declinar aplicación: solo en la primera fase (Aprobación), administración o el representante
  const esRepCliente = String(linkedCliente?.vendedor_asignado_id || '').split(',').map(x => x.trim()).includes(String(currentUser?.id));
  const showDeclinarBtn = curFidx === 0 && deal.estado !== 'Declinado' && (isAdmin || isResponsable || esRepCliente);
  const showReactivarBtn = deal.estado === 'Declinado' && (isAdmin || isResponsable || esRepCliente);

  let allGlobalFiles = [];
  if (linkedCliente?.archivos) allGlobalFiles = allGlobalFiles.concat(linkedCliente.archivos);
  if (deal.archivos) allGlobalFiles = allGlobalFiles.concat(deal.archivos);
  
  // Documentos generados por plantillas / formularios: se buscan tanto en adjuntos_oficina
  // como en el nivel superior del cliente y del proyecto (cada plantilla guarda en un lugar distinto).
  const SYS_DOCS = [
      { keys: ['orden_trabajo_url'], name: 'Orden de Trabajo' },
      { keys: ['plantilla_pozo_url'], name: 'Especificaciones de Pozo' },
      { keys: ['confirmacion_instalacion_url'], name: 'Confirmación de Instalación' },
      { keys: ['extras_instalacion_url'], name: 'Extras de Instalación' },
      { keys: ['orden_instalacion_url'], name: 'Orden de Instalación' },
      { keys: ['contrato_water_url', 'contrato_solar_url', 'contrato_home_url', 'contrato_url'], name: 'Contrato Firmado' },
      { keys: ['app_url', 'credit_app_url'], name: 'Hoja de Aplicación' },
      { keys: ['recibo_url', 'recibo_vendedor_url', 'recibo_tecnico_url'], name: 'Recibo de Pago' },
      { keys: ['id_photo_url'], name: 'Identificación', type: 'image' },
      { keys: ['evidencia_credito_url'], name: 'Foto de evidencia - Aplicación de Crédito', type: 'image' },
      { keys: ['evidencia_orden_url'], name: 'Foto de evidencia - Orden de Trabajo', type: 'image' },
      { keys: ['evidencia_confirmacion_url'], name: 'Foto de evidencia - Confirmación de Instalación', type: 'image' },
  ];
  const isFileUrl = (v) => typeof v === 'string' && (v.startsWith('http') || v.startsWith('/api/') || v.startsWith('/uploads/'));
  const addSysFiles = (obj) => {
      if (!obj) return;
      const adj = (obj.adjuntos_oficina && !Array.isArray(obj.adjuntos_oficina)) ? obj.adjuntos_oficina : {};
      SYS_DOCS.forEach(doc => {
          doc.keys.forEach(k => {
              [adj[k], obj[k]].flatMap(v => (typeof v === 'string' && doc.name === 'Recibo de Pago' ? v.split(',').map(s => s.trim()) : [v])).forEach(u => {
                  if (isFileUrl(u)) allGlobalFiles.push({ url: u, name: doc.name, recibo: doc.name === 'Recibo de Pago', type: doc.type === 'image' ? 'image' : 'application/pdf' });
              });
          });
      });
  };
  addSysFiles(linkedCliente);
  addSysFiles(deal);

  // Cualquier archivo subido/generado en las fases del proyecto (respuestas con URL)
  const camposById = new Map((db.Admin_Campos_Formulario || []).map(c => [String(c.id), c]));
  // Documento principal que corresponde a un campo de archivo ('' = ninguno)
  const pdDocDeCampo = (c) => ({ 'Aplicación de Crédito': 'Hoja de Aplicación', 'Orden de Trabajo': 'Orden de Trabajo', Contrato: 'Contrato Firmado' }[c?.tipo]
      || (c?.tipo !== 'Archivo' ? '' : /contrato/i.test(c.etiqueta || '') ? 'Contrato Firmado'
          : /certificado de instalaci/i.test(fases.find(f => String(f.id) === String(c.fase_id))?.nombre || '') && !/extra|foto/i.test(c.etiqueta || '') ? 'Confirmación de Instalación' : ''));
  (respuestas || []).forEach(r => {
      let vals = [r.valor];
      if (typeof r.valor === 'string' && r.valor.trim().startsWith('[')) {
          try { const arr = JSON.parse(r.valor); if (Array.isArray(arr)) vals = arr.map(x => (x && typeof x === 'object') ? x.url : x); } catch (e) {}
      } else if (typeof r.valor === 'string' && r.valor.includes(',')) {
          // Campos con varios archivos (ej. Fotos de Instalación) guardan las URLs separadas por coma
          vals = r.valor.split(',').map(x => x.trim()).filter(Boolean);
      }
      const campo = camposById.get(String(r.campo_id));
      const fileVals = vals.filter(isFileUrl);
      fileVals.forEach((u, i) => {
          const principal = pdDocDeCampo(campo);
          let lbl = (u.toLowerCase().includes('pozo') ? 'Especificaciones de Pozo' : (principal || campo?.etiqueta || 'Archivo'));
          if (fileVals.length > 1 && !(principal && i === 0)) lbl += ' ' + (i + 1);
          allGlobalFiles.push({ url: u, name: lbl, campoId: r.campo_id });
      });
  });

  // Quitar duplicados por URL (el mismo PDF puede estar en cliente, proyecto y respuestas)
  const seenFileUrls = new Set();
  allGlobalFiles = allGlobalFiles.filter(f => {
      if (!f || typeof f.url !== 'string' || !f.url || seenFileUrls.has(f.url)) return false;
      seenFileUrls.add(f.url);
      return true;
  });

  const idFotoUrl = deal.id_photo || deal.foto_id || null;

  // ── Documentos: los principales con su estado y luego el resto ──
  const pdEscD = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pdPipLow = (pipeline.nombre || '').toLowerCase();
  // Especificaciones de Pozo solo cuenta como principal si el equipo es de pozo (o si ya existe el PDF)
  const pdEsPozo = !!linkedCliente?.adjuntos_oficina?.orden_trabajo_datos?.equipos?.aguaPozo
      || allGlobalFiles.some(f => f.name === 'Especificaciones de Pozo');
  const pdDocsClave = pdPipLow.includes('water')
      ? ['Hoja de Aplicación', 'Orden de Trabajo', ...(pdEsPozo ? ['Especificaciones de Pozo'] : []), 'Orden de Instalación', 'Contrato Firmado', 'Confirmación de Instalación']
      : pdPipLow.includes('solar') ? ['Hoja de Aplicación', 'Contrato Firmado'] : [];
  const pdDocIcono = (nombre) => {
      const n = (nombre || '').toLowerCase();
      if (n.includes('aplicaci')) return 'fa-file-invoice-dollar';
      if (n.includes('orden de instala')) return 'fa-screwdriver-wrench';
      if (n.includes('orden')) return 'fa-clipboard-list';
      if (n.includes('contrato')) return 'fa-file-signature';
      if (n.includes('confirmaci') || n.includes('certificado')) return 'fa-certificate';
      if (n.includes('pozo')) return 'fa-water';
      if (n.includes('recibo') || n.includes('comprobante')) return 'fa-receipt';
      if (n.includes('foto')) return 'fa-camera';
      if (n.includes('identifica') || n.includes(' id')) return 'fa-id-card';
      return 'fa-file-lines';
  };
  // "deal" trae además datos del cliente que no son columnas del proyecto: se guarda el proyecto original con el cambio
  const guardarProyecto = async (cambios) => {
      const fila = (getDB().Proyectos_Dinamicos || []).find(x => x.id === deal.id);
      if (!fila) throw new Error('Proyecto no encontrado');
      const antes = Object.fromEntries(Object.keys(cambios).map(k => [k, fila[k]]));
      const poner = (v) => Object.assign((getDB().Proyectos_Dinamicos || []).find(x => x.id === deal.id) || {}, v);
      try { await saveGranular('proyectos_dinamicos', [{ ...fila, ...cambios }]); } catch (e) { poner(antes); throw e; }
      poner(cambios);
      Object.assign(deal, cambios);
  };

  // Fase de asignación de técnico: en la barra de pasos se muestra el nombre del técnico en vez del estado
  const pdCamposTec = (db.Admin_Campos_Formulario || []).filter(c => c.tipo === 'Técnico');
  const pdFaseTec = fases.find(f => /asignaci/i.test(f.nombre || '') && /t[eé]cnic/i.test(f.nombre || ''))
      || fases.find(f => pdCamposTec.some(c => String(c.fase_id) === String(f.id)));
  const pdTecnico = pdFaseTec ? nombreTecnico(
      (respuestas || []).find(r => r.valor && pdCamposTec.some(c => String(c.fase_id) === String(pdFaseTec.id) && String(c.id) === String(r.campo_id)))?.valor,
      deal.tecnico_id, allWorkers) : '';

  // Borrar archivos: solo Admin y CEO, y solo lo subido (los documentos que genera el sistema no)
  const pdPuedeBorrar = window.getUserRoles(currentUser).some(r => ['admin', 'administrador', 'ceo'].includes(r));
  const pdBorrable = (f) => pdPuedeBorrar && !!(f.campoId || f.recibo);
  window._pdBorrarArchivo = (i) => { const f = allGlobalFiles[i]; if (f) window.deleteProjectDetailFile(deal.id, f.campoId || '', f.url); };
  const pdBtnBorrar = (f) => (pdBorrable(f) ? `<button type="button" class="pd-borrar" onclick="window._pdBorrarArchivo(${allGlobalFiles.indexOf(f)})" title="Eliminar" aria-label="Eliminar ${pdEscD(f.name)}"><i class="fa-solid fa-trash"></i></button>` : '');
  const pdFila = (file) => {
      const isPdf = file.url.toLowerCase().includes('.pdf') || file.type === 'application/pdf';
      const safeUrl = String(file.url).replace(/"/g, '&quot;');
      const thumb = isPdf
          ? `<span class="pd-doc-ico is-pdf"><i class="fa-solid ${pdDocIcono(file.name)}"></i></span>`
          : `<span class="pd-doc-ico is-img"><img src="${safeUrl}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('i'),{className:'fa-solid fa-image'}))"></span>`;
      return `<div class="pd-doc-fila"><a class="pd-doc" href="${safeUrl}" target="_blank" rel="noopener">${thumb}<span class="pd-doc-name">${pdEscD(file.name)}<small>${isPdf ? 'PDF' : 'Imagen'}</small></span><i class="fa-solid fa-arrow-up-right-from-square pd-doc-open"></i></a>${pdBtnBorrar(file)}</div>`;
  };
  const pdUsados = new Set();
  const pdClaveHtml = pdDocsClave.map(nombre => {
      const f = allGlobalFiles.find(x => x.name === nombre && !pdUsados.has(x.url));
      if (f) { pdUsados.add(f.url); return pdFila(f).replace('class="pd-doc"', 'class="pd-doc is-ok"'); }
      const dentro = `<span class="pd-doc-ico"><i class="fa-solid ${pdDocIcono(nombre)}"></i></span><span class="pd-doc-name">${pdEscD(nombre)}<small>Pendiente</small></span>`;
      // Admin y CEO lo suben desde aquí: abre la fase que lo pide, si ya se llegó a ella
      const fase = pdPuedeBorrar && fases.find((f, i) => (isCompleted || i <= curFidx) && (db.Admin_Campos_Formulario || []).some(c => String(c.fase_id) === String(f.id) && pdDocDeCampo(c) === nombre));
      if (fase) return `<button type="button" class="pd-doc is-falta" onclick="window._previewFase('${fase.id}','${encodeURIComponent(fase.nombre).replace(/'/g, '%27')}','${deal.id}')">${dentro}<span class="pd-doc-subir">Subir</span></button>`;
      return `<div class="pd-doc is-falta">${dentro}<i class="fa-regular fa-clock pd-doc-open"></i></div>`;
  }).join('');
  const pdOtros = allGlobalFiles.filter(f => !pdUsados.has(f.url));
  // Las fotos se agrupan por nombre ("Fotos de la Instalación 1..5" → una sola galería)
  const pdEsPdf = (f) => f.url.toLowerCase().includes('.pdf') || f.type === 'application/pdf';
  const pdOtrosPdf = pdOtros.filter(pdEsPdf);
  const pdGalerias = [];
  pdOtros.filter(f => !pdEsPdf(f)).forEach(f => {
      const titulo = String(f.name || 'Foto').replace(/\s+\d+$/, '').trim() || 'Foto';
      let g = pdGalerias.find(x => x.titulo === titulo);
      if (!g) { g = { titulo, fotos: [], archivos: [] }; pdGalerias.push(g); }
      g.fotos.push(f.url);
      g.archivos.push(f);
  });
  pdGalerias.forEach(g => { g.borrar = g.archivos.map(f => (pdBorrable(f) ? allGlobalFiles.indexOf(f) : -1)); });
  window._pdGalerias = pdGalerias;
  const pdGaleriaHtml = (g, gi) => {
      const muestra = g.fotos.slice(0, 4);
      const resto = g.fotos.length - muestra.length;
      // Con varias fotos se abre el visor para elegir cuál borrar
      const borrar = g.archivos.length === 1 ? pdBtnBorrar(g.archivos[0])
          : g.borrar.some(i => i >= 0) ? `<button type="button" class="pd-borrar" onclick="window._pdVerFotos(${gi}, 0)" title="Elegir foto para eliminar" aria-label="Elegir foto para eliminar"><i class="fa-solid fa-trash"></i></button>` : '';
      return `<div class="pd-galeria-caja"><button type="button" class="pd-galeria" onclick="window._pdVerFotos(${gi}, 0)" title="Ver ${pdEscD(g.titulo)}">
        <span class="pd-galeria-mosaico n${muestra.length}">
          ${muestra.map((u, i) => `<span><img src="${String(u).replace(/"/g, '&quot;')}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">${(i === muestra.length - 1 && resto > 0) ? `<b>+${resto}</b>` : ''}</span>`).join('')}
        </span>
        <span class="pd-galeria-txt"><strong>${pdEscD(g.titulo)}</strong><small>${g.fotos.length} foto${g.fotos.length === 1 ? '' : 's'}</small></span>
      </button>${borrar}</div>`;
  };
  const pdListos = pdDocsClave.length - (pdClaveHtml.match(/is-falta/g) || []).length;
  const pdDocumentosHtml = `
      <div class="pd-card slide-in-bottom" id="pd-documentos">
        <div class="pd-card-head">
          <div class="pd-card-title"><span class="pd-ico"><i class="fa-solid fa-folder-open"></i></span><div><h3>Documentos</h3><p>${pdDocsClave.length ? `${pdListos} de ${pdDocsClave.length} principales listos` : `${allGlobalFiles.length} archivo${allGlobalFiles.length === 1 ? '' : 's'}`}${pdGalerias.length ? ` · ${pdGalerias.reduce((n, g) => n + g.fotos.length, 0)} fotos` : ''}</p></div></div>
        </div>
        <div class="pd-card-body">
          ${pdDocsClave.length ? `<div class="pd-docs">${pdClaveHtml}</div>` : ''}
          ${pdOtrosPdf.length ? `${pdDocsClave.length ? '<div class="pd-docs-sub">Otros documentos</div>' : ''}<div class="pd-docs">${pdOtrosPdf.map(pdFila).join('')}</div>` : ''}
          ${pdGalerias.length ? `<div class="pd-docs-sub">Fotos</div><div class="pd-galerias">${pdGalerias.map(pdGaleriaHtml).join('')}</div>` : ''}
          ${!pdDocsClave.length && !pdOtros.length ? '<div class="pd-empty"><i class="fa-regular fa-folder-open"></i><span>Aún no hay documentos en este proyecto</span></div>' : ''}
        </div>
      </div>`;

  // ── Notas: cualquier campo cuyo nombre diga "nota", "observación" o "comentario"
  //    se detecta solo (aunque se haya creado a mano en el pipeline) ──
  const pdNotaRe = /nota|observaci|comentario/i;
  const pdNotaVacia = /^(sin respuesta|no provisto|no subido|n\/a|na|-+|\.+|ninguna?)$/i;
  const pdFaseOrden = new Map(fases.map((f, i) => [String(f.id), i]));
  const pdNotas = (respuestas || []).map(r => {
      const campo = camposById.get(String(r.campo_id));
      if (!campo || !pdNotaRe.test(campo.etiqueta || '')) return null;
      if (!pdFaseOrden.has(String(campo.fase_id))) return null;
      const txt = (r.valor == null ? '' : String(r.valor)).trim();
      if (!txt || pdNotaVacia.test(txt) || isFileUrl(txt)) return null;
      const fase = fases[pdFaseOrden.get(String(campo.fase_id))];
      return { id: r.id, fase: fase?.nombre || '', orden: pdFaseOrden.get(String(campo.fase_id)), etiqueta: campo.etiqueta, txt };
  }).filter(Boolean).sort((a, b) => a.orden - b.orden);
  const pdNotasHtml = pdNotas.length ? `
      <div class="pd-card slide-in-bottom" id="pd-notas">
        <div class="pd-card-head">
          <div class="pd-card-title"><span class="pd-ico"><i class="fa-solid fa-note-sticky"></i></span><div><h3>Notas</h3><p>${pdNotas.length} nota${pdNotas.length === 1 ? '' : 's'} del proceso</p></div></div>
        </div>
        <div class="pd-card-body">
          <div class="pd-notas">
            ${pdNotas.map(n => `
            <div class="pd-nota" data-nota="${pdEscD(n.id)}">
              <div class="pd-nota-head"><span class="pd-nota-fase">${pdEscD(n.fase)}</span>${/^notas?$/i.test((n.etiqueta || '').trim()) ? '' : `<small>${pdEscD(n.etiqueta)}</small>`}${pdPuedeBorrar ? '<button type="button" class="pd-lapiz" data-editar-nota aria-label="Editar nota"><i class="fa-solid fa-pen"></i></button>' : ''}</div>
              <p>${pdEscD(n.txt).replace(/\n/g, '<br>')}</p>
            </div>`).join('')}
          </div>
        </div>
      </div>` : '';

  // ── Datos para el encabezado tipo ficha ──
  const pdEsc =(v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pdTelDigits = String(deal.telefono || linkedCliente?.telefono || '').replace(/\D/g, '');
  const pdWa = pdTelDigits ? (pdTelDigits.length === 10 ? '1' + pdTelDigits : pdTelDigits) : '';
  const pdEmail = String(deal.email || linkedCliente?.email || '').trim().toLowerCase();
  const pdDir = String(deal.direccion || linkedCliente?.direccion || '').trim();
  const pdCiudad = (() => { const partes = pdDir.split(',').map(x => x.trim()).filter(Boolean); return partes.length >= 3 ? partes.slice(1, 3).join(', ') : ''; })();
  const pdCreado = deal.fecha ? new Date(deal.fecha) : null;
  const pdDias = pdCreado && !isNaN(pdCreado) ? Math.max(0, Math.floor((Date.now() - pdCreado.getTime()) / 86400000)) : null;
  const pdFaseNum = isCompleted ? fases.length : curFidx + 1;
  const pdPct = fases.length ? Math.round(((isCompleted ? fases.length : curFidx) / fases.length) * 100) : 0;
  const pdEstado = deal.estado === 'Declinado' ? 'Declinado' : isCompleted ? 'Completado' : (currentFaseObj?.nombre || '');
  const pdFmtFecha = (v) => { if (!v) return ''; const d = new Date(String(v).length <= 10 ? v + 'T12:00:00' : v); return isNaN(d) ? '' : `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`; };
  const pdHayMenu = showUndoBtn || showReactivarBtn || showDeclinarBtn;
  let pdChecklist = null;

  screen.innerHTML = `
    <div class="pd-page" style="--pc:${pipeline.color}">
    <header class="pd-hero slide-in-left">
      <div class="pd-hero-top">
        <button class="pd-back" id="pd-back-btn2" title="Volver"><i class="fa-solid fa-chevron-left"></i></button>
        <div class="pd-hero-id">
          <div class="pd-avatar">${pdEsc(((deal.nombre_cliente || '?').trim()[0] || '?').toUpperCase())}</div>
          <div class="pd-hero-text">
            <h2>${pdEsc(deal.nombre_cliente)}</h2>
            <div class="pd-hero-sub">
              ${pdTelDigits ? `<span><i class="fa-solid fa-phone"></i> ${pdEsc(deal.telefono || linkedCliente?.telefono)}</span>` : ''}
              ${pdCiudad ? `<span><i class="fa-solid fa-location-dot"></i> ${pdEsc(pdCiudad)}</span>` : ''}
              <span><i class="fa-solid fa-user-tie"></i> ${pdEsc(assigneeName)}</span>
              ${pdDias !== null ? `<span><i class="fa-regular fa-clock"></i> ${pdDias === 0 ? 'Creado hoy' : `Creado hace ${pdDias} día${pdDias === 1 ? '' : 's'}`}</span>` : ''}
              ${deal.tiene_problema ? `<span class="pd-chip is-alerta"><i class="fa-solid fa-triangle-exclamation"></i> Requiere atención</span>` : ''}
            </div>
          </div>
        </div>
        <div class="pd-hero-actions">
          <div class="pd-quick">
            ${pdWa ? `<a class="pd-quick-btn" href="https://wa.me/${pdWa}" target="_blank" rel="noopener" title="Escribir por WhatsApp"><i class="fa-brands fa-whatsapp"></i><span>WhatsApp</span></a>` : ''}
            ${pdDir ? `<a class="pd-quick-btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pdDir)}" target="_blank" rel="noopener" title="Ver en el mapa"><i class="fa-solid fa-map-location-dot"></i><span>Mapa</span></a>` : ''}
            ${linkedCliente ? `<button type="button" class="pd-quick-btn con-texto" id="pd-enviar-referido" title="Enviar enlace de referido por WhatsApp"><i class="fa-solid fa-user-group"></i><span>Enviar enlace de referido</span><b data-cuantos hidden style="padding:2px 8px;border-radius:99px;background:#fff;color:#00776f;font-size:.75rem;"></b></button>` : ''}
          </div>
          ${showReactivarBtn ? `<button id="pd-reactivar-btn" class="pd-btn-light"><i class="fa-solid fa-rotate-left"></i> <span class="hide-mobile">Reactivar aplicación</span></button>` : ''}
          <span class="pd-estado ${deal.estado === 'Declinado' ? 'is-declinado' : isCompleted ? 'is-ok' : ''}"><i class="fa-solid ${deal.estado === 'Declinado' ? 'fa-ban' : isCompleted ? 'fa-circle-check' : 'fa-flag'}"></i> ${pdEsc(pdEstado)}</span>
          ${(showUndoBtn || showDeclinarBtn) ? `
          <div class="pd-menu">
            <button class="pd-menu-btn" id="pd-menu-btn" title="Más acciones" aria-haspopup="true"><i class="fa-solid fa-ellipsis"></i></button>
            <div class="pd-menu-list" id="pd-menu-list" role="menu">
              ${showUndoBtn ? `<button id="pd-undo-project-btn" role="menuitem"><i class="fas fa-undo"></i> <span>Descartar proyecto</span></button>` : ''}
              ${showDeclinarBtn ? `<button id="pd-declinar-btn" role="menuitem" class="is-danger"><i class="fa-solid fa-ban"></i> <span>Declinar aplicación</span></button>` : ''}
            </div>
          </div>` : ''}
        </div>
      </div>
    </header>

    <div class="pd-progress slide-in-bottom">
      <div class="pd-progress-head">
        <div><strong>${isCompleted ? 'Todas las fases completadas' : `Fase ${pdFaseNum} de ${fases.length} · ${pdEsc(currentFaseObj?.nombre)}`}</strong></div>
        <span class="pd-progress-pct">${pdPct}%</span>
      </div>
      <div class="pd-progress-bar"><span style="width:${pdPct}%"></span></div>
      <div class="progress-steps pd-steps">
        ${fases.map((f, i) => {
          const isDone = isCompleted || i < curFidx;
          const isActive = !isCompleted && i === curFidx;
          const isClickable = isDone || isActive;
          
          let esperaFirma = false; // orden de trabajo enviada al cliente y sin firmar
          let btnText = isDone ? 'Completado (Ver)' : 'Ver';
          if (isClickable) {
              const rawPhaseCampos = (db.Admin_Campos_Formulario || []).filter(c => c.fase_id === f.id);
              const phaseCampos = [];
              const seenPhaseLabels = new Set();
              for (const c of rawPhaseCampos) {
                  const lbl = (c.etiqueta || '').toLowerCase().trim();
                  if (!seenPhaseLabels.has(lbl)) {
                      seenPhaseLabels.add(lbl);
                      phaseCampos.push(c);
                  }
              }

              // Determine local isCash / isZelleOrCheque for this phase
              let isCashLocal = false;
              let isZelleOrChequeLocal = false;
              const mPagoField = phaseCampos.find(pc => pc.etiqueta.toLowerCase().includes('método de pago') || pc.etiqueta.toLowerCase().includes('metodo de pago'));
              if (mPagoField) {
                  const mResp = respuestas.find(r => r.campo_id === mPagoField.id);
                  if (mResp && mResp.valor) {
                      const vLow = mResp.valor.trim().toLowerCase();
                      if (['cash', 'efectivo (cash)', 'zelle', 'cheque'].includes(vLow)) isCashLocal = true;
                      if (['zelle', 'cheque'].includes(vLow)) isZelleOrChequeLocal = true;
                  }
              }

              const isWater = (pipeline.nombre || '').toLowerCase().includes('water');
              const isAprobacionWater = isWater && (i === 0 || (f.nombre || '').toLowerCase().includes('aprobaci'));

              const requiredCampos = phaseCampos.filter(c => {
                  if (c.es_opcional) return false;
                  const lbl = (c.etiqueta || '').toLowerCase();
                  if (lbl.includes('pozo')) return false; // La plantilla de pozo es opcional

                  // Los campos de nota u observaciones son opcionales y no dejan la fase en Pending
                  if (lbl.includes('nota') || lbl.includes('observaci') || lbl.includes('comentario')) return false;

                  // Para la primera fase de Water (Aprobación), solo evaluamos la Aplicación de Crédito
                  if (isAprobacionWater) {
                      if (isCashLocal) return false;
                      return c.tipo === 'Aplicación de Crédito' || lbl.includes('aplicaci') || lbl.includes('credit');
                  }

                  if (isCashLocal && (lbl.includes('aprobación') || lbl.includes('aprobacion') || lbl.includes('financiera') || c.tipo === 'Aplicación de Crédito')) return false;
                  if (lbl.includes('comprobante') && !isZelleOrChequeLocal) return false;
                  return true;
              });

              // Check if they are filled (using the auto-affiliation logic for prospect templates fallback)
              const dbClient = linkedCliente;
              const cliMeta = dbClient?.adjuntos_oficina || {};
              const prefix = (pipeline.nombre || '').toLowerCase().includes('solar') ? 'solar' : 'water';

              let numRequiredFilled = 0;
              const filledFlags = [];
              for (const c of requiredCampos) {
                  const r = respuestas.find(resp => resp.campo_id === c.id);
                  let val = r ? r.valor : '';
                  const lbl = (c.etiqueta || '').toLowerCase();
                  const isWorkOrderField = c.tipo === 'Orden de Trabajo' || lbl.includes('orden de trabajo');

                  if (!val || val === 'No subido' || val === 'No provisto' || val === 'NO' || val === 'no') {
                      if (c.tipo === 'Aplicación de Crédito' || lbl.includes('aplicación') || lbl.includes('aplicacion') || lbl.includes('credit')) {
                          if (cliMeta.app_url || dbClient?.app_url || deal.app_url) val = cliMeta.app_url || dbClient?.app_url || deal.app_url;
                      } else if (isWorkOrderField) {
                          if (cliMeta.orden_trabajo_url || dbClient?.orden_trabajo_url || deal.orden_trabajo_url) {
                              val = cliMeta.orden_trabajo_url || dbClient?.orden_trabajo_url || deal.orden_trabajo_url;
                          }
                      } else if (c.tipo === 'Contrato' || lbl.includes('contrato')) {
                          if (cliMeta.contrato_url || cliMeta[`contrato_${prefix}_url`]) val = cliMeta[`contrato_${prefix}_url`] || cliMeta.contrato_url;
                      } else if (c.tipo?.includes('Recibo') || (lbl.includes('recibo') && !lbl.includes('comprobante'))) {
                          val = reciboDeFicha(cliMeta, lbl) || val;
                      }
                  }

                  if (isWorkOrderField) {
                      // Solo la Orden de Trabajo es obligatoria; si se respondió NO o no hay Orden de Trabajo real, queda PENDING
                      const hasOrderDoc = (val && (val.startsWith('http') || val.startsWith('/api/')) && !val.toLowerCase().includes('pozo')) || cliMeta.orden_trabajo_url || dbClient?.orden_trabajo_url || deal.orden_trabajo_url;
                      const okWo = !!(hasOrderDoc && val !== 'NO' && val !== 'no');
                      if (okWo) numRequiredFilled++;
                      const espera = !okWo && val === 'ESPERANDO_FIRMA';
                      if (espera) esperaFirma = true;
                      filledFlags.push({ label: c.etiqueta, ok: okWo, espera });
                  } else {
                      const okVal = !!(val && val !== 'No subido' && val !== 'No provisto');
                      if (okVal) numRequiredFilled++;
                      filledFlags.push({ label: c.etiqueta, ok: okVal });
                  }
              }

              if (isAprobacionWater) {
                  // En la fase de Aprobación de Water, solo queda Pending si NO hay aplicación de crédito completada
                  if (!isCashLocal) {
                      const hasCreditApp = !!(cliMeta.app_url || dbClient?.app_url || deal.app_url || respuestas.some(r => {
                          const fld = phaseCampos.find(pc => pc.id === r.campo_id);
                          const fldLbl = (fld?.etiqueta || '').toLowerCase();
                          return (fld?.tipo === 'Aplicación de Crédito' || fldLbl.includes('aplicaci') || fldLbl.includes('credit')) && r.valor && r.valor !== 'No subido' && r.valor !== 'No provisto';
                      }));
                      if (!hasCreditApp) {
                          btnText = 'Pending';
                      }
                      if (isActive) pdChecklist = [{ label: 'Aplicación de crédito', ok: hasCreditApp }];
                  } else if (isActive) {
                      pdChecklist = [{ label: 'Pago de contado: no necesita aplicación de crédito', ok: true }];
                  }
              } else {
                  if (requiredCampos.length > 0 && numRequiredFilled < requiredCampos.length) btnText = 'Pending';
                  if (isActive) pdChecklist = filledFlags;
              }
          }

          const esFaseTec = f === pdFaseTec;
          const isPend = esFaseTec ? isClickable && !pdTecnico : btnText === 'Pending';
          const etiquetaPaso = isPend && !(isActive && deal.estado === 'Declinado') ? (esperaFirma ? 'Esperando firma' : 'Pendiente') : esFaseTec ? pdEsc(pdTecnico) : isActive ? (deal.estado === 'Declinado' ? 'Declinado' : 'Actual') : 'Ver';
          return `
          <div class="progress-step pd-step ${isDone ? 'done' : isActive ? 'active' : ''} ${isPend ? 'pending' : ''} ${isClickable ? 'clickable' : ''}"
               data-fase-id="${f.id}" data-fase-nombre="${f.nombre}" data-fase-idx="${i}"
               title="${isClickable ? 'Ver detalles de esta fase' : 'Fase por venir'}"
               ${isClickable ? `onclick="window._previewFase('${f.id}','${encodeURIComponent(f.nombre)}','${deal.id}')"` : ''}>
            <div class="pd-step-dot">${isDone ? '<i class="fa-solid fa-check"></i>' : (i + 1)}${isPend ? '<span class="pd-step-alert"></span>' : ''}</div>
            <div class="pd-step-label">${f.nombre}</div>
            ${isClickable ? `<div class="pd-step-tag${esFaseTec && !isPend ? ' is-nombre' : ''}"${isActive && deal.estado === 'Declinado' ? ' style="background:rgba(239,68,68,.12);color:#ef4444"' : ''}>${etiquetaPaso}</div>` : ''}
          </div>`;
        }).join('')}
      </div>
    </div>

    <div class="pd-layout">
      <!-- Columna principal: siguiente paso + actividad -->
      <div class="pd-main">
        <div id="dynamic-action-section"></div>

        ${(pipeline.nombre || '').toLowerCase().includes('water') && currentFaseObj && currentFaseObj.nombre.toLowerCase().includes('instalaci') ? `
        <div class="pd-card slide-in-bottom">
          <div class="pd-card-head">
            <div class="pd-card-title"><span class="pd-ico"><i class="fa-solid fa-boxes-stacked"></i></span><div><h3>Materiales del proyecto</h3><p>Material retirado del inventario</p></div></div>
            <button class="pd-btn-soft" onclick="window.openInventoryCart('${deal.id}')"><i class="fa-solid fa-cart-plus"></i> Retirar material</button>
          </div>
          <div class="pd-card-body">
            <div id="project-inventory-list-${deal.id}" style="display:flex; flex-direction:column; gap:8px;">
              ${renderProjectInventory(deal.id)}
            </div>
          </div>
        </div>
        ` : ''}

        <!-- Actividad del proyecto (chat + historial) -->
        <div id="project-chat-card" class="pd-card pd-chat slide-in-bottom">
          <div class="pd-card-head">
            <div class="pd-card-title"><span class="pd-ico"><i class="fa-solid fa-comments"></i></span><div><h3>Chat del proyecto</h3><p>Mensajes del equipo sobre este proyecto</p></div></div>
            <label class="pd-flag" title="Marca el proyecto para que administración lo revise">
              <input type="checkbox" id="chk-has-issue" ${deal.tiene_problema ? 'checked' : ''}>
              <i class="fa-solid fa-triangle-exclamation"></i> Requiere atención
            </label>
          </div>
          <div id="discussion-list" class="pd-chat-list">
            ${renderDiscussion(deal.discusion, pipeline.color)}
          </div>
          <div class="pd-chat-input">
            <div id="chat-file-preview" style="display:none;"></div>
            <div class="pd-chat-row">
              <button type="button" class="pd-chat-clip" onclick="document.getElementById('chat-file-input').click()" title="Adjuntar archivo"><i class="fa-solid fa-paperclip"></i></button>
              <input type="file" id="chat-file-input" style="display:none" accept="image/*,.pdf,.doc,.docx" />
              <input type="text" id="discussion-input" placeholder="Escribe un mensaje… usa @ para mencionar" />
              <button id="btn-send-discussion" class="pd-chat-send" title="Enviar"><i class="fa-solid fa-paper-plane"></i></button>
            </div>
          </div>
        </div>
      </div>

      <!-- Columna lateral: documentos + resumen -->
      <aside class="pd-side">
        ${pdDocumentosHtml}
        ${pdNotasHtml}

        <div class="pd-card slide-in-bottom">
          <div class="pd-card-head">
            <div class="pd-card-title"><span class="pd-ico"><i class="fa-solid fa-address-card"></i></span><div><h3>Resumen</h3><p>Contacto y datos del proyecto</p></div></div>
            ${puedeEditarResumen && linkedCliente ? '<button id="btn-editar-resumen" class="pd-link-btn"><i class="fa-solid fa-pen"></i> Editar</button>' : ''}
          </div>
          <div class="pd-card-body">
            <div class="pd-info">
              <div class="pd-info-row"><i class="fa-solid fa-envelope"></i><div><small>Email</small>${pdEmail ? `<a href="mailto:${pdEsc(pdEmail)}">${pdEsc(pdEmail)}</a>` : '<span class="pd-vacio">Sin email</span>'}</div></div>
              <div class="pd-info-row"><i class="fa-solid fa-phone"></i><div><small>Teléfono</small>${pdTelDigits ? `<a href="tel:+${pdWa}">${pdEsc(deal.telefono || linkedCliente?.telefono)}</a>` : '<span class="pd-vacio">Sin teléfono</span>'}</div></div>
              <div class="pd-info-row"><i class="fa-solid fa-location-dot"></i><div><small>Dirección</small>${pdDir ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pdDir)}" target="_blank" rel="noopener">${pdEsc(pdDir)}</a>` : '<span class="pd-vacio">Sin dirección</span>'}</div></div>
              <div class="pd-info-row"><i class="fa-solid fa-id-card"></i><div><small>ID / Licencia de conducir</small>
                ${(deal.licencia && deal.licencia !== '-') ? `<span>${pdEsc(deal.licencia)}</span>` : (idFotoUrl ? '' : '<span class="pd-vacio">Sin ID adjunto</span>')}
                ${idFotoUrl ? `
                <div class="pd-ids">
                  ${[[idFotoUrl, 'Aplicante'], [deal.co_id_photo, 'Co-aplicante']].filter(x => x[0]).map(([u, lbl]) => `
                  <a href="${u}" target="_blank" title="Ver ID ${lbl}">
                    <img src="${u}" alt="ID ${lbl}" loading="lazy" onerror="this.style.display='none'">
                    <span>Ver ID${deal.co_id_photo ? ' ' + lbl : ''}</span>
                  </a>`).join('')}
                </div>` : ''}
              </div></div>
            </div>

            <div class="pd-sep"></div>

            <div class="pd-grid2">
              <div><small>Asignado a${puedeEditarResumen && linkedCliente ? ' <button type="button" id="btn-cambiar-rep" class="pd-lapiz" aria-label="Cambiar representante"><i class="fa-solid fa-pen"></i></button>' : ''}</small><span><i class="fa-solid fa-user-tie"></i> ${pdEsc(assigneeName)}</span></div>
              <div><small>Proyecto${pdLapiz('pipeline_id', 'proyecto')}</small><span><i class="fa-solid fa-circle" style="color:${pipeline.color};font-size:.5rem"></i> ${pdEsc(pipeline.nombre)}</span></div>
              <div><small>Creado el${pdLapiz('fecha', 'fecha de creación')}</small><span>${pdFmtFecha(deal.fecha) || '—'}</span></div>
              <div><small>Fecha límite</small>
                ${puedeEditarResumen
                  ? `<input type="text" id="pd-deadline-input" class="pd-fecha" inputmode="numeric" maxlength="10" placeholder="MM/DD/YYYY" value="${pdFmtFecha(deal.fecha_finalizacion ? deal.fecha_finalizacion.substring(0, 10) : '')}" />`
                  : `<span>${pdFmtFecha(deal.fecha_finalizacion ? deal.fecha_finalizacion.substring(0, 10) : '') || 'Sin definir'}</span>`}
              </div>
            </div>

            <div class="pd-desc"><small>Descripción${pdLapiz('descripcion', 'descripción')}</small>${deal.descripcion ? `<p>${pdEsc(deal.descripcion)}</p>` : '<span class="pd-vacio">Sin descripción</span>'}</div>

            <div class="pd-sep"></div>

            <div class="pd-colab">
              <div class="pd-colab-head">
                <small>Colaboradores</small>
                ${puedeEditarResumen ? `<button id="btn-manage-obs" class="pd-link-btn"><i class="fa-solid fa-user-plus"></i> Añadir</button>` : ''}
              </div>
              <div class="pd-colab-list">
                ${(puedeEditarResumen && colaboradores.length ? colaboradores.map(o => `
                <span class="pd-colab-item">${pdEsc(o.nombre || 'Sin nombre')}<button type="button" data-quitar-colab="${pdEsc(o.id)}" aria-label="Quitar a ${pdEsc(o.nombre || 'colaborador')}">&times;</button></span>`).join('') : obsHtml) || `<span class="pd-vacio">Nadie más en este proyecto todavía</span>`}
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
    </div>
  `;
  _pdChecklistActual = pdChecklist;
  // En celular: centrar la fase actual en la barra de pasos
  const pdStepsEl = screen.querySelector('.pd-steps');
  const pdActivo = pdStepsEl?.querySelector('.pd-step.active');
  if (pdStepsEl && pdActivo) pdStepsEl.scrollLeft = pdActivo.offsetLeft - (pdStepsEl.clientWidth - pdActivo.offsetWidth) / 2;

  const backBtn2 = document.getElementById('pd-back-btn2');
  if (backBtn2) backBtn2.addEventListener('click', () => (window.returnFromDetail ? window.returnFromDetail() : navigate('dashboard')));

  // Menú de acciones (Descartar / Declinar) para evitar toques accidentales
  const pdMenuBtn = document.getElementById('pd-menu-btn');
  const pdMenuList = document.getElementById('pd-menu-list');
  if (pdMenuBtn && pdMenuList) {
    pdMenuBtn.addEventListener('click', (e) => { e.stopPropagation(); pdMenuList.classList.toggle('open'); });
    document.addEventListener('click', function cerrarMenuPd(ev) {
      if (!document.body.contains(pdMenuList)) { document.removeEventListener('click', cerrarMenuPd); return; }
      if (!pdMenuList.contains(ev.target)) pdMenuList.classList.remove('open');
    });
  }
  const pdLista = document.getElementById('discussion-list');
  if (pdLista) pdLista.scrollTop = pdLista.scrollHeight;

  document.getElementById('pd-declinar-btn')?.addEventListener('click', async () => {
    const { declinarAplicacion } = await import('../components/declinar-aplicacion.js?v=1');
    const ok = await declinarAplicacion({ proyectoId: deal.id, nombreCliente: deal.nombre_cliente || linkedCliente?.nombre, db: getDB() });
    if (ok) navigate('clients');
  });
  document.getElementById('pd-reactivar-btn')?.addEventListener('click', async () => {
    const { reactivarAplicacion } = await import('../components/declinar-aplicacion.js?v=1');
    if (await reactivarAplicacion({ proyectoId: deal.id, db: getDB() })) renderDetail(deal.id);
  });

  const undoBtn = document.getElementById('pd-undo-project-btn');
  if (undoBtn) {
    undoBtn.addEventListener('click', async () => {
      const dbFullDb = getDB();
      const clientProjects = (dbFullDb.Proyectos_Dinamicos || []).filter(p => String(p.cliente_id) === String(deal.cliente_id));
      const isLastProject = clientProjects.length <= 1;
      
      const msg = isLastProject 
        ? '¿Estás seguro de que deseas descartar este proyecto por accidente?\\n\\nAl ser su único proyecto, el cliente volverá a ser un prospecto en tu Cartera de Clientes.'
        : '¿Estás seguro de que deseas descartar este proyecto?';

      if (!confirm(msg)) return;
      
      try {
        undoBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
        undoBtn.disabled = true;
        const { deleteAdminProject } = await import('../api.js');
        await deleteAdminProject(deal.id);
        const { showToast } = await import('../components/toast.js');
        showToast('Proyecto descartado. Regresó a prospecto.', 'success');
        navigate('clients'); // go back to clients
      } catch (err) {
        console.error(err);
        const { showToast } = await import('../components/toast.js');
        showToast('Error al descartar proyecto', 'error');
        undoBtn.innerHTML = '<i class="fas fa-undo"></i> <span>Descartar proyecto</span>';
        undoBtn.disabled = false;
      }
    });
  }

  // Guarda cambios del Resumen y los refleja en los datos ya cargados
  const guardarResumen = async (datos) => {
      const r = await fetch(`/api/proyectos/${encodeURIComponent(deal.id)}/resumen`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || `Error ${r.status}`);
      window.__rsLastLocalWrite = Date.now(); // que la sincronización de fondo no traiga la versión anterior
      const base = getDB();
      Object.assign((base.Clientes_Maestro || []).find(c => String(c.id) === String(deal.cliente_id)) || {}, out.cliente);
      Object.assign((base.Proyectos_Dinamicos || []).find(x => x.id === deal.id) || {}, out.proyecto);
  };
  // Notas: Admin y CEO las editan ahí mismo
  screen.querySelectorAll('[data-editar-nota]').forEach(b => b.addEventListener('click', () => {
      const caja = b.closest('.pd-nota');
      const nota = pdNotas.find(n => String(n.id) === caja.dataset.nota);
      if (!nota || caja.querySelector('form')) return;
      const p = caja.querySelector('p');
      const form = document.createElement('form');
      form.className = 'pd-nota-form';
      form.innerHTML = `<textarea rows="4" maxlength="5000" aria-label="Nota">${pdEsc(nota.txt)}</textarea>
        <div><button type="button">Cancelar</button><button type="submit">Guardar</button></div>`;
      const alternar = (editando) => { p.hidden = editando; b.style.visibility = editando ? 'hidden' : ''; };
      alternar(true);
      caja.appendChild(form);
      const area = form.querySelector('textarea');
      area.focus();
      form.querySelector('[type=button]').onclick = () => { form.remove(); alternar(false); };
      form.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (!area.value.trim() && !confirm('La nota está vacía. ¿Quieres borrarla?')) return;
          const btn = form.querySelector('[type=submit]');
          btn.disabled = true;
          try {
              const r = await fetch(`/api/proyectos/${encodeURIComponent(deal.id)}/notas/${encodeURIComponent(nota.id)}`, {
                  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto: area.value }),
              });
              const out = await r.json().catch(() => ({}));
              if (!r.ok) throw new Error(out.error || `Error ${r.status}`);
              window.__rsLastLocalWrite = Date.now(); // que la sincronización de fondo no traiga la versión anterior
              (getDB().Respuestas_Dinamicas || []).forEach(x => { if (String(x.id) === String(out.id)) x.valor = out.valor; });
              showToast(out.valor ? 'Nota actualizada' : 'Nota borrada', 'success');
              renderDetail(deal.id);
          } catch (err) { btn.disabled = false; showToast(err.message, 'error'); }
      });
  }));
  document.getElementById('pd-enviar-referido')?.addEventListener('click', () => import('../components/enviar-referido.js?v=3').then(m => m.abrirEnviarReferido(linkedCliente)));
  if (linkedCliente) import('../components/enviar-referido.js?v=3').then(m => m.contarReferidos(linkedCliente, document.querySelector('#pd-enviar-referido [data-cuantos]')));
  document.getElementById('btn-cambiar-rep')?.addEventListener('click', async () => {
      const { _abrirAsignarVendedor } = await import('./clients.js?v=45'); // misma versión que en app.js
      _abrirAsignarVendedor(linkedCliente, () => renderDetail(deal.id));
  });
  screen.querySelectorAll('[data-quitar-colab]').forEach(b => b.addEventListener('click', async () => {
      const quien = colaboradores.find(c => String(c.id) === b.dataset.quitarColab);
      if (!confirm(`¿Quitar a ${quien?.nombre || 'esta persona'} de este proyecto?`)) return;
      b.disabled = true;
      try {
          await guardarResumen({ quitarColaborador: b.dataset.quitarColab });
          showToast('Colaborador quitado', 'success');
          renderDetail(deal.id);
      } catch (err) { b.disabled = false; showToast(err.message, 'error'); }
  }));
  const abrirEditarResumen = (enfocar) => {
      const campos = [
          ['email', 'Email', 'email', linkedCliente.email],
          ['telefono', 'Teléfono', 'tel', linkedCliente.telefono],
          ['direccion', 'Dirección', 'text', linkedCliente.direccion],
          ['licencia', 'ID / Licencia de conducir', 'text', linkedCliente.licencia === '-' ? '' : linkedCliente.licencia],
          ['pipeline_id', 'Proyecto', 'select', deal.pipeline_id],
          ['fecha', 'Creado el', 'date', String(deal.fecha || '').slice(0, 10)],
          ['descripcion', 'Descripción', 'textarea', deal.descripcion],
      ].filter(([k]) => k in (['descripcion', 'pipeline_id', 'fecha'].includes(k) ? deal : linkedCliente));
      const div = document.createElement('div');
      div.id = 'pd-resumen-modal';
      div.innerHTML = `
        <form class="pd-resumen-caja" role="dialog" aria-modal="true" aria-label="Editar resumen" novalidate>
          <div class="pd-resumen-cab"><h3>Editar resumen</h3><button type="button" data-cerrar aria-label="Cerrar">&times;</button></div>
          ${campos.map(([k, t, tipo, v]) => `<label>${t}${tipo === 'textarea'
              ? `<textarea name="${k}" rows="3" maxlength="2000">${pdEsc(v)}</textarea>`
              : tipo === 'select' ? `<select name="${k}">${(dbFull.Admin_Pipelines || []).map(x => `<option value="${pdEsc(x.id)}" ${String(x.id) === String(v) ? 'selected' : ''}>${pdEsc(x.nombre)}</option>`).join('')}</select>`
              : `<input name="${k}" type="${tipo}" autocomplete="off" value="${pdEsc(v)}">`}</label>`).join('')}
          <div class="pd-resumen-pie"><button type="button" data-cerrar>Cancelar</button><button type="submit">Guardar</button></div>
        </form>`;
      document.body.appendChild(div);
      const form = div.querySelector('form');
      if (enfocar) form.elements[enfocar]?.focus();
      div.addEventListener('click', (e) => { if (e.target === div || e.target.closest('[data-cerrar]')) div.remove(); });
      form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const datos = Object.fromEntries(new FormData(form));
          if (datos.pipeline_id && String(datos.pipeline_id) !== String(deal.pipeline_id)) {
              const nuevo = (dbFull.Admin_Pipelines || []).find(x => String(x.id) === datos.pipeline_id);
              if (!confirm(`¿Pasar este proyecto de ${pipeline.nombre} a ${nuevo?.nombre}?\n\nEmpezará en la primera fase de ${nuevo?.nombre}. Lo llenado en las fases de ${pipeline.nombre} dejará de verse en el proyecto.`)) return;
          }
          const btn = form.querySelector('[type=submit]');
          btn.disabled = true;
          try {
              await guardarResumen(datos);
              div.remove();
              showToast('Resumen actualizado', 'success');
              renderDetail(deal.id);
          } catch (err) {
              btn.disabled = false;
              showToast(err.message, 'error');
          }
      });
  };
  document.getElementById('btn-editar-resumen')?.addEventListener('click', () => abrirEditarResumen());
  screen.querySelectorAll('[data-editar]').forEach(b => b.addEventListener('click', () => abrirEditarResumen(b.dataset.editar)));

  // Deadline logic
  const deadlineInput = document.getElementById('pd-deadline-input');
  if (deadlineInput && puedeEditarResumen) {
      const fmtMDY = (iso) => iso ? `${iso.substring(5, 7)}/${iso.substring(8, 10)}/${iso.substring(0, 4)}` : '';
      deadlineInput.addEventListener('input', () => {
          let d = deadlineInput.value.replace(/\D/g, '').slice(0, 8);
          if (d.length > 4) d = d.slice(0, 2) + '/' + d.slice(2, 4) + '/' + d.slice(4);
          else if (d.length > 2) d = d.slice(0, 2) + '/' + d.slice(2);
          deadlineInput.value = d;
      });
      deadlineInput.addEventListener('change', async (e) => {
          const txt = e.target.value.trim();
          const m = txt.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
          if (txt && !m) {
              showToast('Escribe la fecha como MM/DD/YYYY', 'error');
              e.target.value = deal.fecha_finalizacion ? fmtMDY(deal.fecha_finalizacion.substring(0, 10)) : '';
              return;
          }
          const newDate = m ? `${m[3]}-${m[1]}-${m[2]}` : '';
          try {
              await guardarProyecto({ fecha_finalizacion: newDate ? new Date(newDate + 'T12:00:00').toISOString() : null });
              
              const { showToast } = await import('../components/toast.js');
              showToast('Fecha límite actualizada', 'success');
              
              // Also sync kanban activity
              const { syncKanbanActivity } = await import('../api.js');
              syncKanbanActivity({
                  proyecto_id: deal.id,
                  evento: 'FECHA_LIMITE_ACTUALIZADA',
                  responsable_id: currentUser?.id,
                  fase_nombre: deal.etapa
              });
          } catch(err) {
              console.error(err);
              e.target.value = deal.fecha_finalizacion ? fmtMDY(deal.fecha_finalizacion.substring(0, 10)) : '';
              const { showToast } = await import('../components/toast.js');
              showToast('Error al actualizar: ' + err.message, 'error');
          }
      });
  }

  // Observers modal logic
  const btnManageObs = document.getElementById('btn-manage-obs');
  if (btnManageObs) {
      btnManageObs.addEventListener('click', () => {
          const div = document.createElement('div');
          div.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.5);display:flex;align-items:flex-end;justify-content:center;backdrop-filter:blur(4px);';
          
          const curObs = Array.isArray(deal.colaboradores) ? deal.colaboradores : [];
          const curIds = new Set(curObs.map(o=>o.id));
          const eligible = allWorkers.filter(w => w.id !== deal.responsable_id && !curIds.has(w.id) && !w.is_suspended);
          
          div.innerHTML = `
          <div style="background:var(--bg);width:100%;border-radius:24px 24px 0 0;padding:20px;max-height:80vh;display:flex;flex-direction:column;animation:slideInBottom 0.3s ease-out;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                  <h3 style="margin:0;font-size:1rem;font-weight:800;color:var(--text-primary);">Añadir colaborador</h3>
                  <button id="close-obs" style="background:none;border:none;font-size:1.5rem;color:var(--text-muted);">&times;</button>
              </div>
              <div style="overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:8px;padding-bottom:20px;">
                  ${eligible.length === 0 ? '<p style="text-align:center;color:var(--text-muted);font-size:0.8rem;padding:20px;">No hay más usuarios disponibles</p>' : ''}
                  ${eligible.map(w => `
                  <div class="obs-item" data-id="${w.id}" style="display:flex;align-items:center;justify-content:space-between;padding:12px;background:var(--surface-alt);border:1px solid var(--border);border-radius:12px;cursor:pointer;">
                      <div style="display:flex;align-items:center;gap:12px;">
                          <div style="width:36px;height:36px;border-radius:50%;background:${pipeline.color}15;color:${pipeline.color};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:0.8rem;">
                              ${w.foto ? `<img src="${w.foto}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">` : (w.nombre[0].toUpperCase())}
                          </div>
                          <div>
                              <div style="font-size:0.85rem;font-weight:700;color:var(--text-primary);">${w.nombre}</div>
                              <div style="font-size:0.7rem;color:var(--text-muted);">${window.getUserRoles(w).join(', ')}</div>
                          </div>
                      </div>
                      <button class="add-obs-btn" data-id="${w.id}" style="background:${pipeline.color}15;color:${pipeline.color};border:none;padding:6px 12px;border-radius:8px;font-size:0.7rem;font-weight:800;">Añadir</button>
                  </div>
                  `).join('')}
              </div>
          </div>`;
          document.body.appendChild(div);
          
          div.querySelector('#close-obs').onclick = () => div.remove();
          div.querySelectorAll('.add-obs-btn').forEach(btn => {
              btn.onclick = async () => {
                  const uid = btn.dataset.id;
                  const worker = allWorkers.find(x => x.id === uid);
                  if (worker) {
                      import('../api.js').then(async ({addObserver}) => {
                          try {
                              await addObserver(deal.id, worker);
                              showToast('colaborador añadido', 'success');
                              div.remove();
                              renderDetail(deal.id);
                          } catch(e) {
                              showToast('Error', 'error');
                          }
                      });
                  }
              };
          });
      });
  }

  // Handle Scroll to Chat from Notifications
  setTimeout(() => {
      if (localStorage.getItem('scroll_to_chat') === String(deal.id)) {
          localStorage.removeItem('scroll_to_chat');
          const chatCard = document.getElementById('project-chat-card');
          if (chatCard) {
              chatCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
              
              const originalShadow = chatCard.style.boxShadow;
              const originalBorder = chatCard.style.border;
              
              chatCard.style.transition = 'all 0.5s ease';
              chatCard.style.boxShadow = `0 0 20px ${pipeline.color}`;
              chatCard.style.border = `2px solid ${pipeline.color}`;
              
              setTimeout(() => {
                  chatCard.style.boxShadow = originalShadow;
                  chatCard.style.border = originalBorder;
              }, 2000);
              
              const input = document.getElementById('discussion-input');
              if (input) {
                  setTimeout(() => input.focus(), 600);
              }
          }
      }
  }, 400);

  // Discusión Interna Event Listeners
  const btnSend = document.getElementById('btn-send-discussion');
  const inputDisc = document.getElementById('discussion-input');
  const chkIssue = document.getElementById('chk-has-issue');
  let currentMentions = [];

  if (btnSend && inputDisc) {
      // Mentions Dropdown Logic
      const db = getDB();
      const allWorkers = db.Usuarios || window._cachedAdminWorkers || [];
      const mentionDropdown = document.createElement('div');
      mentionDropdown.className = 'mention-dropdown hidden';
      mentionDropdown.style.cssText = 'position: absolute; bottom: 100%; left: 0; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; max-height: 150px; overflow-y: auto; width: 220px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); z-index: 100; margin-bottom: 4px;';
      
      inputDisc.parentElement.style.position = 'relative';
      inputDisc.parentElement.appendChild(mentionDropdown);

      inputDisc.addEventListener('input', () => {
          const val = inputDisc.value;
          const lastWord = val.split(' ').pop();
          if (lastWord.startsWith('@')) {
              const query = lastWord.substring(1).toLowerCase();
              const matches = allWorkers.filter(w => {
                  const fullName = `${w.nombre} ${w.apellido || ''}`.trim().toLowerCase();
                  return fullName.includes(query);
              });
              if (matches.length > 0) {
                  mentionDropdown.innerHTML = matches.map(w => {
                      const fullName = `${w.nombre} ${w.apellido || ''}`.trim();
                      return `
                      <div class="mention-item" data-id="${w.id}" data-name="${fullName}" style="padding: 8px 12px; cursor: pointer; border-bottom: 1px solid var(--border); display: flex; align-items: center; gap: 8px; font-size: 0.8rem; transition: background 0.2s;" onmouseover="this.style.background='var(--surface-alt)'" onmouseout="this.style.background='transparent'">
                          <div style="width: 20px; height: 20px; border-radius: 50%; background: ${pipeline.color || 'var(--primary)'}; color: white; display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: bold;">${w.nombre.charAt(0)}</div>
                          <span style="color: var(--text-primary); font-weight: 600;">${fullName}</span>
                      </div>
                  `}).join('');
                  mentionDropdown.classList.remove('hidden');
                  
                  mentionDropdown.querySelectorAll('.mention-item').forEach(item => {
                      item.addEventListener('click', () => {
                          currentMentions.push(String(item.dataset.id));
                          const words = inputDisc.value.split(' ');
                          words.pop();
                          inputDisc.value = words.join(' ') + (words.length > 0 ? ' ' : '') + '@' + item.dataset.name + ' ';
                          mentionDropdown.classList.add('hidden');
                          inputDisc.focus();
                      });
                  });
              } else {
                  mentionDropdown.classList.add('hidden');
              }
          } else {
              mentionDropdown.classList.add('hidden');
          }
      });

      // Hide dropdown on blur (delayed to allow click)
      inputDisc.addEventListener('blur', () => {
          setTimeout(() => mentionDropdown.classList.add('hidden'), 200);
      });

      // Chat input file listener
      const chatFileInput = document.getElementById('chat-file-input');
      const chatFilePreview = document.getElementById('chat-file-preview');
      if (chatFileInput && chatFilePreview) {
          chatFileInput.addEventListener('change', (e) => {
              if (e.target.files && e.target.files.length > 0) {
                  chatFilePreview.textContent = e.target.files[0].name;
                  chatFilePreview.style.display = 'block';
              } else {
                  chatFilePreview.style.display = 'none';
              }
          });
      }

      const sendComment = async () => {
          const text = inputDisc.value.trim();
          const hasFile = chatFileInput && chatFileInput.files && chatFileInput.files.length > 0;
          
          if (!text && !hasFile) return;
          const user = getCurrentUser();
          
          let fileUrl = null;
          let fileName = null;
          
          if (hasFile) {
              const file = chatFileInput.files[0];
              fileName = file.name;
              try {
                  btnSend.innerHTML = '...';
                  fileUrl = await uploadFile(file, 'chat');
              } catch(e) {
                  console.error("Chat file upload error", e);
                  const { showToast } = await import('../components/toast.js');
                  showToast('Error subiendo archivo', 'error');
                  btnSend.innerHTML = `<i class="fa-solid fa-paper-plane text-sm"></i>`;
                  return;
              }
          }

          const comment = {
              type: 'user',
              user_id: user?.id,
              foto: user?.foto,
              user: user?.nombre || 'Usuario',
              text: text,
              fileUrl: fileUrl,
              fileName: fileName,
              mentions: [...new Set(currentMentions)],
              date: new Date().toISOString()
          };
          currentMentions = [];
          
          if (!deal.discusion) deal.discusion = [];
          if (typeof deal.discusion === 'string') {
              try { deal.discusion = JSON.parse(deal.discusion); } catch(e) { deal.discusion = []; }
          }
          
          deal.discusion.push(comment);
          deal.tiene_problema = chkIssue.checked;

          try {
              btnSend.innerHTML = '...';
              await guardarProyecto({ discusion: deal.discusion, tiene_problema: deal.tiene_problema });
              inputDisc.value = '';
              if (chatFileInput) chatFileInput.value = '';
              if (chatFilePreview) chatFilePreview.style.display = 'none';
              const list = document.getElementById('discussion-list');
              list.innerHTML = renderDiscussion(deal.discusion, pipeline.color);
              list.scrollTop = list.scrollHeight;
          } catch(e) {
              console.error("Save discussion error:", e);
              const { showToast } = await import('../components/toast.js');
              showToast('Error al guardar comentario: ' + e.message, 'error');
              deal.discusion.pop();
          } finally {
              btnSend.innerHTML = `<i class="fa-solid fa-paper-plane text-sm"></i>`;
          }

      };

      btnSend.addEventListener('click', sendComment);
      inputDisc.addEventListener('keypress', (e) => {
          if (e.key === 'Enter') sendComment();
      });
  }

  // Al marcar "Requiere atención" se escribe la nota y le llega por WhatsApp al representante
  const pedirNotaAtencion = () => {
      const div = document.createElement('div');
      div.id = 'pd-resumen-modal';
      div.innerHTML = `
        <form class="pd-resumen-caja" role="dialog" aria-modal="true" aria-label="Requiere atención">
          <div class="pd-resumen-cab"><h3>Requiere atención</h3><button type="button" data-cerrar aria-label="Cerrar">&times;</button></div>
          <p style="margin:0;font-size:.86rem;color:var(--text-muted);">${assigneeUser ? `Le llegará por WhatsApp a <b>${pdEsc(assigneeName)}</b> con el enlace del proyecto.` : 'Este cliente no tiene representante: el aviso llegará al grupo de administración.'}</p>
          <label>¿Qué necesita atención?<textarea name="nota" rows="4" maxlength="1000" placeholder="Escribe el mensaje..." required></textarea></label>
          <div class="pd-resumen-pie"><button type="button" data-cerrar>Cancelar</button><button type="submit">Enviar aviso</button></div>
        </form>`;
      document.body.appendChild(div);
      const form = div.querySelector('form');
      form.elements.nota.focus();
      div.addEventListener('click', (e) => { if (e.target.closest('[data-cerrar]')) div.remove(); });
      form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const nota = form.elements.nota.value.trim();
          if (!nota) { showToast('Escribe qué necesita atención', 'error'); return; }
          const btn = form.querySelector('[type=submit]');
          btn.disabled = true;
          btn.textContent = 'Enviando...';
          try {
              const r = await fetch(`/api/proyectos/${encodeURIComponent(deal.id)}/atencion`, {
                  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nota }),
              });
              const out = await r.json().catch(() => ({}));
              if (!r.ok) throw new Error(out.error || `Error ${r.status}`);
              window.__rsLastLocalWrite = Date.now(); // que la sincronización de fondo no traiga la versión anterior
              Object.assign((getDB().Proyectos_Dinamicos || []).find(x => x.id === deal.id) || {}, { tiene_problema: true, discusion: out.discusion });
              div.remove();
              out.avisos.forEach(a => {
                  if (a.enviado && a.directo) showToast(`Se le avisó por WhatsApp a ${a.nombre}`, 'success');
                  else if (a.enviado) showToast(a.nombre ? `${a.nombre} no tiene un teléfono válido: se avisó al grupo de administración` : 'Se avisó al grupo de administración', 'warning');
                  else showToast('Quedó marcado, pero el servicio de WhatsApp no respondió', 'error');
              });
              renderDetail(deal.id);
          } catch (err) {
              btn.disabled = false;
              btn.textContent = 'Enviar aviso';
              showToast(err.message, 'error');
          }
      });
  };

  if (chkIssue) {
      chkIssue.addEventListener('change', async () => {
          if (chkIssue.checked) {
              chkIssue.checked = false; // queda marcada al enviar la nota
              pedirNotaAtencion();
              return;
          }
          try {
              await guardarProyecto({ tiene_problema: false });
              showToast('Problema resuelto', 'success');
          } catch(e) {
              console.error("Save issue state error:", e);
              chkIssue.checked = !chkIssue.checked;
              showToast('Error al actualizar estado: ' + e.message, 'error');
          }
      });
  }

  await renderDynamicAction(deal, pipeline, fases, curFidx, db);
}

// ─── INVENTORY CART LOGIC ───────────────────────────────────
let cart = [];
let cartDealId = null;
let cartSelectedSede = 'orlando';

window.openInventoryCart = (dealId) => {
    cartDealId = dealId;
    cart = [];
    const modal = document.getElementById('modal-inventory-cart');
    if (!modal) return;
    modal.classList.remove('hidden');
    
    renderCartSedes();
    renderCartItems();
    updateCartUI();
    
    // Search listener
    const search = document.getElementById('cart-inv-search');
    search.value = '';
    search.oninput = () => renderCartItems(search.value.toLowerCase());
    
    // Confirm button
    const btnConfirm = document.getElementById('btn-confirm-cart');
    btnConfirm.onclick = async () => {
        if (cart.length === 0) return;
        btnConfirm.disabled = true;
        btnConfirm.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Procesando...';
        
        try {
            await processCartWithdrawal();
            modal.classList.add('hidden');
            // Refresh project inventory list
            const list = document.getElementById(`project-inventory-list-${cartDealId}`);
            if (list) list.innerHTML = renderProjectInventory(cartDealId);
            showToast('Retiro completado con éxito', 'success');
        } catch (e) {
            console.error(e);
            showToast('Error: ' + e.message, 'error');
        } finally {
            btnConfirm.disabled = false;
            btnConfirm.innerHTML = '<i class="fa-solid fa-truck-ramp-box"></i> Confirmar Retiro (<span id="cart-count">0</span>)';
        }
    };
};

function renderCartSedes() {
    const container = document.getElementById('cart-sede-filters');
    const sedes = ['orlando', 'miami', 'dallas', 'houston', 'austin', 'north_carolina', 'new_york', 'pensilvania'];
    container.innerHTML = sedes.map(s => `
        <button onclick="window.setCartSede('${s}')" class="sede-tab-btn px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${cartSelectedSede === s ? 'bg-tealAccent text-black' : 'bg-gray-100 dark:bg-white/5 text-gray-400'}" data-sede="${s}">
            ${s.replace(/_/g, ' ')}
        </button>
    `).join('');
}

window.setCartSede = (sede) => {
    cartSelectedSede = sede;
    renderCartSedes();
    renderCartItems();
};

function renderCartItems(query = '') {
    const container = document.getElementById('cart-inv-items');
    // Los mismos artículos que la pantalla Inventario (Water sale de la lista de precios)
    const filtered = inventarioDeSede(cartSelectedSede).filter(item =>
        !query || `${item.nombreItem || ''} ${item.codigoLista || ''} ${item.id}`.toLowerCase().includes(query));

    if (filtered.length === 0) {
        container.innerHTML = `<p class="text-center py-10 text-gray-400 text-xs italic">No hay artículos que coincidan</p>`;
        return;
    }

    container.innerHTML = filtered.map(item => {
        const inCart = cart.find(c => c.id === item.id);
        const qtyInCart = inCart ? inCart.qty : 0;
        
        return `
            <div class="bg-gray-50 dark:bg-white/[0.03] p-4 rounded-2xl border border-gray-100 dark:border-white/5 flex items-center justify-between group">
                <div class="flex-1 min-width-0">
                    <p class="text-[8px] font-black text-tealAccent uppercase opacity-60">${item.codigoLista || item.id}</p>
                    <p class="text-sm font-black text-gray-900 dark:text-white uppercase truncate">${item.nombreItem}</p>
                    <p class="text-[10px] text-gray-400 font-bold uppercase mt-1">Stock: ${item.stockActual} unidades</p>
                </div>
                <div class="flex items-center gap-3">
                    ${qtyInCart > 0 ? `
                        <button onclick="window.updateCartQty('${item.id}', -1)" class="w-8 h-8 rounded-lg bg-red-500/10 text-red-500 flex items-center justify-center">
                            <i class="fa-solid fa-minus text-xs"></i>
                        </button>
                        <span class="text-sm font-black text-gray-900 dark:text-white w-4 text-center">${qtyInCart}</span>
                    ` : ''}
                    <button onclick="window.updateCartQty('${item.id}', 1)" class="w-8 h-8 rounded-lg bg-tealAccent/10 text-tealAccent flex items-center justify-center" ${item.stockActual <= qtyInCart ? 'disabled opacity-30' : ''}>
                        <i class="fa-solid fa-plus text-xs"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

window.updateCartQty = (itemId, delta) => {
    const db = getDB();
    const item = (db.inventarioGlobal || []).find(i => i.id === itemId);
    if (!item) return;

    const idx = cart.findIndex(c => c.id === itemId);
    if (idx === -1 && delta > 0) {
        cart.push({ id: item.id, nombre: item.nombreItem, qty: 1, stock: item.stockActual });
    } else if (idx !== -1) {
        cart[idx].qty += delta;
        if (cart[idx].qty <= 0) cart.splice(idx, 1);
        else if (cart[idx].qty > item.stockActual) cart[idx].qty = item.stockActual;
    }
    
    renderCartItems(document.getElementById('cart-inv-search').value.toLowerCase());
    updateCartUI();
};

function updateCartUI() {
    const summary = document.getElementById('cart-summary');
    const emptyMsg = document.getElementById('cart-empty-msg');
    const countEl = document.getElementById('cart-count');
    const btn = document.getElementById('btn-confirm-cart');
    
    if (!summary || !countEl || !btn) return;

    const totalItems = cart.reduce((acc, curr) => acc + curr.qty, 0);
    countEl.textContent = totalItems;
    btn.disabled = cart.length === 0;

    if (cart.length === 0) {
        if (emptyMsg) emptyMsg.style.display = 'block';
        summary.querySelectorAll('.cart-item-row').forEach(r => r.remove());
    } else {
        if (emptyMsg) emptyMsg.style.display = 'none';
        summary.innerHTML = cart.map(c => `
            <div class="cart-item-row flex items-center justify-between bg-tealAccent/5 px-4 py-2 rounded-xl border border-tealAccent/10">
                <span class="text-[10px] font-black text-gray-900 dark:text-white uppercase truncate flex-1 mr-4">${c.nombre}</span>
                <span class="text-[11px] font-black text-tealAccent">x${c.qty}</span>
            </div>
        `).join('');
    }
}

async function processCartWithdrawal() {
    const db = getDB();
    const user = getCurrentUser();
    const proj = (db.Proyectos_Dinamicos || []).find(p => String(p.id) === String(cartDealId));
    if (!proj) throw new Error('Proyecto no encontrado');

    const client = (db.Clientes_Maestro || []).find(c => String(c.id) === String(proj.cliente_id));
    const clientName = client ? client.nombre : 'SIN CLIENTE';

    const userName = [user?.nombre, user?.apellido].filter(Boolean).join(' ') || user?.email || 'Técnico';
    const timestamp = new Date();
    
    // Determine project ecosystem from pipeline
    const pipelines = await getAdminPipelines();
    const pip = pipelines.find(p => String(p.id) === String(proj.pipeline_id));
    let projectEco = 'water';
    if (pip) {
        const name = (pip.nombre || '').toLowerCase();
        if (name.includes('solar')) projectEco = 'solar';
        else if (name.includes('home')) projectEco = 'home';
        else projectEco = 'water';
    }

    console.log(`[CART] Processing: Client=${clientName}, Eco=${projectEco}, Sede=${cartSelectedSede}`);
    
    const historyRecords = [];
    const stockUpdates = [];

    for (let i = 0; i < cart.length; i++) {
        const cartItem = cart[i];
        const invItem = (db.inventarioGlobal || []).find(item => item.id === cartItem.id);
        if (!invItem) continue;

        // Subtract stock locally
        invItem.stockActual -= cartItem.qty;
        stockUpdates.push(invItem);

        // Add history entry (with staggered timestamp to avoid onConflict: 'fecha' collisions)
        const entryTime = new Date(timestamp.getTime() + i * 10); 
        const historyEntry = {
            id: `hist_${entryTime.getTime()}_${Math.random().toString(36).slice(2,5)}`,
            fecha: entryTime.toISOString(),
            tecnico_nombre: userName,
            item_nombre: invItem.nombreItem,
            item_id: invItem.id,
            cantidad_retirada: cartItem.qty,
            sede: cartSelectedSede,
            ecosistema: projectEco, // Always use the project's ecosystem for history log visibility
            proyecto_id: cartDealId,
            cliente_nombre: clientName,
            tipo_movimiento: 'Salida (Proyecto)'
        };
        
        historyRecords.push(historyEntry);
        
        // Log to Kanban
        syncKanbanActivity({
            proyecto_id: cartDealId,
            evento: 'RETIRO_MATERIAL',
            campo_etiqueta: 'Inventario',
            archivo_nombre: `${cartItem.qty} x ${invItem.nombreItem}`,
            responsable_id: user?.id,
            fase_nombre: 'Materiales',
            skipSave: true
        });
    }

    // Map to Supabase column names (inventario_global uses nombre_item, locacion, stock_actual)
    const mappedStockUpdates = stockUpdates.map(item => ({
        id: item.id,
        nombre_item: item.nombreItem,
        locacion: item.locacion,
        ecosistema: item.ecosistema,
        category: item.category,
        medida: item.medida,
        boton: item.boton,
        color: item.color,
        stock_actual: item.stockActual,
        storage: item.storage,
        min_stock: item.minStock,
        price: item.price,
        image_url: item.imageUrl
    }));

    // Fast Granular saves
    const { saveGranular } = await import('../api.js');
    await saveGranular('inventario_global', mappedStockUpdates);
    await saveGranular('historial_inventario', historyRecords);

    // Update local cache for history since saveGranular might not handle 'historial_inventario' key perfectly for unshift
    if (!db.historialInventario) db.historialInventario = [];
    historyRecords.forEach(r => db.historialInventario.unshift(r));
    if (db.historialInventario.length > 500) db.historialInventario.length = 500;
}

window.deleteProjectMaterial = async (histId, dealId) => {
    if (!confirm('¿Estás seguro de que deseas eliminar este registro de retiro? El stock se devolverá al inventario.')) return;
    
    const db = getDB();
    const historial = db.historialInventario || [];
    const recordIndex = historial.findIndex(h => h.id === histId);
    if (recordIndex === -1) {
        showToast('Registro no encontrado', 'error');
        return;
    }
    
    const record = historial[recordIndex];
    const invItem = (db.inventarioGlobal || []).find(item => item.id === record.item_id);
    
    if (invItem) {
        // Return stock
        invItem.stockActual += record.cantidad_retirada;
        const mappedStockUpdate = {
            id: invItem.id,
            nombre_item: invItem.nombreItem,
            locacion: invItem.locacion,
            ecosistema: invItem.ecosistema,
            category: invItem.category,
            medida: invItem.medida,
            boton: invItem.boton,
            color: invItem.color,
            stock_actual: invItem.stockActual,
            storage: invItem.storage,
            min_stock: invItem.minStock,
            price: invItem.price,
            image_url: invItem.imageUrl
        };
        const { saveGranular } = await import('../api.js');
        await saveGranular('inventario_global', [mappedStockUpdate]);
    }
    
    // Remove from Supabase and local cache
    const { getSupabaseClient } = await import('../api.js');
    const supabase = getSupabaseClient();
    if (supabase) {
        await supabase.from('historial_inventario').delete().eq('id', histId);
    }
    
    historial.splice(recordIndex, 1);
    
    // Refresh project inventory list
    const list = document.getElementById(`project-inventory-list-${dealId}`);
    if (list) list.innerHTML = renderProjectInventory(dealId);
    showToast('Registro de retiro eliminado y stock devuelto', 'success');
};

async function renderDynamicAction(deal, pipeline, fases, curFidx, db) {
  const container = document.getElementById('dynamic-action-section');
  if (!container) return;
  
  if (curFidx === -1) {
    container.innerHTML = `
      <div class="pd-done slide-in-bottom">
        <div class="pd-done-top">
          <span class="pd-done-check"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg></span>
          <div class="pd-done-txt">
            <h2>¡Proyecto finalizado!</h2>
            <p>${pipeline.nombre || 'Todas las fases completadas'} · ${fases.length} de ${fases.length} fases · 100%</p>
          </div>
        </div>
        <div class="pd-done-foot">
          <span><i class="fa-regular fa-hand-pointer"></i> Toca los círculos del progreso para revisar cualquier fase.</span>
          <button type="button" class="pd-done-btn" onclick="window.appNavigate('dashboard')"><i class="fa-solid fa-arrow-left"></i> Volver al Dashboard</button>
        </div>
      </div>
    `;
    return;
  }

  // Aplicación declinada: se muestra el motivo en vez del formulario (se sigue con "Reactivar aplicación")
  if (deal.estado === 'Declinado') {
    const cli = (getDB().Clientes_Maestro || []).find(c => String(c.id) === String(deal.cliente_id));
    container.innerHTML = `
      <div class="pd-card slide-in-bottom">
        <div class="pd-card-head">
          <div class="pd-card-title"><span class="pd-ico" style="background:rgba(239,68,68,.12);color:#ef4444;"><i class="fa-solid fa-ban"></i></span><div><h3>Aplicación declinada</h3><p>El proyecto está detenido. Para continuar, usa "Reactivar aplicación".</p></div></div>
        </div>
        <div class="pd-card-body">
          <div style="background:rgba(239,68,68,.1);border-left:3px solid #ef4444;padding:12px;border-radius:8px;">
            <p style="font-size:.75rem;color:#ef4444;font-weight:800;margin:0 0 4px;text-transform:uppercase;">Motivo de declinación</p>
            <p id="pd-motivo-declinado" style="font-size:.9rem;margin:0;overflow-wrap:anywhere;"></p>
          </div>
        </div>
      </div>
    `;
    container.querySelector('#pd-motivo-declinado').textContent = cli?.motivo_declinado || 'Sin motivo especificado';
    return;
  }

  const actFase = fases[curFidx];
  const isLocked = deal.is_locked;
  const isWaterPipeline = (pipeline?.nombre || '').toLowerCase().includes('water');
  const allCampos = db.Admin_Campos_Formulario.filter(c => c.fase_id === actFase.id);
  const campos = [];
  const seenEtiquetas = new Set();
  for (const c of allCampos) {
      const etLower = (c.etiqueta || '').toLowerCase().trim();
      if (!seenEtiquetas.has(etLower)) {
          seenEtiquetas.add(etLower);
          campos.push(c);
      }
  }

  const existingResp = await getRespuestasByProyecto(deal.id);

  // Cash detection logic
  const metodoPagoField = campos.find(c => {
      const etLower = c.etiqueta.toLowerCase();
      return etLower === 'método de pago' || etLower === 'metodo de pago' || etLower === 'metodo pago' || etLower.includes('método de pago');
  });
  let isCash = false;
  let isMetodoPagoEmpty = false;
  let isZelleOrCheque = false;
  if (metodoPagoField) {
      const resp = existingResp.find(r => r.campo_id === metodoPagoField.id);
      if (!resp || !resp.valor || resp.valor.trim() === 'Elegir...' || resp.valor.trim() === 'Escoge una opción' || resp.valor.trim() === '') {
          isMetodoPagoEmpty = true;
      } else {
          const valLower = resp.valor.trim().toLowerCase();
          if (['cash', 'efectivo (cash)', 'zelle', 'cheque'].includes(valLower)) {
              isCash = true;
          }
          if (['zelle', 'cheque'].includes(valLower)) {
              isZelleOrCheque = true;
          }
      }
  }

  if (!campos.length) {
    const isWorkOrder = actFase.nombre.toLowerCase().includes('orden de trabajo');
    const isContract = actFase.nombre.toLowerCase().includes('contrato');
    const isCreditApp = actFase.nombre.toLowerCase().includes('aprobación') || actFase.nombre.toLowerCase().includes('crédito');
    
    const db = typeof getDB !== 'undefined' ? getDB() : null;
    const cliente = db?.Clientes_Maestro?.find(c => c.id === deal.cliente_id);
    const isCreditAppFilled = cliente?.adjuntos_oficina?.app_url ? true : false;

    container.innerHTML = `
      <div class="form-card slide-in-bottom" style="margin-top:24px; ${isLocked ? 'opacity:0.7; pointer-events:none; filter:grayscale(0.5)' : ''}">
        <div class="flex items-center gap-4 mb-4">
          <div class="bg-gray-100 text-gray-500 w-12 h-12 flex items-center justify-center rounded-full">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </div>
          <div>
            <h3 class="text-lg font-bold text-gray-800">${isLocked ? 'Fase Bloqueada' : (isWorkOrder ? 'Completar Orden de Trabajo' : isContract ? 'Completar Contrato' : (isCreditApp && !isCreditAppFilled) ? 'Completar Aplicación de Crédito' : 'Fase en espera')}</h3>
            <p class="text-sm text-gray-600">${isLocked ? `Corresponde a: ${deal.rol_fase}` : (isWorkOrder || isContract || (isCreditApp && !isCreditAppFilled) ? 'Ir a la sección correspondiente para llenarla.' : 'No hay acciones requeridas. Avanzar fase.')}</p>
          </div>
        </div>
        ${!isLocked && isWorkOrder ? `
          <button class="w-full text-white font-bold py-3 rounded-xl shadow-lg hover:opacity-90 transition-opacity mb-3" style="background:#0d9488" id="btn-go-work-order">
            Llenar Orden de Trabajo
          </button>
        ` : ''}
        ${!isLocked && isContract && !isWaterPipeline ? `
          <button class="w-full text-white font-bold py-3 rounded-xl shadow-lg hover:opacity-90 transition-opacity mb-3" style="background:#f59e0b" id="btn-go-contract">
            Llenar Contrato
          </button>
        ` : ''}
        ${!isLocked && isCreditApp && !isCash && !isCreditAppFilled ? `
          <button class="w-full text-white font-bold py-3 rounded-xl shadow-lg hover:opacity-90 transition-opacity mb-3" style="background:#0284c7" id="btn-go-credit">
            Llenar Aplicación de Crédito
          </button>
        ` : ''}
        ${!isLocked && isCreditApp && (isCash || isCreditAppFilled) ? `
          <button class="w-full text-white font-bold py-3 rounded-xl shadow-lg hover:opacity-90 transition-opacity mb-3" style="background:${pipeline.color};" id="btn-advance-empty-cash">
            Avanzar a la Siguiente Fase ${isCreditAppFilled ? '(App de Crédito completada)' : ''}
          </button>
        ` : ''}
        ${!isLocked && !isWorkOrder && (!isContract || isWaterPipeline) && (!isCreditApp || (isCreditApp && isCreditAppFilled)) ? `<button class="w-full text-white font-bold py-3 rounded-xl shadow-lg hover:opacity-90 transition-opacity" style="background:${pipeline.color};" id="btn-advance-empty">Avanzar a la Siguiente Fase</button>` : ''}
      </div>`;
      
    if (!isLocked) {
      if (isWorkOrder) {
        const btnGo = document.getElementById('btn-go-work-order');
        if (btnGo) {
          btnGo.addEventListener('click', () => {
             const iframe = document.getElementById('iframe-work-order');
             if (iframe) iframe.src = 'FORMULARIO-RENEW-WATER-main/index.html?tab=workorder&proyectoId=' + deal.id;
             if (window.appNavigate) window.appNavigate('work-order');
          });
        }
      }
      if (isContract && !isWaterPipeline) {
        const btnGoC = document.getElementById('btn-go-contract');
        if (btnGoC) {
          btnGoC.addEventListener('click', () => {
             const iframe = document.getElementById('iframe-contract-app');
             if (iframe) iframe.src = 'CONTRATO-RENEW-WATER/index.html?tab=contract&v=' + Date.now() + '&proyectoId=' + deal.id + '&pipeline=' + encodeURIComponent(pipeline.nombre);
             if (window.appNavigate) window.appNavigate('contract-app');
          });
        }
      }
      if (isCreditApp) {
        const btnGoCr = document.getElementById('btn-go-credit');
        if (btnGoCr) {
          btnGoCr.addEventListener('click', () => {
             const iframe = document.getElementById('iframe-credit-app');
             if (iframe) iframe.src = 'FORMULARIO-RENEW-WATER-main/index.html?tab=credit&proyectoId=' + deal.id;
             if (window.appNavigate) window.appNavigate('credit-app');
          });
        }
      }
      const btnEmpty = document.getElementById('btn-advance-empty');
      if (btnEmpty) btnEmpty.addEventListener('click', () => submitPhase(deal.id, {}, pipeline.nombre));
      const btnEmptyCash = document.getElementById('btn-advance-empty-cash');
      if (btnEmptyCash) btnEmptyCash.addEventListener('click', () => submitPhase(deal.id, {}, pipeline.nombre));
    }
    return;
  }

  const fileAnswers = {};

  const inputsHtml = campos.map(c => {
    let html = '';
    const disabledAttr = isLocked ? 'disabled' : '';
    const lockedStyle = isLocked ? 'opacity:0.6; cursor:not-allowed;' : '';
    
    const saved = existingResp.find(r => r.campo_id === c.id);
    let val = saved ? saved.valor : '';

    // Prospect Template Auto-Affiliation Logic
    if (!val || val === 'No subido' || val === 'No provisto') {
        const dbClient = (window.cachedDB?.Clientes_Maestro || []).find(client => String(client.id) === String(deal.cliente_id));
        const cliMeta = dbClient?.adjuntos_oficina || {};
        const lbl = (c.etiqueta || '').toLowerCase();
        
        if (c.tipo === 'Aplicación de Crédito' || lbl.includes('aplicación') || lbl.includes('aplicacion') || lbl.includes('credit')) {
            if (cliMeta.app_url) val = cliMeta.app_url;
        } else if (c.tipo === 'Orden de Trabajo' || lbl.includes('orden de trabajo') || lbl.includes('pozo')) {
            if (cliMeta.orden_trabajo_url || cliMeta.plantilla_pozo_url) val = cliMeta.orden_trabajo_url || cliMeta.plantilla_pozo_url;
        } else if (c.tipo === 'Contrato' || lbl.includes('contrato')) {
            const pip = window.cachedDB?.Admin_Pipelines?.find(p => p.id === deal.pipeline_id) || {};
            const prefix = (pip.nombre || '').toLowerCase().includes('solar') ? 'solar' : 'water';
            if (cliMeta.contrato_url || cliMeta[`contrato_${prefix}_url`]) val = cliMeta[`contrato_${prefix}_url`] || cliMeta.contrato_url;
        } else if (c.tipo?.includes('Recibo') || (lbl.includes('recibo') && !lbl.includes('comprobante'))) {
            val = reciboDeFicha(cliMeta, lbl) || val;
        }
    }

    const isFinanciera = (c.etiqueta || '').toLowerCase().includes('financiera');
    if(c.tipo === 'Desplegable' || isFinanciera) {
       let optionsStr = c.opciones || "";
       if (isFinanciera && !optionsStr.includes(',')) {
           optionsStr = "Time Investment, NewSpring Acceptance, Foundation Finance Company, RFFC Financial, Wisetack, Pinnacle Finance, FirstCredit, FIGURE, Home Run Financing, Ygrene";
       }
       const opts = optionsStr.split(',').map(o => {
         const optVal = o.trim();
         const isSelected = val === optVal ? 'selected' : '';
         return `<option value="${optVal}" ${isSelected}>${optVal}</option>`;
       }).join('');
       
       let onChangeLogic = '';
       if (c.etiqueta.toLowerCase().includes('método de pago') || c.etiqueta.toLowerCase().includes('metodo de pago')) {
           onChangeLogic = `onchange="
                const val = this.value;
                const db = window.getDB();
                if (!db.Respuestas_Dinamicas) db.Respuestas_Dinamicas = [];
                const exist = db.Respuestas_Dinamicas.find(r => r.campo_id === '${c.id}' && r.proyecto_id === '${deal.id}');
                if (exist) exist.valor = val;
                else db.Respuestas_Dinamicas.push({id: '${saved ? saved.id : Date.now().toString()}', proyecto_id: '${deal.id}', campo_id: '${c.id}', valor: val});
                
                if (window.appNavigate) window.appNavigate('detail', '${deal.id}');
           "`;
       }
       const labelLower = c.etiqueta.toLowerCase();
       const isThisMetodoPago = labelLower === 'método de pago' || labelLower === 'metodo de pago' || labelLower === 'metodo pago' || labelLower.includes('método de pago');
       let hideStyle = '';
       if (isMetodoPagoEmpty && !isThisMetodoPago) hideStyle = 'display:none;';
       else if (isCash && (labelLower.includes('aprobación') || labelLower.includes('aprobacion') || labelLower.includes('financiera'))) hideStyle = 'display:none;';
       
       html = `<div class="input-wrap select-wrap no-icon credit-dependent-field" style="${hideStyle}">
                 <select id="df_${c.id}" ${disabledAttr} style="${lockedStyle}" ${onChangeLogic}><option value="" ${!val ? 'selected' : ''}>Escoge una opción</option>${opts}</select>
               </div>`;
    } else if (c.tipo === 'Aplicación de Crédito') {
       const isDone = !!(val && val !== 'No subido' && val !== 'No provisto');
       html = `
        <div style="margin-bottom:16px; ${isCash ? 'display:none;' : ''}" class="credit-dependent-field">
          <label class="text-xs font-bold text-gray-500 uppercase tracking-widest block mb-2">${c.etiqueta}</label>
          ${isDone ? `
            <div style="background:#0284c715; border:1px solid #0284c740; border-radius:12px; padding:12px 16px; display:flex; align-items:center; gap:12px;">
              <div style="background:#0284c720; border-radius:50%; width:32px; height:32px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
              </div>
              <span style="color:#0284c7; font-size:0.85rem; font-weight:700;">Aplicación de Crédito Completada</span>
              ${val.startsWith('http') ? `<button onclick="window.open('${val}')" style="margin-left:auto; background:#0284c7; color:white; border:none; padding:4px 10px; border-radius:6px; font-size:0.7rem; font-weight:bold; cursor:pointer">Ver PDF</button>` : ''}
            </div>
          ` : `
            <button type="button" class="w-full text-white font-bold py-3 rounded-xl shadow-lg hover:opacity-90 transition-opacity" style="background:#0284c7" ${disabledAttr} onclick="
              const iframe = document.getElementById('iframe-credit-app');
              if (iframe) iframe.src = 'FORMULARIO-RENEW-WATER-main/index.html?tab=credit&proyectoId=${deal.id}';
              if (window.appNavigate) window.appNavigate('credit-app');
            ">
              Llenar Aplicación de Crédito
            </button>
          `}
          <input type="hidden" id="df_${c.id}" value="${val || 'Completado en Formulario Externo'}" />
        </div>
       `;
    } else if (c.tipo === 'Orden de Trabajo') {
        const dbClient = (window.cachedDB?.Clientes_Maestro || []).find(cli => String(cli.id) === String(deal.cliente_id));
        const cliMetadata = dbClient?.adjuntos_oficina || {};
        const ordenTrabajoUrl = (val && (val.startsWith('http') || val.startsWith('/api/')) && !val.toLowerCase().includes('pozo')) 
            ? val 
            : (cliMetadata.orden_trabajo_url || dbClient?.orden_trabajo_url || deal.orden_trabajo_url || null);
        const plantillaPozoUrl = cliMetadata.plantilla_pozo_url || dbClient?.plantilla_pozo_url || null;
        const hasRealOrder = !!ordenTrabajoUrl;

        let selectedChoice = '';
        if (hasRealOrder) {
            selectedChoice = 'SI';
        } else if (val === 'NO' || val === 'no') {
            selectedChoice = 'NO';
        } else if (val === 'SI' || val === 'si') {
            selectedChoice = 'SI';
        } else if (val === 'ESPERANDO_FIRMA') {
            selectedChoice = 'ESPERANDO_FIRMA';
        }

        html = `
         <div style="margin-bottom:16px;">
           <label class="text-xs font-bold text-gray-500 uppercase tracking-widest block mb-2">${c.etiqueta}</label>
           
           <div style="margin-bottom: 12px;">
             <label class="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">¿Se realizó la orden de trabajo?</label>
             <select id="wo-realizo-orden-${c.id}" class="w-full bg-gray-50 border border-gray-200 text-gray-700 text-sm rounded-xl focus:ring-[#0d9488] focus:border-[#0d9488] block p-3 font-medium transition-colors" ${disabledAttr} onchange="
                 const selVal = this.value;
                 const detectedBox = document.getElementById('wo-status-detected-${c.id}');
                 const missingBox = document.getElementById('wo-status-missing-${c.id}');
                 const noBox = document.getElementById('wo-status-no-${c.id}');
                 const hiddenInp = document.getElementById('df_${c.id}');
                 const hasOrder = ${hasRealOrder ? 'true' : 'false'};
                 const pdfUrl = '${ordenTrabajoUrl || ''}';

                 if (selVal === 'SI') {
                     if (noBox) noBox.style.display = 'none';
                     if (hasOrder) {
                         if (detectedBox) detectedBox.style.display = 'flex';
                         if (missingBox) missingBox.style.display = 'none';
                         if (hiddenInp) hiddenInp.value = pdfUrl || 'SI';
                     } else {
                         if (detectedBox) detectedBox.style.display = 'none';
                         if (missingBox) missingBox.style.display = 'block';
                         if (hiddenInp) hiddenInp.value = 'SI_SIN_DOC';
                     }
                 } else if (selVal === 'NO') {
                     if (detectedBox) detectedBox.style.display = 'none';
                     if (missingBox) missingBox.style.display = 'none';
                     if (noBox) noBox.style.display = 'block';
                     if (hiddenInp) hiddenInp.value = 'NO';
                 } else {
                     if (detectedBox) detectedBox.style.display = 'none';
                     if (missingBox) missingBox.style.display = 'none';
                     if (noBox) noBox.style.display = 'none';
                     if (hiddenInp) hiddenInp.value = selVal;
                 }
             ">
                 <option value="" disabled ${!selectedChoice ? 'selected' : ''}>Elegir...</option>
                 ${selectedChoice === 'ESPERANDO_FIRMA' ? '<option value="ESPERANDO_FIRMA" selected>Esperando la firma del cliente</option>' : ''}
                 <option value="SI" ${selectedChoice === 'SI' ? 'selected' : ''}>SI</option>
                 <option value="NO" ${selectedChoice === 'NO' ? 'selected' : ''}>NO</option>
             </select>
           </div>

           <!-- Estado SI: Detectada con éxito -->
           <div id="wo-status-detected-${c.id}" style="background:#0d948815; border:1px solid #0d948840; border-radius:12px; padding:12px 16px; display:${selectedChoice === 'SI' && hasRealOrder ? 'flex' : 'none'}; flex-direction:column; gap:10px; margin-top:8px;">
             <div style="display:flex; align-items:center; gap:12px; width:100%;">
               <div style="background:#0d948820; border-radius:50%; width:32px; height:32px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                 <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0d9488" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
               </div>
               <div>
                 <span style="color:#0d9488; font-size:0.85rem; font-weight:700; display:block;">Orden de Trabajo Detectada <span style="background:#0d948820; color:#0d9488; font-size:0.65rem; padding:1px 6px; border-radius:4px; margin-left:4px;">Obligatorio ✓</span></span>
                 <span style="color:#64748b; font-size:0.75rem;">Guardada en el perfil del cliente</span>
               </div>
               ${ordenTrabajoUrl ? `<button type="button" onclick="window.open('${ordenTrabajoUrl}')" style="margin-left:auto; background:#0d9488; color:white; border:none; padding:6px 12px; border-radius:8px; font-size:0.75rem; font-weight:bold; cursor:pointer">Ver PDF</button>` : ''}
             </div>

             ${plantillaPozoUrl ? `
               <div style="display:flex; align-items:center; gap:12px; width:100%; border-top:1px dashed #0d948830; padding-top:8px;">
                 <div style="background:#0284c720; border-radius:50%; width:28px; height:28px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                   <i class="fa-solid fa-water text-sky-600" style="font-size:12px;"></i>
                 </div>
                 <div>
                   <span style="color:#0284c7; font-size:0.8rem; font-weight:700; display:block;">Plantilla de Pozo <span style="background:#0284c720; color:#0284c7; font-size:0.65rem; padding:1px 6px; border-radius:4px; margin-left:4px;">Opcional ✓</span></span>
                 </div>
                 <button type="button" onclick="window.open('${plantillaPozoUrl}')" style="margin-left:auto; background:#0284c7; color:white; border:none; padding:4px 10px; border-radius:6px; font-size:0.7rem; font-weight:bold; cursor:pointer">Ver PDF Pozo</button>
               </div>
             ` : `
               <div style="display:flex; align-items:center; justify-content:space-between; width:100%; border-top:1px dashed #0d948830; padding-top:8px;">
                 <span style="font-size:0.72rem; color:#64748b;"><i class="fa-solid fa-circle-info text-sky-500 mr-1"></i> Plantilla de Pozo (Opcional): no requerida</span>
                 <button type="button" onclick="if (window.appNavigate) window.appNavigate('plantilla-pozo', '${deal.id}');" style="background:#0284c715; color:#0284c7; border:1px solid #0284c740; padding:4px 8px; border-radius:6px; font-size:0.68rem; font-weight:bold; cursor:pointer" ${disabledAttr}>+ Llenar Pozo (Opcional)</button>
               </div>
             `}
           </div>

           <!-- Estado SI: Advertencia de NO encontrada y accesos directos -->
           <div id="wo-status-missing-${c.id}" style="background:#fef3c7; border:1px solid #f59e0b40; border-radius:12px; padding:14px 16px; display:${selectedChoice === 'SI' && !hasRealOrder ? 'block' : 'none'}; margin-top:8px;">
             <div style="display:flex; align-items:center; gap:8px; color:#b45309; font-size:0.8rem; font-weight:800; margin-bottom:6px;">
               <i class="fa-solid fa-triangle-exclamation text-amber-500"></i>
               <span>Falta la Orden de Trabajo (Obligatoria)</span>
             </div>
             <p style="font-size:0.75rem; color:#78350f; margin:0 0 10px 0; line-height:1.4;">
               Seleccionaste que <strong>SI</strong> se realizó, pero aún no existe la <strong>Orden de Trabajo</strong> en el perfil del cliente. Es el único documento obligatorio para poder avanzar de fase (la de pozo es opcional):
             </p>
             <div style="display:flex; flex-direction:column; gap:8px;">
                 <button type="button" class="w-full text-white font-bold py-2.5 rounded-xl shadow hover:opacity-90 transition-opacity" style="background:#0d9488; font-size:0.8rem; display:flex; align-items:center; justify-content:center; gap:8px;" onclick="const iframe = document.getElementById('iframe-work-order'); if (iframe) iframe.src = 'FORMULARIO-RENEW-WATER-main/index.html?tab=workorder&proyectoId=${deal.id}'; if (window.appNavigate) window.appNavigate('work-order');" ${disabledAttr}>
                   <i class="fa-solid fa-wrench"></i> Llenar Orden de Trabajo <span style="background:rgba(255,255,255,0.25); padding:1px 6px; border-radius:4px; font-size:0.65rem; font-weight:800; text-transform:uppercase;">Obligatorio</span>
                 </button>
                 <button type="button" class="w-full text-sky-700 font-bold py-2 rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 transition-colors" style="font-size:0.8rem; display:flex; align-items:center; justify-content:center; gap:8px;" onclick="if (window.appNavigate) window.appNavigate('plantilla-pozo', '${deal.id}');" ${disabledAttr}>
                   <i class="fa-solid fa-water"></i> Llenar Plantilla de Pozo <span style="color:#64748b; font-size:0.65rem; font-weight:normal;">(Opcional)</span>
                 </button>
             </div>
           </div>

           <!-- Estado NO: Información de que quedará PENDING -->
           <div id="wo-status-no-${c.id}" style="background:#f1f5f9; border:1px solid #cbd5e1; border-radius:12px; padding:10px 14px; display:${selectedChoice === 'NO' ? 'block' : 'none'}; margin-top:8px;">
             <p style="font-size:0.75rem; color:#475569; margin:0; display:flex; align-items:center; gap:6px;">
               <i class="fa-solid fa-circle-info text-blue-500"></i>
               <span>Puedes avanzar a la siguiente fase, pero esta etapa quedará registrada como <strong>Pending</strong>.</span>
             </p>
           </div>

           <input type="hidden" id="df_${c.id}" value="${hasRealOrder ? ordenTrabajoUrl : (['NO', 'ESPERANDO_FIRMA'].includes(selectedChoice) ? selectedChoice : '')}" />
         </div>
        `;
    } else if (c.tipo === 'Contrato') {
        const pip = db.Admin_Pipelines?.find(p => p.id === deal.pipeline_id) || {};
        const isWater = (pip.nombre || pipeline?.nombre || '').toLowerCase().includes('water');
        const prefix = (pip.nombre || '').toLowerCase().includes('solar') ? 'solar' : 'water';
        
        // Check both project responses and client metadata
        const hasProjectResp = !!(val && val !== 'No subido' && val !== 'No provisto');
        const hasClientMetadata = !!(deal[`contrato_${prefix}_url`] || deal.contrato_url);
        const isDone = hasProjectResp || hasClientMetadata;
        const finalUrl = hasProjectResp ? val : (deal[`contrato_${prefix}_url`] || deal.contrato_url);

        html = `
         <div style="margin-bottom:16px;">
           <label class="text-xs font-bold text-gray-500 uppercase tracking-widest block mb-2">${c.etiqueta}</label>
           ${isDone ? `
             <div style="background:#f59e0b15; border:1px solid #f59e0b40; border-radius:12px; padding:12px 16px; display:flex; align-items:center; gap:12px;">
               <div style="background:#f59e0b20; border-radius:50%; width:32px; height:32px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                 <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
               </div>
               <span style="color:#f59e0b; font-size:0.85rem; font-weight:700;">Contrato Firmado y Guardado</span>
               ${(finalUrl && finalUrl.startsWith('http')) ? `<button onclick="window.open('${finalUrl}')" style="margin-left:auto; background:#f59e0b; color:white; border:none; padding:4px 10px; border-radius:6px; font-size:0.7rem; font-weight:bold; cursor:pointer">Ver PDF</button>` : ''}
             </div>
           ` : (isWater ? '' : `
             <button type="button" class="w-full text-white font-bold py-3 rounded-xl shadow-lg hover:opacity-90 transition-opacity" style="background:#f59e0b" ${disabledAttr} onclick="
               const iframe = document.getElementById('iframe-contract-app');
               if (iframe) iframe.src = 'CONTRATO-RENEW-WATER/index.html?tab=contract&v=${Date.now()}&proyectoId=${deal.id}&pipeline=${encodeURIComponent(pipeline.nombre)}';
               if (window.appNavigate) window.appNavigate('contract-app');
             ">
               Llenar Contrato
             </button>
            `)}
           <input type="hidden" id="df_${c.id}" value="${val || 'Completado en Formulario Externo'}" />
         </div>
        `;
    } else if (c.tipo === 'Archivo') {
       let textLabel = ((c.etiqueta || "").toLowerCase().includes('subir') ? c.etiqueta : `Subir ${c.etiqueta}`) + (c.es_opcional ? ' (Opcional)' : '');

       // A field is "done" if it has a previously saved value (any format: base64 or URL)
       const hasFile = !!(val && val !== 'No subido' && val !== 'No provisto' && (val.startsWith('data:') || val.startsWith('http') || val.startsWith('/api/') || val.includes('Recibo privado')));
       if (hasFile) fileAnswers[c.id] = val;

       // Also auto-fill from client's id_photo for ID photo fields
       const etiqLower = (c.etiqueta || '').toLowerCase();
       const isIdField = etiqLower.includes('foto id') || etiqLower.includes('id del cliente')
                      || etiqLower.includes('licencia de conducir') || etiqLower.includes('foto del cliente');
       if (!hasFile && isIdField && deal.id_photo) {
           fileAnswers[c.id] = deal.id_photo;
       }

       const isDone = hasFile || !!(fileAnswers[c.id]);
       
       let firstVal = (fileAnswers[c.id] || val);
       let valCount = 1;
       if (firstVal && firstVal.includes(',')) {
           const parts = firstVal.split(',').map(s=>s.trim()).filter(s=>s);
           if (parts.length > 0) {
               firstVal = parts[0];
               valCount = parts.length;
           }
       }

       const isImage = firstVal && (firstVal.startsWith('data:image') || firstVal.match(/\.(jpg|jpeg|png|gif|webp|svg)/i));
       const donePhotoSrc = isDone && isImage ? firstVal : (deal.id_photo?.startsWith('data:image') ? deal.id_photo : null);

       if (isDone) {
         // Render gallery of thumbnails and allow adding more
         const parts = (fileAnswers[c.id] || val || '').split(',').map(s=>s.trim()).filter(s=>s && s !== 'No subido' && s !== 'No provisto' && s !== 'Recibo privado');
         
         const thumbnailsHtml = parts.map((fUrl, i) => {
             const isImg = fUrl.startsWith('data:image') || fUrl.match(/\.(jpg|jpeg|png|gif|webp|svg)/i);
             const safeLabel = (c.etiqueta || '').replace(/'/g, "\\'");
             return `
               <div class="group relative rounded-lg border border-gray-200 overflow-hidden bg-gray-50 flex items-center justify-center" style="width: 48px; height: 48px; flex-shrink: 0;">
                 ${isImg
                   ? `<img src="${fUrl}" class="w-full h-full object-cover" />`
                   : `<i class="fas fa-file-pdf text-red-400 text-xl"></i>`
                 }
                 <button onclick="event.preventDefault(); event.stopPropagation(); if(typeof window.openFilePreview === 'function') { window.openFilePreview('${c.id}', '${safeLabel}', { valor: '${fUrl}' }); } else { window.open('${fUrl}', '_blank'); }" class="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                   <i class="fas ${isImg ? 'fa-eye' : 'fa-download'} text-white text-xs"></i>
                 </button>
                 <button onclick="event.preventDefault(); event.stopPropagation(); window.deleteProjectDetailFile('${deal.id}', '${c.id}', '${fUrl}');" style="position:absolute; top:-2px; right:-2px; background:#ef4444; color:white; border:none; border-radius:50%; width:16px; height:16px; display:flex; align-items:center; justify-content:center; cursor:pointer; box-shadow:0 1px 2px rgba(0,0,0,0.2);"><i class="fas fa-times" style="font-size:8px;"></i></button>
               </div>
             `;
         }).join('');

         html = `
          <div class="upload-area has-file" id="ubox_${c.id}"
               style="margin-bottom:16px;display:block;border-color:${pipeline.color};background:${pipeline.color}15;padding:12px 16px;position:relative;border-radius:12px;">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">
              <div style="flex:1;min-width:0;">
                <p style="font-size:0.7rem;font-weight:800;text-transform:uppercase;color:${pipeline.color};letter-spacing:0.05em;margin:0;">${parts.length > 1 ? parts.length + ' Archivos Cargados' : 'Archivo Cargado'}</p>
                <p style="font-size:0.7rem;color:var(--text-muted);margin:0;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.etiqueta}</p>
              </div>
              ${!isLocked ? `
              <label for="df_${c.id}" style="background:${pipeline.color}; color:white; padding:6px 12px; border-radius:8px; font-size:0.7rem; font-weight:800; cursor:pointer; text-transform:uppercase; display:flex; align-items:center; gap:6px;">
                <i class="fas fa-plus"></i> Añadir
              </label>
              <input type="file" id="df_${c.id}" accept="image/*,.pdf" multiple style="display:none" ${disabledAttr}/>
              ` : ''}
            </div>
            
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
               ${thumbnailsHtml}
               ${val && val.includes('Recibo privado') ? `<p style="font-size:0.75rem;color:var(--text-muted);margin:0;"><i class="fa-solid fa-lock"></i> Recibo subido (privado)</p>` : ''}
            </div>
            <p id="ulbl_${c.id}" style="display:none;"></p>
          </div>
         `;
       } else {
         // OPEN: field not yet filled — show normal upload button
         html = `
          <label class="upload-area ${isLocked ? 'locked-upload' : ''}" id="ubox_${c.id}"
                 for="df_${c.id}"
                 style="margin-bottom:16px;cursor:${isLocked ? 'not-allowed' : 'pointer'};display:block;${lockedStyle}">
            <input type="file" id="df_${c.id}" accept="image/*,.pdf" multiple style="display:none" ${disabledAttr}/>
            <div class="upload-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
                <line x1="12" y1="18" x2="12" y2="12"/>
                <polyline points="9 15 12 12 15 15"/>
              </svg>
            </div>
            <p id="ulbl_${c.id}" style="font-size:0.75rem;font-weight:600;">${isLocked ? 'Lectura bloqueada' : textLabel}</p>
          </label>
         `;
       }
     } else if (c.tipo === 'Recibo Vendedor' || c.tipo === 'Recibo Representante' || c.tipo === 'Recibo Tecnico') {
        const isRepresentante = c.tipo === 'Recibo Vendedor' || c.tipo === 'Recibo Representante';
        const recColor   = isRepresentante ? '#3b82f6' : '#10b981';
       const isDone = !!(val && val !== 'No subido' && val !== 'No provisto');
       html = `
         <div style="margin-bottom:16px;" id="recibo-wrap-${c.id}">
           <label class="text-xs font-bold text-gray-500 uppercase tracking-widest block mb-2">${c.etiqueta}</label>
           ${isDone ? `
             <div style="background:${recColor}15;border:1px solid ${recColor}40;border-radius:12px;padding:12px 16px;display:flex;align-items:center;gap:12px;">
               <div style="background:${recColor}20;border-radius:50%;width:32px;height:32px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                 <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${recColor}" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
               </div>
               <span style="color:${recColor};font-size:0.85rem;font-weight:700;">Recibo Completado <i class="fa-solid fa-check text-green-500"></i></span>
                               <button onclick="${val && (val.startsWith('http') || val.startsWith('/api/')) ? `window.open('${val}','_blank')` : `window._abrirReciboModal('${c.id}','${c.tipo}','${deal.id}')`}" style="margin-left:auto;background:${recColor};color:white;border:none;padding:4px 10px;border-radius:6px;font-size:0.7rem;font-weight:bold;cursor:pointer;">${val && (val.startsWith('http') || val.startsWith('/api/')) ? '<i class="fa-solid fa-eye"></i>️ Ver PDF' : 'Ver'}</button>
             </div>
           ` : `
             <button type="button" onclick="window._abrirReciboModal('${c.id}','${c.tipo}','${deal.id}')"
               style="width:100%;background:${recColor};color:white;border:none;padding:14px;border-radius:12px;font-size:0.9rem;font-weight:800;cursor:pointer;box-shadow:0 4px 16px ${recColor}30;" ${disabledAttr}>
               ${isRepresentante ? '<i class="fa-solid fa-money-bill"></i> Llenar Recibo de Pago – Representante de Ventas' : '<i class="fa-solid fa-wrench"></i> Llenar Recibo de Instalación – Técnico'}
             </button>
           `}
           <input type="hidden" id="df_${c.id}" value="${val || ''}"/>
         </div>
       `;
     } else if (c.tipo === 'Técnico') {
       // Cargar técnicos desde la DB
       const allUsers = getDB()?.Usuarios || [];
       const technicians = allUsers.filter(w => window.getUserRoles(w).some(r => /t[eé]cn[io]co/i.test(r)));
       const opts = technicians.map(w => {
         const name = `${w.nombre} ${w.apellido || ''}`.trim();
         return `<option value="${w.id}" ${val === w.id ? 'selected' : ''}>${name}</option>`;
       }).join('');
       html = `
         <div class="input-wrap select-wrap no-icon">
           <select id="df_${c.id}" ${disabledAttr} style="${lockedStyle}; width:100%; padding:12px 14px; border-radius:12px; font-size:0.9rem; font-weight:600; background:var(--surface-alt); border:1px solid var(--border); color:var(--text-primary); appearance:none;">
             <option value="" ${!val ? 'selected' : ''}>Escoger Técnico...</option>
             ${opts}
           </select>
         </div>
       `;
     } else if (usaRango(c)) {
        html = htmlFechaRango(`df_${c.id}`, val, { disabled: isLocked, estilo: `${lockedStyle}; min-width:0; padding:12px 14px; border-radius:12px; font-size:0.9rem; font-weight:600; background:var(--surface-alt); border:1px solid var(--border); color:var(--text-primary)` });
     } else if (c.tipo === 'FechaHora' || c.tipo === 'Fecha y Hora') {
        // Si antes solo se guardó el día, se propone las 9:00 am para no perder la fecha
        const fechaHoraVal = /^\d{4}-\d{2}-\d{2}$/.test(val || '') ? `${val}T09:00` : (val || '');
        html = `
          <div class="input-wrap no-icon">
            <input type="datetime-local" id="df_${c.id}" value="${fechaHoraVal}" ${disabledAttr}
                   style="${lockedStyle}; width:100%; padding:12px 14px; border-radius:12px; font-size:0.9rem; font-weight:600; background:var(--surface-alt); border:1px solid var(--border); color:var(--text-primary);"
                   onclick="this.showPicker ? this.showPicker() : ''">
          </div>
        `;
     } else if (c.tipo === 'Fecha') {
        const dateVal = (val || '').includes('T') ? val.split('T')[0] : (val || '');
        html = `
          <div class="input-wrap no-icon">
            <input type="date" id="df_${c.id}" value="${dateVal}" ${disabledAttr}
                   style="${lockedStyle}; width:100%; padding:12px 14px; border-radius:12px; font-size:0.9rem; font-weight:600; background:var(--surface-alt); border:1px solid var(--border); color:var(--text-primary);"
                   onclick="this.showPicker ? this.showPicker() : ''">
          </div>
        `;
     } else {
       html = `<div class="input-wrap no-icon"><input type="${c.tipo==='Número'?'number':'text'}" id="df_${c.id}" class="w-full" placeholder="${c.etiqueta}..." value="${val}" ${disabledAttr} style="${lockedStyle}"></div>`;
     }
     
     const labelLower = c.etiqueta.toLowerCase();
     const isThisMetodoPago = labelLower === 'método de pago' || labelLower === 'metodo de pago' || labelLower === 'metodo pago' || labelLower.includes('método de pago');
     
     let isHidden = false;
     if (isMetodoPagoEmpty && !isThisMetodoPago) {
         isHidden = true;
     } else if (isCash && (labelLower.includes('aprobación') || labelLower.includes('aprobacion') || labelLower.includes('financiera') || c.tipo === 'Aplicación de Crédito')) {
         isHidden = true;
     } else if (labelLower.includes('comprobante de pago') && !isZelleOrCheque) {
         isHidden = true;
     }
     
     const hideWrapperStr = isHidden ? 'display:none;' : '';
     
     let displayLabel = c.etiqueta;
     if (labelLower.includes('instalaci') && labelLower.includes('hora')) {
         displayLabel = 'Fecha de Instalación';
     }
     
     if (c.tipo === 'Archivo' || c.tipo === 'Aplicación de Crédito' || c.tipo === 'Contrato' || c.tipo === 'Orden de Trabajo') {
         return `<div style="${hideWrapperStr}">${html}</div>`;
     } else {
         return `<div class="field-group" style="${hideWrapperStr}"><label>${displayLabel} ${c.es_opcional ? '<span style="text-transform:none; font-weight:normal; font-style:italic; font-size:0.85em; color:var(--text-muted);">(Opcional)</span>' : ''}</label>${html}</div>`;
     }
  }).join('');

  const requiredCampos = campos.filter(c => !c.es_opcional);
  const numRequiredFilled = existingResp.filter(r => requiredCampos.some(c => c.id === r.campo_id) && r.valor && r.valor !== "No subido" && r.valor !== "No provisto").length;
  // USER REQUEST: Always allow advancing phase in the app, even with missing fields
  const isComplete = true;

  // Force special buttons if phase name matches but they are not in campos
  const actNomLower = actFase.nombre.toLowerCase();
  const isCreditAppPhase = actNomLower.includes('aprobación') || actNomLower.includes('crédito');
  const isWorkOrderPhase = actNomLower.includes('orden de trabajo');
  const isContractPhase = actNomLower.includes('contrato');

  const hasCreditField = campos.some(c => c.tipo === 'Aplicación de Crédito');
  const hasWorkOrderField = campos.some(c => c.tipo === 'Orden de Trabajo');
  const hasContractField = campos.some(c => c.tipo === 'Contrato');
  
  let extraHtml = '';
  if (!isLocked) {
      const dbInstance = typeof getDB !== 'undefined' ? getDB() : null;
      const clienteLocal = dbInstance?.Clientes_Maestro?.find(c => c.id === deal.cliente_id);
      const isAppFilledLocal = clienteLocal?.adjuntos_oficina?.app_url ? true : false;
      
      if (isCreditAppPhase && !hasCreditField && !isCash && !isMetodoPagoEmpty) {
          const isDone = isAppFilledLocal || existingResp.some(r => r.valor && (r.valor.startsWith('http') || r.valor.startsWith('/api/')) && (db.Admin_Campos_Formulario.find(c => c.id === r.campo_id)?.tipo === 'Aplicación de Crédito'));
          if (!isDone) {
            extraHtml += `
              <div style="margin-top:16px; padding-top:16px; border-top:1px dashed #e2e8f0;">
                <p class="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Acción Requerida para ${actFase.nombre}</p>
                <button type="button" class="w-full text-white font-bold py-3 rounded-xl shadow-lg hover:opacity-90 transition-opacity" style="background:#0284c7" onclick="
                  const iframe = document.getElementById('iframe-credit-app');
                  if (iframe) iframe.src = 'FORMULARIO-RENEW-WATER-main/index.html?tab=credit&proyectoId=${deal.id}';
                  if (window.appNavigate) window.appNavigate('credit-app');
                ">
                  Llenar Aplicación de Crédito
                </button>
              </div>
            `;
          }
      }
      if (isWorkOrderPhase && !hasWorkOrderField) {
          const dbClient = (window.cachedDB?.Clientes_Maestro || []).find(cli => String(cli.id) === String(deal.cliente_id));
          const cliMetadata = dbClient?.adjuntos_oficina || {};
          const ordenTrabajoUrl = cliMetadata.orden_trabajo_url || dbClient?.orden_trabajo_url || deal.orden_trabajo_url || null;
          const plantillaPozoUrl = cliMetadata.plantilla_pozo_url || dbClient?.plantilla_pozo_url || null;
          const hasRealOrder = !!ordenTrabajoUrl;

          extraHtml += `
            <div style="margin-top:16px; padding-top:16px; border-top:1px dashed #e2e8f0;">
              <p class="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Acción Requerida para ${actFase.nombre}</p>
              <div class="field-group" style="margin-bottom: 12px;">
                  <label class="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">¿Se realizó la orden de trabajo?</label>
                  <div class="input-wrap select-wrap no-icon">
                      <select id="wo-realizo-orden-extra" onchange="
                          const selVal = this.value;
                          const detectedBox = document.getElementById('wo-status-detected-extra');
                          const missingBox = document.getElementById('wo-status-missing-extra');
                          const noBox = document.getElementById('wo-status-no-extra');
                          const hiddenInp = document.getElementById('df_wo_extra');
                          const hasOrder = ${hasRealOrder ? 'true' : 'false'};
                          const pdfUrl = '${ordenTrabajoUrl || ''}';

                          if (selVal === 'SI') {
                              if (noBox) noBox.style.display = 'none';
                              if (hasOrder) {
                                  if (detectedBox) detectedBox.style.display = 'flex';
                                  if (missingBox) missingBox.style.display = 'none';
                                  if (hiddenInp) hiddenInp.value = pdfUrl || 'SI';
                              } else {
                                  if (detectedBox) detectedBox.style.display = 'none';
                                  if (missingBox) missingBox.style.display = 'block';
                                  if (hiddenInp) hiddenInp.value = 'SI_SIN_DOC';
                              }
                          } else if (selVal === 'NO') {
                              if (detectedBox) detectedBox.style.display = 'none';
                              if (missingBox) missingBox.style.display = 'none';
                              if (noBox) noBox.style.display = 'block';
                              if (hiddenInp) hiddenInp.value = 'NO';
                          } else {
                              if (detectedBox) detectedBox.style.display = 'none';
                              if (missingBox) missingBox.style.display = 'none';
                              if (noBox) noBox.style.display = 'none';
                              if (hiddenInp) hiddenInp.value = '';
                          }
                      ">
                          <option value="" disabled ${!hasRealOrder ? 'selected' : ''}>Elegir...</option>
                          <option value="SI" ${hasRealOrder ? 'selected' : ''}>SI</option>
                          <option value="NO">NO</option>
                      </select>
                  </div>
              </div>

              <!-- Estado SI: Detectada -->
              <div id="wo-status-detected-extra" style="background:#0d948815; border:1px solid #0d948840; border-radius:12px; padding:12px 16px; display:${hasRealOrder ? 'flex' : 'none'}; flex-direction:column; gap:10px; margin-top:8px;">
                <div style="display:flex; align-items:center; gap:12px; width:100%;">
                  <div style="background:#0d948820; border-radius:50%; width:32px; height:32px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0d9488" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
                  </div>
                  <div>
                    <span style="color:#0d9488; font-size:0.85rem; font-weight:700; display:block;">Orden de Trabajo Detectada <span style="background:#0d948820; color:#0d9488; font-size:0.65rem; padding:1px 6px; border-radius:4px; margin-left:4px;">Obligatorio ✓</span></span>
                    <span style="color:#64748b; font-size:0.75rem;">Guardada en el perfil del cliente</span>
                  </div>
                  ${ordenTrabajoUrl ? `<button type="button" onclick="window.open('${ordenTrabajoUrl}')" style="margin-left:auto; background:#0d9488; color:white; border:none; padding:6px 12px; border-radius:8px; font-size:0.75rem; font-weight:bold; cursor:pointer">Ver PDF</button>` : ''}
                </div>

                ${plantillaPozoUrl ? `
                  <div style="display:flex; align-items:center; gap:12px; width:100%; border-top:1px dashed #0d948830; padding-top:8px;">
                    <div style="background:#0284c720; border-radius:50%; width:28px; height:28px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                      <i class="fa-solid fa-water text-sky-600" style="font-size:12px;"></i>
                    </div>
                    <div>
                      <span style="color:#0284c7; font-size:0.8rem; font-weight:700; display:block;">Plantilla de Pozo <span style="background:#0284c720; color:#0284c7; font-size:0.65rem; padding:1px 6px; border-radius:4px; margin-left:4px;">Opcional ✓</span></span>
                    </div>
                    <button type="button" onclick="window.open('${plantillaPozoUrl}')" style="margin-left:auto; background:#0284c7; color:white; border:none; padding:4px 10px; border-radius:6px; font-size:0.7rem; font-weight:bold; cursor:pointer">Ver PDF Pozo</button>
                  </div>
                ` : `
                  <div style="display:flex; align-items:center; justify-content:space-between; width:100%; border-top:1px dashed #0d948830; padding-top:8px;">
                    <span style="font-size:0.72rem; color:#64748b;"><i class="fa-solid fa-circle-info text-sky-500 mr-1"></i> Plantilla de Pozo (Opcional): no requerida</span>
                    <button type="button" onclick="if (window.appNavigate) window.appNavigate('plantilla-pozo', '${deal.id}');" style="background:#0284c715; color:#0284c7; border:1px solid #0284c740; padding:4px 8px; border-radius:6px; font-size:0.68rem; font-weight:bold; cursor:pointer">+ Llenar Pozo (Opcional)</button>
                  </div>
                `}
              </div>

              <!-- Estado SI: Advertencia de NO encontrada -->
              <div id="wo-status-missing-extra" style="background:#fef3c7; border:1px solid #f59e0b40; border-radius:12px; padding:14px 16px; display:none; margin-top:8px;">
                <div style="display:flex; align-items:center; gap:8px; color:#b45309; font-size:0.8rem; font-weight:800; margin-bottom:6px;">
                  <i class="fa-solid fa-triangle-exclamation text-amber-500"></i>
                  <span>Falta la Orden de Trabajo (Obligatoria)</span>
                </div>
                <p style="font-size:0.75rem; color:#78350f; margin:0 0 10px 0; line-height:1.4;">
                  Seleccionaste que <strong>SI</strong> se realizó, pero aún no existe la <strong>Orden de Trabajo</strong> en el perfil del cliente. Es el único documento obligatorio para poder avanzar de fase (la de pozo es opcional):
                </p>
                <div style="display:flex; flex-direction:column; gap:8px;">
                    <button type="button" class="w-full text-white font-bold py-2.5 rounded-xl shadow hover:opacity-90 transition-opacity" style="background:#0d9488; font-size:0.8rem; display:flex; align-items:center; justify-content:center; gap:8px;" onclick="const iframe = document.getElementById('iframe-work-order'); if (iframe) iframe.src = 'FORMULARIO-RENEW-WATER-main/index.html?tab=workorder&proyectoId=${deal.id}'; if (window.appNavigate) window.appNavigate('work-order');">
                      <i class="fa-solid fa-wrench"></i> Llenar Orden de Trabajo <span style="background:rgba(255,255,255,0.25); padding:1px 6px; border-radius:4px; font-size:0.65rem; font-weight:800; text-transform:uppercase;">Obligatorio</span>
                    </button>
                    <button type="button" class="w-full text-sky-700 font-bold py-2 rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 transition-colors" style="font-size:0.8rem; display:flex; align-items:center; justify-content:center; gap:8px;" onclick="if (window.appNavigate) window.appNavigate('plantilla-pozo', '${deal.id}');">
                      <i class="fa-solid fa-water"></i> Llenar Plantilla de Pozo <span style="color:#64748b; font-size:0.65rem; font-weight:normal;">(Opcional)</span>
                    </button>
                </div>
              </div>

              <!-- Estado NO: Información de que quedará PENDING -->
              <div id="wo-status-no-extra" style="background:#f1f5f9; border:1px solid #cbd5e1; border-radius:12px; padding:10px 14px; display:none; margin-top:8px;">
                <p style="font-size:0.75rem; color:#475569; margin:0; display:flex; align-items:center; gap:6px;">
                  <i class="fa-solid fa-circle-info text-blue-500"></i>
                  <span>Puedes avanzar a la siguiente fase, pero esta etapa quedará registrada como <strong>Pending</strong>.</span>
                </p>
              </div>

              <input type="hidden" id="df_wo_extra" value="${hasRealOrder ? ordenTrabajoUrl : ''}" />
            </div>
          `;
      }
      if (isContractPhase && !hasContractField && !isWaterPipeline) {
          const pip = db.Admin_Pipelines?.find(p => p.id === deal.pipeline_id) || {};
          const prefix = (pip.nombre || '').toLowerCase().includes('solar') ? 'solar' : 'water';
          
          const hasProjectResp = existingResp.some(r => r.valor && (r.valor.startsWith('http') || r.valor.startsWith('/api/')) && (db.Admin_Campos_Formulario.find(c => c.id === r.campo_id)?.tipo === 'Contrato'));
          const hasClientMetadata = !!(deal[`contrato_${prefix}_url`] || deal.contrato_url);
          const isDone = hasProjectResp || hasClientMetadata;

          if (!isDone) {
            extraHtml += `
              <div style="margin-top:16px; padding-top:16px; border-top:1px dashed #e2e8f0;">
                <p class="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Acción Requerida para ${actFase.nombre}</p>
                <button type="button" class="w-full text-white font-bold py-3 rounded-xl shadow-lg hover:opacity-90 transition-opacity" style="background:#f59e0b" onclick="
                  const iframe = document.getElementById('iframe-contract-app');
                  if (iframe) iframe.src = 'CONTRATO-RENEW-WATER/index.html?tab=contract&v=${Date.now()}&proyectoId=${deal.id}&pipeline=${encodeURIComponent(pipeline.nombre)}';
                  if (window.appNavigate) window.appNavigate('contract-app');
                ">
                  Llenar Contrato
                </button>
              </div>
            `;
          }
      }
  }

  const pdChk = Array.isArray(_pdChecklistActual) ? _pdChecklistActual : [];
  const pdFaltan = pdChk.filter(x => !x.ok && !x.espera).length;
  const pdEscA = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  container.innerHTML = `
    <div class="form-card pd-next slide-in-bottom ${isLocked ? 'is-locked' : ''}" style="position:relative;">
      ${isLocked ? `
        <div style="position:absolute; top:12px; right:16px; background:#f1f5f9; color:#64748b; padding:4px 10px; border-radius:8px; font-size:0.6rem; font-weight:800; display:flex; align-items:center; gap:4px; text-transform:uppercase;">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          Vista de Solo Lectura
        </div>
      ` : ''}
      
      <h3 class="pd-next-title">${isLocked ? 'Fase en proceso' : actFase.nombre}</h3>
      ${(!isLocked && pdFaltan) ? `<div class="pd-falta"><i class="fa-solid fa-circle-exclamation"></i> <span>Falta: ${pdChk.filter(x => !x.ok && !x.espera).map(x => pdEscA(x.label)).join(', ')}</span></div>` : ''}
      <p class="pd-next-desc" id="phase-status-desc"${isLocked ? '' : ' style="display:none"'}>
        ${isLocked ? `Esta etapa debe ser completada por <strong>${deal.rol_fase}</strong>. Puedes ver los avances aquí.` : ''}
      </p>
      
      <div id="form-fields-container" style="${isLocked ? 'pointer-events:none' : ''}">
        ${(!isLocked && /certificado de instalaci/i.test(actFase?.nombre || '')) ? `
          <button type="button" onclick="window.appNavigate ? window.appNavigate('confirmacion-instalacion', '${deal.id}') : null"
            style="width:100%; display:flex; align-items:center; justify-content:center; gap:10px; background:#0ea5e9; color:white; border:none; padding:14px; border-radius:12px; font-size:0.9rem; font-weight:800; cursor:pointer; box-shadow:0 4px 16px rgba(14,165,233,.3); margin-bottom:10px;">
            <i class="fa-solid fa-file-signature"></i> Llenar Confirmación de Instalación
          </button>
          <button type="button" id="pd-firma-enviar" onclick="window._ci_abrirEnviar = true; window.appNavigate('confirmacion-instalacion', '${deal.id}')"
            style="width:100%; display:flex; align-items:center; justify-content:center; gap:10px; background:#16a34a; color:white; border:none; padding:14px; border-radius:12px; font-size:0.9rem; font-weight:800; cursor:pointer; box-shadow:0 4px 16px rgba(22,163,74,.3); margin-bottom:10px;">
            <i class="fa-brands fa-whatsapp"></i> <span>Enviar al cliente para firmar</span>
          </button>
          <div id="pd-firma-estado"></div>
          <p style="text-align:center; font-size:0.72rem; color:var(--text-muted); margin:0 0 12px;">o sube la foto del certificado firmado:</p>
        ` : ''}
        ${(!isLocked && isWorkOrderPhase) ? `
          <button type="button" onclick="window._abrirOrdenTrabajo('${deal.id}')"
            style="width:100%; display:flex; align-items:center; justify-content:center; gap:10px; background:#0ea5e9; color:white; border:none; padding:14px; border-radius:12px; font-size:0.9rem; font-weight:800; cursor:pointer; box-shadow:0 4px 16px rgba(14,165,233,.3); margin-bottom:10px;">
            <i class="fa-solid fa-file-signature"></i> Llenar Orden de Trabajo
          </button>
          <button type="button" onclick="window._abrirOrdenTrabajo('${deal.id}', true)"
            style="width:100%; display:flex; align-items:center; justify-content:center; gap:10px; background:#16a34a; color:white; border:none; padding:14px; border-radius:12px; font-size:0.9rem; font-weight:800; cursor:pointer; box-shadow:0 4px 16px rgba(22,163,74,.3); margin-bottom:10px;">
            <i class="fa-brands fa-whatsapp"></i> <span>Enviar al cliente para firmar</span>
          </button>
          <div id="pd-firma-estado" data-tipo="orden_trabajo"></div>
        ` : ''}
        ${inputsHtml}
        ${extraHtml}
      </div>

      ${!isLocked && esFaseTecnicos(pipeline, actFase) ? `
        <button type="button" id="pd-ya-instalado" class="pd-ya-inst" aria-pressed="false">
          <i class="fa-regular fa-square"></i>
          <span><strong>Ya instalado</strong><small>No se le avisa al técnico ni se le manda la orden</small></span>
        </button>` : ''}
      ${!isLocked ? `
        <button id="btn-dyn-submit" class="btn btn-primary slide-in-right" 
                style="width:100%; height:56px; font-size:1.05rem; box-shadow:0 8px 24px ${pipeline.color}40; background:${pipeline.color}; margin-top:20px;">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="margin-right:8px"><polyline points="20 6 9 17 4 12"/></svg>
          <span id="label-submit-text">Finalizar Fase y Enviar</span>
        </button>
      ` : `
        <div style="margin-top:20px; padding:16px; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:12px; text-align:center;">
          <p style="font-size:0.75rem; color:#64748b; font-weight:600;">Serás notificado cuando sea tu turno.</p>
        </div>
      `}
    </div>
  `;

  const cajaFirma = document.getElementById('pd-firma-estado');
  if (cajaFirma) import('../firma-cliente.js?v=6').then(m => m.pintarEstadoFirma(deal.id, cajaFirma, cajaFirma.dataset.tipo)).catch(e => console.warn('[FIRMA]', e));

  if (!isLocked) {
    const user = getCurrentUser();
    const btnSubmit = document.getElementById('btn-dyn-submit');

    const btnYa = document.getElementById('pd-ya-instalado');
    btnYa?.addEventListener('click', () => {
      const si = btnYa.getAttribute('aria-pressed') !== 'true';
      btnYa.setAttribute('aria-pressed', si);
      btnYa.querySelector('i').className = si ? 'fa-solid fa-square-check' : 'fa-regular fa-square';
      const txt = document.getElementById('label-submit-text');
      if (txt) txt.textContent = si ? 'Finalizar Fase sin avisar' : 'Finalizar Fase y Enviar';
    });

    if (btnSubmit) {
      btnSubmit.addEventListener('click', () => {
        const yaInstalado = btnYa?.getAttribute('aria-pressed') === 'true';
        // ── VALIDACIÓN DE DATOS DEL CLIENTE ──
        // Bloquear avance si faltan datos básicos del cliente
        const missingFields = [];
        if (!deal.nombre_cliente || deal.nombre_cliente.trim() === '') missingFields.push('Nombre del cliente');
        if (!deal.direccion || deal.direccion.trim() === '') missingFields.push('Dirección');

        if (missingFields.length > 0) {
          showToast(`<i class="fa-solid fa-triangle-exclamation text-orange-500"></i> Faltan datos del cliente: ${missingFields.join(', ')}. Completa el perfil antes de avanzar.`, 'error');
          return;
        }

        // ── VALIDACIÓN DE ORDEN DE TRABAJO (SI/NO) ──
        const isWaterPip = (pipeline?.nombre || '').toLowerCase().includes('water');
        const isWoPhase = (actFase?.nombre || '').toLowerCase().includes('orden de trabajo');
        const woField = campos.find(c => c.tipo === 'Orden de Trabajo');

        if (isWaterPip && isWoPhase) {
          const selectEl = woField ? document.getElementById(`wo-realizo-orden-${woField.id}`) : document.getElementById('wo-realizo-orden-extra');
          const choice = selectEl ? selectEl.value : '';

          if (!choice) {
            showToast('<i class="fa-solid fa-triangle-exclamation text-orange-500"></i> Por favor selecciona si se realizó la orden de trabajo (SI o NO).', 'warning');
            if (selectEl) selectEl.focus();
            return;
          }

          if (choice === 'SI') {
            const dbLocal = typeof getDB !== 'undefined' ? getDB() : (window.cachedDB || {});
            const dbCli = (dbLocal.Clientes_Maestro || []).find(cl => String(cl.id) === String(deal.cliente_id));
            const cliMeta = dbCli?.adjuntos_oficina || {};
            const existsWo = !!(cliMeta.orden_trabajo_url || dbCli?.orden_trabajo_url || deal.orden_trabajo_url);

            if (!existsWo) {
              showToast('<i class="fa-solid fa-circle-xmark text-red-500"></i> La Orden de Trabajo es obligatoria para poder avanzar cuando seleccionas SI. Debes generarla primero.', 'error');
              const missingBox = woField ? document.getElementById(`wo-status-missing-${woField.id}`) : document.getElementById('wo-status-missing-extra');
              if (missingBox) {
                missingBox.style.display = 'block';
                missingBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }
              return;
            }
          }
        }

        const resp = {};
        for (const c of campos) {
          const el = document.getElementById(`df_${c.id}`);
          const val = c.tipo === 'Archivo' ? (fileAnswers[c.id] || "") : (el?.value || "").trim();
          resp[c.id] = val || "";
        }
        // La orden pudo generarse después de pintar el formulario: guardar su PDF, no "SI_SIN_DOC"
        if (woField && ['SI', 'SI_SIN_DOC', 'ESPERANDO_FIRMA'].includes(resp[woField.id])) {
          const cliWo = (getDB().Clientes_Maestro || []).find(cl => String(cl.id) === String(deal.cliente_id));
          const woUrl = cliWo?.adjuntos_oficina?.orden_trabajo_url || cliWo?.orden_trabajo_url || deal.orden_trabajo_url;
          if (woUrl) resp[woField.id] = woUrl;
        }
        if (!yaInstalado && campos.some(c => usaRango(c) && resp[c.id] && !partesFechaRango(resp[c.id]).rango)) {
          showToast('<i class="fa-solid fa-triangle-exclamation text-orange-500"></i> Escoge el horario de la instalación (9am-2pm o 2pm-6pm).', 'warning');
          return;
        }
        const btnHtmlOrig = btnSubmit.innerHTML;
        btnSubmit.innerHTML = 'Espere...';

        // ── ORDEN DE INSTALACIÓN: al asignar técnico (Water) se genera el PDF y se envía al técnico ──
        if (yaInstalado) {
          // Sin orden, sin calendario y sin avisos al técnico; queda anotado en la actividad
          btnSubmit.disabled = true;
          syncKanbanActivity({ proyecto_id: deal.id, evento: 'YA_INSTALADO', responsable_id: user?.id, fase_nombre: 'Marcado como ya instalado (sin avisar al técnico)', skipSave: true });
          submitPhase(deal.id, resp, actFase.nombre, { ignoreMissingFields: true, sinAvisoTecnico: true }).finally(() => { btnSubmit.disabled = false; });
          return;
        }
        if (esFaseTecnicos(pipeline, actFase)) {
          const campoTec = campos.find(c => c.tipo === 'Técnico');
          const campoFecha = campos.find(c => ['Fecha', 'FechaHora', 'Fecha y Hora'].includes(c.tipo) && /instalaci/i.test(c.etiqueta || ''))
                          || campos.find(c => ['Fecha', 'FechaHora', 'Fecha y Hora'].includes(c.tipo));
          const campoHora = campos.find(c => /\bhora\b/i.test(c.etiqueta || '') && c !== campoFecha);
          const tecnicoId = campoTec ? resp[campoTec.id] : '';
          const fechaInst = campoFecha ? resp[campoFecha.id] : '';
          if (!tecnicoId || !fechaInst) {
            showToast('<i class="fa-solid fa-triangle-exclamation text-orange-500"></i> Escoge el técnico y la fecha de instalación para generar la Orden de Instalación.', 'warning');
            btnSubmit.innerHTML = btnHtmlOrig;
            return;
          }
          btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Generando Orden de Instalación...';
          (async () => {
            try {
              const r = await fetch('/api/generar-orden-instalacion', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ proyectoId: deal.id, tecnicoId, fecha: fechaInst, hora: campoHora ? resp[campoHora.id] : '' }),
              });
              const out = await r.json().catch(() => ({}));
              if (!r.ok || !out.success) throw new Error(out.error || `HTTP ${r.status}`);
              // Reflejar el PDF en la copia local del cliente para que no se pierda en el próximo guardado
              const dbL = getDB();
              const cliL = (dbL?.Clientes_Maestro || []).find(cl => String(cl.id) === String(deal.cliente_id));
              if (cliL) {
                if (!cliL.adjuntos_oficina || Array.isArray(cliL.adjuntos_oficina)) cliL.adjuntos_oficina = {};
                cliL.adjuntos_oficina.orden_instalacion_url = out.url;
              }
              if (out.evento && dbL) {
                dbL.calendario_eventos = [...(dbL.calendario_eventos || []).filter(e => e.id !== out.evento.id), out.evento];
              }
              if (!out.evento) showToast('No se pudo guardar la instalación en el calendario de la plataforma.', 'warning');
              if (!out.tecnico_invitado) showToast(out.tecnico_sin_email
                ? 'El técnico no tiene correo registrado: no se le envió la invitación de Google Calendar.'
                : 'No se pudo enviar la invitación de Google Calendar al técnico.', 'warning');
              if (out.tecnico_sin_telefono) showToast('Orden de Instalación generada, pero el técnico no tiene teléfono registrado: no se le envió por WhatsApp.', 'warning');
              else if (!out.tecnico_avisado) showToast('Orden de Instalación generada, pero no se pudo enviar al WhatsApp del técnico.', 'warning');
              else showToast('<i class="fa-solid fa-check text-green-500"></i> Orden de Instalación enviada al WhatsApp del técnico.', 'success');
            } catch (err) {
              console.error('[ORDEN INSTALACION]', err);
              showToast(`No se pudo generar la Orden de Instalación (${err.message}). La fase se guardará igual.`, 'error');
            }
            submitPhase(deal.id, resp, actFase.nombre, { ignoreMissingFields: true });
          })();
          return;
        }

        submitPhase(deal.id, resp, actFase.nombre, { ignoreMissingFields: true });
      });
    }

    setTimeout(() => {
      campos.filter(c => c.tipo === 'Archivo').forEach(c => {
        const input = document.getElementById(`df_${c.id}`);
        const area = document.getElementById(`ubox_${c.id}`);
        const label = document.getElementById(`ulbl_${c.id}`);
        const handleFiles = async (lista) => {
            const files = [...lista]; // copia: la lista del navegador se vacía al soltar o limpiar el campo
            if (files.length) {
              let datosRecibo = null;
              if (c.etiqueta && c.etiqueta.toLowerCase().includes('recibo')) {
                  datosRecibo = await pedirDatosRecibo(c.etiqueta, files);
                  if (!datosRecibo) { // canceló: no se sube nada
                      if (input) input.value = '';
                      return;
                  }
              }

              const addBtn = document.querySelector(`label[for="df_${c.id}"]`);
              const oldHtml = addBtn ? addBtn.innerHTML : '';
              if (addBtn) addBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Subiendo...`;
              if (label) label.textContent = `Subiendo...`;
              
              let fileUrls = [];
              for (let i = 0; i < files.length; i++) {
                  const file = files[i];
                  const url = await uploadFile(file, 'projects');
                  if (url) fileUrls.push(url);
              }
              
              if (fileUrls.length > 0) {
                  const existingVals = (fileAnswers[c.id] || '').split(',').map(s=>s.trim()).filter(s=>s && s !== 'No subido' && s !== 'No provisto');
                  fileAnswers[c.id] = [...existingVals, ...fileUrls].join(',');
                  
                  if (area) {
                    area.classList.add('has-file');
                    area.style.borderColor = pipeline.color;
                    area.style.background = pipeline.color + '15';
                    const icon = area.querySelector('.upload-icon');
                    if (icon) icon.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${pipeline.color}" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`;
                  }
                  
                  const totalCount = [...existingVals, ...fileUrls].length;
                  if (label) { label.textContent = totalCount > 1 ? `${totalCount} Archivos Cargados` : `Archivo Cargado`; label.style.color = pipeline.color; }
                  
                  syncKanbanActivity({
                    proyecto_id: deal.id,
                    evento: 'ARCHIVO_SUBIDO',
                    campo_etiqueta: c.etiqueta,
                    archivo_nombre: files[0].name + (files.length > 1 ? ` y ${files.length-1} más` : ''),
                    responsable_id: user?.id,
                    fase_nombre: actFase.nombre
                  });

                  notifyWebhook({
                    evento: 'ARCHIVO_SUBIDO',
                    proyecto_id: deal.id,
                    cliente_nombre: deal.nombre_cliente,
                    pipeline: pipeline.nombre,
                    fase_actual: actFase.nombre,
                    campo_id: c.id,
                    campo_etiqueta: c.etiqueta,
                    archivo_nombre: files[0].name,
                    responsable_id: user?.id,
                    timestamp: new Date().toISOString()
                  });

                  if (datosRecibo) window._datosRecibo = { campoId: c.id, ...datosRecibo }; // lo usa api.js al registrar el recibo

                  submitPhase(deal.id, { [c.id]: fileAnswers[c.id] }, actFase.nombre, { preventAutoAdvance: true });
              } else {
                  if (label) label.textContent = `Error al subir`;
                  if (addBtn) addBtn.innerHTML = oldHtml;
              }
            }
        };

        if(input) {
          input.addEventListener('change', () => handleFiles(input.files));
        }

        if(area && !isLocked) {
          area.addEventListener('dragover', (e) => {
            e.preventDefault();
            area.style.transform = 'scale(1.02)';
            area.style.boxShadow = '0 8px 24px rgba(0,0,0,0.1)';
            area.style.borderColor = pipeline.color || '#3b82f6';
          });
          area.addEventListener('dragleave', (e) => {
            e.preventDefault();
            area.style.transform = 'none';
            area.style.boxShadow = 'none';
            area.style.borderColor = '';
          });
          area.addEventListener('drop', (e) => {
            e.preventDefault();
            area.style.transform = 'none';
            area.style.boxShadow = 'none';
            area.style.borderColor = '';
            if (e.dataTransfer.files && e.dataTransfer.files.length) {
               handleFiles(e.dataTransfer.files);
            }
          });
        }
      });
    }, 100);
  }
}

// Fase "Asignación de Técnicos" de Water: al finalizarla se le manda la orden al técnico
function esFaseTecnicos(pipeline, fase) {
  const f = (fase?.nombre || '').toLowerCase();
  return (pipeline?.nombre || '').toLowerCase().includes('water') && f.includes('asignaci') && /t[eé]cnic/.test(f);
}

async function submitPhase(dealId, resp, faseNombre, options = {}) {
  try {
    const res = await advanceDealPhase(dealId, resp, options);
    if (res.didAdvance) {
      showToast(`¡Fase completada! Avanzando...`, 'success');
      setTimeout(() => {
        if (res.isCompletado) navigate('dashboard');
        else renderDetail(dealId); 
      }, 1000);
    } else {
      showToast(`Avances guardados correctamente.`, 'info');
      setTimeout(() => renderDetail(dealId), 800);
    }
  } catch(e) {
    showToast(e.message, 'error');
  }
}

window.deleteProjectDetailFile = async function(projectId, campoId, urlToDelete) {
    if (!confirm('¿Estás seguro de que deseas eliminar este archivo?')) return;
    
    try {
        const { getDB, saveGranular, deleteRecord } = await import('../api.js');
        const dbLocal = getDB() || {};
        const campo = (dbLocal.Admin_Campos_Formulario || []).find(c => String(c.id) === String(campoId));
        const proy = (dbLocal.Proyectos_Dinamicos || []).find(x => String(x.id) === String(projectId));
        if (proy?.cliente_id && (!campoId || esCampoRecibo(campo?.etiqueta))) { // sin campo: recibo de la ficha del cliente
            await borrarRecibo(dbLocal, proy.cliente_id, urlToDelete);
            showToast('Recibo eliminado', 'success');
            renderDetail(projectId);
            return;
        }
        // El valor puede ser una lista separada por comas o un JSON con varios archivos
        const leer = (v) => {
            const t = String(v || '').trim();
            if (t.startsWith('[')) { try { const a = JSON.parse(t); if (Array.isArray(a)) return { json: true, items: a }; } catch (e) {} }
            return { json: false, items: t.split(',').map(x => x.trim()).filter(Boolean) };
        };
        const urlDe = (x) => (x && typeof x === 'object' ? x.url : x);
        const resp = (dbLocal.Respuestas_Dinamicas || []).find(r => String(r.proyecto_id) === String(projectId) && String(r.campo_id) === String(campoId) && leer(r.valor).items.some(x => urlDe(x) === urlToDelete));
        if (!resp) { showToast('Ese archivo ya no está en el proyecto', 'info'); renderDetail(projectId); return; }

        const { json, items } = leer(resp.valor);
        const quedan = items.filter(x => urlDe(x) !== urlToDelete);
        if (!quedan.length) {
            await deleteRecord('respuestas_dinamicas', resp.id);
            window.__rsLastLocalWrite = Date.now(); // que la sincronización de fondo no traiga la versión anterior
            const base = getDB();
            base.Respuestas_Dinamicas = (base.Respuestas_Dinamicas || []).filter(r => String(r.id) !== String(resp.id));
        } else {
            const antes = resp.valor;
            const poner = (v) => (getDB().Respuestas_Dinamicas || []).forEach(r => { if (String(r.id) === String(resp.id)) r.valor = v; });
            const valor = json ? JSON.stringify(quedan) : quedan.join(',');
            try { await saveGranular('respuestas_dinamicas', [{ ...resp, valor }], { borrando: true }); } catch (e) { poner(antes); throw e; }
            poner(valor);
        }

        showToast('Archivo eliminado', 'success');
        renderDetail(projectId);
    } catch (e) {
        console.error(e);
        showToast('No se pudo eliminar: ' + e.message, 'error');
    }
};

// --------------------------------------------------------------
//  RECIBO MODAL – Representante & Técnico
// --------------------------------------------------------------
window._abrirReciboModal = async function(campoId, tipo, dealId) {
  const isVendedor = tipo === 'Recibo Vendedor' || tipo === 'Recibo Representante';
  const existingModal = document.getElementById('modal-recibo-dinamico');
  if (existingModal) existingModal.remove();

  // Importar herramientas necesarias
  const { getDB, saveRecibo, getCurrentUser } = await import('../api.js');
  const db = getDB();
  const user = getCurrentUser() || {};
  const deal = (db.Proyectos_Dinamicos || []).find(p => p.id === dealId) || {};
  const cli  = (db.Clientes_Maestro || []).find(c => c.id === deal.cliente_id) || {};
  const tecnicoAsignado = (db.Usuarios || []).find(u => window.getUserRoles(u).some(r => /t[eé]cn[io]co/i.test(r)) && (u.id === deal.tecnico_id || u.id === deal.asignado_a));
  
  const tecnicoNom = tecnicoAsignado ? (tecnicoAsignado.nombre + " " + (tecnicoAsignado.apellido || "")) : "";
  const vendedorNom = (user.nombre || "") + " " + (user.apellido || "");
  const clienteNom = cli.nombre || deal.nombre_cliente || "";

  const modal = document.createElement('div');
  modal.id = 'modal-recibo-dinamico';
  modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.8);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:20px;';
  modal.innerHTML = `
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:24px;width:100%;max-width:550px;max-height:90vh;display:flex;flex-direction:column;box-shadow:0 24px 48px rgba(0,0,0,0.4);animation:modalIn 0.3s ease-out;">
      <div style="padding:24px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;">
        <div>
          <h3 style="font-size:1.1rem;font-weight:900;color:var(--text-primary);margin:0;">${isVendedor ? 'Recibo de Pago' : 'Recibo de Instalación'}</h3>
          <p style="font-size:0.75rem;color:var(--text-muted);margin:4px 0 0;">${clienteNom}</p>
        </div>
        <button id="btn-close-recibo" style="background:var(--surface-alt);border:none;border-radius:12px;width:40px;height:40px;color:var(--text-primary);cursor:pointer;"><i class="fa-solid fa-xmark text-red-500"></i></button>
      </div>
      <div id="recibo-form-fields" style="flex:1;overflow-y:auto;padding:24px;background:var(--bg-main);">
        ${isVendedor ? _buildFormVendedor(vendedorNom, tecnicoNom, clienteNom) : (!tecnicoAsignado ? 
            `<div style="text-align:center;padding:40px 20px;">
              <i class="fa-solid fa-user-xmark text-red-500" style="font-size:3rem;margin-bottom:16px;"></i>
              <h4 style="font-size:1.2rem;font-weight:800;color:var(--text-primary);margin-bottom:8px;">No hay técnico asignado</h4>
              <p style="font-size:0.9rem;color:var(--text-muted);">El proyecto no tiene un técnico asignado. Por favor, asigna uno antes de llenar el recibo de instalación.</p>
            </div>` 
          : _buildFormTecnico(tecnicoNom, clienteNom))}
      </div>
      <div style="padding:24px;border-top:1px solid var(--border);display:flex;gap:12px;">
        <button id="btn-guardar-recibo" style="flex:1;background:var(--accent);color:white;border:none;border-radius:14px;padding:16px;font-weight:800;font-size:0.95rem;cursor:pointer;box-shadow:0 8px 16px var(--accent-alpha);" ${!isVendedor && !tecnicoAsignado ? 'disabled style="opacity:0.5;cursor:not-allowed;"' : ''}>
          Guardar Recibo
        </button>
      </div>
    </div>`;

  document.body.appendChild(modal);

  // Manejo de eventos
  modal.querySelector('#btn-close-recibo').onclick = () => modal.remove();
  
  if (!isVendedor) {
    modal.querySelector('#btn-add-item').onclick = () => {
      const container = modal.querySelector('#items-container');
      const row = document.createElement('div');
      row.className = 'item-row';
      row.style.cssText = 'display:grid;grid-template-columns:2fr 60px 1fr 80px 20px;gap:6px;margin-bottom:8px;align-items:center;';
      row.innerHTML = `
        <input type="text" placeholder="Descripción..." style="background:var(--surface-alt);border:1px solid var(--border);border-radius:10px;padding:10px;color:var(--text-primary);font-size:0.82rem;width:100%;"/>
        <input type="number" placeholder="1" value="1" style="background:var(--surface-alt);border:1px solid var(--border);border-radius:10px;padding:10px;color:var(--text-primary);font-size:0.82rem;width:100%;"/>
        <input type="text" placeholder="Modelo" style="background:var(--surface-alt);border:1px solid var(--border);border-radius:10px;padding:10px;color:var(--text-primary);font-size:0.82rem;width:100%;"/>
        <input type="number" placeholder="0.00" style="background:var(--surface-alt);border:1px solid var(--border);border-radius:10px;padding:10px;color:var(--text-primary);font-size:0.82rem;width:100%;"/>
        <button type="button" onclick="this.closest('.item-row').remove()" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:1.2rem;font-weight:900;"><i class="fa-solid fa-xmark text-red-500"></i></button>`;
      container.appendChild(row);
    };
  }

  modal.querySelector('#btn-guardar-recibo').onclick = async () => {
    const btn = modal.querySelector('#btn-guardar-recibo');
    btn.textContent = 'Guardando...';
    btn.disabled = true;
    
    try {
      const g = id => modal.querySelector('#rec-' + id)?.value || '';
      let datosJson = {};

      if (isVendedor) {
        const extraCharges = [...modal.querySelectorAll('.extra-charge-row')].map(r => {
          const [conc, monto] = r.querySelectorAll('input'); return { concepto: conc.value, monto: parseFloat(monto.value)||0 };
        }).filter(x => x.concepto);
        
        datosJson = {
          sales_representative: g('sales-rep'),
          check_number: g('check-number'),
          transfer_date: g('transfer-date'),
          customer_name: g("customer-name") || clienteNom,
          finance_company: g('finance'),
          sales_amount: parseFloat(g('sales-amount'))||0,
          aprobacion_pct: parseFloat(g('aprobacion-pct'))||0,
          monto_aprobacion: parseFloat(g('monto-aprobacion'))||0,
          cost: parseFloat(g('cost'))||0,
          costo_plan_pct: parseFloat(g('costo-plan-pct'))||0,
          total_costo: parseFloat(g('total-costo'))||0,
          linea_pozo: g('linea-pozo'),
          total_analista: parseFloat(g('total-analista'))||0,
          extra_charges: extraCharges,
          instalador: g('instalador'),
          grand_total: parseFloat(g('grand-total'))||0
        };
      } else {
        const items = [...modal.querySelectorAll('.item-row')].map(row => {
          const inputs = row.querySelectorAll('input');
          return { description: inputs[0].value, qty: parseFloat(inputs[1].value)||1, model: inputs[2].value, total: parseFloat(inputs[3].value)||0 };
        }).filter(i => i.description);
        
        datosJson = {
          installer_name: tecnicoNom,
          customer_name: g("customer-name") || clienteNom,
          address: cli.direccion || deal.direccion || '',
          date: g('date'),
          items,
          total_price: parseFloat(g('total-price'))||0
        };
      }

      const recibo = {
        proyecto_id: dealId,
        tipo: isVendedor ? 'vendedor' : 'tecnico',
        trabajador_id: user.id,
        trabajador_nombre: vendedorNom,
        cliente_nombre: clienteNom,
        direccion: cli.direccion || deal.direccion || '—',
        fecha_recibo: new Date().toISOString().split('T')[0],
        datos_json: { ...datosJson, campo_id: campoId }
      };

      await saveRecibo(recibo);
      
      // ── PERSISTENCIA: Guardar en Respuestas_Dinamicas para que el estado se mantenga tras recargar ──
      const { advanceDealPhase } = await import('../api.js');
      await advanceDealPhase(dealId, { [campoId]: 'Completado' }, { preventAutoAdvance: true });

      const hiddenField = document.getElementById('df_' + campoId);
      if (hiddenField) { 
        hiddenField.value = 'Completado'; 
        hiddenField.dispatchEvent(new Event('change')); 
      }
      
      const wrap = document.getElementById('recibo-wrap-' + campoId);
      if (wrap) {
        const b = wrap.querySelector('button');
        if (b) { b.disabled = true; b.textContent = '<i class="fa-solid fa-check text-green-500"></i> Recibo Completado'; b.style.opacity = '0.7'; }
      }

      const { showToast } = await import('../components/toast.js');
      showToast('Recibo guardado <i class="fa-solid fa-check text-green-500"></i>', 'success');
      modal.remove();
      
    } catch(err) {
      console.error(err);
      btn.textContent = 'Guardar Recibo';
      btn.disabled = false;
    }
  };
};

function _buildFormVendedor(vendedorNom = "", tecnicoNom = "", clienteNom = "") {
  const st = 'background:var(--surface-alt);border:1px solid var(--border);border-radius:10px;padding:10px;color:var(--text-primary);font-size:0.82rem;width:100%;';
  const today = new Date().toISOString().split('T')[0];
  const field = (lbl, id, type='text', ph='', val='') => `
    <div style="margin-bottom:12px;">
      <label style="font-size:0.68rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;display:block;margin-bottom:5px;">${lbl}</label>
      <input type="${type}" id="${id}" placeholder="${ph}" value="${val}" style="${st}"/>
    </div>`;
  const sep = txt => `<p style="font-size:0.65rem;font-weight:900;color:#3b82f6;text-transform:uppercase;letter-spacing:1.5px;margin:16px 0 10px;padding-top:14px;border-top:1px solid var(--border);">${txt}</p>`;
  return `
    ${sep('INFORMACIÓN PRINCIPAL')}
    ${field('Customer Name','rec-customer-name','text','Nombre del cliente', clienteNom)}
    ${field('Sales Representative','rec-sales-rep','text','Nombre del vendedor', vendedorNom)}
    ${field('Check Number','rec-check-number','text','# de cheque')}
    ${field('Transfer Date','rec-transfer-date','date','',today)}
    ${field('Finance Company','rec-finance','text','Empresa financiera')}
    ${sep('Montos')}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      ${field('Sales Amount ($)','rec-sales-amount','number','0.00')}
      ${field('Aprobación (%)','rec-aprobacion-pct','number','100')}
    </div>
    ${field('Monto Aprobación ($)','rec-monto-aprobacion','number','0.00')}
    ${sep('Costos')}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      ${field('Cost ($)','rec-cost','number','0.00')}
      ${field('Costo Plan (%)','rec-costo-plan-pct','number','2')}
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      ${field('Total Costo ($)','rec-total-costo','number','0.00')}
      ${field('Total Analista ($)','rec-total-analista','number','0.00')}
    </div>
    ${field('LÍNEA POZO','rec-linea-pozo','text','Opcional')}
    ${sep('Extra Charges')}
    <div id="extra-charges-container">
      <div class="extra-charge-row" style="display:grid;grid-template-columns:2fr 1fr;gap:8px;margin-bottom:6px;"><input type="text" placeholder="MILLAS" style="${st}" value="MILLAS"/><input type="number" placeholder="0" style="${st}" value="0"/></div>
      <div class="extra-charge-row" style="display:grid;grid-template-columns:2fr 1fr;gap:8px;margin-bottom:6px;"><input type="text" placeholder="EXTRA" style="${st}" value="EXTRA"/><input type="number" placeholder="0" style="${st}" value="0"/></div>
    </div>
    ${sep('Deductions')}
    <div id="deductions-container">
      <div class="deduction-row" style="display:grid;grid-template-columns:2fr 1fr;gap:8px;margin-bottom:6px;"><input type="text" placeholder="Bono" style="${st}" value="Bono"/><input type="number" placeholder="0" style="${st}" value="0"/></div>
      <div class="deduction-row" style="display:grid;grid-template-columns:2fr 1fr;gap:8px;margin-bottom:6px;"><input type="text" placeholder="Reversa" style="${st}" value="Reversa"/><input type="number" placeholder="0" style="${st}" value="0"/></div>
    </div>
    ${sep('Instalador & Credits')}
    ${field('Nombre del Instalador','rec-instalador','text','Nombre del técnico', tecnicoNom)}
    <div id="credits-container">
      <div class="credit-row" style="display:grid;grid-template-columns:2fr 1fr;gap:8px;margin-bottom:6px;"><input type="text" placeholder="Transfer" style="${st}" value="Transfer"/><input type="number" placeholder="0" style="${st}" value="0"/></div>
      <div class="credit-row" style="display:grid;grid-template-columns:2fr 1fr;gap:8px;margin-bottom:6px;"><input type="text" placeholder="Adicional" style="${st}" value="Adicional"/><input type="number" placeholder="0" style="${st}" value="0"/></div>
    </div>
    ${sep('Total')}
    ${field('Monto Total ($)','rec-grand-total','number','0.00')}
  `;
}

function _buildFormTecnico(tecnicoNom = "", clienteNom = "") {
  const st = 'background:var(--surface-alt);border:1px solid var(--border);border-radius:10px;padding:10px;color:var(--text-primary);font-size:0.82rem;width:100%;';
  const today = new Date().toISOString().split('T')[0];
  const field = (lbl, id, type='text', ph='', val='') => `
    <div style="margin-bottom:12px;">
      <label style="font-size:0.68rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;display:block;margin-bottom:5px;">${lbl}</label>
      <input type="${type}" id="${id}" placeholder="${ph}" value="${val}" style="${st}"/>
    </div>`;
  const sep = txt => `<p style="font-size:0.65rem;font-weight:900;color:#10b981;text-transform:uppercase;letter-spacing:1.5px;margin:16px 0 10px;padding-top:14px;border-top:1px solid var(--border);">${txt}</p>`;
  return `
    ${sep('Fecha')}
    ${field('Date','rec-date','date','',today)}
    ${sep('Items Instalados')}
    <div id="items-container">
      <div style="display:grid;grid-template-columns:2fr 60px 1fr 80px 20px;gap:6px;margin-bottom:4px;">
        <span style="font-size:0.62rem;color:var(--text-muted);font-weight:800;">DESCRIPCIÓN</span>
        <span style="font-size:0.62rem;color:var(--text-muted);font-weight:800;">QTY</span>
        <span style="font-size:0.62rem;color:var(--text-muted);font-weight:800;">MODELO</span>
        <span style="font-size:0.62rem;color:var(--text-muted);font-weight:800;">TOTAL ($)</span>
        <span></span>
      </div>
      <div class="item-row" style="display:grid;grid-template-columns:2fr 60px 1fr 80px 20px;gap:6px;margin-bottom:8px;align-items:center;">
        <input type="text" placeholder="Water treatment system" style="${st}"/>
        <input type="number" placeholder="1" value="1" style="${st}"/>
        <input type="text" placeholder="Renew City 6" style="${st}"/>
        <input type="number" placeholder="0.00" style="${st}"/>
        <span></span>
      </div>
    </div>
    <button type="button" id="btn-add-item" style="background:#10b98115;border:1px dashed #10b98160;color:#10b981;border-radius:10px;padding:8px 16px;font-size:0.8rem;font-weight:700;cursor:pointer;width:100%;margin-bottom:8px;">
      + Agregar Equipo
    </button>
    ${sep('Totales')}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      ${field('Discount (%)','rec-discount-pct','number','0','0')}
      ${field('Total Price ($)','rec-total-price','number','0.00')}
    </div>
  `;
}

// ──────────────────────────────────────────────────────────────
//  FASE PREVIEW – Read-only bottom-sheet para phases completadas
// ──────────────────────────────────────────────────────────────
window._previewFase = async function(faseId, faseNombreEnc, dealId) {
    const faseNombre = decodeURIComponent(faseNombreEnc);

    // Remove existing drawer
    const existing = document.getElementById('fase-preview-drawer');
    if (existing) { existing.remove(); return; }

    const { getDB, getRespuestasByProyecto, getAdminCampos, getAdminPipelines } = await import('../api.js');
    const db = getDB();
    const deal = (db.Proyectos_Dinamicos || []).find(p => p.id === dealId) || {};
    const pipelines = await getAdminPipelines();
    const pipeline = pipelines.find(p => p.id === deal.pipeline_id) || { color: '#00f5d4' };
    const allCampos = await getAdminCampos();
    const rawCampos = allCampos.filter(c => c.fase_id === faseId);
    const campos = [];
    const seenEtiquetas = new Set();
    for (const c of rawCampos) {
        const etLower = (c.etiqueta || '').toLowerCase().trim();
        if (!seenEtiquetas.has(etLower)) {
            seenEtiquetas.add(etLower);
            campos.push(c);
        }
    }
    const respuestas = await getRespuestasByProyecto(dealId);

    // Build rows
    const allWorkers = db.Usuarios || [];
    const renderValue = (campo, resp) => {
        let val = resp?.valor || '';

        // Orden de Trabajo: SI / SI_SIN_DOC / NO son códigos internos, se traducen a documento o texto
        if (campo.tipo === 'Orden de Trabajo' || (campo.etiqueta || '').toLowerCase().includes('orden de trabajo')) {
            const cli = (db.Clientes_Maestro || []).find(c => String(c.id) === String(deal.cliente_id));
            const woUrl = cli?.adjuntos_oficina?.orden_trabajo_url || cli?.orden_trabajo_url || deal.orden_trabajo_url;
            if (val === 'NO' || val === 'no') return `<span style="font-size:0.9rem;font-weight:600;color:var(--text-primary);">No se realizó</span>`;
            if (['', 'SI', 'si', 'SI_SIN_DOC', 'ESPERANDO_FIRMA'].includes(val)) {
                if (woUrl) val = woUrl;
                else if (val === 'ESPERANDO_FIRMA') return `<div data-firma-orden><span style="font-size:0.9rem;font-weight:600;color:#b45309;">Esperando la firma del cliente</span></div>`;
                else if (val) return `<span style="font-size:0.9rem;font-weight:600;color:#c2410c;">Falta el documento de la orden</span>`;
            }
        }
        
        // Auto-affiliation fallback for Read-Only Modal
        if (!val || val === 'No provisto' || val === 'No subido') {
            const dbClient = (db.Clientes_Maestro || []).find(client => String(client.id) === String(deal.cliente_id));
            const cliMeta = dbClient?.adjuntos_oficina || {};
            const lbl = (campo.etiqueta || '').toLowerCase();
            
            if (campo.tipo === 'Aplicación de Crédito' || lbl.includes('aplicación') || lbl.includes('aplicacion') || lbl.includes('credit')) {
                if (cliMeta.app_url) val = cliMeta.app_url;
            } else if (campo.tipo === 'Orden de Trabajo' || lbl.includes('orden de trabajo') || lbl.includes('pozo')) {
                if (cliMeta.orden_trabajo_url || cliMeta.plantilla_pozo_url) val = cliMeta.orden_trabajo_url || cliMeta.plantilla_pozo_url;
            } else if (campo.tipo === 'Contrato' || lbl.includes('contrato')) {
                const pip = db.Admin_Pipelines?.find(p => p.id === deal.pipeline_id) || {};
                const prefix = (pip.nombre || '').toLowerCase().includes('solar') ? 'solar' : 'water';
                if (cliMeta.contrato_url || cliMeta[`contrato_${prefix}_url`]) val = cliMeta[`contrato_${prefix}_url`] || cliMeta.contrato_url;
            } else if (campo.tipo?.includes('Recibo') || (lbl.includes('recibo') && !lbl.includes('comprobante'))) {
                val = reciboDeFicha(cliMeta, lbl) || val;
            }
        }

        // Técnico: siempre su nombre; si no hay ninguno, pendiente
        if (campo.tipo === 'Técnico') {
            const nombre = nombreTecnico(val, deal.tecnico_id, allWorkers).replace(/[&<>"']/g, '');
            return nombre
                ? `<span style="font-size:0.9rem;font-weight:600;color:var(--text-primary);"><i class="fa-solid fa-user-gear" style="margin-right:6px;"></i>${nombre}</span>`
                : `<span style="font-size:0.8rem;font-weight:700;color:#b45309;">Pendiente</span>`;
        }
        if (!val || val === 'No provisto' || val === 'No subido') {
            return `<span style="color:#94a3b8;font-style:italic;font-size:0.8rem;">Sin respuesta</span>`;
        }
        if (campo.tipo === 'Técnico' || campo.tipo === 'Asignación' || campo.tipo === 'Desplegable de Usuarios') {
            const worker = allWorkers.find(w => w.id === val);
            if (worker) {
                return `<span style="font-size:0.9rem;font-weight:600;color:var(--primary);"><i class="fa-solid fa-user-gear" style="margin-right:6px;"></i>${worker.nombre} ${worker.apellido || ''}</span>`;
            }
        }
        if (campo.tipo === 'Archivo' || (val.includes('http') || val.includes('/api/')) && val.includes(',')) {
            const urls = val.split(',').map(s=>s.trim()).filter(s=>s && s !== 'No subido' && s !== 'No provisto' && s !== 'Recibo privado');
            if (!urls.length) return `<span style="font-size:0.8rem;color:var(--text-muted);"><i class="fa-solid fa-lock"></i> Recibo subido (privado)</span>`;
            return `<div style="display:flex; gap:8px; flex-wrap:wrap;">` + urls.map(u => {
                if (u.match(/\.(pdf)$/i) || u.includes('pdf')) {
                    return `<a href="${u}" target="_blank" style="display:inline-flex;align-items:center;gap:6px;background:${pipeline.color}15;color:${pipeline.color};border:1px solid ${pipeline.color}40;border-radius:8px;padding:5px 12px;font-size:0.75rem;font-weight:700;text-decoration:none;">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                        Ver PDF
                    </a>`;
                }
                if (u.match(/\.(jpg|jpeg|png|webp|gif)$/i) || u.includes('storage') || u.startsWith('data:image')) {
                    return `<img src="${u}" style="max-width:100%;max-height:160px;border-radius:10px;border:1px solid var(--border);object-fit:cover;cursor:pointer;" onclick="window.open('${u}')" title="Click para ampliar">`;
                }
                return `<a href="${u}" target="_blank" style="font-size:0.8rem;">Abrir Archivo</a>`;
            }).join('') + `</div>`;
        }

        if (val.match(/\.(pdf)$/i) || ((val.startsWith('http') || val.startsWith('/api/')) && val.includes('pdf'))) {
            return `<a href="${val}" target="_blank" style="display:inline-flex;align-items:center;gap:6px;background:${pipeline.color}15;color:${pipeline.color};border:1px solid ${pipeline.color}40;border-radius:8px;padding:5px 12px;font-size:0.75rem;font-weight:700;text-decoration:none;">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                Ver PDF
            </a>`;
        }
        if (val.match(/\.(jpg|jpeg|png|webp|gif)$/i) || ((val.startsWith('http') || val.startsWith('/api/')) && val.includes('storage'))) {
            return `<img src="${val}" style="max-width:100%;max-height:160px;border-radius:10px;border:1px solid var(--border);object-fit:cover;" onclick="window.open('${val}')" title="Click para ampliar">`;
        }
        if (val.startsWith('data:image')) {
            return `<img src="${val}" style="max-width:100%;max-height:160px;border-radius:10px;border:1px solid var(--border);object-fit:cover;">`;
        }
        const fh = val.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
        if (fh) {
            const h = Number(fh[4]);
            return `<span style="font-size:0.9rem;font-weight:600;color:var(--text-primary);">${fh[2]}/${fh[3]}/${fh[1]} ${h % 12 || 12}:${fh[5]} ${h < 12 ? 'AM' : 'PM'}</span>`;
        }
        const fr = usaRango(campo) ? partesFechaRango(val) : null;
        if (fr && fr.rango) {
            const [y, m, d] = fr.fecha.split('-');
            return `<span style="font-size:0.9rem;font-weight:600;color:var(--text-primary);">${m}/${d}/${y} · ${fr.rango.replace('-', ' - ')}</span>`;
        }
        // Completado badge
        if (['Completado', 'Completado en Formulario Externo'].includes(val)) {
            return `<span style="background:${pipeline.color}15;color:${pipeline.color};border:1px solid ${pipeline.color}30;border-radius:6px;padding:3px 10px;font-size:0.75rem;font-weight:800;"><i class="fa-solid fa-check text-green-500"></i> Completado</span>`;
        }
        return `<span style="font-size:0.9rem;font-weight:600;color:var(--text-primary);">${val}</span>`;
    };

    // Determine local isCash / isZelleOrCheque for this phase
    let isCashLocal = false;
    let isZelleOrChequeLocal = false;
    const mPagoField = campos.find(pc => pc.etiqueta.toLowerCase().includes('método de pago') || pc.etiqueta.toLowerCase().includes('metodo de pago'));
    if (mPagoField) {
        const mResp = respuestas.find(r => r.campo_id === mPagoField.id);
        if (mResp && mResp.valor) {
            const vLow = mResp.valor.trim().toLowerCase();
            if (['cash', 'efectivo (cash)', 'zelle', 'cheque'].includes(vLow)) isCashLocal = true;
            if (['zelle', 'cheque'].includes(vLow)) isZelleOrChequeLocal = true;
        }
    }

    const visibleCampos = campos.filter(c => {
        const lbl = (c.etiqueta || '').toLowerCase();
        if (isCashLocal && (lbl.includes('aprobación') || lbl.includes('aprobacion') || lbl.includes('financiera') || c.tipo === 'Aplicación de Crédito')) return false;
        if (lbl.includes('comprobante') && !isZelleOrChequeLocal) return false;
        return true;
    });

    const rowsHtml = visibleCampos.length
        ? visibleCampos.map(c => {
            const resp = respuestas.find(r => r.campo_id === c.id);
            return `
            <div style="padding:14px 0;border-bottom:1px solid var(--border);display:flex;flex-direction:column;gap:6px;">
                <span style="font-size:0.65rem;font-weight:900;text-transform:uppercase;letter-spacing:1.5px;color:#94a3b8;">${c.etiqueta}${c.es_opcional ? ' <em style="font-style:italic;font-weight:400;text-transform:none;letter-spacing:0">(Opcional)</em>' : ''}</span>
                ${renderValue(c, resp)}
            </div>`;
          }).join('')
        : `<div style="padding:24px;text-align:center;color:#94a3b8;font-style:italic;font-size:0.85rem;">
              Esta fase no tiene campos de formulario.<br>
              <small style="font-size:0.7rem;margin-top:6px;display:block;">Se avanza directamente al completarse.</small>
           </div>`;

    // Admin y CEO editan ahí mismo; los demás solo ven
    const puedeEditar = visibleCampos.length > 0 && window.getUserRoles(getCurrentUser()).some(r => ['admin', 'administrador', 'ceo'].includes(r));

    const isDesktop = window.innerWidth >= 768;
    const drawer = document.createElement('div');
    drawer.id = 'fase-preview-drawer';
    drawer.style.cssText = isDesktop
        ? 'position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,0.55);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:24px;animation:fadeIn .2s ease;'
        : 'position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,0.5);backdrop-filter:blur(4px);display:flex;align-items:flex-end;justify-content:center;animation:fadeIn .2s ease;';

    const sheetRadius = isDesktop ? '24px' : '28px 28px 0 0';
    const sheetMaxH   = isDesktop ? '82vh' : '85vh';
    const sheetMaxW   = isDesktop ? '680px' : '600px';
    const sheetAnim   = isDesktop ? 'modalIn' : 'slideUp';

    drawer.innerHTML = `
    <style>
        @keyframes slideUp  { from { transform:translateY(100%); } to { transform:translateY(0); } }
        @keyframes modalIn  { from { transform:scale(.95);opacity:0; } to { transform:scale(1);opacity:1; } }
        @keyframes fadeIn   { from { opacity:0; } to { opacity:1; } }
        #fase-preview-sheet { animation: ${sheetAnim} .28s cubic-bezier(0.16,1,0.3,1) both; }
    </style>
    <div id="fase-preview-sheet"
         style="background:var(--surface,#fff);width:100%;max-width:${sheetMaxW};border-radius:${sheetRadius};
                max-height:${sheetMaxH};display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(0,0,0,0.3);">
        <!-- Handle (mobile only) -->
        ${!isDesktop ? '<div style="width:40px;height:5px;background:#cbd5e1;border-radius:99px;margin:14px auto 0;flex-shrink:0;"></div>' : ''}

        <!-- Header -->
        <div style="padding:${isDesktop?'24px 28px 16px':'16px 20px 12px'};border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
            <div style="display:flex;align-items:center;gap:14px;">
                <div style="width:${isDesktop?'48px':'40px'};height:${isDesktop?'48px':'40px'};border-radius:16px;background:${pipeline.color}15;
                            border:1px solid ${pipeline.color}30;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                    <svg width="${isDesktop?'22':'18'}" height="${isDesktop?'22':'18'}" viewBox="0 0 24 24" fill="none" stroke="${pipeline.color}" stroke-width="2.5">
                        <polyline points="20 6 9 17 4 12"/>
                    </svg>
                </div>
                <div>
                    <h3 style="margin:0;font-size:${isDesktop?'1.15rem':'1rem'};font-weight:900;color:var(--text-primary);">${faseNombre}</h3>
                    <p style="margin:0;font-size:0.65rem;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:${pipeline.color};">
                        ${puedeEditar ? 'Puedes editar' : 'Solo Lectura'} &nbsp;·&nbsp; ${pipeline.nombre || ''}
                    </p>
                </div>
            </div>
            <button onclick="document.getElementById('fase-preview-drawer').remove()"
                    style="width:36px;height:36px;border-radius:50%;border:none;background:var(--surface-alt,#f1f5f9);
                           color:var(--text-secondary,#64748b);display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:1.1rem;flex-shrink:0;">
                <i class="fa-solid fa-xmark text-red-500"></i>
            </button>
        </div>

        <!-- Body -->
        <div id="fase-preview-cuerpo" style="flex:1;overflow-y:auto;padding:${isDesktop?'0 28px 32px':'0 20px 32px'};-webkit-overflow-scrolling:touch;">
            ${rowsHtml}
        </div>
    </div>`;


    if (puedeEditar) editarFase({
        cuerpo: drawer.querySelector('#fase-preview-cuerpo'), deal, campos: visibleCampos, verValor: renderValue,
        notaFase: visibleCampos.some(c => c.tipo === 'Técnico') ? 'Aquí solo se corrige el dato: no se le avisa al técnico ni se mueve el calendario.' : '',
        alCambiar: () => renderDetail(dealId), cerrar: () => drawer.remove(),
    });

    // Close on backdrop click
    drawer.addEventListener('click', e => {
        if (e.target === drawer) drawer.remove();
    });

    document.body.appendChild(drawer);

    // Orden enviada y sin firmar: aquí también se puede reenviar o copiar el enlace
    const cajaOrden = drawer.querySelector('[data-firma-orden]');
    if (cajaOrden) import('../firma-cliente.js?v=6').then(m => m.pintarEstadoFirma(dealId, cajaOrden, 'orden_trabajo')).catch(e => console.warn('[FIRMA]', e));
};
