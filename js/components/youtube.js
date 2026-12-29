/* Videos de Academia: se suben a YouTube y aquí solo se guarda su enlace.
   Lo usan la Academia (screens/academy.js) y el Gestor Academia (admin-app.js). */
const HOSTS = ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'studio.youtube.com'];

/** Código del video en cualquier forma de enlace de YouTube, o null si no es un video de YouTube. */
export function ytId(enlace) {
    let u;
    try { const s = String(enlace || '').trim(); u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch (e) { return null; }
    const host = u.hostname.toLowerCase().replace(/^www\./, ''), [a, b] = u.pathname.split('/').filter(Boolean);
    const id = host === 'youtu.be' ? a
        : !HOSTS.includes(host) ? null
        : ['shorts', 'embed', 'live', 'v', 'video'].includes(a) ? b : u.searchParams.get('v');
    return /^[\w-]{11}$/.test(id || '') ? id : null;
}
/** Los verticales se guardan como enlace de Shorts: así se sabe su forma sin otra columna. */
export const ytVertical = (enlace) => !!ytId(enlace) && /\/shorts\//i.test(enlace);
/** Así se guarda siempre, venga como venga el enlace. */
export const ytEnlace = (id, vertical = false) => `https://www.youtube.com/${vertical ? 'shorts/' : 'watch?v='}${id}`;
export const ytPortada = (enlace) => { const id = ytId(enlace); return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null; };
/** Portada en la mejor calidad; si ese video no la tiene (YouTube manda una gris de 120 px), usa la normal. */
export function ytImg(enlace) {
    const id = ytId(enlace), base = `https://i.ytimg.com/vi/${id}/`;
    return `<img src="${base}${ytVertical(enlace) ? 'oardefault' : 'maxresdefault'}.jpg" data-otra="${base}hqdefault.jpg" alt="" loading="lazy" onload="window._ytOtra(this)" onerror="window._ytOtra(this, true)">`;
}
window._ytOtra = (img, fallo) => {
    const otra = img.dataset.otra;
    if (otra && (fallo || img.naturalWidth <= 120)) { delete img.dataset.otra; img.src = otra; } else if (fallo) img.remove();
};
export const YT_MAL = 'Pega el enlace de un video de YouTube. Ej.: https://youtu.be/…';

/** Abre el video dentro del sistema. */
export function abrirVideo(id, titulo = 'Video', vertical = false) {
    document.getElementById('yt-visor')?.remove();
    const antes = document.activeElement, m = document.createElement('div');
    m.id = 'yt-visor';
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', titulo);
    m.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,.88);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;';
    const boton = 'display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 14px;border-radius:12px;border:1px solid rgba(255,255,255,.28);background:transparent;color:#fff;font:inherit;font-weight:700;font-size:.85rem;text-decoration:none;cursor:pointer;flex:none;';
    m.innerHTML = `<div style="width:min(1100px,100%,calc((100dvh - 110px) * ${vertical ? '9 / 16' : '16 / 9'}));">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;color:#fff;">
            <strong style="flex:1;min-width:0;font-size:1rem;line-height:1.35;overflow-wrap:anywhere;"></strong>
            <a href="${ytEnlace(id, vertical)}" target="_blank" rel="noopener" style="${boton}"><i class="fa-brands fa-youtube"></i> YouTube</a>
            <button type="button" aria-label="Cerrar" style="${boton}width:44px;padding:0;"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" style="display:block;width:100%;aspect-ratio:${vertical ? '9/16' : '16/9'};border:0;border-radius:14px;background:#000;"></iframe></div>`;
    m.querySelector('strong').textContent = titulo;
    m.querySelector('iframe').title = titulo;
    const cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); antes?.focus?.(); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', tecla);
    m.onclick = (e) => { if (e.target === m || e.target.closest('button')) cerrar(); };
    document.body.appendChild(m);
    m.querySelector('button').focus();
}
