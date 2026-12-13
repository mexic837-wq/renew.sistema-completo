/* ============================================================
   RENEW OS – screens/adelantos.js
   Préstamos y Adelantos (versión móvil)
   - Admin / CEO: ven TODOS los adelantos y los gestionan
     (crear, marcar como pagado, eliminar, ver documento).
   - Resto de trabajadores: solo ven SUS adelantos, en solo lectura.
   ============================================================ */
import { getDB, getCurrentUser, saveGranular, deleteRecord, uploadFile } from '../api.js';

// Solo estos rangos administran adelantos
const ROLES_GESTION = ['admin', 'administrador', 'ceo']; // igual que ROLES_ADMIN en server.js

const esPagado = (a) => a.status === 'Solventado' || a.status === 'Pagado';
const money = (n) => '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fechaCorta = (f) => {
    if (!f) return '—';
    const d = new Date(String(f).length <= 10 ? f + 'T12:00:00' : f);
    return isNaN(d) ? esc(f) : d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
};
const toast = (msg, type) => import('../components/toast.js').then(m => m.showToast(msg, type)).catch(() => {});
const persistir = (db) => { try { localStorage.setItem('rs_admin_db', JSON.stringify(db)); } catch (e) { /* cuota llena */ } };

function puedeGestionar(user) {
    const roles = window.getUserRoles ? window.getUserRoles(user) : [String(user?.rol || '').toLowerCase()];
    return roles.some(r => ROLES_GESTION.includes(r));
}

// Estado de la vista de gestión (se conserva entre re-renderizados)
const estado = { filtro: 'pendientes', busqueda: '' };

export function renderMisAdelantos() {
    const user = getCurrentUser();
    const screen = document.getElementById('screen-mis-adelantos');
    if (!user || !screen) return;

    if (puedeGestionar(user)) renderGestion(screen);
    else renderTrabajador(screen, user);
}

/* ------------------------------------------------------------
   Cabecera común
   ------------------------------------------------------------ */
function header(titulo, contador) {
    return `
        <div class="screen-header slide-in-left" style="background:linear-gradient(135deg,#0ea5e9,#2563eb);border:none;">
            <button class="back-btn" id="adelantos-back-btn" style="color:#fff;background:rgba(255,255,255,0.15);">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                    <polyline points="15 18 9 12 15 6"/>
                </svg>
            </button>
            <h2 style="color:#fff;">${titulo}</h2>
            <span style="background:rgba(255,255,255,0.2);color:#fff;border:1px solid rgba(255,255,255,0.3);padding:4px 10px;border-radius:10px;font-size:0.7rem;font-weight:800;">
                ${contador} registro${contador !== 1 ? 's' : ''}
            </span>
        </div>`;
}

function badgeEstado(a) {
    return esPagado(a)
        ? '<span style="font-size:0.6rem;font-weight:800;color:#10b981;background:rgba(16,185,129,0.12);padding:3px 8px;border-radius:99px;text-transform:uppercase;letter-spacing:.5px;">Pagado</span>'
        : '<span style="font-size:0.6rem;font-weight:800;color:#f59e0b;background:rgba(245,158,11,0.12);padding:3px 8px;border-radius:99px;text-transform:uppercase;letter-spacing:.5px;">Pendiente</span>';
}

/* ------------------------------------------------------------
   Vista TRABAJADOR (solo lectura, solo sus adelantos)
   ------------------------------------------------------------ */
function renderTrabajador(screen, user) {
    const db = getDB();
    const mios = (db.rrhh_adelantos || [])
        .filter(a => String(a.trabajador_id) === String(user.id))
        .sort((a, b) => new Date(b.created_at || b.fecha) - new Date(a.created_at || a.fecha));
    const pendiente = mios.filter(a => !esPagado(a)).reduce((s, a) => s + (Number(a.monto) || 0), 0);
    const pagado = mios.filter(esPagado).reduce((s, a) => s + (Number(a.monto) || 0), 0);

    screen.innerHTML = `
        ${header('Mis Adelantos', mios.length)}
        <div style="padding:16px 16px 100px;" class="animate-fadeIn">
            <div style="background:linear-gradient(135deg,rgba(14,165,233,0.1),rgba(37,99,235,0.05));border:1.5px solid rgba(14,165,233,0.2);border-radius:24px;padding:22px;margin-bottom:14px;display:flex;align-items:center;gap:12px;position:relative;overflow:hidden;">
                <div style="flex:1;min-width:0;">
                    <span style="font-size:0.65rem;font-weight:900;color:#0ea5e9;text-transform:uppercase;letter-spacing:1.5px;display:block;margin-bottom:4px;">Saldo Total Adeudado</span>
                    <h3 style="font-size:2rem;font-weight:950;color:var(--text-primary);margin:0;letter-spacing:-1px;">${money(pendiente)}</h3>
                    ${pagado > 0 ? `<p style="font-size:0.72rem;color:var(--text-muted);margin:4px 0 0;font-weight:700;">Ya pagado: <span style="color:#10b981;">${money(pagado)}</span></p>` : ''}
                </div>
                <div style="width:56px;height:56px;border-radius:18px;background:#0ea5e9;display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:0 8px 20px rgba(14,165,233,0.3);flex-shrink:0;">
                    <i class="fa-solid fa-sack-dollar" style="font-size:1.4rem;"></i>
                </div>
            </div>

            ${mios.length === 0 ? `
                <div style="text-align:center;padding:60px 20px;color:var(--text-muted);opacity:0.5;">
                    <i class="fa-solid fa-receipt" style="font-size:3rem;margin-bottom:16px;"></i>
                    <p style="font-weight:900;text-transform:uppercase;font-size:0.8rem;letter-spacing:1px;">Sin adelantos registrados</p>
                </div>
            ` : mios.map(a => tarjeta(a, { gestion: false })).join('')}

            <div style="margin-top:28px;text-align:center;opacity:0.45;">
                <p style="font-size:0.6rem;font-weight:800;text-transform:uppercase;letter-spacing:2px;color:var(--text-muted);">Consulte con RRHH para más detalles</p>
            </div>
        </div>`;

    document.getElementById('adelantos-back-btn')?.addEventListener('click', () => window.appNavigate('dashboard'));
}

/* ------------------------------------------------------------
   Tarjeta de adelanto
   ------------------------------------------------------------ */
function tarjeta(a, { gestion, worker }) {
    const pagado = esPagado(a);
    const nombre = worker ? `${worker.nombre || ''} ${worker.apellido || ''}`.trim() : (a.trabajador_nombre || 'Colaborador');
    const avatar = gestion
        ? (worker?.foto
            ? `<img src="${esc(worker.foto)}" alt="" style="width:44px;height:44px;border-radius:14px;object-fit:cover;flex-shrink:0;">`
            : `<div style="width:44px;height:44px;border-radius:14px;background:rgba(14,165,233,0.12);color:#0ea5e9;display:flex;align-items:center;justify-content:center;font-weight:900;flex-shrink:0;">${esc((nombre[0] || '?').toUpperCase())}</div>`)
        : `<div style="width:44px;height:44px;border-radius:14px;background:rgba(14,165,233,0.1);border:1px solid rgba(14,165,233,0.2);display:flex;align-items:center;justify-content:center;color:#0ea5e9;flex-shrink:0;"><i class="fa-solid fa-hand-holding-dollar"></i></div>`;

    const btn = (attrs, bg, color, icon, label) =>
        `<button ${attrs} style="flex:1;min-height:40px;border:none;border-radius:12px;background:${bg};color:${color};font-size:0.72rem;font-weight:800;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;">${icon}${label}</button>`;

    const acciones = [];
    if (a.document_url) {
        acciones.push(`<a href="${esc(a.document_url)}" target="_blank" rel="noopener" style="flex:1;min-height:40px;border-radius:12px;background:rgba(14,165,233,0.1);color:#0ea5e9;font-size:0.72rem;font-weight:800;display:flex;align-items:center;justify-content:center;gap:6px;text-decoration:none;"><i class="fa-solid fa-file-pdf"></i>Ver doc</a>`);
    }
    if (gestion && !pagado) acciones.push(btn(`data-pagar="${esc(a.id)}"`, 'rgba(16,185,129,0.12)', '#10b981', '<i class="fa-solid fa-check"></i>', 'Marcar pagado'));
    if (gestion) acciones.push(`<button data-eliminar="${esc(a.id)}" aria-label="Eliminar" style="width:44px;min-height:40px;border:none;border-radius:12px;background:rgba(239,68,68,0.1);color:#ef4444;cursor:pointer;flex-shrink:0;"><i class="fa-solid fa-trash"></i></button>`);

    return `
        <div style="background:var(--surface);border:1px solid var(--border);border-radius:20px;padding:14px;margin-bottom:12px;${pagado ? 'opacity:0.7;' : ''}">
            <div style="display:flex;align-items:center;gap:12px;">
                ${avatar}
                <div style="flex:1;min-width:0;">
                    ${gestion ? `<p style="font-size:0.85rem;font-weight:800;color:var(--text-primary);margin:0 0 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(nombre)}</p>` : ''}
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <span style="font-size:${gestion ? '1rem' : '1.1rem'};font-weight:900;color:${gestion ? '#0ea5e9' : 'var(--text-primary)'};${pagado ? 'text-decoration:line-through;' : ''}">${money(a.monto)}</span>
                        ${badgeEstado(a)}
                    </div>
                </div>
                <span style="font-size:0.65rem;font-weight:800;color:var(--text-muted);white-space:nowrap;align-self:flex-start;">${fechaCorta(a.fecha)}</span>
            </div>
            <p style="font-size:0.75rem;color:var(--text-muted);margin:10px 0 0;font-style:italic;line-height:1.35;">${esc(a.motivo || 'Sin motivo especificado')}</p>
            ${acciones.length ? `<div style="display:flex;gap:8px;margin-top:12px;">${acciones.join('')}</div>` : ''}
        </div>`;
}

/* ------------------------------------------------------------
   Vista GESTIÓN (Admin / CEO)
   ------------------------------------------------------------ */
function renderGestion(screen) {
    const db = getDB();
    const usuarios = db.Usuarios || [];
    const byId = new Map(usuarios.map(u => [String(u.id), u]));
    const todos = (db.rrhh_adelantos || [])
        .slice()
        .sort((a, b) => new Date(b.created_at || b.fecha) - new Date(a.created_at || a.fecha));

    const pendientes = todos.filter(a => !esPagado(a));
    const totalPendiente = pendientes.reduce((s, a) => s + (Number(a.monto) || 0), 0);
    const totalPagado = todos.filter(esPagado).reduce((s, a) => s + (Number(a.monto) || 0), 0);
    const conDeuda = new Set(pendientes.map(a => String(a.trabajador_id))).size;

    const nombreDe = (a) => {
        const w = byId.get(String(a.trabajador_id));
        return (w ? `${w.nombre || ''} ${w.apellido || ''}` : (a.trabajador_nombre || '')).toLowerCase();
    };
    const q = estado.busqueda.trim().toLowerCase();
    const visibles = todos.filter(a => {
        if (estado.filtro === 'pendientes' && esPagado(a)) return false;
        if (estado.filtro === 'pagados' && !esPagado(a)) return false;
        if (q && !nombreDe(a).includes(q) && !String(a.motivo || '').toLowerCase().includes(q)) return false;
        return true;
    });

    const chip = (key, label, n) => {
        const on = estado.filtro === key;
        return `<button data-filtro="${key}" style="flex:1;padding:9px 6px;border-radius:12px;border:1.5px solid ${on ? '#0ea5e9' : 'var(--border)'};background:${on ? 'rgba(14,165,233,0.12)' : 'var(--surface)'};color:${on ? '#0ea5e9' : 'var(--text-muted)'};font-size:0.72rem;font-weight:800;cursor:pointer;">${label} <span style="opacity:.7;">${n}</span></button>`;
    };
    const stat = (label, valor, color) => `
        <div style="flex:1;min-width:0;background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:12px;">
            <p style="font-size:0.58rem;font-weight:900;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">${label}</p>
            <p style="font-size:0.95rem;font-weight:900;color:${color};margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${valor}</p>
        </div>`;

    screen.innerHTML = `
        ${header('Adelantos', todos.length)}
        <div style="padding:16px 16px 100px;" class="animate-fadeIn">
            <div style="background:linear-gradient(135deg,rgba(14,165,233,0.1),rgba(37,99,235,0.05));border:1.5px solid rgba(14,165,233,0.2);border-radius:24px;padding:20px;margin-bottom:12px;display:flex;align-items:center;gap:12px;">
                <div style="flex:1;min-width:0;">
                    <span style="font-size:0.62rem;font-weight:900;color:#0ea5e9;text-transform:uppercase;letter-spacing:1.5px;display:block;margin-bottom:4px;">Total por cobrar al personal</span>
                    <h3 style="font-size:1.8rem;font-weight:950;color:var(--text-primary);margin:0;letter-spacing:-1px;">${money(totalPendiente)}</h3>
                </div>
                <div style="width:52px;height:52px;border-radius:16px;background:#0ea5e9;display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:0 8px 20px rgba(14,165,233,0.3);flex-shrink:0;">
                    <i class="fa-solid fa-sack-dollar" style="font-size:1.3rem;"></i>
                </div>
            </div>
            <div style="display:flex;gap:8px;margin-bottom:16px;">
                ${stat('Pagado', money(totalPagado), '#10b981')}
                ${stat('Con deuda', `${conDeuda} colab.`, '#f59e0b')}
            </div>

            <button id="adel-fab" style="width:100%;min-height:50px;margin-bottom:16px;border:none;border-radius:16px;background:linear-gradient(135deg,#0ea5e9,#2563eb);color:#fff;font-weight:900;font-size:0.85rem;display:flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 8px 20px rgba(37,99,235,0.3);cursor:pointer;">
                <i class="fa-solid fa-plus"></i> Nuevo adelanto
            </button>

            <div style="position:relative;margin-bottom:12px;">
                <i class="fa-solid fa-magnifying-glass" style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:0.85rem;"></i>
                <input id="adel-search" type="search" placeholder="Buscar colaborador o motivo..." autocomplete="off" value="${esc(estado.busqueda)}"
                    style="width:100%;padding:12px 14px 12px 40px;border-radius:14px;border:1.5px solid var(--border);background:var(--surface);color:var(--text-primary);font-size:0.85rem;font-weight:600;box-sizing:border-box;outline:none;">
            </div>
            <div style="display:flex;gap:8px;margin-bottom:16px;">
                ${chip('pendientes', 'Pendientes', pendientes.length)}
                ${chip('pagados', 'Pagados', todos.length - pendientes.length)}
                ${chip('todos', 'Todos', todos.length)}
            </div>

            <div id="adel-lista">
                ${visibles.length === 0 ? `
                    <div style="text-align:center;padding:50px 20px;color:var(--text-muted);opacity:0.55;">
                        <i class="fa-solid fa-receipt" style="font-size:2.6rem;margin-bottom:14px;"></i>
                        <p style="font-weight:900;text-transform:uppercase;font-size:0.75rem;letter-spacing:1px;">${q ? 'Sin resultados' : 'No hay adelantos en esta vista'}</p>
                    </div>
                ` : visibles.map(a => tarjeta(a, { gestion: true, worker: byId.get(String(a.trabajador_id)) })).join('')}
            </div>
        </div>`;



    document.getElementById('adelantos-back-btn')?.addEventListener('click', () => window.appNavigate('dashboard'));

    const search = document.getElementById('adel-search');
    search?.addEventListener('input', () => {
        estado.busqueda = search.value;
        const pos = search.selectionStart;
        renderGestion(screen);
        const s2 = document.getElementById('adel-search');
        if (s2) { s2.focus(); try { s2.setSelectionRange(pos, pos); } catch (e) { /* type=search */ } }
    });
    screen.querySelectorAll('[data-filtro]').forEach(b => b.addEventListener('click', () => {
        estado.filtro = b.dataset.filtro;
        renderGestion(screen);
    }));
    screen.querySelectorAll('[data-pagar]').forEach(b => b.addEventListener('click', () => marcarPagado(b.dataset.pagar, screen)));
    screen.querySelectorAll('[data-eliminar]').forEach(b => b.addEventListener('click', () => eliminar(b.dataset.eliminar, screen)));
    document.getElementById('adel-fab')?.addEventListener('click', () => abrirNuevo(screen));
}

async function marcarPagado(id, screen) {
    if (!confirm('¿Marcar este adelanto como pagado?')) return;
    const db = getDB();
    const adel = (db.rrhh_adelantos || []).find(a => String(a.id) === String(id));
    if (!adel) return;
    const previo = adel.status;
    adel.status = 'Pagado';
    try {
        await saveGranular('rrhh_adelantos', [adel]);
        persistir(db);
        toast('Adelanto marcado como pagado', 'success');
    } catch (err) {
        adel.status = previo;
        console.error('Error al pagar adelanto:', err);
        toast('Error al marcar como pagado', 'error');
    }
    renderGestion(screen);
}

async function eliminar(id, screen) {
    if (!confirm('¿Eliminar este adelanto? Esta acción no se puede deshacer.')) return;
    try {
        await deleteRecord('rrhh_adelantos', id);
        const db = getDB();
        db.rrhh_adelantos = (db.rrhh_adelantos || []).filter(a => String(a.id) !== String(id));
        persistir(db);
        toast('Adelanto eliminado', 'success');
    } catch (err) {
        console.error('Error al eliminar adelanto:', err);
        toast('Error al eliminar adelanto', 'error');
    }
    renderGestion(screen);
}

/* ------------------------------------------------------------
   Hoja inferior: Nuevo adelanto (Admin / CEO)
   ------------------------------------------------------------ */
function abrirNuevo(screen) {
    document.getElementById('adel-sheet')?.remove();
    const db = getDB();
    const trabajadores = (db.Usuarios || [])
        .filter(u => !u.is_suspended)
        .sort((a, b) => `${a.nombre || ''} ${a.apellido || ''}`.localeCompare(`${b.nombre || ''} ${b.apellido || ''}`));
    const hoy = new Date();
    const hoyStr = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;

    const campo = 'width:100%;padding:13px 14px;border-radius:14px;border:1.5px solid var(--border);background:var(--bg, var(--surface));color:var(--text-primary);font-size:0.9rem;font-weight:600;box-sizing:border-box;outline:none;';
    const label = (t) => `<label style="display:block;font-size:0.62rem;font-weight:900;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin:0 0 6px;">${t}</label>`;

    const sheet = document.createElement('div');
    sheet.id = 'adel-sheet';
    sheet.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(15,23,42,0.55);display:flex;align-items:flex-end;justify-content:center;';
    sheet.innerHTML = `
        <div style="width:100%;max-width:520px;max-height:92vh;overflow-y:auto;background:var(--surface);border-radius:26px 26px 0 0;padding:10px 18px calc(20px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 40px rgba(0,0,0,0.25);">
            <div style="width:42px;height:5px;border-radius:99px;background:var(--border);margin:0 auto 14px;"></div>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
                <h3 style="margin:0;font-size:1.1rem;font-weight:900;color:var(--text-primary);">Nuevo adelanto</h3>
                <button id="adel-sheet-close" aria-label="Cerrar" style="width:36px;height:36px;border:none;border-radius:12px;background:rgba(148,163,184,0.15);color:var(--text-muted);font-size:1.2rem;cursor:pointer;">&times;</button>
            </div>

            <div style="margin-bottom:14px;">
                ${label('Colaborador *')}
                <select id="adel-n-worker" style="${campo}">
                    <option value="">Seleccione un colaborador...</option>
                    ${trabajadores.map(u => `<option value="${esc(u.id)}">${esc(`${u.nombre || ''} ${u.apellido || ''}`.trim())}</option>`).join('')}
                </select>
            </div>
            <div style="display:flex;gap:10px;margin-bottom:14px;">
                <div style="flex:1;min-width:0;">
                    ${label('Monto (USD) *')}
                    <input id="adel-n-monto" type="text" inputmode="decimal" placeholder="0.00" style="${campo}">
                </div>
                <div style="flex:1;min-width:0;">
                    ${label('Fecha *')}
                    <input id="adel-n-fecha" type="date" value="${hoyStr}" style="${campo}">
                </div>
            </div>
            <div style="margin-bottom:14px;">
                ${label('Motivo')}
                <textarea id="adel-n-motivo" rows="2" placeholder="Ej: Préstamo, adelanto de comisión..." style="${campo}resize:none;"></textarea>
            </div>
            <div style="margin-bottom:18px;">
                ${label('Documento (opcional)')}
                <label for="adel-n-doc" style="display:flex;align-items:center;gap:10px;padding:14px;border-radius:14px;border:1.5px dashed var(--border);color:var(--text-muted);font-size:0.8rem;font-weight:700;cursor:pointer;">
                    <i class="fa-solid fa-paperclip" style="color:#0ea5e9;"></i>
                    <span id="adel-n-doc-lbl" style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Subir PDF o foto</span>
                </label>
                <input id="adel-n-doc" type="file" accept="application/pdf,image/*" style="display:none;">
            </div>

            <button id="adel-n-save" style="width:100%;min-height:52px;border:none;border-radius:16px;background:linear-gradient(135deg,#0ea5e9,#2563eb);color:#fff;font-size:0.9rem;font-weight:900;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;">
                <i class="fa-solid fa-check"></i> Guardar y notificar
            </button>
        </div>`;
    document.body.appendChild(sheet);

    const cerrar = () => sheet.remove();
    sheet.addEventListener('click', (e) => { if (e.target === sheet) cerrar(); });
    sheet.querySelector('#adel-sheet-close').addEventListener('click', cerrar);

    const fileInp = sheet.querySelector('#adel-n-doc');
    fileInp.addEventListener('change', () => {
        sheet.querySelector('#adel-n-doc-lbl').textContent = fileInp.files[0]?.name || 'Subir PDF o foto';
    });

    sheet.querySelector('#adel-n-save').addEventListener('click', async () => {
        const workerId = sheet.querySelector('#adel-n-worker').value;
        const monto = parseFloat(String(sheet.querySelector('#adel-n-monto').value).replace(/[,$\s]/g, ''));
        const fecha = sheet.querySelector('#adel-n-fecha').value;
        const motivo = sheet.querySelector('#adel-n-motivo').value.trim();

        if (!workerId || !fecha || !(monto > 0)) {
            toast('Complete colaborador, monto y fecha.', 'error');
            return;
        }

        const btn = sheet.querySelector('#adel-n-save');
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';

        try {
            let docUrl = null;
            if (fileInp.files[0]) docUrl = await uploadFile(fileInp.files[0], 'hr-adelantos');

            const w = trabajadores.find(u => String(u.id) === String(workerId));
            const nuevo = {
                id: (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString()),
                trabajador_id: workerId,
                trabajador_nombre: w ? `${w.nombre || ''} ${w.apellido || ''}`.trim() : 'Staff',
                monto,
                fecha,
                motivo,
                document_url: docUrl,
                created_at: new Date().toISOString()
            };

            // saveGranular también lo agrega al caché local
            await saveGranular('rrhh_adelantos', [nuevo]);
            const db2 = getDB();
            if (!db2.rrhh_adelantos.some(a => a.id === nuevo.id)) db2.rrhh_adelantos.push(nuevo);
            persistir(db2);

            toast('Adelanto registrado correctamente', 'success');
            cerrar();
            estado.filtro = 'pendientes';
            renderGestion(screen);
        } catch (err) {
            console.error('Error guardando adelanto:', err);
            toast('Error al guardar el adelanto', 'error');
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-check"></i> Guardar y notificar';
        }
    });
}
