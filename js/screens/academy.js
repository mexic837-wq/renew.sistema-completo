/* ============================================================
   RENEW SOLAR – screens/academy.js
   ============================================================ */
import { getCurrentUser } from '../app.js';
import { getDB } from '../api.js';
import { t } from '../i18n.js';
import { encabezado } from '../components/encabezado.js';
import { ytId, ytEnlace, ytVertical, ytPortada, ytImg, abrirVideo, YT_MAL } from '../components/youtube.js?v=2';
let activeAcademyDeptFilter = '';

/* ============================================================
   Apertura de archivos de Academia
   - Excel / CSV: directo a Google Sheets (se copia al Drive de la persona)
   - Word: visor propio con su formato original
   - Videos: enlace de YouTube, se ven aquí mismo. Los que se subieron antes como archivo siguen abriendo
   - PDF e imágenes: el navegador los muestra solo
   ============================================================ */
const _loadScript = (src) => new Promise((res, rej) => {
    if (document.querySelector(`script[data-lib="${src}"]`)) return res();
    const s = document.createElement('script');
    s.src = src; s.dataset.lib = src; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar ' + src));
    document.head.appendChild(s);
});
const _escHtml = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const _googleOpenUrl = (absUrl, name) => `/abrir-google.html?src=${encodeURIComponent(absUrl)}&name=${encodeURIComponent(name)}`;

/* ============================================================
   Diseño de Sala Virtual (moderno y minimalista)
   ============================================================ */
const _AC_CSS = `
.ac-root{min-height:100vh;background:var(--bg);}
.ac-wrap{max-width:1200px;margin:0 auto;padding:16px 40px 120px;box-sizing:border-box;}
@media(max-width:767px){.ac-wrap{padding:16px 16px 120px;}}
.ac-barra{flex-direction:row;align-items:center;justify-content:space-between;}
.ac-barra .rs-barra-izq{flex:1 1 auto;align-items:flex-start;}
.ac-barra-der{justify-content:flex-end;width:auto !important;margin-left:auto;}
.ac-barra-der > :first-child{flex:0 0 auto;}
.ac-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:28px;}
.ac-title{font-size:1.75rem;font-weight:800;letter-spacing:-.03em;color:var(--text-primary);margin:0;line-height:1.1;}
.ac-sub{color:var(--text-muted);font-size:.9rem;margin:6px 0 0;font-weight:500;}
.ac-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
.ac-seg{display:inline-flex;padding:4px;background:var(--surface-alt);border:1px solid var(--border);border-radius:12px;gap:2px;}
.ac-seg button{border:0;background:transparent;color:var(--text-muted);font-weight:700;font-size:.8rem;padding:7px 16px;border-radius:9px;cursor:pointer;transition:.15s;}
.ac-seg button:hover{color:var(--text-primary);}
.ac-seg button.active{background:var(--surface);color:var(--text-primary);box-shadow:0 1px 3px rgba(0,0,0,.1);}
.ac-btn-primary{display:inline-flex;align-items:center;gap:8px;background:var(--primary);color:#04201b;border:0;border-radius:12px;padding:10px 16px;font-weight:700;font-size:.85rem;cursor:pointer;transition:.15s;}
.ac-btn-primary:hover{filter:brightness(.95);}
.ac-menu{position:relative;}
.ac-menu-list{position:absolute;right:0;top:calc(100% + 8px);min-width:210px;background:var(--surface);border:1px solid var(--border);border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.14);padding:6px;z-index:50;display:none;}
.ac-menu.open .ac-menu-list{display:block;}
.ac-menu-list button{width:100%;display:flex;align-items:center;gap:10px;padding:10px 12px;border:0;background:none;border-radius:10px;font-size:.85rem;font-weight:600;color:var(--text-primary);cursor:pointer;text-align:left;}
.ac-menu-list button:hover{background:var(--surface-alt);}
.ac-menu-list i{width:18px;color:var(--text-muted);}
.ac-bar{display:flex;align-items:center;gap:12px;margin-bottom:24px;flex-wrap:wrap;}
.ac-nav{display:flex;gap:6px;}
.ac-icon-btn{width:34px;height:34px;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text-secondary);display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:.8rem;transition:.15s;flex-shrink:0;}
.ac-icon-btn:hover:not(:disabled){background:var(--surface-alt);color:var(--text-primary);}
.ac-icon-btn:disabled{opacity:.35;cursor:default;}
.ac-crumbs{display:flex;align-items:center;gap:2px;flex:1;min-width:0;font-size:.875rem;overflow-x:auto;white-space:nowrap;scrollbar-width:none;}
.ac-crumbs span{padding:6px 8px;border-radius:8px;color:var(--text-muted);font-weight:600;cursor:pointer;}
.ac-crumbs span:hover{background:var(--surface-alt);color:var(--text-primary);}
.ac-crumbs span.cur{color:var(--text-primary);cursor:default;background:none;}
.ac-crumbs i{font-size:.55rem;color:var(--text-muted);opacity:.6;}
.ac-search{position:relative;width:240px;max-width:100%;}
.ac-search input{width:100%;height:36px;border:1px solid var(--border);background:var(--surface);border-radius:10px;padding:0 12px 0 34px;font-size:.85rem;color:var(--text-primary);outline:none;transition:.15s;}
.ac-search input:focus{border-color:var(--primary);}
.ac-search i{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:.8rem;pointer-events:none;}
@media(max-width:640px){.ac-search{width:100%;}}
.ac-subhead{margin:0;font-size:1.15rem;font-weight:750;color:var(--text-primary);letter-spacing:-.01em;}
.ac-label{font-size:.7rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--text-muted);margin:4px 0 12px;}
.ac-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px;margin-bottom:28px;}
.ac-ico{--c:#64748b;width:40px;height:40px;border-radius:11px;display:flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--c);background:color-mix(in srgb,var(--c) 13%,transparent);font-size:1rem;}
.ac-txt{min-width:0;flex:1;}
.ac-txt h3,.ac-txt h4{margin:0;font-size:.9rem;font-weight:650;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:-.01em;}
.ac-txt p{margin:2px 0 0;font-size:.75rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.ac-cat,.ac-item{position:relative;display:flex;align-items:center;gap:12px;background:var(--surface);border:1px solid var(--border);cursor:pointer;transition:.18s;min-width:0;}
.ac-cat{padding:16px;border-radius:16px;}
.ac-item{padding:12px 14px;border-radius:14px;}
.ac-cat:hover,.ac-item:hover,.ac-media:hover{border-color:color-mix(in srgb,var(--primary) 45%,var(--border));box-shadow:0 6px 20px rgba(0,0,0,.06);transform:translateY(-1px);}
.ac-cat .ac-ico{width:44px;height:44px;border-radius:12px;font-size:1.1rem;}
.ac-go{margin-left:auto;color:var(--text-muted);font-size:.7rem;opacity:.6;}
.ac-thumb{width:40px;height:40px;border-radius:11px;object-fit:cover;flex-shrink:0;background:var(--surface-alt);}
.ac-cat .ac-thumb{width:44px;height:44px;border-radius:12px;}
.ac-cat h3,.ac-item h4,.ac-cat p,.ac-item p{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:1.3;overflow-wrap:anywhere;}
.ac-acts{position:absolute;z-index:1;right:8px;top:50%;transform:translateY(-50%);display:flex;gap:2px;padding:3px;border-radius:11px;background:var(--surface);opacity:0;transition:.15s;}
.ac-acts button{width:32px;height:32px;border-radius:8px;border:0;background:transparent;color:var(--text-muted);display:flex;align-items:center;justify-content:center;cursor:pointer;transition:.15s;}
.academy-card:hover .ac-acts,.academy-card:focus-within .ac-acts{opacity:1;}
.academy-card:hover .ac-acts + .ac-go,.academy-card:focus-within .ac-acts + .ac-go{visibility:hidden;}
.ac-acts .ac-edit:hover{background:color-mix(in srgb,var(--primary) 12%,transparent);color:var(--primary);}
.ac-acts .ac-del:hover{background:rgba(239,68,68,.1);color:#ef4444;}
@media(hover:none){.ac-acts{position:static;transform:none;opacity:1;padding:0;margin-right:-6px;flex-shrink:0;}.ac-acts + .ac-go{display:none;}}
.ac-grupo{margin-bottom:32px;}
.ac-grupo .ac-grid{margin-bottom:0;}
.ac-videos{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:22px 16px;}
.ac-shorts{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:22px 14px;}
.ac-media{position:relative;min-width:0;background:var(--surface);border:1px solid var(--border);border-radius:16px;overflow:hidden;cursor:pointer;transition:.18s;}
.ac-media:focus-visible,.ac-item:focus-visible{outline:3px solid var(--primary);outline-offset:2px;}
.ac-cover{position:relative;aspect-ratio:16/9;background:#0b0b0b;display:flex;align-items:center;justify-content:center;overflow:hidden;}
.ac-shorts .ac-cover{aspect-ratio:9/16;}
.ac-cover img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;}
.ac-cover.ico{background:color-mix(in srgb,var(--c) 14%,var(--surface));color:var(--c);font-size:3rem;}
.ac-cover .ac-play{position:relative;}
.ac-media .ac-txt h4{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:1.35;font-size:.95rem;overflow-wrap:anywhere;}
.ac-tools{position:absolute;top:8px;right:8px;display:flex;gap:6px;opacity:0;transition:.15s;}
.ac-media:hover .ac-tools,.ac-media:focus-within .ac-tools{opacity:1;}
.ac-tools button{width:36px;height:36px;border:0;border-radius:10px;background:rgba(2,6,23,.72);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;}
.ac-tools button:hover{background:rgba(2,6,23,.92);}
@media(hover:none){.ac-tools{opacity:1;}}
@media(max-width:640px){
.ac-videos{grid-template-columns:minmax(0,1fr);}
.ac-shorts{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x proximity;scrollbar-width:none;margin:0 -16px;padding:2px 16px;scroll-padding:0 16px;}
.ac-shorts .ac-media{flex:0 0 44%;scroll-snap-align:start;}
}
.ac-play{width:44px;height:44px;border-radius:50%;background:rgba(255,255,255,.92);color:#111;display:flex;align-items:center;justify-content:center;font-size:.85rem;box-shadow:0 4px 14px rgba(0,0,0,.25);}
.ac-media .ac-txt{padding:12px 14px;}
.ac-empty{grid-column:1/-1;text-align:center;padding:56px 16px;border:1px dashed var(--border);border-radius:16px;color:var(--text-muted);font-size:.9rem;font-weight:500;}
.ac-empty i{font-size:1.6rem;opacity:.4;margin-bottom:10px;display:block;}
`;
const _acInjectCss = () => {
    if (document.getElementById('ac-css')) return;
    const s = document.createElement('style');
    s.id = 'ac-css'; s.textContent = _AC_CSS;
    document.head.appendChild(s);
    // Cierra el menú "Nuevo" al hacer clic fuera
    document.addEventListener('click', (e) => {
        document.querySelectorAll('.ac-menu.open').forEach(m => { if (!m.contains(e.target)) m.classList.remove('open'); });
    });
};

const _acFileMeta = (item) => {
    const ext = (item.enlace || '').split('?')[0].split('.').pop().toLowerCase();
    const tipo = (item.tipo || '').toLowerCase();
    if (ytId(item.enlace)) return { isVideo: true, isYt: true, icon: 'fa-play', c: '#ef4444', label: 'Video' };
    if (tipo === 'nota') return { isNote: true, icon: 'fa-note-sticky', c: '#0d9488', label: 'Nota' };
    if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return { isImage: true, icon: 'fa-image', c: '#8b5cf6', label: 'Imagen' };
    if (['mp4', 'mov', 'avi', 'webm', 'm4v'].includes(ext) || tipo.includes('video')) return { isVideo: true, icon: 'fa-play', c: '#ef4444', label: 'Video' };
    const excel = ['fa-file-excel', '#16a34a', 'Excel · se abre en Google Sheets'];
    const word = ['fa-file-word', '#2563eb', 'Word'];
    const ppt = ['fa-file-powerpoint', '#ea580c', 'PowerPoint'];
    const map = { pdf: ['fa-file-pdf', '#dc2626', 'PDF'], xlsx: excel, xls: excel, xlsm: excel, csv: ['fa-file-csv', '#16a34a', 'CSV · se abre en Google Sheets'], docx: word, doc: word, pptx: ppt, ppt };
    const [icon, c, label] = map[ext] || ['fa-file-lines', '#64748b', ext && ext.length <= 5 ? ext.toUpperCase() : 'Archivo'];
    return { icon, c, label };
};
const _acTitle = (item, m) => {
    if (item.titulo && item.titulo !== 'null') return item.titulo;
    if (m.isNote) return 'Nota';
    if (m.isYt) return 'Video';
    const file = decodeURIComponent((item.enlace || '').split('?')[0].split('/').pop() || '').replace(/^\d{10,}_/, '');
    return file || (m.isImage ? 'Imagen' : 'Documento');
};
// Miniatura: puede ser una imagen (URL) o un ícono con color guardado como "icon:fa-droplet:#0ea5e9"
const _acIcono = (v) => { const m = /^icon:(fa-[a-z0-9-]+):(#[0-9a-fA-F]{3,8})$/.exec(v || ''); return m ? { ico: m[1], c: m[2] } : null; };
const _acImg = (v) => (v && !_acIcono(v) ? v : null);
const _AC_ICONOS = [
    ['fa-droplet', '#0ea5e9'], ['fa-solar-panel', '#ec4899'], ['fa-sun', '#f59e0b'], ['fa-bolt', '#eab308'],
    ['fa-circle-play', '#ef4444'], ['fa-book-open', '#3b82f6'], ['fa-building-columns', '#8b5cf6'], ['fa-circle-question', '#f59e0b'],
    ['fa-globe', '#0d9488'], ['fa-folder', '#eab308'], ['fa-file-pdf', '#dc2626'], ['fa-graduation-cap', '#a855f7'],
    ['fa-house', '#10b981'], ['fa-handshake', '#f97316'], ['fa-star', '#facc15'], ['fa-dollar-sign', '#16a34a'],
];
const _acItem = ({ onclick = '', cls = '', attrs = '', thumb, ico, c, title, meta, editId, seccion }) => {
    const ic = _acIcono(thumb);
    if (ic) { ico = ic.ico; c = ic.c; thumb = null; }
    return `
    <div class="${seccion ? 'ac-cat' : 'ac-item'} academy-card ${cls}" ${attrs} ${onclick ? `onclick="${onclick}"` : ''} data-search="${_escHtml(String(title || '').toLowerCase())}">
        ${thumb ? `<img class="ac-thumb" src="${_escHtml(thumb)}" alt="" loading="lazy">` : `<div class="ac-ico" style="--c:${c}"><i class="fa-solid ${ico}"></i></div>`}
        <div class="ac-txt">${seccion ? `<h3>${_escHtml(title)}</h3>` : `<h4>${_escHtml(title)}</h4>`}${meta ? `<p>${_escHtml(meta)}</p>` : ''}</div>
        ${editId ? `<div class="ac-acts">
            <button class="ac-edit" title="Editar" aria-label="Editar" onclick="event.stopPropagation(); window.mainEditItem('${editId}');"><i class="fa-solid fa-pen text-xs"></i></button>
            <button class="ac-del" title="Eliminar" aria-label="Eliminar" onclick="event.stopPropagation(); if(confirm('¿Eliminar esto de forma permanente?')) window.deleteAcademyItem('${editId}', this);"><i class="fa-solid fa-trash-can text-xs"></i></button></div>` : ''}
        ${seccion ? '<i class="fa-solid fa-chevron-right ac-go"></i>' : ''}
    </div>`;
};
// Unidad que tiene algo guardado: 'Solar', 'Water' o '' (ambas)
const _acUnidad = (permisos) => {
    const p = permisos || [], s = p.includes('Renew Solar'), w = p.includes('Renew Water');
    return w && !s ? 'Water' : s && !w ? 'Solar' : '';
};
window.openAcademyItem = (id) => {
    const it = (getDB().academiaContent || []).find(x => x.id === id);
    if (it) window.openAcademyFile(it.enlace);
};
/** Tarjeta con la portada en grande: la que se eligió, la de YouTube, la propia imagen o su ícono. */
const _acMedia = (item, m, editable) => {
    const title = _acTitle(item, m), ic = _acIcono(item.miniaturaUrl), elegida = _acImg(item.miniaturaUrl);
    const foto = (src) => `<img src="${_escHtml(src)}" alt="" loading="lazy" onerror="this.remove()">`;
    const img = elegida ? foto(elegida) : ic ? '' : m.isYt ? ytImg(item.enlace) : m.isImage ? foto(item.enlace) : '';
    const icono = ic ? [ic.ico, ic.c] : !m.isVideo ? [m.icon, m.c] : null; // queda detrás de la foto, por si no carga
    return `
    <div class="ac-media academy-card" role="button" tabindex="0" onclick="window.openAcademyItem('${item.id}')" onkeydown="if(event.key==='Enter'&&event.target===this)this.click()" data-search="${_escHtml(title.toLowerCase())}">
        <div class="ac-cover ${icono ? 'ico' : ''}" ${icono ? `style="--c:${icono[1]}"` : ''}>
            ${icono ? `<i class="fa-solid ${icono[0]}" aria-hidden="true"></i>` : ''}${img}
            ${m.isVideo && !ic ? '<span class="ac-play" aria-hidden="true"><i class="fa-solid fa-play"></i></span>' : ''}
        </div>
        <div class="ac-txt"><h4>${_escHtml(title)}</h4><p>${_escHtml(editable && m.isVideo && !m.isYt ? 'Pasar a YouTube' : item.notas || m.label)}</p></div>
        ${editable ? `<div class="ac-tools">
            <button title="Editar" aria-label="Editar" onclick="event.stopPropagation(); window.mainEditItem('${item.id}');"><i class="fa-solid fa-pen text-xs"></i></button>
            <button title="Eliminar" aria-label="Eliminar" onclick="event.stopPropagation(); if(confirm('¿Eliminar esto de forma permanente?')) window.deleteAcademyItem('${item.id}', this);"><i class="fa-solid fa-trash-can text-xs"></i></button></div>` : ''}
    </div>`;
};
const _acCarpeta = (i, { editable, carpeta, total = () => null, seccion }) => _acItem({
    ...carpeta(i), seccion, thumb: i.miniaturaUrl, ico: 'fa-folder', c: '#eab308', title: i.titulo || 'Carpeta sin nombre', meta: i.notas || total(i) || 'Carpeta', editId: editable && i.id });
const _acOrden = (items) => [...items].sort((a, b) => (a.titulo || '').localeCompare(b.titulo || '', 'es', { numeric: true }));
/** Las carpetas de Inicio van con las secciones, antes que las fijas. */
const _acCarpetasInicio = (items, op) => _acOrden(items.filter(i => i.is_folder && !i.parent_id)).map(i => _acCarpeta(i, { ...op, seccion: true })).join('');
/** Contenido de una carpeta o sección, por grupos. `carpeta(item)`: atributos para abrirla. */
const _acGrupos = (items, op) => {
    const editable = !!op.editable;
    const porTitulo = _acOrden(items);
    const con = porTitulo.filter(i => !i.is_folder).map(i => [i, _acFileMeta(i)]);
    const vertical = (i, m) => m.isVideo && ytVertical(i.enlace);
    const grupo = (titulo, cls, html) => (html.length ? `<section class="ac-grupo"><div class="ac-label">${titulo}</div><div class="${cls}">${html.join('')}</div></section>` : '');
    return grupo('Carpetas', 'ac-grid', porTitulo.filter(i => i.is_folder).map(i => _acCarpeta(i, op)))
        + grupo('Videos', 'ac-videos', con.filter(([i, m]) => m.isVideo && !vertical(i, m)).map(([i, m]) => _acMedia(i, m, editable)))
        + grupo('Shorts', 'ac-shorts', con.filter(([i, m]) => vertical(i, m)).map(([i, m]) => _acMedia(i, m, editable)))
        + grupo('Archivos', 'ac-videos', con.filter(([, m]) => !m.isVideo && !m.isNote).map(([i, m]) => _acMedia(i, m, editable)))
        + grupo('Notas', 'ac-grid', con.filter(([, m]) => m.isNote).map(([i, m]) => _acItem({
            onclick: `window.viewAcademyNote('${i.id}')`, thumb: i.miniaturaUrl, ico: m.icon, c: m.c, title: _acTitle(i, m), meta: m.label, editId: editable && i.id })));
};
const _acEmpty = (text) => `<div class="ac-empty"><i class="fa-regular fa-folder-open"></i>${_escHtml(text)}</div>`;

const _acHeaderHtml = (depts, active, extra = '') => {
    const seg = depts.length > 1 ? `<div class="ac-seg">${depts.map(d => `<button class="academy-dept-filter-pill ${d === active ? 'active' : ''}" data-dept="${d}">${d}</button>`).join('')}</div>` : '';
    return encabezado({
        titulo: t('academy_title'), subtitulo: t('academy_team'),
        icono: 'fa-graduation-cap', color: '#a855f7',
        debajo: (seg || extra) ? `<div class="rs-barra ac-barra"><div class="rs-barra-izq">${seg}</div><div class="rs-barra-der ac-barra-der">${extra}</div></div>` : '',
    });
};

const _acCatsHtml = (dept) => {
    const cap = (s) => s ? s.charAt(0) + s.slice(1).toLowerCase() : '';
    const cats = [
        { key: 'video', ico: 'fa-circle-play', c: '#ef4444', title: t('academy_videos'), sub: t('academy_multimedia') },
        { key: 'pdf', ico: 'fa-book-open', c: '#3b82f6', title: t('academy_docs'), sub: t('academy_recursos') },
        { key: 'banco', ico: 'fa-building-columns', c: '#8b5cf6', title: t('academy_info'), sub: t('academy_banco') },
        { key: 'faq', ico: 'fa-circle-question', c: '#f59e0b', title: t('academy_faq'), sub: t('academy_soporte') },
        { key: 'equipo', ico: 'fa-solar-panel', c: '#ec4899', title: t('academy_equipment'), sub: t('academy_equipment_label') },
    ];
    const site = dept === 'Water' ? { link: 'https://renewwaterus.com/', title: 'Renew Water' }
        : dept === 'Solar' ? { link: 'https://www.renewsolarus.com/', title: 'Renew Solar' } : null;
    return cats.map(k => `
        <div class="ac-cat" data-categoria="${k.key}" data-search="${_escHtml(k.title.toLowerCase())}">
            <div class="ac-ico" style="--c:${k.c}"><i class="fa-solid ${k.ico}"></i></div>
            <div class="ac-txt"><h3>${k.title}</h3><p>${cap(k.sub)}</p></div>
            <i class="fa-solid fa-chevron-right ac-go"></i>
        </div>`).join('')
        + (site ? `
        <div class="ac-cat" data-link="${site.link}" data-search="${site.title.toLowerCase()}">
            <div class="ac-ico" style="--c:#0d9488"><i class="fa-solid fa-globe"></i></div>
            <div class="ac-txt"><h3>${site.title}</h3><p>Página oficial</p></div>
            <i class="fa-solid fa-arrow-up-right-from-square ac-go"></i>
        </div>` : '');
};

window.filterAcademyItems = (q) => {
    q = q.trim().toLowerCase();
    document.querySelectorAll('#vista-academia [data-search]').forEach(el => {
        el.style.display = !q || el.dataset.search.includes(q) ? '' : 'none';
    });
    document.querySelectorAll('#vista-academia .ac-grupo').forEach(g => {
        g.style.display = [...g.querySelectorAll('[data-search]')].some(el => el.style.display !== 'none') ? '' : 'none';
    });
};

window.openAcademyFile = async (url, title) => {
    if (!url) return;
    const video = ytId(url);
    if (video) {
        const it = (getDB().academiaContent || []).find(x => x.enlace === url);
        return abrirVideo(video, title || (it && _acTitle(it, _acFileMeta(it))) || 'Video', ytVertical(url));
    }
    const clean = url.split('?')[0].split('#')[0].toLowerCase();
    const ext = clean.split('.').pop();
    const absUrl = new URL(url, location.href).href;
    const name = title || decodeURIComponent(clean.split('/').pop());

    if (['xlsx', 'xls', 'xlsm', 'csv'].includes(ext)) {
        return window.open(_googleOpenUrl(absUrl, name), '_blank');
    }
    if (ext !== 'docx') {
        if (['pptx', 'ppt', 'doc'].includes(ext)) {
            return window.open(`https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(url)}`, '_blank');
        }
        return window.open(url, '_blank');
    }

    document.getElementById('academy-doc-viewer')?.remove();
    const modal = document.createElement('div');
    modal.id = 'academy-doc-viewer';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:12px;';
    modal.innerHTML = `
      <div style="background:var(--surface,#fff);color:var(--text-primary,#111);border-radius:16px;width:100%;max-width:1400px;height:92vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.4);">
        <div style="display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--border,#ddd);">
          <strong style="flex:1;font-size:.9rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${_escHtml(name)}</strong>
          <a href="${_escHtml(`ms-word:ofe|u|${absUrl}`)}" style="padding:6px 12px;border-radius:8px;background:#2b579a;color:#fff;font-weight:800;font-size:.75rem;text-decoration:none;">Abrir en Word</a>
          <a href="${_escHtml(_googleOpenUrl(absUrl, name))}" target="_blank" rel="noopener" style="padding:6px 12px;border-radius:8px;background:#4285f4;color:#fff;font-weight:800;font-size:.75rem;text-decoration:none;">Abrir en Google Docs</a>
          <a href="${_escHtml(url)}" download target="_blank" rel="noopener" style="padding:6px 12px;border-radius:8px;background:var(--primary,#00dfbf);color:#fff;font-weight:800;font-size:.75rem;text-decoration:none;">Descargar</a>
          <button id="adv-close" style="padding:6px 12px;border-radius:8px;border:1px solid var(--border,#ddd);background:transparent;color:inherit;font-weight:800;font-size:.75rem;cursor:pointer;">Cerrar ✕</button>
        </div>
        <div id="adv-body" style="flex:1;overflow:auto;background:#fff;color:#000;"><p style="opacity:.6;padding:12px 16px;">Cargando documento…</p></div>
      </div>`;
    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.querySelector('#adv-close').onclick = close;
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    const body = modal.querySelector('#adv-body');

    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const buf = await res.arrayBuffer();
        // Word con sus páginas, fuentes, tablas e imágenes originales
        try {
            await _loadScript('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js');
            await _loadScript('https://cdn.jsdelivr.net/npm/docx-preview@0.3.6/dist/docx-preview.min.js');
            body.innerHTML = '';
            await window.docx.renderAsync(buf, body, null, { inWrapper: true, ignoreLastRenderedPageBreak: true });
        } catch (e) {
            console.warn('docx-preview falló, usando mammoth:', e);
            await _loadScript('https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js');
            const out = await window.mammoth.convertToHtml({ arrayBuffer: buf });
            body.innerHTML = `<div style="max-width:850px;margin:0 auto;padding:16px;line-height:1.6;font-size:.95rem;">${out.value}</div>`;
        }
    } catch (err) {
        console.warn('Visor propio falló, usando visor externo:', err);
        close();
        window.open(`https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(url)}`, '_blank');
    }
};

// Global helper to safely resolve the dynamic import from the correct module base URL
window.reloadAcademy = () => renderAcademy();

window.viewAcademyNote = (id) => {
    const db = getDB();
    const note = (db.academiaContent || []).find(x => x.id === id);
    if (!note) return;
    
    document.getElementById('modal-note-title').innerText = note.titulo || 'Nota';
    
    // Format date if possible, else just hide it or show "Reciente"
    const dateStr = note.id.split('_')[1];
    let dateFormatted = 'Reciente';
    if (dateStr && !isNaN(dateStr)) {
        dateFormatted = new Date(parseInt(dateStr)).toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute:'2-digit' });
    }
    document.getElementById('modal-note-date').innerText = dateFormatted;
    
    document.getElementById('modal-note-content').textContent = note.notas || '';
    document.getElementById('modal-view-note').classList.remove('hidden');
};

export function renderAcademy() {
  const user = getCurrentUser();
  const screen = document.getElementById('screen-academy');
  if (!screen) return;
  _acInjectCss();

  const dbLocal = getDB();
  const allContent = dbLocal.academiaContent || [];

  const isHighRole = window.getUserRoles(user).some(r => ['admin', 'administrador', 'ceo'].includes(r));
  const units = isHighRole ? ['Renew Solar', 'Renew Water'] : (user.unidades || ['Renew Solar']).filter(u => u === 'Renew Solar' || u === 'Renew Water');
  let depts = units.map(u => u.replace('Renew ', ''));
  if (depts.length === 0) depts = ['Solar']; // Fallback
  
  if (!depts.includes(activeAcademyDeptFilter)) activeAcademyDeptFilter = depts[0];
  window.__acaDept = activeAcademyDeptFilter; // lo lee el modal (que se crea una sola vez)

  const userPipelines = user.unidades || [];
  allContent.forEach(i => { if (i.tipo === 'Carpeta') i.is_folder = true; }); // carpetas guardadas antes sin la marca
  const visibleContent = allContent.filter(item => {
    if (item.tipo === 'ELIMINADO') return false;

    let hasAccess = false;
    if (isHighRole) hasAccess = true;
    else if (!item.permisos || item.permisos.length === 0) hasAccess = true;
    else hasAccess = item.permisos.some(p => userPipelines.includes(p));

    if (!hasAccess) return false;

    // Filter by selected tab
    if (activeAcademyDeptFilter !== 'Todos') {
      if (!item.permisos || item.permisos.length === 0) return true;
      const activePipName = 'Renew ' + activeAcademyDeptFilter.replace('Renew ', '');
      return item.permisos.includes(activePipName);
    }
    
    return true;
  });

  if (isHighRole) {
    window.mainAcademyFolder = window.mainAcademyFolder || null;
    let path = [];
    if (window.mainAcademyFolder) {
        let currentId = window.mainAcademyFolder;
        while (currentId) {
            if (currentId.startsWith('cat_')) {
                const cat = currentId.replace('cat_', '');
                const catNames = { video: 'Videos', pdf: 'Entrenamiento', banco: 'Banco de Información', faq: 'Soporte y FAQ', equipo: 'Equipo' };
                path.unshift({ id: currentId, titulo: catNames[cat] || cat.toUpperCase() });
                currentId = null;
            } else {
                const f = allContent.find(x => x.id === currentId);
                if (f) {
                    path.unshift(f);
                    currentId = f.parent_id;
                } else {
                    currentId = null;
                }
            }
        }
    }

    const crumbs = [{ id: null, titulo: 'Inicio' }, ...path];
    const breadcrumbsHtml = crumbs.map((f, idx) => {
        const isLast = idx === crumbs.length - 1;
        const go = f.id ? `window.mainAcademyFolder='${f.id}'` : 'window.mainAcademyFolder=null';
        return `${idx ? '<i class="fa-solid fa-chevron-right"></i>' : ''}<span class="${isLast ? 'cur' : ''}" ${isLast ? '' : `onclick="${go}; window.reloadAcademy()"`}>${_escHtml(f.titulo)}</span>`;
    }).join('');

    const parentFolderId = path.length > 0 ? path[path.length - 1].parent_id || null : null;
    const goParent = `window.mainAcademyFolder=${parentFolderId ? `'${parentFolderId}'` : 'null'}; window.reloadAcademy()`;
    const navHtml = `
        <button class="ac-icon-btn" title="Atrás" ${window.mainAcademyFolder ? `onclick="${goParent}"` : 'disabled'}><i class="fa-solid fa-arrow-left"></i></button>
        <button class="ac-icon-btn" title="Actualizar" onclick="window.reloadAcademy()"><i class="fa-solid fa-rotate-right"></i></button>`;

    const currentItems = allContent.filter(i => {
        if (i.tipo === 'ELIMINADO') return false;
        
        // Fix DB corruption for folders saved before the backend fix
        if (i.tipo === 'Carpeta') i.is_folder = true;

        let belongsToFolder = false;

        if (!window.mainAcademyFolder) {
            if (i.parent_id) return false;
            
            // Hide files that belong to virtual categories from the root
            if (!i.is_folder) {
                const t = (i.tipo || '').toLowerCase();
                const isCatVideo = t.includes('video');
                const isCatPdf = t.includes('pdf') || t.includes('guía') || t.includes('documento');
                const isCatBanco = t.includes('banca') || t.includes('banco');
                const isCatFaq = t.includes('faq') || t.includes('ayuda');
                const isCatEquipo = t.includes('equipo');
                if (isCatVideo || isCatPdf || isCatBanco || isCatFaq || isCatEquipo) {
                    return false;
                }
            }
            belongsToFolder = true;
        } else if (window.mainAcademyFolder.startsWith('cat_')) {
            const cat = window.mainAcademyFolder.replace('cat_', '');
            if (i.parent_id === window.mainAcademyFolder) {
                belongsToFolder = true;
            } else if (!i.is_folder && !i.parent_id) {
                const t = (i.tipo || '').toLowerCase();
                if (cat === 'video' && t.includes('video')) belongsToFolder = true;
                else if (cat === 'pdf' && (t.includes('pdf') || t.includes('guía') || t.includes('documento'))) belongsToFolder = true;
                else if (cat === 'banco' && (t.includes('banca') || t.includes('banco'))) belongsToFolder = true;
                else if (cat === 'faq' && (t.includes('faq') || t.includes('ayuda'))) belongsToFolder = true;
                else if (cat === 'equipo' && t.includes('equipo')) belongsToFolder = true;
            }
        } else {
            if (i.parent_id === window.mainAcademyFolder) belongsToFolder = true;
        }

        if (!belongsToFolder) return false;

        if (activeAcademyDeptFilter !== 'Todos') {
            if (i.permisos && i.permisos.length > 0) {
                const activePipName = 'Renew ' + activeAcademyDeptFilter.replace('Renew ', '');
                if (!i.permisos.includes(activePipName)) return false;
            }
        }
        return true;
    });

    const opciones = {
        editable: true,
        carpeta: (item) => ({ onclick: `window.mainAcademyFolder='${item.id}'; window.reloadAcademy()` }),
        total: (item) => { const n = allContent.filter(i => i.parent_id === item.id && i.tipo !== 'ELIMINADO').length; return `${n} ${n === 1 ? 'elemento' : 'elementos'}`; },
    };
    const enInicio = !window.mainAcademyFolder;
    let itemsHtml = _acGrupos(enInicio ? currentItems.filter(i => !i.is_folder) : currentItems, opciones);
    if (!itemsHtml && window.mainAcademyFolder) itemsHtml = _acEmpty(t('academy_empty') || 'Carpeta vacía');

    const sectionsHtml = window.mainAcademyFolder ? '' : `
        <div id="academia-menu-principal">
            <div class="ac-label">Secciones</div>
            <div class="ac-grid">${_acCarpetasInicio(currentItems, opciones)}${_acCatsHtml(activeAcademyDeptFilter)}</div>
        </div>`;

    const closeMenu = `this.closest('.ac-menu').classList.remove('open');`;
    const newMenuHtml = `
        <div class="ac-menu">
            <button class="ac-btn-primary" onclick="this.parentElement.classList.toggle('open')"><i class="fa-solid fa-plus"></i> Nuevo</button>
            <div class="ac-menu-list">
                <button onclick="${closeMenu} window.mainCreateFolder()"><i class="fa-solid fa-folder-plus"></i> Crear carpeta</button>
                <button onclick="${closeMenu} window.mainAddVideo()"><i class="fa-brands fa-youtube"></i> Agregar video</button>
                <button onclick="${closeMenu} window.mainUploadDoc()"><i class="fa-solid fa-arrow-up-from-bracket"></i> Subir archivo</button>
                <button onclick="${closeMenu} window.mainCreateNote()"><i class="fa-solid fa-pen-to-square"></i> Crear nota</button>
            </div>
        </div>`;

    screen.innerHTML = `
      <div id="vista-academia" class="ac-root animate-fadeIn">
        ${_acHeaderHtml(depts, activeAcademyDeptFilter, newMenuHtml)}
        <div class="ac-wrap">

        <div class="ac-bar" id="academy-explorer-nav">
            <div class="ac-nav">${navHtml}</div>
            <div class="ac-crumbs">${breadcrumbsHtml}</div>
            <label class="ac-search"><i class="fa-solid fa-magnifying-glass"></i><input type="search" placeholder="Buscar…" oninput="window.filterAcademyItems(this.value)"></label>
        </div>

        ${sectionsHtml}

        <div id="academia-gestor-grid">${itemsHtml}</div>
      </div></div>
    `;

    // Inject Modals for Upload and Create Folder
    if (!document.getElementById('modal-main-academy')) {
        const modalHtml = `
            <style id="aca-modal-estilos">
              #modal-main-academy{position:fixed;inset:0;z-index:1100;display:flex;align-items:center;justify-content:center;padding:16px;font-family:inherit;}
              #modal-main-academy.hidden{display:none !important;}
              #modal-main-academy .am-fondo{position:absolute;inset:0;background:rgba(2,6,23,.55);backdrop-filter:blur(4px);}
              #modal-main-academy .am-caja{position:relative;width:100%;max-width:480px;max-height:calc(100vh - 32px);display:flex;flex-direction:column;background:var(--surface);color:var(--text-primary);border:1px solid var(--border);border-radius:24px;box-shadow:0 24px 60px rgba(0,0,0,.35);overflow:hidden;animation:amIn .2s ease both;}
              @keyframes amIn{from{opacity:0;transform:translateY(12px) scale(.98);}to{opacity:1;transform:none;}}
              #modal-main-academy .am-cab{display:flex;align-items:center;gap:14px;padding:22px 22px 16px;border-bottom:1px solid var(--border);}
              #modal-main-academy .am-ico{width:46px;height:46px;border-radius:14px;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:1.15rem;background:color-mix(in srgb,var(--c) 14%,transparent);color:var(--c);}
              #modal-main-academy .am-cab h3{margin:0;font-size:1.1rem;font-weight:900;letter-spacing:-.2px;}
              #modal-main-academy .am-cab p{margin:3px 0 0;font-size:.76rem;font-weight:600;color:var(--text-muted);display:flex;align-items:center;gap:6px;}
              #modal-main-academy .am-x{margin-left:auto;align-self:flex-start;width:34px;height:34px;border-radius:10px;border:1px solid var(--border);background:var(--surface-alt);color:var(--text-muted);cursor:pointer;display:flex;align-items:center;justify-content:center;}
              #modal-main-academy .am-x:hover{color:#ef4444;}
              #modal-main-academy .am-cuerpo{padding:18px 22px;overflow-y:auto;display:flex;flex-direction:column;gap:16px;}
              #modal-main-academy .am-lbl{display:block;font-size:.66rem;font-weight:900;text-transform:uppercase;letter-spacing:1px;color:var(--text-muted);margin:0 0 7px;}
              #modal-main-academy .am-lbl em{font-style:normal;font-weight:700;text-transform:none;letter-spacing:0;opacity:.8;}
              #modal-main-academy .am-in{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:14px;border:1.5px solid var(--border);background:var(--surface-alt);color:var(--text-primary);font-family:inherit;font-size:.9rem;font-weight:600;outline:none;transition:border-color .15s;}
              #modal-main-academy .am-in:focus{border-color:var(--primary);}
              #modal-main-academy textarea.am-in{resize:vertical;min-height:84px;font-weight:500;}
              #modal-main-academy .am-drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;padding:22px 16px;border-radius:16px;border:2px dashed var(--border);background:var(--surface-alt);cursor:pointer;transition:border-color .15s,background .15s;}
              #modal-main-academy .am-drop:hover,#modal-main-academy .am-drop.sobre{border-color:var(--primary);background:color-mix(in srgb,var(--primary) 7%,transparent);}
              #modal-main-academy .am-drop i{font-size:1.5rem;color:var(--primary);}
              #modal-main-academy .am-drop b{font-size:.86rem;}
              #modal-main-academy .am-drop span{font-size:.72rem;color:var(--text-muted);font-weight:600;}
              #modal-main-academy .am-lista{display:flex;flex-direction:column;gap:6px;margin-top:8px;}
              #modal-main-academy .am-arch{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:12px;border:1px solid var(--border);background:var(--surface);}
              #modal-main-academy .am-arch i{color:var(--primary);}
              #modal-main-academy .am-arch b{flex:1;min-width:0;font-size:.8rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
              #modal-main-academy .am-arch small{font-size:.7rem;color:var(--text-muted);font-weight:700;flex-shrink:0;}
              #modal-main-academy .am-arch button{border:none;background:none;color:var(--text-muted);cursor:pointer;padding:2px 4px;}
              #modal-main-academy .am-mini{display:flex;align-items:center;gap:12px;padding:10px;border-radius:14px;border:1.5px dashed var(--border);background:var(--surface-alt);cursor:pointer;}
              #modal-main-academy .am-mini-prev{width:52px;height:52px;border-radius:12px;flex-shrink:0;background:var(--surface);border:1px solid var(--border);display:flex;align-items:center;justify-content:center;color:var(--text-muted);overflow:hidden;}
              #modal-main-academy .am-mini-prev img{width:100%;height:100%;object-fit:cover;}
              #modal-main-academy .am-mini b{display:block;font-size:.82rem;}
              #modal-main-academy .am-mini span{font-size:.7rem;color:var(--text-muted);font-weight:600;}
              #modal-main-academy .am-seg{display:inline-flex;gap:4px;padding:4px;border-radius:12px;background:var(--surface-alt);border:1px solid var(--border);margin-bottom:10px;}
              #modal-main-academy .am-seg button{border:0;background:transparent;color:var(--text-muted);font-family:inherit;font-weight:800;font-size:.76rem;padding:7px 14px;border-radius:9px;cursor:pointer;display:flex;align-items:center;gap:6px;}
              #modal-main-academy .am-seg button.on{background:var(--surface);color:var(--text-primary);box-shadow:0 1px 4px rgba(0,0,0,.12);}
              #modal-main-academy .am-icos{display:grid;grid-template-columns:repeat(8,1fr);gap:8px;}
              @media(max-width:420px){#modal-main-academy .am-icos{grid-template-columns:repeat(6,1fr);}}
              #modal-main-academy .am-icob{aspect-ratio:1;border-radius:12px;border:2px solid transparent;background:color-mix(in srgb,var(--c) 13%,transparent);color:var(--c);font-size:1rem;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:.15s;}
              #modal-main-academy .am-icob:hover{transform:translateY(-1px);}
              #modal-main-academy .am-icob.on{border-color:var(--c);box-shadow:0 0 0 3px color-mix(in srgb,var(--c) 22%,transparent);}
              #modal-main-academy .am-quitar{margin-left:auto;border:0;background:none;color:var(--text-muted);font-family:inherit;font-size:.72rem;font-weight:800;cursor:pointer;padding:6px 8px;border-radius:8px;}
              #modal-main-academy .am-quitar:hover{color:#ef4444;background:rgba(239,68,68,.08);}
              #modal-main-academy .am-pie{display:flex;gap:10px;padding:14px 22px 20px;border-top:1px solid var(--border);}
              #modal-main-academy .am-btn{flex:1;padding:13px;border-radius:14px;font-family:inherit;font-weight:900;font-size:.86rem;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;}
              #modal-main-academy .am-cancelar{border:1px solid var(--border);background:transparent;color:var(--text-primary);flex:.6;}
              #modal-main-academy .am-guardar{border:none;background:var(--primary);color:#04201b;box-shadow:0 8px 20px color-mix(in srgb,var(--primary) 30%,transparent);}
              #modal-main-academy .am-guardar:disabled{opacity:.6;cursor:wait;}
              #modal-main-academy .am-barra{height:8px;border-radius:99px;background:var(--surface-alt);border:1px solid var(--border);overflow:hidden;}
              #modal-main-academy .am-barra div{height:100%;background:var(--primary);transition:width .3s;}
            </style>
            <div id="modal-main-academy" class="hidden">
                <div class="am-fondo" onclick="document.getElementById('modal-main-academy').classList.add('hidden')"></div>
                <div class="am-caja">
                    <div class="am-cab">
                        <div class="am-ico" id="main-aca-ico" style="--c:#0d9488"><i class="fa-solid fa-arrow-up-from-bracket"></i></div>
                        <div style="min-width:0;">
                            <h3 id="modal-main-academy-title">Subir archivo</h3>
                            <p id="main-aca-destino"><i class="fa-solid fa-location-dot"></i> <span>Inicio</span></p>
                        </div>
                        <button class="am-x" title="Cerrar" onclick="document.getElementById('modal-main-academy').classList.add('hidden')"><i class="fa-solid fa-xmark"></i></button>
                    </div>

                    <div class="am-cuerpo" id="form-main-upload">
                        <div id="main-aca-file-group">
                            <label class="am-lbl">Archivos <em>· PDF, imagen, Word, Excel, PowerPoint</em></label>
                            <label class="am-drop" id="main-aca-drop">
                                <i class="fa-solid fa-cloud-arrow-up"></i>
                                <b>Arrastra los archivos aquí</b>
                                <span>o toca para elegirlos · puedes subir varios a la vez</span>
                                <input type="file" id="main-aca-file" multiple style="display:none;">
                            </label>
                            <div class="am-lista" id="main-aca-lista"></div>
                        </div>

                        <div id="main-aca-yt-wrap" style="display:none;">
                            <label class="am-lbl" for="main-aca-yt">Enlace de YouTube</label>
                            <input type="url" inputmode="url" id="main-aca-yt" class="am-in" placeholder="https://youtu.be/…" autocomplete="off">
                            <p id="main-aca-yt-nota" style="margin:8px 0 0;font-size:.8rem;line-height:1.5;color:var(--text-muted);font-weight:500;"></p>
                            <label class="am-lbl" style="margin-top:14px;">Formato</label>
                            <div class="am-seg" id="main-aca-formato" style="margin-bottom:0;">
                                <button type="button" data-f="h">Horizontal</button>
                                <button type="button" data-f="v">Vertical (Short)</button>
                            </div>
                            <img id="main-aca-yt-previa" alt="" style="display:none;width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:14px;margin-top:10px;background:var(--surface-alt);">
                        </div>

                        <div id="main-aca-titulo-wrap">
                            <label class="am-lbl" id="main-aca-titulo-label">Título <em>(opcional)</em></label>
                            <input type="text" id="main-aca-titulo" class="am-in" placeholder="Ej. Presentación Q3" autocomplete="off">
                        </div>

                        <div id="main-aca-tipo-wrap" style="display:none;">
                            <label class="am-lbl">Tipo</label>
                            <select id="main-aca-tipo" class="am-in">
                                <option value="Video de Entrenamiento">Video</option>
                                <option value="Documento PDF">Documento PDF</option>
                                <option value="Información Bancaria">Info Bancaria</option>
                                <option value="FAQ y Ayuda">FAQ y Ayuda</option>
                                <option value="Presentación">Presentación</option>
                            </select>
                        </div>

                        <div id="main-aca-thumb-wrap" style="display:none;">
                            <label class="am-lbl">Miniatura <em>(opcional)</em></label>
                            <div class="am-seg" id="main-aca-mini-modo">
                                <button type="button" data-modo="img" class="on"><i class="fa-regular fa-image"></i> Imagen</button>
                                <button type="button" data-modo="ico"><i class="fa-solid fa-icons"></i> Ícono</button>
                            </div>
                            <label class="am-mini" id="main-aca-mini-img" for="main-aca-miniatura">
                                <div class="am-mini-prev" id="main-aca-mini-prev"><i class="fa-regular fa-image"></i></div>
                                <div style="min-width:0;"><b id="main-aca-mini-txt">Elegir imagen de portada</b><span>Se muestra en la tarjeta</span></div>
                                <button type="button" class="am-quitar" id="main-aca-mini-quitar" style="display:none;">Quitar</button>
                                <input type="file" id="main-aca-miniatura" accept="image/*" style="display:none;">
                            </label>
                            <div class="am-icos" id="main-aca-icos" style="display:none;">
                                ${_AC_ICONOS.map(([i, c]) => `<button type="button" class="am-icob" data-ico="${i}" data-c="${c}" style="--c:${c}" title="${i.replace('fa-', '')}"><i class="fa-solid ${i}"></i></button>`).join('')}
                            </div>
                        </div>

                        <div id="main-aca-notas-wrap">
                            <label class="am-lbl" id="main-aca-notas-label">Notas <em>(opcional)</em></label>
                            <textarea id="main-aca-notas" class="am-in h-20" placeholder="Notas sobre este archivo..."></textarea>
                        </div>

                        <div id="main-aca-unidad-wrap" style="display:none;">
                            <label class="am-lbl">Unidad</label>
                            <div class="am-seg" id="main-aca-unidad">
                                <button type="button" data-u="Solar">Solar</button>
                                <button type="button" data-u="Water">Water</button>
                                <button type="button" data-u="">Ambas</button>
                            </div>
                        </div>

                        <div id="main-aca-permisos-group" style="display:none;">
                            <label class="am-lbl">Permisos (Pipes) - Dejar vacío para Todos</label>
                            <div id="main-aca-permisos-list" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;"></div>
                        </div>

                        <div id="main-aca-progress" class="hidden">
                            <div style="display:flex;justify-content:space-between;font-size:.74rem;font-weight:800;color:var(--text-muted);margin-bottom:6px;">
                                <span>Subiendo...</span><span id="main-aca-progress-pct">0%</span>
                            </div>
                            <div class="am-barra"><div id="main-aca-progress-fill" style="width:0%"></div></div>
                        </div>
                    </div>

                    <div class="am-pie">
                        <button class="am-btn am-cancelar" onclick="document.getElementById('modal-main-academy').classList.add('hidden')">Cancelar</button>
                        <button id="btn-main-save-academy" class="am-btn am-guardar"><i class="fa-solid fa-check"></i> Guardar</button>
                    </div>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', modalHtml);
        // Populate permissions
        const pipes = getDB().Admin_Pipelines || [];
        const permList = document.getElementById('main-aca-permisos-list');
        if (permList) {
            permList.innerHTML = pipes.map(p => `
                <label class="flex items-center gap-2 cursor-pointer p-1.5 hover:bg-surface rounded-lg transition-colors">
                    <input type="checkbox" value="${p.nombre}" class="main-aca-pip-chk rounded text-primary focus:ring-primary bg-surface border-border">
                    <span class="text-xs font-bold text-text-primary truncate">${p.nombre}</span>
                </label>
            `).join('');
        }
        
        // ── Archivos: zona para arrastrar + lista ──
        const fileInp = document.getElementById('main-aca-file');
        const drop = document.getElementById('main-aca-drop');
        const tam = (b) => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
        const icoArch = (n) => {
            const e = n.split('.').pop().toLowerCase();
            if (['mp4', 'mov', 'avi', 'webm', 'm4v'].includes(e)) return 'fa-file-video';
            if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(e)) return 'fa-file-image';
            if (e === 'pdf') return 'fa-file-pdf';
            if (['doc', 'docx'].includes(e)) return 'fa-file-word';
            if (['xls', 'xlsx', 'csv'].includes(e)) return 'fa-file-excel';
            if (['ppt', 'pptx'].includes(e)) return 'fa-file-powerpoint';
            return 'fa-file-lines';
        };
        window._acaPintarArchivos = () => {
            const fs = [...(fileInp.files || [])];
            document.getElementById('main-aca-lista').innerHTML = fs.map((f, k) => `
                <div class="am-arch"><i class="fa-solid ${icoArch(f.name)}"></i><b>${_escHtml(f.name)}</b><small>${tam(f.size)}</small>
                <button type="button" data-quitar="${k}" title="Quitar"><i class="fa-solid fa-xmark"></i></button></div>`).join('');
            document.getElementById('main-aca-lista').querySelectorAll('[data-quitar]').forEach(b => b.addEventListener('click', () => {
                const dt = new DataTransfer();
                [...fileInp.files].forEach((f, k) => { if (k !== Number(b.dataset.quitar)) dt.items.add(f); });
                fileInp.files = dt.files; window._acaPintarArchivos();
            }));
        };
        fileInp.addEventListener('change', window._acaPintarArchivos);
        ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('sobre'); }));
        ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('sobre'); }));
        drop.addEventListener('drop', (e) => {
            const dt = new DataTransfer();
            [...(fileInp.files || []), ...(e.dataTransfer?.files || [])].forEach(f => dt.items.add(f));
            fileInp.files = dt.files; window._acaPintarArchivos();
        });
        // ── Video de YouTube: al pegar el enlace se ve su portada ──
        const ytInp = document.getElementById('main-aca-yt');
        const esVertical = () => !!document.querySelector('#main-aca-formato [data-f=v].on');
        window._acaPintarYt = (vertical = esVertical()) => {
            document.querySelectorAll('#main-aca-formato button').forEach(b => b.classList.toggle('on', (b.dataset.f === 'v') === vertical));
            const src = ytPortada(ytInp.value), img = document.getElementById('main-aca-yt-previa');
            img.style.display = src ? 'block' : 'none';
            img.style.aspectRatio = vertical ? '9/16' : '16/9'; img.style.width = vertical ? '130px' : '100%';
            if (src) img.src = src; else img.removeAttribute('src');
        };
        ytInp.addEventListener('input', () => window._acaPintarYt(ytVertical(ytInp.value)));
        document.querySelectorAll('#main-aca-formato button').forEach(b => b.addEventListener('click', () => window._acaPintarYt(b.dataset.f === 'v')));
        // ── Miniatura con vista previa ──
        // Estado: modo 'img' (imagen subida) o 'ico' (ícono con color); "actual" es la miniatura guardada al editar
        const miniInp = document.getElementById('main-aca-miniatura');
        const mini = { modo: 'img', icono: null, actual: null };
        window._acaMini = mini;
        window._acaPintarMini = () => {
            const f = miniInp.files && miniInp.files[0];
            const img = f ? URL.createObjectURL(f) : _acImg(mini.actual);
            document.getElementById('main-aca-mini-prev').innerHTML = img ? `<img src="${_escHtml(img)}" alt="">` : '<i class="fa-regular fa-image"></i>';
            document.getElementById('main-aca-mini-txt').textContent = f ? f.name : (img ? 'Imagen actual · toca para cambiarla' : 'Elegir imagen de portada');
            document.getElementById('main-aca-mini-quitar').style.display = img ? '' : 'none';
            document.querySelectorAll('#main-aca-mini-modo button').forEach(b => b.classList.toggle('on', b.dataset.modo === mini.modo));
            document.getElementById('main-aca-mini-img').style.display = mini.modo === 'img' ? '' : 'none';
            document.getElementById('main-aca-icos').style.display = mini.modo === 'ico' ? '' : 'none';
            document.querySelectorAll('#main-aca-icos .am-icob').forEach(b => b.classList.toggle('on', mini.icono === `icon:${b.dataset.ico}:${b.dataset.c}`));
        };
        miniInp.addEventListener('change', window._acaPintarMini);
        document.querySelectorAll('#main-aca-unidad button').forEach(b => b.addEventListener('click', () => {
            document.querySelectorAll('#main-aca-unidad button').forEach(x => x.classList.toggle('on', x === b));
        }));
        document.getElementById('main-aca-mini-quitar').addEventListener('click', (e) => {
            e.preventDefault(); e.stopPropagation();
            miniInp.value = ''; if (_acImg(mini.actual)) mini.actual = null; window._acaPintarMini();
        });
        document.querySelectorAll('#main-aca-mini-modo button').forEach(b => b.addEventListener('click', () => { mini.modo = b.dataset.modo; window._acaPintarMini(); }));
        document.querySelectorAll('#main-aca-icos .am-icob').forEach(b => b.addEventListener('click', () => {
            const v = `icon:${b.dataset.ico}:${b.dataset.c}`;
            mini.icono = mini.icono === v ? null : v; // tocar el mismo otra vez lo quita
            window._acaPintarMini();
        }));
        // Miniatura final que se guarda: el ícono elegido, la imagen nueva o la que ya tenía
        const miniaturaFinal = async () => {
            if (mini.modo === 'ico') return mini.icono;
            const f = miniInp.files && miniInp.files[0];
            if (f) { const { uploadFile } = await import('../api.js'); return uploadFile(f, 'academia_thumbs', () => {}); }
            return _acImg(mini.actual);
        };
        window._acaMarcarUnidad = (u) => {
            document.querySelectorAll('#main-aca-unidad button').forEach(x => x.classList.toggle('on', x.dataset.u === u));
            document.getElementById('main-aca-unidad-wrap').style.display = 'block';
        };
        // ── Cabecera: icono, título y "Se guardará en" ──
        window._acaPrepararModal = (titulo, icono, color) => {
            document.getElementById('modal-main-academy-title').innerText = titulo;
            const ico = document.getElementById('main-aca-ico');
            ico.style.setProperty('--c', color); ico.innerHTML = `<i class="fa-solid ${icono}"></i>`;
            const fid = window.mainAcademyFolder || null;
            const secciones = { cat_video: 'Videos', cat_pdf: 'Entrenamiento', cat_banco: 'Financieras', cat_faq: 'Preguntas', cat_equipo: 'Detalles de equipo' };
            let destino = 'Inicio';
            if (fid && fid.startsWith('cat_')) destino = secciones[fid] || 'Sección';
            else if (fid) destino = ((getDB().academiaContent || []).find(x => x.id === fid) || {}).titulo || 'Carpeta';
            document.querySelector('#main-aca-destino span').textContent = 'Se guardará en: ' + destino;
            fileInp.value = ''; window._acaPintarArchivos();
            document.getElementById('main-aca-yt-wrap').style.display = 'none'; ytInp.value = ''; window._acaPintarYt(false);
            mini.modo = 'img'; mini.icono = null; mini.actual = null;
            // Lo nuevo hereda la unidad de la carpeta donde está o, en Inicio y las secciones, la que esté abierta
            const dentro = fid && !fid.startsWith('cat_') && (getDB().academiaContent || []).find(x => x.id === fid);
            window._acaMarcarUnidad(dentro ? _acUnidad(dentro.permisos) : window.__acaDept || '');
            miniInp.value = ''; window._acaPintarMini();
            document.getElementById('main-aca-progress').classList.add('hidden');
        };

        // Save logic
        document.getElementById('btn-main-save-academy').addEventListener('click', async () => {
            const rawTitulo = document.getElementById('main-aca-titulo').value.trim();
            const btn = document.getElementById('btn-main-save-academy');
            const isFolder = btn.dataset.isFolder === 'true';
            const isNote = btn.dataset.isFolder === 'note';
            const isEdit = btn.dataset.isFolder === 'edit';
            const isVideo = btn.dataset.isFolder === 'video';
            const ytTexto = document.getElementById('main-aca-yt').value.trim(), ytNuevo = ytId(ytTexto);
            const editItem = isEdit ? (getDB().academiaContent || []).find(x => x.id === btn.dataset.editId) : null;
            
            const folderId = window.mainAcademyFolder || null;
            
            const aviso = (m) => import('../components/toast.js').then(x => x.showToast(m, 'error')).catch(() => alert(m));
            if (isEdit && !editItem) return aviso('No se encontró este elemento');
            if (isEdit && editItem.is_folder && !rawTitulo) { document.getElementById('main-aca-titulo').focus(); return aviso('Escribe el nombre de la carpeta'); }
            if (isEdit && editItem.tipo === 'Nota' && !document.getElementById('main-aca-notas').value.trim()) return aviso('Escribe algo en la nota');
            if (isFolder && !rawTitulo) { document.getElementById('main-aca-titulo').focus(); return aviso('Escribe el nombre de la carpeta'); }
            if (isNote && !document.getElementById('main-aca-notas').value.trim()) return aviso('Escribe algo en la nota');
            // Al editar un video que aún es archivo se puede dejar vacío: sigue como está
            if ((isVideo && !ytNuevo) || (isEdit && !ytNuevo && (ytTexto || ytId(editItem.enlace)))) { ytInp.focus(); return aviso(YT_MAL); }
            if (isVideo && !rawTitulo) { document.getElementById('main-aca-titulo').focus(); return aviso('Escribe el título del video'); }
            const archivos = [...document.getElementById('main-aca-file').files];
            if (!isEdit && !isFolder && !isNote && !isVideo && !archivos.length) return aviso('Elige al menos un archivo');
            if (!isEdit && !isFolder && !isNote && !isVideo && archivos.some(f => f.type.startsWith('video/') || ['mp4', 'mov', 'avi', 'webm', 'm4v', 'mkv'].includes(f.name.split('.').pop().toLowerCase()))) return aviso('Los videos van por YouTube: usa Nuevo → Agregar video y pega su enlace');
            
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Guardando...';
            
            try {
                const db = getDB();
                const parentId = window.mainAcademyFolder || null;
                const notas = document.getElementById('main-aca-notas').value.trim() || null;
                
                const unidad = document.querySelector('#main-aca-unidad button.on')?.dataset.u || '';
                const permisos = unidad ? ['Renew ' + unidad] : [];
                
                if (isEdit) {
                    const actualizado = {
                        ...editItem,
                        titulo: rawTitulo || (editItem.tipo === 'Nota' ? 'Nota' : null),
                        notas,
                        miniaturaUrl: await miniaturaFinal(),
                        ...(ytNuevo ? { enlace: ytEnlace(ytNuevo, esVertical()) } : {}),
                    };
                    actualizado.permisos = permisos;
                    const { saveGranular } = await import('../api.js');
                    await saveGranular('academia_content', [actualizado]);
                    Object.assign(editItem, actualizado);
                } else if (isFolder) {
                    const minUrl = await miniaturaFinal();

                    const newFolder = {
                        id: 'folder_' + Date.now(),
                        titulo: rawTitulo,
                        tipo: 'Carpeta',
                        enlace: '',
                        miniaturaUrl: minUrl,
                        permisos: permisos,
                        is_folder: true,
                        parent_id: parentId,
                        notas: notas
                    };
                    db.academiaContent = db.academiaContent || [];
                    db.academiaContent.push(newFolder);
                    const { saveGranular } = await import('../api.js');
                    await saveGranular('academia_content', [newFolder]);
                    
                } else if (isVideo) {
                    const video = {
                        id: 'doc_' + Date.now(),
                        titulo: rawTitulo,
                        tipo: 'Video de Entrenamiento', // desde Inicio queda en la sección Videos
                        enlace: ytEnlace(ytNuevo, esVertical()),
                        miniaturaUrl: await miniaturaFinal(),
                        permisos,
                        is_folder: false,
                        parent_id: parentId,
                        notas
                    };
                    const { saveGranular } = await import('../api.js');
                    await saveGranular('academia_content', [video]);
                } else if (isNote) {
                    const newNote = {
                        id: 'note_' + Date.now(),
                        titulo: rawTitulo || 'Nota',
                        tipo: 'Nota',
                        enlace: '',
                        miniaturaUrl: await miniaturaFinal(),
                        permisos: permisos,
                        is_folder: false,
                        parent_id: parentId,
                        notas: notas
                    };
                    db.academiaContent = db.academiaContent || [];
                    db.academiaContent.push(newNote);
                    const { saveGranular } = await import('../api.js');
                    await saveGranular('academia_content', [newNote]);
                } else {
                    const fileInput = document.getElementById('main-aca-file');
                    if (!fileInput.files.length) throw new Error('Debes seleccionar al menos un archivo');
                    
                    let baseTipo = document.getElementById('main-aca-tipo').value;
                    if (folderId && folderId.startsWith('cat_')) {
                        const catNames = { cat_video: 'Video de Entrenamiento', cat_pdf: 'Documento PDF', cat_banco: 'Información Bancaria', cat_faq: 'FAQ y Ayuda', cat_equipo: 'Presentación' };
                        baseTipo = catNames[folderId] || 'Documento PDF';
                    }
                    
                    const progressWrap = document.getElementById('main-aca-progress');
                    const progressFill = document.getElementById('main-aca-progress-fill');
                    const progressPct = document.getElementById('main-aca-progress-pct');
                    progressWrap.classList.remove('hidden');
                    
                    const { uploadFile, saveGranular } = await import('../api.js');
                    
                    const minUrl = await miniaturaFinal();
                    
                    const newDocs = [];
                    const isMultiple = fileInput.files.length > 1;
                    
                    // Loop through each file sequentially
                    for (let i = 0; i < fileInput.files.length; i++) {
                        const file = fileInput.files[i];
                        let finalTitulo = rawTitulo;
                        // Si dejan el título vacío, simplemente se guarda vacío, tal cual como pidieron.
                        
                        // Inferir tipo si está en una carpeta (donde el tipo no importa, pero le ponemos algo basandonos en la extension)
                        let finalTipo = baseTipo;
                        // En Inicio se queda en Inicio: un tipo neutro (si fuera "Video" o "PDF" se iría a esa sección)
                        if (!folderId) finalTipo = 'Archivo';
                        else if (!folderId.startsWith('cat_')) {
                            const ext = file.name.split('.').pop().toLowerCase();
                            if (['mp4','mov','avi'].includes(ext)) finalTipo = 'Video de Entrenamiento';
                            else if (['pdf','doc','docx'].includes(ext)) finalTipo = 'Documento PDF';
                            else if (['ppt','pptx'].includes(ext)) finalTipo = 'Presentación';
                            else finalTipo = 'Documento';
                        }
                        
                        progressPct.textContent = `Subiendo ${i + 1}/${fileInput.files.length} (0%)`;
                        progressFill.style.width = '0%';
                        
                        const fileUrl = await uploadFile(file, 'academia', (pct) => {
                            progressFill.style.width = pct + '%';
                            progressPct.textContent = `Subiendo ${i + 1}/${fileInput.files.length} (${pct}%)`;
                        });
                        
                        const newDoc = {
                            id: 'doc_' + Date.now() + '_' + i,
                            titulo: finalTitulo,
                            tipo: finalTipo,
                            enlace: fileUrl,
                            miniaturaUrl: minUrl,
                            permisos,
                            is_folder: false,
                            parent_id: parentId,
                            notas
                        };
                        newDocs.push(newDoc);
                    }
                    
                    db.academiaContent = db.academiaContent || [];
                    db.academiaContent.push(...newDocs);
                    await saveGranular('academia_content', newDocs);
                }
                
                document.getElementById('modal-main-academy').classList.add('hidden');
                // Refresh
                window.reloadAcademy();
                import('../components/toast.js').then(m => m.showToast('Guardado', 'success')).catch(() => {});
                
            } catch (err) {
                console.error(err);
                import('../components/toast.js').then(m => m.showToast('Error: ' + err.message, 'error')).catch(() => alert('Error: ' + err.message));
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-check"></i> Guardar';
                document.getElementById('main-aca-progress').classList.add('hidden');
            }
        });
        
        window.deleteAcademyItem = async (id, btn) => {
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-xs"></i>';
            btn.disabled = true;
            try {
                const db = getDB();
                const item = db.academiaContent.find(x => x.id === id);
                if (item) {
                    const { deleteRecord } = await import('../api.js');
                    await deleteRecord('academia_content', id);
                    db.academiaContent = db.academiaContent.filter(x => x.id !== id);
                    await saveDB(db);
                    const card = btn.closest('.academy-card');
                    if (card) {
                        card.remove();
                    } else {
                        window.reloadAcademy();
                    }
                }
            } catch(e) {
                console.error(e);
                alert('Error al borrar');
                btn.innerHTML = '<i class="fa-solid fa-trash text-xs"></i>';
                btn.disabled = false;
            }
        };

        // Expose modal triggers
        window.mainCreateNote = () => {
            window._acaPrepararModal('Crear nota', 'fa-pen-to-square', '#8b5cf6');
            document.getElementById('main-aca-titulo-label').innerHTML = 'Título <em>(opcional)</em>';
            document.getElementById('main-aca-notas-label').innerHTML = 'Nota *';
            document.getElementById('main-aca-titulo').value = '';
            
            const notasInput = document.getElementById('main-aca-notas');
            notasInput.value = '';
            notasInput.placeholder = 'Escribe tu publicación aquí...';
            notasInput.style.minHeight = '170px';
            notasInput.classList.remove('h-20');
            notasInput.classList.add('h-40');
            
            document.getElementById('main-aca-titulo-wrap').style.display = 'block';
            document.getElementById('main-aca-file-group').style.display = 'none';
            document.getElementById('main-aca-tipo-wrap').style.display = 'none';
            document.getElementById('main-aca-thumb-wrap').style.display = 'block';
            document.getElementById('main-aca-permisos-group').style.display = 'none';
            
            const btn = document.getElementById('btn-main-save-academy');
            btn.dataset.isFolder = 'note';
            document.getElementById('modal-main-academy').classList.remove('hidden');
        };


        window.mainCreateFolder = () => {
            window._acaPrepararModal('Nueva carpeta', 'fa-folder-plus', '#eab308');
            document.getElementById('main-aca-titulo-label').innerHTML = 'Nombre de la carpeta *';
            document.getElementById('main-aca-notas-label').innerHTML = 'Descripción <em>(opcional)</em>';
            document.getElementById('main-aca-titulo').placeholder = 'Ej. Capacitación de ventas';
            document.getElementById('main-aca-titulo').value = '';
            
            const notasInput = document.getElementById('main-aca-notas');
            notasInput.value = '';
            notasInput.placeholder = 'De qué trata esta carpeta...';
            notasInput.style.minHeight = '84px';
            notasInput.classList.remove('h-40');
            notasInput.classList.add('h-20');
            
            document.getElementById('main-aca-titulo-wrap').style.display = 'block';
            document.getElementById('main-aca-file-group').style.display = 'none';
            document.getElementById('main-aca-tipo-wrap').style.display = 'none';
            document.getElementById('main-aca-thumb-wrap').style.display = 'block';
            document.getElementById('main-aca-permisos-group').style.display = 'none';
            
            const btn = document.getElementById('btn-main-save-academy');
            btn.dataset.isFolder = 'true';
            document.getElementById('modal-main-academy').classList.remove('hidden');
        };
        
        window.mainAddVideo = () => {
            window._acaPrepararModal('Agregar video', 'fa-play', '#ef4444');
            if (!window.mainAcademyFolder) document.querySelector('#main-aca-destino span').textContent = 'Se guardará en: Videos';
            document.getElementById('main-aca-titulo-label').innerHTML = 'Título *';
            document.getElementById('main-aca-notas-label').innerHTML = 'Notas <em>(opcional)</em>';
            document.getElementById('main-aca-titulo').placeholder = 'Ej. Cómo hacer una demostración';
            document.getElementById('main-aca-titulo').value = '';
            const notasInput = document.getElementById('main-aca-notas');
            notasInput.value = '';
            notasInput.placeholder = 'De qué trata este video...';
            notasInput.style.minHeight = '84px';
            document.getElementById('main-aca-yt-nota').textContent = 'Sube el video a YouTube como “No listado” y pega aquí su enlace.';
            document.getElementById('main-aca-yt-wrap').style.display = 'block';
            document.getElementById('main-aca-titulo-wrap').style.display = 'block';
            document.getElementById('main-aca-file-group').style.display = 'none';
            document.getElementById('main-aca-tipo-wrap').style.display = 'none';
            document.getElementById('main-aca-thumb-wrap').style.display = 'block';
            document.getElementById('main-aca-permisos-group').style.display = 'none';
            document.getElementById('btn-main-save-academy').dataset.isFolder = 'video';
            document.getElementById('modal-main-academy').classList.remove('hidden');
            ytInp.focus();
        };

        window.mainUploadDoc = () => {
            window._acaPrepararModal('Subir archivo', 'fa-arrow-up-from-bracket', '#0d9488');
            document.getElementById('main-aca-titulo-label').innerHTML = 'Título <em>(opcional)</em>';
            document.getElementById('main-aca-notas-label').innerHTML = 'Notas <em>(opcional)</em>';
            document.getElementById('main-aca-titulo').placeholder = 'Ej. Presentación Q3';
            document.getElementById('main-aca-titulo').value = '';
            
            const notasInput = document.getElementById('main-aca-notas');
            notasInput.value = '';
            notasInput.placeholder = 'Notas sobre este archivo...';
            notasInput.style.minHeight = '84px';
            notasInput.classList.remove('h-40');
            notasInput.classList.add('h-20');
            
            document.getElementById('main-aca-file').value = '';
            document.getElementById('main-aca-miniatura').value = '';
            document.querySelectorAll('.main-aca-pip-chk').forEach(c => c.checked = false);
            
            const folderId = window.mainAcademyFolder || null;
            
            if (folderId && folderId.startsWith('cat_')) {
                // Dentro de una sección virtual (ej. cat_video)
                document.getElementById('main-aca-titulo-wrap').style.display = 'block';
                document.getElementById('main-aca-file-group').style.display = 'block';
                document.getElementById('main-aca-tipo-wrap').style.display = 'none'; // Se infiere
                document.getElementById('main-aca-thumb-wrap').style.display = folderId === 'cat_video' ? 'block' : 'none';
            } else if (folderId) {
                // Dentro de una carpeta real
                document.getElementById('main-aca-titulo-wrap').style.display = 'block'; // Show it, but it's optional! Wait, user said "que simpmeye se suba sin nombre, boviamnete sen al carpeta". We can hide it or show it. They said "ya por fuer ala logica es igual, es mas dejemos la opcion de titulo pero que sea opcional porfvaor y espifcalo en un aprentesis". So show it always but optional!
                document.getElementById('main-aca-file-group').style.display = 'block';
                document.getElementById('main-aca-tipo-wrap').style.display = 'none';
                document.getElementById('main-aca-thumb-wrap').style.display = 'block';
            } else {
                // En Inicio: el archivo se queda en Inicio (no se pregunta el tipo)
                document.getElementById('main-aca-titulo-wrap').style.display = 'block';
                document.getElementById('main-aca-file-group').style.display = 'block';
                document.getElementById('main-aca-tipo-wrap').style.display = 'none';
                document.getElementById('main-aca-thumb-wrap').style.display = 'block';
            }
            
            document.getElementById('main-aca-permisos-group').style.display = 'none';
            
            const btn = document.getElementById('btn-main-save-academy');
            btn.dataset.isFolder = 'false';
            document.getElementById('modal-main-academy').classList.remove('hidden');
        };

        // Editar un elemento existente: título, miniatura (imagen o ícono) y notas
        window.mainEditItem = (id) => {
            const it = (getDB().academiaContent || []).find(x => x.id === id);
            if (!it) return;
            const esNota = it.tipo === 'Nota';
            window._acaPrepararModal(it.is_folder ? 'Editar carpeta' : (esNota ? 'Editar nota' : 'Editar archivo'), 'fa-pen', '#3b82f6');
            document.querySelector('#main-aca-destino span').textContent = (it.titulo && it.titulo !== 'null') ? it.titulo : (esNota ? 'Nota' : 'Archivo');
            document.getElementById('main-aca-titulo-label').innerHTML = it.is_folder ? 'Nombre de la carpeta *' : 'Título <em>(opcional)</em>';
            document.getElementById('main-aca-notas-label').innerHTML = esNota ? 'Nota *' : (it.is_folder ? 'Descripción <em>(opcional)</em>' : 'Notas <em>(opcional)</em>');
            const tit = document.getElementById('main-aca-titulo');
            tit.value = (it.titulo && it.titulo !== 'null') ? it.titulo : '';
            tit.placeholder = it.is_folder ? 'Ej. Capacitación de ventas' : 'Ej. Presentación Q3';
            const notasInput = document.getElementById('main-aca-notas');
            notasInput.value = it.notas || '';
            notasInput.placeholder = esNota ? 'Escribe tu publicación aquí...' : 'Notas...';
            notasInput.style.minHeight = esNota ? '170px' : '84px';
            document.getElementById('main-aca-titulo-wrap').style.display = 'block';
            document.getElementById('main-aca-file-group').style.display = 'none';
            document.getElementById('main-aca-tipo-wrap').style.display = 'none';
            document.getElementById('main-aca-thumb-wrap').style.display = 'block';
            document.getElementById('main-aca-permisos-group').style.display = 'none';
            const meta = _acFileMeta(it);
            if (meta.isVideo && !it.is_folder) {
                document.getElementById('modal-main-academy-title').innerText = 'Editar video';
                document.getElementById('main-aca-yt-wrap').style.display = 'block';
                ytInp.value = meta.isYt ? it.enlace : ''; window._acaPintarYt(ytVertical(it.enlace));
                const nota = document.getElementById('main-aca-yt-nota');
                nota.textContent = meta.isYt ? '' : 'Este video todavía es un archivo. Descárgalo, súbelo a YouTube como “No listado” y pega aquí su enlace. Mientras tanto se sigue viendo. ';
                if (!meta.isYt && it.enlace) {
                    const a = document.createElement('a');
                    Object.assign(a, { href: it.enlace, download: '', target: '_blank', rel: 'noopener', textContent: 'Descargar video' });
                    a.style.cssText = 'color:inherit;font-weight:800;text-decoration:underline;';
                    nota.append(a);
                }
            }
            const mini = window._acaMini;
            mini.actual = it.miniaturaUrl || null;
            mini.icono = _acIcono(mini.actual) ? mini.actual : null;
            mini.modo = mini.icono ? 'ico' : 'img';
            window._acaPintarMini();
            window._acaMarcarUnidad(_acUnidad(it.permisos));
            const btn = document.getElementById('btn-main-save-academy');
            btn.dataset.isFolder = 'edit';
            btn.dataset.editId = id;
            document.getElementById('modal-main-academy').classList.remove('hidden');
        };
    }
  } else {
    // Normal User View
    screen.innerHTML = `
      <div id="vista-academia" class="ac-root animate-fadeIn">
        ${_acHeaderHtml(depts, activeAcademyDeptFilter)}
        <div class="ac-wrap">
        <div id="academia-menu-principal">
          <div class="ac-label">Secciones</div>
          <div class="ac-grid">${_acCarpetasInicio(visibleContent, { carpeta: (f) => ({ attrs: `data-carpeta-inicio="${f.id}"` }) })}${_acCatsHtml(activeAcademyDeptFilter)}</div>
        </div>

        <div id="academia-subvista" class="hidden">
          <div class="ac-bar">
            <button id="btn-regresar-academia" class="ac-icon-btn" title="Atrás"><i class="fa-solid fa-arrow-left"></i></button>
            <h2 id="titulo-subvista" class="ac-subhead">Categoría</h2>
          </div>
          <div id="contenedor-recursos-finales"></div>
        </div>
      </div></div>
    `;
  }

  const menuPrincipal = document.getElementById('academia-menu-principal');
  const subVista = document.getElementById('academia-subvista');
  const btnRegresar = document.getElementById('btn-regresar-academia');
  const tituloSub = document.getElementById('titulo-subvista');
  const contenedorFinal = document.getElementById('contenedor-recursos-finales');
  const gestorGrid = document.getElementById('academia-gestor-grid');
  const explorerNav = document.getElementById('academy-explorer-nav');

  if (document.querySelector('.academy-dept-filter-pill')) {
      document.querySelectorAll('.academy-dept-filter-pill').forEach(pill => {
        pill.addEventListener('click', () => {
          activeAcademyDeptFilter = pill.dataset.dept === 'Todos' ? 'Todos' : pill.dataset.dept;
          renderAcademy(); 
        });
      });
  }

  const cards = document.querySelectorAll('.ac-cat:not(.academy-card)');
  cards.forEach(card => {
    card.addEventListener('click', () => {
      const directLink = card.getAttribute('data-link');
      if (directLink) {
        window.open(directLink, '_blank');
        return;
      }

      const catKey = card.getAttribute('data-categoria');
      const catTitle = card.querySelector('h3').innerText;

      if (isHighRole) {
          window.mainAcademyFolder = 'cat_' + catKey;
          window.reloadAcademy();
          return;
      }

      if (menuPrincipal) menuPrincipal.classList.add('hidden');
      if (gestorGrid) gestorGrid.classList.add('hidden');
      if (explorerNav) explorerNav.classList.add('hidden');
      
      if (subVista) subVista.classList.remove('hidden');

      if (tituloSub) tituloSub.innerText = catTitle;
      renderRecursosFinales(catKey);
    });
  });

  document.querySelectorAll('[data-carpeta-inicio]').forEach(el => {
    el.addEventListener('click', () => {
      menuPrincipal.classList.add('hidden');
      subVista.classList.remove('hidden');
      const f = visibleContent.find(x => x.id === el.dataset.carpetaInicio);
      tituloSub.innerText = f.titulo || 'Carpeta';
      renderRecursosFinales(null, f.id);
    });
  });

  if (btnRegresar) {
      btnRegresar.addEventListener('click', () => {
        if (subVista) subVista.classList.add('hidden');
        if (menuPrincipal) menuPrincipal.classList.remove('hidden');
        if (gestorGrid) gestorGrid.classList.remove('hidden');
        if (explorerNav) explorerNav.classList.remove('hidden');
        if (contenedorFinal) contenedorFinal.innerHTML = '';
      });
  }
      
      function renderRecursosFinales(catKey, parentFolderId = null) {
        const resources = visibleContent.filter(item => {
          if (item.is_folder) {
             if (parentFolderId) return item.parent_id === parentFolderId;
             return item.parent_id === 'cat_' + catKey;
          }
          
          // Files
          if (parentFolderId) {
             return item.parent_id === parentFolderId;
          } else {
             // In root of virtual category
             if (item.parent_id && !item.parent_id.startsWith('cat_')) return false; // hide files that are inside real folders
             
             if (item.parent_id === 'cat_' + catKey) return true;
             
             const type = (item.tipo || '').toLowerCase();
             if (catKey === 'video') return type.includes('video');
             if (catKey === 'pdf') return type.includes('pdf') || type.includes('guía') || type.includes('documento');
             if (catKey === 'banco') return type.includes('banca') || type.includes('banco');
             if (catKey === 'faq') return type.includes('faq') || type.includes('ayuda');
             if (catKey === 'equipo') return type.includes('equipo');
             return false;
          }
        });

        // Add back button functionality if we are inside a folder
        const oldBackBtn = document.getElementById('btn-regresar-academia');
        const newBackBtn = oldBackBtn.cloneNode(true);
        oldBackBtn.parentNode.replaceChild(newBackBtn, oldBackBtn);
        
        newBackBtn.addEventListener('click', () => {
          const arriba = visibleContent.find(x => x.id === parentFolderId)?.parent_id;
          if (parentFolderId && (catKey || arriba)) { // una carpeta de Inicio regresa a Inicio
             const currentFolder = visibleContent.find(x => x.id === parentFolderId);
             const upperId = currentFolder ? currentFolder.parent_id : null;
             
             if (upperId && upperId.startsWith('cat_')) {
                 const catNames = { video: 'Videos', pdf: 'Entrenamiento', banco: 'Banco de Información', faq: 'Soporte y FAQ', equipo: 'Equipo' };
                 const rawCat = upperId.replace('cat_', '');
                 if (tituloSub) tituloSub.innerText = catNames[rawCat] || rawCat.toUpperCase();
                 renderRecursosFinales(catKey, null);
             } else if (upperId) {
                 const upFolder = visibleContent.find(x => x.id === upperId);
                 if (tituloSub) tituloSub.innerText = upFolder ? upFolder.titulo : 'Carpeta';
                 renderRecursosFinales(catKey, upperId);
             } else {
                 renderRecursosFinales(catKey, null);
             }
          } else {
             if (subVista) subVista.classList.add('hidden');
             if (menuPrincipal) menuPrincipal.classList.remove('hidden');
             if (gestorGrid) gestorGrid.classList.remove('hidden');
             if (explorerNav) explorerNav.classList.remove('hidden');
             if (contenedorFinal) contenedorFinal.innerHTML = '';
          }
        });

        if (resources.length === 0) {
          contenedorFinal.innerHTML = _acEmpty(t('academy_empty'));
          return;
        }

        contenedorFinal.innerHTML = _acGrupos(resources, {
          carpeta: (r) => ({ cls: 'recurso-carpeta-legacy', attrs: `data-cat="${catKey || ''}" data-id="${r.id}" data-titulo="${_escHtml(r.titulo)}"` }),
        });

        // Attach click listeners for folders
        document.querySelectorAll('.recurso-carpeta-legacy').forEach(el => {
            el.addEventListener('click', () => {
                if (tituloSub) tituloSub.innerText = el.dataset.titulo;
                renderRecursosFinales(el.dataset.cat || null, el.dataset.id);
            });
        });
      }

      if (!document.getElementById('modal-view-note')) {
          const noteModalHtml = `
              <div id="modal-view-note" class="fixed inset-0 z-[999] hidden flex items-center justify-center p-4">
                  <div class="absolute inset-0 bg-black/60 backdrop-blur-sm modal-bg" onclick="document.getElementById('modal-view-note').classList.add('hidden')"></div>
                  <div class="relative bg-surface border border-border rounded-3xl shadow-2xl w-full max-w-2xl p-8 animate-slideUp">
                      <button class="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-surface-alt text-text-muted hover:text-red-500 hover:bg-red-500/10 transition-colors" onclick="document.getElementById('modal-view-note').classList.add('hidden')">
                          <i class="fa-solid fa-xmark"></i>
                      </button>
                      
                      <div class="flex items-center gap-3 mb-6">
                          <div class="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                              <i class="fa-solid fa-quote-left text-lg"></i>
                          </div>
                          <div>
                              <h3 id="modal-note-title" class="text-xl font-black text-text-primary uppercase tracking-tight m-0">Nota</h3>
                              <p id="modal-note-date" class="text-xs text-text-muted font-bold m-0"></p>
                          </div>
                      </div>
                      
                      <div id="modal-note-content" class="text-text-secondary whitespace-pre-wrap leading-relaxed text-sm p-4 bg-bg rounded-2xl border border-border max-h-[60vh] overflow-y-auto">
                      </div>
                  </div>
              </div>
          `;
          document.body.insertAdjacentHTML('beforeend', noteModalHtml);
      }
}
