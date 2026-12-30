/* ============================================================
   RENEW OS – admin-salud.js
   Sección "Salud del sistema" (solo las dos cuentas de guardian.js): estado de Supabase, n8n, WhatsApp y el servidor,
   historial de errores con su causa y números que reciben los avisos. Los datos vienen de guardian.js.
   ============================================================ */
import { api, esc } from './screens/servicios.js?v=13';

const toast = (m, t) => import('./components/toast.js').then(x => x.showToast(m, t)).catch(() => {});
const estado = { datos: null, ver: 'error', origen: '' };
const enviar = (ruta, body, method = 'POST') => api('/api/guardian' + ruta, { method, body: JSON.stringify(body || {}) });
const cuando = (t) => new Date(t).toLocaleString('es-US', { timeZone: 'America/New_York', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).replace(/([ap])\.\s?m\./, '$1m');
const ORIGEN = { n8n: 'Flujos de n8n', sistema: 'Sistema', supabase: 'Supabase', archivos: 'Archivos', whatsapp: 'WhatsApp', servidor: 'Servidor', contenedores: 'Servidor', disco: 'Servidor', memoria: 'Servidor', auditoria: 'Revisiones' };

function estilos() {
    if (document.getElementById('sal-css')) return;
    const st = document.createElement('style');
    st.id = 'sal-css';
    st.textContent = `
    .sal { --papel:#fff; --linea:#e2e8f0; --tinta:#0f172a; --suave:#5b6b80; --campo:#f8fafc; --bien:#047857; --mal:#c2281d; --ojo:#a15c00; margin-top:24px; color:var(--tinta); display:grid; gap:16px; }
    html.dark .sal { --papel:#151b26; --linea:rgba(255,255,255,.09); --tinta:#f1f5f9; --suave:#9aa9bd; --campo:#0e131c; --bien:#34d399; --mal:#ff8a80; --ojo:#fbbf24; }
    .sal-caja { background:var(--papel); border:1px solid var(--linea); border-radius:16px; padding:20px; min-width:0; }
    .sal h3 { font-size:16px; font-weight:700; margin:0; } .sal p { margin:0; } .sal .s { color:var(--suave); font-size:13px; }
    .sal-cab { display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between; }
    .sal-cab .grande { font-size:20px; font-weight:700; }
    .sal-lista { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr)); gap:0 28px; margin-top:12px; }
    .sal-fila { display:flex; gap:10px; padding:11px 0; border-top:1px solid var(--linea); min-width:0; font-size:14px; }
    .sal-fila i { margin-top:4px; width:16px; } .sal-fila b { display:block; font-weight:600; } .sal-fila div { min-width:0; overflow-wrap:anywhere; }
    .bien { color:var(--bien); } .mal { color:var(--mal); } .ojo { color:var(--ojo); } .nd { color:var(--suave); }
    .sal-btn { min-height:44px; padding:0 16px; border-radius:10px; border:1px solid var(--linea); background:var(--papel); color:inherit; font-weight:600; font-size:14px; }
    .sal-btn.p { background:#00766c; border-color:#00766c; color:#fff; } .sal-btn:disabled { opacity:.6; }
    .sal-btns { display:flex; flex-wrap:wrap; gap:8px; }
    .sal select, .sal input { min-height:44px; width:100%; padding:0 12px; border-radius:10px; border:1px solid var(--linea); background:var(--campo); color:inherit; font-size:16px; }
    .sal-cab select { width:auto; max-width:100%; }
    .sal-err { border-top:1px solid var(--linea); padding:14px 0; font-size:14px; overflow-wrap:anywhere; } .sal-err:last-child { padding-bottom:0; }
    .sal-err summary { cursor:pointer; list-style:none; display:flex; gap:10px; min-height:44px; } .sal-err summary::-webkit-details-marker { display:none; }
    .sal-err summary > div { min-width:0; flex:1; } .sal-err summary > i { margin-top:4px; width:16px; }
    .sal-err dl { margin:8px 0 0 26px; display:grid; gap:8px; } .sal-err dt { color:var(--suave); font-size:12px; } .sal-err dd { margin:0; } .sal-err a { color:var(--bien); text-decoration:underline; }
    .sal-campos { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr)); gap:14px; margin:14px 0; } .sal-campos label { font-size:13px; font-weight:600; display:grid; gap:6px; align-content:start; } .sal-campos small { font-weight:400; color:var(--suave); }`;
    document.head.appendChild(st);
}
const marca = (ok) => (ok === true ? '<i class="fa-solid fa-circle-check bien"></i>' : ok === false ? '<i class="fa-solid fa-circle-xmark mal"></i>' : '<i class="fa-solid fa-circle-question nd"></i>');

export async function renderSalud(canvas) {
    estilos();
    if (!estado.datos) canvas.innerHTML = '<div class="mt-6 p-16 text-center text-gray-400"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>';
    try { estado.datos = await api('/api/guardian'); if (canvas.isConnected) pintar(canvas); }
    catch (e) { canvas.innerHTML = `<div class="sal"><div class="sal-caja">${esc(e.message)}</div></div>`; }
}

function pintar(canvas) {
    const d = estado.datos, mal = d.servicios.filter(s => s.ok === false), apagados = d.contenedores.filter(c => !c.encendido);
    const problema = mal.length || apagados.length, dia = Date.now() - 864e5;
    const lista = d.historial.filter(x => (estado.ver === 'todo' || x.nivel !== 'ok') && (!estado.origen || ORIGEN[x.origen] === estado.origen));
    const hoy = d.historial.filter(x => x.nivel === 'error' && x.t > dia).length;
    const falta = [!d.config.numeros.length && 'los números de WhatsApp', !d.config.n8n_key && 'la clave de n8n'].filter(Boolean);
    canvas.innerHTML = `<div class="sal">
        <section class="sal-caja">
            <div class="sal-cab"><div><p class="grande ${problema ? 'mal' : d.servicios.length ? 'bien' : ''}">${problema ? 'Hay algo que no funciona' : d.servicios.length ? 'Todo funciona' : 'Primera revisión en curso'}</p>
                <p class="s">${hoy ? `${hoy} ${hoy === 1 ? 'error' : 'errores'} en las últimas 24 horas` : 'Sin errores en las últimas 24 horas'}. ${d.auditoria ? `Última revisión completa: ${cuando(d.auditoria.t)}` : 'Todavía no hay una revisión completa'}.</p></div>
                <button class="sal-btn p" data-a="revisar">Revisar ahora</button></div>
            <div class="sal-lista">${d.servicios.map(s => `<div class="sal-fila">${marca(s.ok)}<div><b>${esc(s.nombre)}</b><span class="s">${esc(s.texto || '')}</span></div></div>`).join('')}
                <div class="sal-fila">${marca(d.docker === false ? null : d.docker ? !apagados.length : null)}<div><b>Programas del servidor</b><span class="s">${d.docker === false ? 'Sin permiso para verlos' : apagados.length ? `Apagados: ${esc(apagados.map(c => c.nombre).join(', '))}` : d.docker ? `${d.contenedores.length} encendidos` : 'Revisando'}</span></div></div>
                <div class="sal-fila">${marca(d.config.n8n_key ? !d.n8n.error : null)}<div><b>Flujos de n8n</b><span class="s">${!d.config.n8n_key ? 'Falta la clave de n8n' : esc(d.n8n.error) || `${d.n8n.flujos.filter(f => f.activo).length} activos de ${d.n8n.flujos.length}`}</span></div></div></div>
        </section>
        ${d.auditoria ? `<section class="sal-caja"><h3>Resultado de la última revisión completa</h3><div class="sal-lista">${d.auditoria.puntos.map(p => `<div class="sal-fila">${marca(p.ok)}<div>${esc(p.texto)}</div></div>`).join('')}</div></section>` : ''}
        <section class="sal-caja">
            <div class="sal-cab"><h3>Historial</h3><div class="sal-btns">
                <select data-f="ver" aria-label="Qué mostrar"><option value="error">Solo problemas</option><option value="todo">Todo</option></select>
                <select data-f="origen" aria-label="De dónde"><option value="">De todas partes</option>${[...new Set(Object.values(ORIGEN))].map(o => `<option>${o}</option>`).join('')}</select></div></div>
            <div style="margin-top:12px">${lista.length ? lista.slice(0, 100).map(x => `<details class="sal-err"><summary><i class="fa-solid ${x.nivel === 'ok' ? 'fa-circle-check bien' : x.nivel === 'aviso' ? 'fa-triangle-exclamation ojo' : 'fa-circle-xmark mal'}"></i>
                <div><b>${esc(x.titulo)}</b>${x.veces > 1 ? ` <span class="s">(${x.veces} veces)</span>` : ''}<br><span class="s">${cuando(x.t)} · ${esc(ORIGEN[x.origen] || x.origen)}${x.causa ? ` · ${esc(x.causa)}` : ''}</span></div></summary>
                <dl>${x.detalle ? `<div><dt>Detalle</dt><dd>${esc(x.detalle)}</dd></div>` : ''}${x.hacer ? `<div><dt>Qué hacer</dt><dd>${esc(x.hacer)}</dd></div>` : ''}${/^https:\/\//.test(x.enlace || '') ? `<div><dd><a href="${esc(x.enlace)}" target="_blank" rel="noopener">Abrir en n8n</a></dd></div>` : ''}</dl></details>`).join('') : '<p class="s">No hay nada que mostrar.</p>'}</div>
        </section>
        <section class="sal-caja">
            <h3>Avisos</h3><p class="s" style="margin-top:4px">${falta.length ? `${falta.length > 1 || !d.config.numeros.length ? 'Faltan' : 'Falta'} ${falta.join(' y ')}.` : 'Los errores se avisan al momento, y cada 12 horas llega un resumen.'}${d.porEnviar ? ` Hay ${d.porEnviar} aviso(s) esperando a que WhatsApp responda.` : ''}${d.config.deCuentas && d.config.numeros.length ? ' Los números salen de los teléfonos de las dos cuentas; aquí puedes cambiarlos.' : ''}</p>
            <form data-f="config"><div class="sal-campos">
                ${[0, 1].map(i => `<label>WhatsApp ${i + 1}<input name="n${i}" type="tel" inputmode="tel" autocomplete="off" value="${esc(d.config.numeros[i] ? '+' + d.config.numeros[i] : '')}"><small>Con el código del país, por ejemplo +1 para Estados Unidos.</small></label>`).join('')}
                <label>Clave de n8n<input name="n8n_key" type="password" autocomplete="new-password"><small>${d.config.n8n_key ? 'Ya está guardada. Escribe otra solo para cambiarla.' : 'En n8n: Settings, n8n API, Create an API key.'}</small></label>
                <label>Clave de Evolution<input name="evo_key" type="password" autocomplete="new-password"><small>${d.config.evo_key ? 'Ya está guardada. Escribe otra solo para cambiarla.' : 'La misma de los flujos. Permite avisar aunque n8n esté caído.'}</small></label></div>
                <div class="sal-btns"><button class="sal-btn p" type="submit">Guardar</button><button class="sal-btn" type="button" data-a="probar">Enviar prueba</button></div></form>
        </section></div>`;
    canvas.querySelectorAll('select[data-f]').forEach(s => { s.value = estado[s.dataset.f]; s.onchange = () => { estado[s.dataset.f] = s.value; pintar(canvas); }; });
    const con = async (b, texto, f) => {
        const antes = b.textContent; b.disabled = true; b.textContent = texto;
        try { await f(); } catch (e) { toast(e.message, 'error'); } finally { b.disabled = false; b.textContent = antes; }
    };
    canvas.querySelector('[data-a=revisar]').onclick = (e) => con(e.currentTarget, 'Revisando…', async () => { await enviar('/revisar'); await renderSalud(canvas); toast('Revisión terminada', 'success'); });
    canvas.querySelector('[data-a=probar]').onclick = (e) => con(e.currentTarget, 'Enviando…', async () => { await enviar('/probar'); toast('Prueba enviada. Revisa los dos WhatsApp', 'success'); });
    const f = canvas.querySelector('form');
    f.onsubmit = (e) => {
        e.preventDefault();
        // El tercero y el cuarto, si los hubiera, se conservan
        con(f.querySelector('[type=submit]'), 'Guardando…', async () => {
            await enviar('/config', { numeros: [f.n0.value, f.n1.value, ...d.config.numeros.slice(2)], n8n_key: f.n8n_key.value, evo_key: f.evo_key.value }, 'PUT');
            await renderSalud(canvas); toast('Guardado', 'success');
        });
    };
}
