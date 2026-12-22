// Fecha de instalación con horario por rango. Se guarda como "YYYY-MM-DD 9:00am-12:00pm".
export const RANGOS_INSTALACION = ['9:00am-12:00pm', '1:00pm-6:00pm'];

export const usaRango = (campo) => ['FechaHora', 'Fecha y Hora'].includes(campo?.tipo)
  && (campo.etiqueta || '').toLowerCase().includes('instalaci');

export function partesFechaRango(valor) {
  const v = String(valor || '');
  return {
    fecha: (v.match(/^\d{4}-\d{2}-\d{2}/) || [''])[0],
    rango: RANGOS_INSTALACION.find((r) => v.endsWith(r)) || '',
  };
}

export function htmlFechaRango(id, valor, { disabled = false, estilo = '' } = {}) {
  const { fecha, rango } = partesFechaRango(valor);
  const dis = disabled ? 'disabled' : '';
  const unir = `const b=this.parentNode, f=b.querySelector('input[type=date]').value, r=b.querySelector('select').value; document.getElementById('${id}').value = f ? (r ? f + ' ' + r : f) : '';`;
  return `
    <div style="display:flex; flex-wrap:wrap; gap:8px;">
      <input type="date" value="${fecha}" ${dis} aria-label="Día" style="${estilo}; flex:1 1 150px;" onclick="this.showPicker ? this.showPicker() : ''" onchange="${unir}">
      <select ${dis} aria-label="Horario" style="${estilo}; flex:1 1 150px;" onchange="${unir}">
        <option value="">Escoger horario...</option>
        ${RANGOS_INSTALACION.map((r) => `<option value="${r}" ${r === rango ? 'selected' : ''}>${r.replace('-', ' - ')}</option>`).join('')}
      </select>
      <input type="hidden" id="${id}" value="${rango ? `${fecha} ${rango}` : fecha}">
    </div>`;
}
