// Ventana para ponerle el monto a un recibo antes de subirlo (portal y Renew OS).
const CSS = `
.mrec{--s:#fff;--f:#f8fafc;--b:#e2e8f0;--t:#0b1120;--m:#64748b;--v:#00806d;position:fixed;inset:0;margin:auto;width:min(430px,calc(100vw - 28px));max-height:calc(100dvh - 28px);height:fit-content;padding:0;box-sizing:border-box;overflow:auto;border:1px solid var(--b);border-radius:26px;background:var(--s);color:var(--t);font-family:inherit;box-shadow:0 30px 80px rgba(0,0,0,.4);animation:mrecSube .24s cubic-bezier(.2,.8,.2,1);}
.mrec.oscuro{--s:#121212;--f:#000;--b:#2a2a2a;--t:#f8fafc;--m:#94a3b8;--v:#2ee6cb;}
.mrec::backdrop{background:rgba(2,10,16,.62);backdrop-filter:blur(5px);}
@keyframes mrecSube{from{transform:translateY(24px);opacity:0}}
@media (prefers-reduced-motion:reduce){.mrec{animation:none;}}
.mrec *{box-sizing:border-box;}
.mrec-cab{display:flex;align-items:center;gap:12px;padding:18px 20px;background:linear-gradient(100deg,rgba(0,223,191,.17),rgba(5,213,100,.05) 55%,transparent);border-bottom:1px solid var(--b);}
.mrec-ico{width:44px;height:44px;flex-shrink:0;border-radius:14px;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#00dfbf,#05d564);color:#04201c;font-size:1.1rem;}
.mrec-cab div{flex:1;min-width:0;}
.mrec-cab h3{margin:0;font-size:1.08rem;font-weight:900;letter-spacing:-.02em;line-height:1.2;color:var(--t);}
.mrec-cab p{margin:3px 0 0;font-size:.76rem;font-weight:600;color:var(--m);}
.mrec button{font-family:inherit;cursor:pointer;border:0;}
.mrec button:focus-visible{outline:2px solid #00dfbf;outline-offset:2px;}
.mrec-x{width:36px;height:36px;flex-shrink:0;border-radius:11px;background:rgba(148,163,184,.16);color:var(--m);font-size:.95rem;}
.mrec-cuerpo{padding:18px 20px 20px;}
.mrec-arch{display:flex;align-items:center;gap:10px;margin:0 0 16px;padding:9px 12px;border-radius:13px;background:rgba(148,163,184,.12);font-size:.78rem;font-weight:700;color:var(--t);}
.mrec-arch i{color:var(--v);}
.mrec-arch span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.mrec-cuerpo label{display:block;margin:0 0 7px;font-size:.78rem;font-weight:800;color:var(--t);}
.mrec-monto{display:flex;align-items:center;gap:8px;height:74px;padding:0 18px;border:2px solid var(--b);border-radius:18px;background:var(--f);transition:border-color .15s,box-shadow .15s;}
.mrec-monto:focus-within{border-color:#00dfbf;box-shadow:0 0 0 4px rgba(0,223,191,.16);}
.mrec-monto b{font-size:1.7rem;font-weight:900;color:var(--v);}
.mrec-monto input{flex:1;min-width:0;width:100%;height:100%;padding:0;border:0!important;outline:0!important;box-shadow:none!important;background:transparent!important;color:var(--t);font-family:inherit;font-size:2rem;font-weight:900;letter-spacing:-.03em;}
.mrec-monto input::placeholder{color:var(--m);opacity:.45;}
.mrec-monto small{font-size:.74rem;font-weight:800;color:var(--m);}
.mrec-nota{margin:9px 2px 18px;font-size:.75rem;font-weight:600;color:var(--m);line-height:1.45;}
.mrec-fecha{width:100%;height:48px;margin:0 0 18px;padding:0 14px;border:2px solid var(--b)!important;border-radius:14px;background:var(--f)!important;color:var(--t);font-family:inherit;font-size:.92rem;font-weight:700;outline:0;}
.mrec-fecha:focus{border-color:#00dfbf!important;box-shadow:0 0 0 4px rgba(0,223,191,.16);}
.mrec.oscuro .mrec-fecha{color-scheme:dark;}
.mrec-pie{display:flex;flex-direction:column;gap:9px;}
.mrec-pie button{height:48px;border-radius:14px;font-size:.88rem;font-weight:900;}
.mrec-ok{background:linear-gradient(135deg,#00dfbf,#05d564);color:#04201c;box-shadow:0 6px 18px rgba(0,223,191,.28);}
.mrec-ok:disabled{opacity:.45;cursor:default!important;box-shadow:none;}
.mrec-pie .mrec-no{height:40px;background:transparent;color:#dc2626;font-size:.84rem;font-weight:800;}
.mrec-pie .mrec-no:hover{background:rgba(239,68,68,.1);}
.mrec.oscuro .mrec-no{color:#f87171;}
.mrec-sin{background:rgba(148,163,184,.16);color:var(--t);}
`;

// "1500.5" → "1,500.5" mientras se escribe
function formatear(txt) {
    const [ent, ...dec] = txt.replace(/[^\d.]/g, '').split('.');
    const miles = ent.replace(/^0+(?=\d)/, '').slice(0, 9).replace(/\B(?=(\d{3})+$)/g, ',');
    return dec.length ? `${miles || '0'}.${dec.join('').slice(0, 2)}` : miles;
}

/**
 * Pide el monto y la fecha de un recibo.
 * @returns {Promise<{monto:number|null, fecha:string}|undefined>} monto null = subir sin monto; undefined = canceló, no subir.
 */
export function pedirDatosRecibo(etiqueta, archivos) {
    if (!document.getElementById('mrec-estilos')) {
        const st = document.createElement('style');
        st.id = 'mrec-estilos';
        st.textContent = CSS;
        document.head.appendChild(st);
    }
    const dlg = document.createElement('dialog');
    dlg.className = 'mrec';
    dlg.classList.toggle('oscuro', document.body.classList.contains('dark-theme') || document.documentElement.classList.contains('dark'));
    dlg.setAttribute('aria-labelledby', 'mrec-titulo');
    dlg.innerHTML = `<form novalidate>
        <div class="mrec-cab">
            <span class="mrec-ico"><i class="fa-solid fa-receipt"></i></span>
            <div><h3 id="mrec-titulo">Datos del recibo</h3><p></p></div>
            <button type="button" class="mrec-x" aria-label="Cancelar"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="mrec-cuerpo">
            <div class="mrec-arch"><i class="fa-solid fa-paperclip"></i><span></span></div>
            <label for="mrec-input">Monto total</label>
            <div class="mrec-monto"><b>$</b><input id="mrec-input" type="text" inputmode="decimal" placeholder="0.00" autocomplete="off" aria-describedby="mrec-nota" autofocus><small>USD</small></div>
            <p class="mrec-nota" id="mrec-nota"></p>
            <label for="mrec-fecha">Fecha del recibo</label>
            <input id="mrec-fecha" class="mrec-fecha" type="date" required>
            <div class="mrec-pie">
                <button type="submit" class="mrec-ok" disabled>Subir recibo</button>
                <button type="button" class="mrec-sin">Subir sin monto</button>
                <button type="button" class="mrec-no">Cancelar, no subir</button>
            </div>
        </div>
    </form>`;
    const $ = (s) => dlg.querySelector(s);
    const input = $('#mrec-input'), fecha = $('#mrec-fecha'), ok = $('.mrec-ok');
    const valor = () => Number(input.value.replace(/,/g, ''));
    fecha.value = new Date().toLocaleDateString('en-CA'); // hoy, en la hora local (AAAA-MM-DD)
    $('.mrec-cab p').textContent = etiqueta;
    $('.mrec-arch span').textContent = archivos.length > 1 ? `${archivos.length} archivos` : archivos[0]?.name || 'Archivo';
    $('.mrec-nota').textContent = `Lo verá ${/vendedor|representante/i.test(etiqueta) ? 'el representante' : 'el técnico'} en sus recibos.`;

    return new Promise((resolve) => {
        let resultado;
        const terminar = (v) => { resultado = v; dlg.close(); };
        const enviar = (monto) => { if (fecha.value) terminar({ monto, fecha: fecha.value }); else fecha.reportValidity(); };
        input.addEventListener('input', () => {
            // Conserva el cursor contando lo que queda a su derecha
            const derecha = input.value.length - input.selectionStart;
            input.value = formatear(input.value);
            const pos = Math.max(0, input.value.length - derecha);
            input.setSelectionRange(pos, pos);
            ok.disabled = !(valor() > 0);
            ok.textContent = ok.disabled ? 'Subir recibo' : `Subir recibo por $${valor().toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
        });
        $('form').addEventListener('submit', (e) => { e.preventDefault(); if (valor() > 0) enviar(valor()); });
        $('.mrec-sin').addEventListener('click', () => enviar(null));
        ['.mrec-x', '.mrec-no'].forEach(s => $(s).addEventListener('click', () => terminar(undefined)));
        dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); }); // que no cierre lo que hay detrás
        dlg.addEventListener('close', () => { dlg.remove(); resolve(resultado); }); // Escape también llega aquí
        document.body.appendChild(dlg);
        dlg.showModal();
    });
}
