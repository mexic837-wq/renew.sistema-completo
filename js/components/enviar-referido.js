/* Enviar a un cliente su acceso personal al programa de referidos (ficha del cliente y proyecto).
   El servidor toma sus datos de la plataforma: el cliente entra sin registrarse. */
import { api, esc, hoja } from '../screens/servicios.js?v=13';
import { estilos, tel, fecha, toast, conBoton, listaSuyos, notaOtros } from './referidos-ui.js?v=6';

const ruta = (cliente) => `/api/referidos/invitar/${encodeURIComponent(cliente.id)}`;
/** Pone en `donde` cuántos referidos lleva este cliente. Si no se puede saber, no muestra nada. */
export async function contarReferidos(cliente, donde) {
    try { const { referidos: n } = await api(ruta(cliente)); if (n && donde) { donde.textContent = `${n} ${n === 1 ? 'referido' : 'referidos'}`; donde.hidden = false; } } catch (e) { /* sin permiso o sin teléfono válido: el botón lo explica al tocarlo */ }
}

export async function abrirEnviarReferido(cliente) {
    estilos();
    const h = hoja('rfi-hoja', 'Programa de referidos', '<div class="rfi"><p class="rfi-vacio"><i class="fa-solid fa-spinner fa-spin"></i></p></div>', '', esc(cliente.nombre || ''));
    h.el.style.zIndex = 10050; // encima de la ficha del cliente
    const cuerpo = h.el.querySelector('.srv-scroll');
    let d;
    try { d = await api(ruta(cliente)); } catch (e) { cuerpo.innerHTML = `<div class="rfi"><p class="rfi-error" role="alert" style="margin:0;">${esc(e.message)}</p></div>`; return; }
    let idioma = d.idioma;
    const lleva = `lleva ${d.referidos} ${d.referidos === 1 ? 'referido' : 'referidos'}`;
    const estado = d.entro ? `Ya entró a su panel y ${lleva}. Si se lo envías otra vez, recibe un acceso nuevo.`
        : d.enviado_en ? `Se le envió el ${fecha(d.enviado_en)}${d.enviado_por ? ` (${esc(d.enviado_por)})` : ''} y todavía no entra. Si lo envías otra vez, el anterior deja de servir.`
        : d.ya ? `Ya está en el programa y ${lleva}. Le llega un acceso que abre su panel directo.`
        : 'Le llega a su WhatsApp un acceso personal. Entra directo a su panel, sin registrarse, y ahí agrega a las personas que recomienda.';
    cuerpo.innerHTML = `<div class="rfi rfi-form">
        ${d.referidos ? `<h2>Sus referidos (${d.referidos})</h2>${listaSuyos(d.lista)}${notaOtros(d.referidos, d.lista.length)}<h2 style="margin:22px 0 6px;">Enviar enlace</h2>` : ''}
        <p class="rfi-nota" style="font-size:.92rem;margin:0;">${estado}</p>
        <dl class="rfi-datos"><div><dt>WhatsApp</dt><dd>${tel(d.telefono)}</dd></div><div><dt>Atiende sus referidos</dt><dd>${esc(d.vendedor || 'Call Center')}</dd></div></dl>
        <label>Idioma del mensaje<select class="rfi-campo" data-idioma><option value="es">Español</option><option value="en">Inglés</option></select></label>
        <p class="rfi-nota" style="margin-top:14px;">Esto es lo que recibe:</p>
        <p data-previa style="margin:6px 0 0;padding:14px;border-radius:12px;background:#25d36618;white-space:pre-line;overflow-wrap:anywhere;line-height:1.5;"></p>
        <p class="rfi-error" role="alert"></p>
        <button class="rfi-btn pri" data-enviar style="width:100%;margin-top:16px;"><i class="fa-brands fa-whatsapp"></i> ${d.enviado_en ? 'Enviar otra vez' : 'Enviar por WhatsApp'}</button></div>`;
    const sel = cuerpo.querySelector('[data-idioma]'), b = cuerpo.querySelector('[data-enviar]');
    const previa = () => { idioma = sel.value; cuerpo.querySelector('[data-previa]').innerHTML = esc(d.mensajes[idioma]).replace(/\*([^*\n]+)\*/g, '<b>$1</b>'); };
    sel.value = idioma; sel.onchange = previa; previa();
    b.onclick = () => conBoton(b, cuerpo.querySelector('.rfi-error'), async () => {
        await api(ruta(cliente), { method: 'POST', body: JSON.stringify({ idioma }) });
        h.cerrar();
        toast('Enlace de referido enviado por WhatsApp', 'success');
    });
}
