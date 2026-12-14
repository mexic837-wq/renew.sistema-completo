/* ============================================================
   RENEW OS – components/declinar-aplicacion.js
   Declinar una aplicación (proyecto en su primera fase, "Aprobación")
   y reactivarla. Lo usan el detalle del proyecto (portal de ventas)
   y el panel del Kanban de Renew OS.
   La validación (permiso y fase) la hace el servidor.
   ============================================================ */

const MOTIVOS = ['Crédito no aprobado', 'Cliente desistió', 'Otro'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (msg, tipo) => import('./toast.js').then(m => m.showToast(msg, tipo)).catch(() => alert(msg));

async function llamar(ruta, cuerpo) {
    const r = await fetch(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return j;
}

// Copia los cambios en la base local para que la pantalla no los pise al guardar después
function aplicarLocal(db, res) {
    if (!db) return;
    const p = (db.Proyectos_Dinamicos || []).find(x => String(x.id) === String(res.proyecto?.id));
    if (p) p.estado = res.proyecto.estado;
    const c = (db.Clientes_Maestro || []).find(x => String(x.id) === String(res.cliente?.id));
    if (c) Object.assign(c, res.cliente);
}

// Pide el motivo. Devuelve el texto o null si se cancela.
function pedirMotivo(nombreCliente) {
    return new Promise((resolve) => {
        const fondo = document.createElement('div');
        fondo.style.cssText = 'position:fixed;inset:0;z-index:20050;background:rgba(2,6,23,.6);display:flex;align-items:center;justify-content:center;padding:16px;font-family:Inter,sans-serif;';
        fondo.innerHTML = `
          <div style="width:100%;max-width:420px;background:var(--surface,#fff);color:var(--text-primary,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:20px;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,.35);">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
              <span style="width:40px;height:40px;border-radius:12px;background:rgba(239,68,68,.12);color:#ef4444;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><i class="fa-solid fa-ban"></i></span>
              <div style="min-width:0;"><b style="display:block;font-size:1rem;">Declinar aplicación</b>
              <span style="font-size:.78rem;color:var(--text-muted,#64748b);">${esc(nombreCliente || '')}</span></div>
            </div>
            <p style="font-size:.7rem;font-weight:900;text-transform:uppercase;letter-spacing:1px;color:var(--text-muted,#64748b);margin:0 0 8px;">Motivo</p>
            <div id="da-opc" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
              ${MOTIVOS.map(m => `<button type="button" data-m="${esc(m)}" style="padding:9px 13px;border-radius:12px;border:1.5px solid var(--border,#e2e8f0);background:transparent;color:var(--text-primary,#0f172a);font-weight:800;font-size:.8rem;cursor:pointer;font-family:inherit;">${esc(m)}</button>`).join('')}
            </div>
            <textarea id="da-txt" rows="3" placeholder="Detalle (opcional, obligatorio si eliges Otro)" style="width:100%;box-sizing:border-box;padding:11px 13px;border-radius:12px;border:1.5px solid var(--border,#e2e8f0);background:var(--surface-alt,#f1f5f9);color:var(--text-primary,#0f172a);font-family:inherit;font-size:.85rem;resize:vertical;outline:none;"></textarea>
            <p style="font-size:.74rem;color:var(--text-muted,#64748b);margin:8px 2px 14px;line-height:1.4;">El cliente pasa a <b style="color:#ef4444;">Declinado</b> y el proyecto sale del Kanban. No se borra nada: se puede reactivar desde la ficha del cliente.</p>
            <div style="display:flex;gap:8px;">
              <button type="button" id="da-cancelar" style="flex:1;padding:12px;border-radius:12px;border:1px solid var(--border,#e2e8f0);background:transparent;color:var(--text-primary,#0f172a);font-weight:800;cursor:pointer;font-family:inherit;">Cancelar</button>
              <button type="button" id="da-ok" style="flex:1;padding:12px;border-radius:12px;border:none;background:#ef4444;color:#fff;font-weight:900;cursor:pointer;font-family:inherit;"><i class="fa-solid fa-ban"></i> Declinar</button>
            </div>
          </div>`;
        document.body.appendChild(fondo);
        let elegido = '';
        const cerrar = (v) => { fondo.remove(); resolve(v); };
        fondo.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => {
            elegido = b.dataset.m;
            fondo.querySelectorAll('[data-m]').forEach(x => {
                const on = x === b;
                x.style.borderColor = on ? '#ef4444' : 'var(--border,#e2e8f0)';
                x.style.color = on ? '#ef4444' : 'var(--text-primary,#0f172a)';
                x.style.background = on ? 'rgba(239,68,68,.08)' : 'transparent';
            });
            if (elegido === 'Otro') fondo.querySelector('#da-txt').focus();
        }));
        fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(null); });
        fondo.querySelector('#da-cancelar').onclick = () => cerrar(null);
        fondo.querySelector('#da-ok').onclick = () => {
            const det = fondo.querySelector('#da-txt').value.trim();
            if (!elegido) return toast('Elige el motivo', 'error');
            if (elegido === 'Otro' && !det) return toast('Escribe el motivo', 'error');
            cerrar(elegido === 'Otro' ? det : (det ? `${elegido}: ${det}` : elegido));
        };
    });
}

/** Declina la aplicación. Devuelve true si se declinó. */
export async function declinarAplicacion({ proyectoId, nombreCliente, db }) {
    const motivo = await pedirMotivo(nombreCliente);
    if (!motivo) return false;
    try {
        const res = await llamar(`/api/proyectos/${encodeURIComponent(proyectoId)}/declinar`, { motivo });
        aplicarLocal(db, res);
        toast('Aplicación declinada', 'success');
        return true;
    } catch (e) {
        toast(e.message, 'error');
        return false;
    }
}

/** Reactiva una aplicación declinada (vuelve a Aplicado, en la fase Aprobación). */
export async function reactivarAplicacion({ proyectoId, db }) {
    if (!confirm('¿Reactivar la aplicación? El cliente vuelve a Aplicado, en la fase de Aprobación.')) return false;
    try {
        const res = await llamar(`/api/proyectos/${encodeURIComponent(proyectoId)}/reactivar`);
        aplicarLocal(db, res);
        toast('Aplicación reactivada', 'success');
        return true;
    } catch (e) {
        toast(e.message, 'error');
        return false;
    }
}
