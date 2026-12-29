// Крупный просмотр: фон и работа меняются вместе и только когда обе картинки уже загружены
const pics = {};
// картинка, готовая к показу; если не загрузилась, всё равно отвечаем, чтобы просмотр не застрял
const ready = src => pics[src] ??= (() => { const i = new Image(); i.src = src; return i.decode().catch(() => { delete pics[src]; }).then(() => i); })();
const calm = matchMedia('(prefers-reduced-motion: reduce)'), SWAP = { duration: 300, easing: 'ease' };
// новый фон проявляется поверх прежнего, прежний убираем, когда он уже закрыт
function sea(box, color, pic) {
  const e = document.createElement('div');
  e.className = 'sea'; e.style.background = `${color} ${pic ? `url("${pic}")` : 'none'} center / cover`;
  const old = [...box.querySelectorAll('.sea')];
  box.insertBefore(e, old.length ? old.at(-1).nextSibling : box.firstChild);
  e.animate({ opacity: [old.length ? 0 : 1, 1] }, calm.matches || !old.length ? 0 : SWAP).finished.then(() => old.forEach(x => x.remove()), () => {});
}
