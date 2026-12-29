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
/** Así se guarda siempre, venga como venga el enlace. */
export const ytEnlace = (id) => `https://www.youtube.com/watch?v=${id}`;
export const ytPortada = (enlace) => { const id = ytId(enlace); return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null; };
export const YT_MAL = 'Pega el enlace de un video de YouTube. Ej.: https://youtu.be/…';

/** Abre el video dentro del sistema. */
export function abrirVideo(id, titulo = 'Video') {
    document.getElementById('yt-visor')?.remove();
    const antes = document.activeElement, m = document.createElement('div');
    m.id = 'yt-visor';
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', titulo);
    m.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,.88);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;';
    const boton = 'display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 14px;border-radius:12px;border:1px solid rgba(255,255,255,.28);background:transparent;color:#fff;font:inherit;font-weight:700;font-size:.85rem;text-decoration:none;cursor:pointer;flex:none;';
    m.innerHTML = `<div style="width:min(1100px,100%,calc((100dvh - 110px) * 16 / 9));">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;color:#fff;">
            <strong style="flex:1;min-width:0;font-size:1rem;line-height:1.35;overflow-wrap:anywhere;"></strong>
            <a href="${ytEnlace(id)}" target="_blank" rel="noopener" style="${boton}"><i class="fa-brands fa-youtube"></i> YouTube</a>
            <button type="button" aria-label="Cerrar" style="${boton}width:44px;padding:0;"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" style="display:block;width:100%;aspect-ratio:16/9;border:0;border-radius:14px;background:#000;"></iframe></div>`;
    m.querySelector('strong').textContent = titulo;
    m.querySelector('iframe').title = titulo;
    const cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); antes?.focus?.(); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', tecla);
    m.onclick = (e) => { if (e.target === m || e.target.closest('button')) cerrar(); };
    document.body.appendChild(m);
    m.querySelector('button').focus();
}
