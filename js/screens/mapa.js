/* ============================================================
   RENEW OS – screens/mapa.js
   Mi Mapa (portal de ventas). La lógica del mapa está en mapa-core.js,
   que también usa el Mapa Clientes de Renew OS.
   ============================================================ */
import { getCurrentUser } from '../app.js';
import { getDB, getDeptArray, saveGranular, isProjectFinished } from '../api.js';
import { renderMapa } from './mapa-core.js?v=1';

export async function renderMiMapa() {
  const user = getCurrentUser();
  const screen = document.getElementById('screen-mi-mapa');
  if (!screen || !user) return;
  await renderMapa(screen, {
    user, db: getDB(), getDeptArray, saveGranular, isProjectFinished,
    esAdmin: window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo', 'desenvolvedor', 'master'].includes(r)),
    esSupervisor: window.isSupervisorUser(user),
    encabezado: { titulo: 'Mi Mapa', subtitulo: 'Ubicación de tus clientes y leads asignados', icono: 'fa-map-location-dot', color: '#0ea5e9' },
    conRuta: true,
    abrirCliente: (c, proyecto) => {
      if (proyecto && proyecto.id && window.appNavigate) window.appNavigate('detail', proyecto.id);
      else if (window.openClientOrProspectModal) window.openClientOrProspectModal(c.id, '');
    },
    irAServicios: () => window.appNavigate && window.appNavigate('servicios'),
  });
}
