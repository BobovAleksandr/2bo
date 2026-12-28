// «Все работы»: фильтр и крупный просмотр
(() => {
const works = [...document.querySelectorAll('.work')], picks = [...document.querySelectorAll('.pick button')];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, root = document.documentElement;
let last;
const shown = () => works.filter(w => !w.hidden);

picks.forEach(p => p.onclick = async () => {
  if (p.getAttribute('aria-pressed') === 'true') return;
  const apply = () => {
    picks.forEach(x => x.setAttribute('aria-pressed', x === p));
    works.forEach(w => { w.hidden = !!p.dataset.show && w.dataset.kind !== p.dataset.show; });
  };
  if (calm || !document.startViewTransition) return apply();
  root.classList.add('moving');
  // нажали ещё раз, не дождавшись: прошлый переезд обрывается, это не ошибка
  const move = last = document.startViewTransition(apply);
  move.ready.catch(() => {});
  await move.finished.catch(() => {});
  if (move === last) root.classList.remove('moving');
});

const box = document.querySelector('.one'), img = box.querySelector('.shot'), strip = box.querySelector('.strip');
let at, n = 0, key = false;
// все фото работы: первое то же, что на карточке
const shots = w => [w.querySelector('.front img').getAttribute('src').replace('all/s/', 'all/'), ...(w.dataset.more || '').split(' ').filter(Boolean)];
function show(w, k = 0) {
  const list = shots(w), name = w.querySelector('.front img').alt, cut = w.classList.contains('cut');
  if (w !== at) {
    at = w;
    box.classList.toggle('pack', list.length > 1);
    strip.replaceChildren(...(list.length > 1 ? list : []).map((src, i) => {
      const b = document.createElement('button'), t = new Image();
      b.type = 'button'; b.setAttribute('aria-label', `Фото ${i + 1} из ${list.length}`); b.onclick = () => show(w, i);
      if (cut && !i) b.className = 'whole';
      t.src = src.replace(/all\/(?!s\/)/, 'all/s/'); t.alt = ''; b.append(t); return b;
    }));
  }
  n = k;
  [...strip.children].forEach((b, i) => b.setAttribute('aria-current', i === k));
  box.classList.toggle('cut', cut && !k);
  box.style.setProperty('--water', !k && w.style.getPropertyValue('--wash') || 'none');
  img.classList.remove('in'); void img.offsetWidth; img.classList.add('in');
  img.src = list[k]; img.alt = k ? `${name}, фото ${k + 1}` : name;
}
function step(d) {
  if (shots(at)[n + d]) return show(at, n + d);
  const l = shown(), w = l[(l.indexOf(at) + d + l.length) % l.length];
  show(w, d < 0 ? shots(w).length - 1 : 0);
}
works.forEach(w => w.onclick = () => { show(w); box.showModal(); });
box.querySelector('.prev').onclick = () => step(-1);
box.querySelector('.next').onclick = () => step(1);
box.querySelector('.x').onclick = () => box.close();
box.onkeydown = e => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); };
// пальцем листаем вбок, нажатие мимо картинки закрывает
let from = null, swiped = false;
box.onpointerdown = e => { from = e.clientX; swiped = false; };
box.style.touchAction = 'pan-y pinch-zoom';
box.onpointerup = e => { const d = e.clientX - from; if (e.pointerType !== 'mouse' && Math.abs(d) > 45) { swiped = true; step(d < 0 ? 1 : -1); } };
box.onclick = e => { if (e.target === box && !swiped) box.close(); };
// открывали мышью или пальцем: рамку фокуса после закрытия не показываем
addEventListener('keydown', () => { if (!box.open) key = true; }, true);
addEventListener('pointerdown', () => { if (!box.open) key = false; }, true);
box.addEventListener('close', () => { at = null; if (!key) document.activeElement.blur(); });
})();

// меню на телефоне
(() => {
  const b = document.querySelector('.burger'), root = document.documentElement;
  const set = o => {
    root.classList.toggle('open', o);
    b.setAttribute('aria-expanded', o);
    b.setAttribute('aria-label', o ? 'Закрыть меню' : 'Открыть меню');
  };
  b.addEventListener('click', () => set(!root.classList.contains('open')));
  document.querySelector('.menu').addEventListener('click', e => e.target.closest('a') && set(false));
  addEventListener('keydown', e => { if (e.key === 'Escape' && root.classList.contains('open')) { set(false); b.focus(); } });
})();
