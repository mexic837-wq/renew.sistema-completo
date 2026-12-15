/* ============================================================
   RENEW OS – js/formularios-tema.js
   Copia el modo claro/oscuro del portal dentro de los formularios
   que se abren en iframe (Crédito, Orden de Trabajo, Contrato).
   Se carga en el <head> (sin defer) para evitar el destello blanco.
   ============================================================ */
(function () {
  var html = document.documentElement;

  function oscuroDelPortal() {
    try {
      if (window.parent && window.parent !== window && window.parent.document && window.parent.document.body) {
        return window.parent.document.body.classList.contains('dark-theme');
      }
    } catch (e) { /* otro dominio: usamos la preferencia guardada */ }
    try {
      var t = localStorage.getItem('theme') || localStorage.getItem('rs_theme');
      if (t) return t === 'dark';
    } catch (e) {}
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function aplicar() {
    var oscuro = oscuroDelPortal();
    html.classList.toggle('rw-dark', oscuro);
    html.classList.toggle('dark', oscuro); // select-bonito usa html.dark
    html.style.colorScheme = oscuro ? 'dark' : 'light';
  }

  aplicar();

  // Si cambian el tema en el portal con el formulario abierto, se actualiza al instante
  try {
    if (window.parent && window.parent !== window) {
      new MutationObserver(aplicar).observe(window.parent.document.body, { attributes: true, attributeFilter: ['class'] });
    }
  } catch (e) {}
  window.addEventListener('storage', aplicar);

  document.addEventListener('DOMContentLoaded', function () { document.body.classList.add('rw-form'); });
})();
