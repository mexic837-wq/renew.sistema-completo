/* ============================================================
   RENEW OS – components/editar-fase.js
   Edición rápida de una fase desde su vista previa (tocando el círculo). Solo Admin y CEO.
   - Datos (técnico, fechas, opciones, textos): se guardan juntos con "Guardar cambios" en
     /api/proyectos/:id/fase-datos, que valida el permiso. No avisa a nadie ni avanza la fase.
   - Archivos y fotos: se suben o se quitan en el momento.
   ============================================================ */
import { getDB, saveGranular, uploadFile } from '../api.js';
import { showToast } from './toast.js';
import { pedirDatosRecibo } from './monto-recibo.js?v=3';
import { usaRango, htmlFechaRango } from '../fecha-rango.js?v=2';

const TIPOS_ARCHIVO = ['Archivo', 'Contrato', 'Aplicación de Crédito', 'Orden de Trabajo', 'Recibo Vendedor', 'Recibo Representante', 'Recibo Tecnico'];
export const esCampoArchivo = (c) => TIPOS_ARCHIVO.includes(c?.tipo);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vacio = (v) => (['No subido', 'No provisto', undefined, null].includes(v) ? '' : String(v));
const nombre = (u) => `${u.nombre || ''} ${u.apellido || ''}`.trim();
const esUrl = (v) => /^(https?:|\/api\/|\/uploads\/|data:)/.test(v || '');
const respDe = (dealId, campoId) => (getDB().Respuestas_Dinamicas || []).find(r => String(r.proyecto_id) === String(dealId) && String(r.campo_id) === String(campoId));

export function archivosDe(valor) {
    const t = String(valor || '').trim();
    if (t.startsWith('data:')) return [t];
    let lista = t.split(',');
    if (t.startsWith('[')) { try { lista = JSON.parse(t).map(x => (x && typeof x === 'object' ? x.url : x)); } catch (e) { /* no era una lista */ } }
    return lista.map(x => String(x || '').trim()).filter(esUrl);
}

/** Control para un campo de datos. */
function controlDato(c, valor, deal) {
    const et = (c.etiqueta || '').toLowerCase(), id = `ef_${c.id}`;
    const lista = (opciones, elegido, ph) => `<select id="${esc(id)}"><option value="">${ph}</option>${opciones.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(elegido) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    const usuarios = getDB().Usuarios || [];
    if (c.tipo === 'Técnico' || c.tipo === 'Asignación' || c.tipo === 'Desplegable de Usuarios') {
        const tec = c.tipo === 'Técnico';
        const elegido = tec && !usuarios.some(u => String(u.id) === valor) ? String(deal.tecnico_id || '') : valor;
        const personas = usuarios.filter(u => String(u.id) === elegido || (!u.is_suspended && (!tec || window.getUserRoles(u).some(r => /t[eé]cn[io]co/i.test(r)))));
        return lista(personas.map(u => [u.id, nombre(u)]).sort((a, b) => a[1].localeCompare(b[1])), elegido, tec ? 'Pendiente: escoger técnico' : 'Escoger persona...');
    }
    if (c.tipo === 'Desplegable' || c.tipo === 'select' || et.includes('financiera')) {
        let texto = String(c.opciones || '').split('|META|')[0];
        if (et.includes('financiera') && !texto.includes(',')) texto = 'Time Investment, NewSpring Acceptance, Foundation Finance Company, RFFC Financial, Wisetack, Pinnacle Finance, FirstCredit, FIGURE, Home Run Financing, Ygrene';
        const ops = texto.split(',').map(o => o.trim()).filter(Boolean);
        if (valor && !ops.includes(valor)) ops.unshift(valor);
        return lista(ops.map(o => [o, o]), valor, 'Escoge una opción');
    }
    if (usaRango(c)) return htmlFechaRango(esc(id), valor);
    if (c.tipo === 'FechaHora' || c.tipo === 'Fecha y Hora') return `<input type="datetime-local" id="${esc(id)}" value="${esc(/^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor + 'T09:00' : valor.slice(0, 16))}">`;
    if (c.tipo === 'Fecha') return `<input type="date" id="${esc(id)}" value="${esc(valor.slice(0, 10))}">`;
    if (c.tipo === 'textarea' || /nota|observaci|comentario/.test(et)) return `<textarea id="${esc(id)}" rows="3" maxlength="5000">${esc(valor)}</textarea>`;
    return `<input type="${c.tipo === 'Número' ? 'number' : 'text'}" ${c.tipo === 'Número' ? 'step="any"' : 'maxlength="5000"'} id="${esc(id)}" value="${esc(valor)}">`;
}

/** Archivos ya subidos (con su botón de quitar) y botón para agregar. otro: lo que muestra la ficha del cliente si la fase no tiene. */
function controlArchivos(c, valor, otro) {
    const urls = archivosDe(valor);
    return `
        ${urls.length ? `<div class="ef-archivos">${urls.map((u, i) => `
            <div class="ef-archivo">
                <a href="${esc(u)}" target="_blank" rel="noopener" aria-label="Abrir archivo ${i + 1}">${/pdf/i.test(u) ? '<i class="fa-solid fa-file-pdf"></i>' : `<img src="${esc(u)}" alt="" loading="lazy">`}</a>
                <button type="button" data-ef-quitar="${i}" aria-label="Quitar archivo ${i + 1}"><i class="fa-solid fa-xmark"></i></button>
            </div>`).join('')}</div>` : otro}
        <label class="ef-subir"><i class="fa-solid fa-plus"></i> <span>${/foto/i.test(c.etiqueta || '') ? 'Agregar fotos' : 'Agregar archivo'}</span>
            <input type="file" accept="image/*,.pdf" multiple></label>`;
}

/**
 * Llena el cuerpo de la vista previa con los campos editables.
 * verValor(campo, resp): cómo se muestra en modo lectura. alCambiar(): vuelve a pintar el proyecto.
 */
export function editarFase({ cuerpo, deal, campos, notaFase, verValor, alCambiar, cerrar }) {
    estilos();
    const datos = campos.filter(c => !esCampoArchivo(c));
    const fila = (c) => {
        const resp = respDe(deal.id, c.id);
        return `<div class="ef-campo" data-campo="${esc(c.id)}">
            <span class="ef-etiqueta">${esc(c.etiqueta)}${c.es_opcional ? ' <em>(Opcional)</em>' : ''}</span>
            <div class="ef-control">${esCampoArchivo(c) ? controlArchivos(c, resp?.valor, verValor(c, resp)) : controlDato(c, vacio(resp?.valor), deal)}</div>
        </div>`;
    };
    cuerpo.innerHTML = `<form class="ef-form" novalidate>
        ${campos.map(fila).join('')}
        ${notaFase ? `<p class="ef-nota">${esc(notaFase)}</p>` : ''}
        ${datos.length ? '<div class="ef-pie"><button type="submit" class="ef-guardar">Guardar cambios</button></div>' : ''}
    </form>`;
    const form = cuerpo.querySelector('form');
    const leer = (c) => form.querySelector(`#${CSS.escape('ef_' + c.id)}`)?.value.trim() ?? '';
    const inicial = new Map(datos.map(c => [c.id, leer(c)]));
    const repintar = (c) => { form.querySelector(`[data-campo="${CSS.escape(String(c.id))}"]`).outerHTML = fila(c); };
    const campoDe = (el) => campos.find(c => String(c.id) === el.closest('[data-campo]')?.dataset.campo);

    form.addEventListener('change', async (e) => {
        if (e.target.type !== 'file' || !e.target.files.length) return;
        const c = campoDe(e.target), files = [...e.target.files];
        const texto = e.target.closest('.ef-subir').querySelector('span');
        let recibo = null;
        if (/recibo/i.test(c.etiqueta || '')) {
            recibo = await pedirDatosRecibo(c.etiqueta, files);
            if (!recibo) { e.target.value = ''; return; } // canceló: no se sube nada
        }
        form.classList.add('is-ocupado');
        const db = getDB();
        let fallo = null, listos = 0;
        const nuevas = [];
        for (const f of files) {
            texto.textContent = files.length > 1 ? `Subiendo ${listos + 1} de ${files.length}...` : 'Subiendo...';
            try {
                const url = await uploadFile(f, 'projects');
                if (!url) throw new Error('No se pudo subir ' + f.name);
                nuevas.push(url);
                listos++;
            } catch (err) { fallo = err; break; }
        }
        if (nuevas.length) {
            // Se toma lo que haya ahora: otra persona pudo agregar archivos mientras subía
            const resp = respDe(deal.id, c.id), antes = resp?.valor;
            const nueva = { ...(resp || { id: `resp_ef_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, proyecto_id: deal.id, campo_id: c.id }), valor: [...archivosDe(antes), ...nuevas].join(',') };
            if (recibo) window._datosRecibo = { campoId: c.id, ...recibo }; // lo usa api.js al registrar el recibo
            try { await saveGranular('respuestas_dinamicas', [nueva]); } catch (err) {
                fallo = err;
                nuevas.length = 0;
                window._datosRecibo = null;
                const lista = db.Respuestas_Dinamicas || [], i = lista.findIndex(r => r.id === nueva.id);
                if (i >= 0) { if (resp) lista[i].valor = antes; else lista.splice(i, 1); }
            }
        }
        form.classList.remove('is-ocupado');
        repintar(c);
        if (nuevas.length) { showToast(nuevas.length > 1 ? `${nuevas.length} archivos agregados` : 'Archivo agregado', 'success'); alCambiar(); }
        if (fallo) showToast('No se pudo subir: ' + fallo.message, 'error');
    });

    form.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-ef-quitar]');
        if (!b) return;
        const c = campoDe(b), url = archivosDe(respDe(deal.id, c.id)?.valor)[Number(b.dataset.efQuitar)];
        if (!url) return repintar(c);
        b.disabled = true;
        await window.deleteProjectDetailFile(deal.id, c.id, url); // pregunta, borra y vuelve a pintar el proyecto
        repintar(c);
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const respuestas = Object.fromEntries(datos.map(c => [c.id, leer(c)]).filter(([id, v]) => v !== inicial.get(id)));
        if (!Object.keys(respuestas).length) return cerrar();
        const b = form.querySelector('.ef-guardar');
        b.disabled = true;
        b.textContent = 'Guardando...';
        try {
            const r = await fetch(`/api/proyectos/${encodeURIComponent(deal.id)}/fase-datos`, {
                method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ respuestas }),
            });
            const out = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(out.error || `Error ${r.status}`);
            window.__rsLastLocalWrite = Date.now(); // que la sincronización de fondo no traiga la versión anterior
            const db = getDB();
            db.Respuestas_Dinamicas = db.Respuestas_Dinamicas || [];
            out.filas.forEach(f => {
                const x = db.Respuestas_Dinamicas.find(y => y.id === f.id);
                if (x) Object.assign(x, f); else db.Respuestas_Dinamicas.push(f);
            });
            if ('tecnico_id' in out) Object.assign((db.Proyectos_Dinamicos || []).find(x => x.id === deal.id) || {}, { tecnico_id: out.tecnico_id });
            showToast('Cambios guardados', 'success');
            cerrar();
            alCambiar();
        } catch (err) {
            b.disabled = false;
            b.textContent = 'Guardar cambios';
            showToast(err.message, 'error');
        }
    });
}

function estilos() {
    if (document.getElementById('ef-estilos')) return;
    const s = document.createElement('style');
    s.id = 'ef-estilos';
    s.textContent = `
    .ef-form{margin:0}
    .ef-form.is-ocupado{pointer-events:none;opacity:.7}
    .ef-campo{padding:14px 0;border-bottom:1px solid var(--border);display:flex;flex-direction:column;gap:8px}
    .ef-etiqueta{font-size:.78rem;font-weight:800;color:var(--text-muted)}
    .ef-etiqueta em{font-weight:400}
    .ef-control input:not([type=file]):not([type=hidden]),.ef-control select,.ef-control textarea{width:100%;min-height:46px;box-sizing:border-box;padding:11px 12px;border:1px solid var(--border);border-radius:12px;background:var(--surface-alt);color:var(--text-primary);font:inherit;font-size:16px}
    .ef-control textarea{resize:vertical}
    .ef-control div>input[type=date],.ef-control div>select{width:auto}
    body.dark-theme .ef-control input{color-scheme:dark}
    .ef-archivos{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:10px}
    .ef-archivo{position:relative;width:84px;height:84px}
    .ef-archivo a{display:flex;align-items:center;justify-content:center;width:100%;height:100%;border:1px solid var(--border);border-radius:12px;overflow:hidden;background:var(--surface-alt);color:#ef4444;font-size:1.7rem}
    .ef-archivo img{width:100%;height:100%;object-fit:cover}
    .ef-archivo button{position:absolute;top:-8px;right:-8px;width:32px;height:32px;border:2px solid var(--surface);border-radius:50%;background:#ef4444;color:#fff;cursor:pointer}
    .ef-subir{position:relative;display:flex;align-items:center;justify-content:center;gap:8px;min-height:46px;margin-top:8px;border:1.5px dashed var(--border);border-radius:12px;color:var(--text-primary);font-size:.86rem;font-weight:800;cursor:pointer}
    .ef-subir:hover{border-color:var(--primary)}
    .ef-subir:focus-within{outline:2px solid var(--primary);outline-offset:2px}
    .ef-subir input{position:absolute;width:1px;height:1px;opacity:0}
    .ef-nota{margin:14px 0 0;font-size:.8rem;color:var(--text-muted)}
    .ef-pie{position:sticky;bottom:-32px;z-index:1;margin:6px 0 -32px;padding:12px 0 20px;background:var(--surface)}
    .ef-guardar{width:100%;min-height:50px;border:0;border-radius:14px;background:var(--primary);color:#0f172a;font:inherit;font-weight:900;cursor:pointer}
    .ef-guardar:disabled{opacity:.6}`;
    document.head.appendChild(s);
}
