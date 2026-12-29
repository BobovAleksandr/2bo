// Галерея «Мои работы»: на компьютере ряд ногтей, на телефоне карусель, по клику работа на весь экран.
// Контуры типс лежат в tips.js. На телефоне типсы уже нарезаны (img/tips, tips-cut.js): вырезать их на лету ему тяжело
(() => {
// размер картинки, типса-лицо, цвет карточки, цвет при наведении, широкая ли карточка, описание
const SETS = {
  fan:    [1300, 661, 4, '#DDEFF5', '#A8DCEE', 1, 'Девять типс веером: девочка и лесные звери'],
  fox:    [1000, 1153, 1, '#FBE8D0', '#FFCB90', 0, 'Три типсы: улыбающаяся лиса'],
  cat:    [871, 1300, 3, '#E5F0D8', '#C2E19F', 0, 'Пять типс: кот на окне'],
  alice:  [873, 1300, 2, '#EAE2F5', '#CFB8EE', 0, 'Пять типс: Алиса и Чеширский кот'],
  dragon: [900, 761, 0, '#F9E1ED', '#F3B8D6', 0, 'Четыре типсы: сиреневый дракон'],
  beauty: [1291, 1015, 4, '#F9ECC6', '#F6D672', 1, 'Шесть типс: Красавица и Чудовище'],
  mulan:  [1300, 920, 2, '#FAE1DB', '#F4AFA1', 1, 'Пять типс: китаянка и пагода'],
  nut:    [1300, 962, 2, '#DBF0ED', '#A2DED5', 1, 'Пять типс: Щелкунчик'],
};
const names = Object.keys(SETS), $ = s => document.querySelector(s);
const el = (tag, cls) => Object.assign(document.createElement(tag), { className: cls });
const paint = (e, n) => { e.style.setProperty('--c', SETS[n][3]); e.style.setProperty('--h', SETS[n][4]); };

// cut: каждая типса отдельной картинкой с тенью, иначе всё фото сета, обрезанное по контуру
function dress(s, n, cut, load) {
  s.cut = cut; s.classList.toggle('cut', cut);
  [...s.children].forEach((e, i) => {
    const st = e.style, [l, t, w, h] = CUT[n][i], [x, y] = TIPS[n][i].o.split(' ').map(parseFloat);
    [st.left, st.top, st.width, st.height] = cut ? [l, t, w, h].map(z => z + '%') : ['', '', '', ''];
    st.setProperty('--o', cut ? `${(x - l) / w * 100}% ${(y - t) / h * 100}%` : TIPS[n][i].o);
    st.backgroundImage = load ? `url(img/${cut ? `tips/${n}-${i}` : n}.webp)` : '';
  });
}
function makeSet(n, load) {
  const s = el('div', 'set'), t = TIPS[n];
  t.forEach((q, i) => {
    const e = el('i', i === SETS[n][2] ? 'face' : ''), m = (t.length - 1) / 2, st = e.style;
    st.setProperty('--p', q.p); st.setProperty('--n', Math.round(Math.abs(i - m)));
    s.append(e);
  });
  dress(s, n, phone(), load);
  return s;
}
// вписать сет в w x h, вернуть размеры и точки типс в пикселях
function fit(s, n, w, h) {
  const [W, H] = SETS[n], k = Math.min(w / W, h / H), a = W * k, b = H * k;
  s.style.width = a + 'px'; s.style.height = b + 'px';
  const tips = TIPS[n].map(q => {
    const p = q.p.split(',').map(z => z.split(' ').map(parseFloat)).map(([x, y]) => [x * a / 100, y * b / 100]);
    const ang = Math.atan2(q.u, -q.v * H / W), xs = p.map(z => z[0]), ys = p.map(z => z[1]);
    const c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    const cos = Math.cos(-ang), sin = Math.sin(-ang);
    const rx = p.map(([x, y]) => (x - c[0]) * cos - (y - c[1]) * sin), ry = p.map(([x, y]) => (x - c[0]) * sin + (y - c[1]) * cos);
    let L = Math.min(...rx), R = Math.max(...rx), T = Math.min(...ry), B = Math.max(...ry);
    const mx = (L + R) / 2, my = (T + B) / 2;  // середина ровно стоящей типсы
    c[0] += mx * cos + my * sin; c[1] += my * cos - mx * sin; L -= mx; R -= mx; T -= my; B -= my;
    return { c, ang, L, R, T, B, w: R - L, h: B - T, o: q.o.split(' ').map((z, i) => parseFloat(z) * (i ? b : a) / 100) };
  });
  return { a, b, tips };
}
// свернуть веер в одну типсу: лицо встаёт ровно, остальные прячутся за ним
function fold(s, n, w, h, f, turn = 0) {
  const F = f.tips[SETS[n][2]], deg = 180 / Math.PI;
  const k = Math.min(w / F.w, h / F.h);
  s.style.marginLeft = -f.a / 2 + 'px'; s.style.marginTop = -f.b / 2 + 'px';
  s.style.transformOrigin = `${F.c[0]}px ${F.c[1]}px`;
  s.style.setProperty('--closed', `translate(${f.a / 2 - F.c[0]}px, ${f.b / 2 - F.c[1]}px) rotate(${turn - F.ang * deg}deg) scale(${k})`);
  // те же числа для плавного раскрытия на телефоне
  const flat = !!(TIPS[n][0].s);
  s.fold = { x: f.a / 2 - F.c[0], y: f.b / 2 - F.c[1], r: turn - F.ang * deg, k, flat, tips: f.tips.map(q => flat ? F.c[0] - q.c[0] : (F.ang - q.ang) * deg) };
  [...s.children].forEach((e, i) => {
    const q = f.tips[i];
    e.style.setProperty('--fold', TIPS[n][i].s || TIPS[n][SETS[n][2]].s ? `translateX(${F.c[0] - q.c[0]}px)` : `rotate(${(F.ang - q.ang) * deg}deg)`);
  });
}

const phone = () => innerWidth <= 900, LOOPS = 24, N = names.length, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const box = $('.nails'), track = el('div', 'track'), view = el('div', 'view'); box.append(track); track.append(view);
// места остановки прокрутки; круг повторён много раз, поэтому конца у карусели нет
const stops = Array.from({ length: N * LOOPS }, () => { const s = el('div', 'stop'); track.append(s); return s; });
let at = N * LOOPS / 2, m = {};  // какая карточка в центре и размеры
function sizes() {
  const W = box.clientWidth, gap = W < 600 ? 8 : 14, w = clamp(W * .175, 56, 116), peek = w * .86, open = W - 2 * (peek + gap);
  m = { W, gap, w, open, h: clamp(W * .92, 300, 520), step: open / 2 + w / 2 + gap };
}
// t: расстояние карточки от центра. 0 раскрыта, 1 и дальше свёрнута, между ними всё меняется вслед за пальцем
function draw() {
  if (!phone()) return;
  const p = box.scrollLeft / m.step; at = Math.round(p);
  nails.forEach(({ c, b, d, s, w }, i) => {
    const t = ((i - p + N / 2) % N + N) % N - N / 2, far = Math.abs(t) > 2.5;
    // то, что за краем экрана, не трогаем
    if (c.far !== far) { c.far = far; c.classList.toggle('far', far); }
    if (far && c.e === 0) return;
    const e = Math.max(0, 1 - Math.abs(t)), u = clamp((e - .1) / .9, 0, 1) ** 2, q = 1 - u, f = s.fold;
    // ширина карточек не меняется: внешний слой закрывает лишнее слева, внутренний справа, содержимое остаётся посередине
    const hide = (m.open - m.w) * (1 - e);
    c.style.transform = `translate3d(${(m.W - m.open) / 2 + t * (m.w + m.gap) + (m.open - m.w) * clamp(t, 0, 1)}px, 0, 0)`;
    b.style.transform = `translate3d(${-hide}px, 0, 0)`; d.style.transform = `translate3d(${hide / 2}px, 0, 0)`;
    const tab = Math.abs(t) < 1.5 ? 0 : -1; if (c.tabIndex !== tab) c.tabIndex = tab;
    if (c.e === e) return; c.e = e;
    const open = String(e > .5); if (c.getAttribute('aria-expanded') !== open) c.setAttribute('aria-expanded', open);
    w.style.opacity = u;
    s.style.transform = `translate(${f.x * q}px, ${f.y * q}px) rotate(${f.r * q}deg) scale(${1 + (f.k - 1) * q ** 4})`;
    [...s.children].forEach((x, n) => { x.style.transform = f.flat ? `translateX(${f.tips[n] * q}px)` : `rotate(${f.tips[n] * q}deg)`; if (!x.className) x.style.opacity = clamp(u * 4, 0, 1); });
  });
}
function rows() {
  if (!phone()) {
    box.style.height = track.style.width = ''; 
    nails.forEach(({ c, b, d, s, w }) => { c.e = c.far = null; c.classList.remove('far'); c.tabIndex = 0; c.style.width = c.style.transform = b.style.transform = d.style.transform = w.style.opacity = s.style.transform = ''; [...s.children].forEach(x => x.style.transform = x.style.opacity = ''); });
    return;
  }
  const keep = at; nails.forEach(({ c }) => { c.e = null; c.style.width = m.open + 'px'; });
  box.style.height = m.h + 'px'; view.style.width = m.W + 'px'; track.style.width = m.W + m.step * (stops.length - 1) + 'px';
  stops.forEach((s, i) => s.style.left = i * m.step + 'px');
  box.scrollTo({ left: keep * m.step, behavior: 'instant' }); draw();
}
box.addEventListener('scroll', draw, { passive: true });
const nails = names.map(n => {
  const c = el('button', 'nail'), s = makeSet(n); c.setAttribute('aria-label', SETS[n][6]); paint(c, n); const w = Object.assign(el('img', 'water'), { alt: '' }); const b = el('span', 'pane'), d = el('span', 'deep'); d.append(w, s); b.append(d); c.append(b); view.append(c);
  const on = () => { nails.forEach(x => { x.c.classList.toggle('on', x.c === c); x.c.setAttribute('aria-expanded', x.c === c); }); };
  c.onpointerenter = e => e.pointerType === 'mouse' && !phone() && on();
  // нажатие на свёрнутую карточку раскрывает её, на раскрытую открывает работу на весь экран
  const go = () => { const i = names.indexOf(n), d = ((i - at + N / 2) % N + N) % N - N / 2; box.scrollTo({ left: (at + d) * m.step, behavior: 'smooth' }); };
  c.onclick = () => {
    if (phone() ? names[at % N] === n : c.classList.contains('on')) openBig(n);
    else phone() ? go() : on();
  };
  c.onfocus = () => c.matches(':focus-visible') && (phone() ? go() : on());
  return { n, c, b, d, s, w };
});
nails[0].c.classList.add('on');

/* крупно: веер раскладывается в ровный ряд */
const big = $('.big'), room = $('.room'); let bigN, bigSet, timer;
function place(s, n, box, w, h) { const f = fit(s, n, box.clientWidth * w, box.clientHeight * h); s.style.left = (box.clientWidth - f.a) / 2 + 'px'; s.style.top = (box.clientHeight - f.b) / 2 + 'px'; return f; }
function rowUp(s, n) {
  const w = innerWidth, h = innerHeight, f = place(s, n, room, .8, .66), gap = Math.max(6, w * .012), rows = w < 700 && f.tips.length > 5 ? 2 : 1, per = Math.ceil(f.tips.length / rows);
  for (let r = 0; r < rows; r++) {
    const g = f.tips.slice(r * per, (r + 1) * per), sum = g.reduce((a, q) => a + q.w, 0), H = Math.max(...g.map(q => q.h));
    const k = Math.min((w * (w < 700 ? .9 : .8) - gap * (g.length - 1)) / sum, h * (rows > 1 ? .34 : .66) / H);
    let x = (w - sum * k - gap * (g.length - 1)) / 2; const cy = h * (rows > 1 ? .27 + r * .4 : .5);
    g.forEach((q, i) => {
      const e = s.children[r * per + i], tx = x - q.L * k - parseFloat(s.style.left), ty = cy - (q.T + q.B) / 2 * k - parseFloat(s.style.top); x += q.w * k + gap;
      // поворот вокруг центра типсы, а не вокруг точки веера
      const [l, t] = s.cut ? CUT[n][r * per + i] : [0, 0]; e.style.transformOrigin = `${-l * f.a / 100}px ${-t * f.b / 100}px`;
      e.style.setProperty('--row', `translate(${tx}px, ${ty}px) rotate(${-q.ang * 180 / Math.PI}deg) scale(${k}) translate(${-q.c[0]}px, ${-q.c[1]}px)`);
      e.style.transform = '';
    });
  }
}
const files = n => [`img/bg/water-${n}.webp`, ...(phone() ? TIPS[n].map((_, i) => `img/tips/${n}-${i}.webp`) : [`img/${n}.webp`])];
const near = d => names[(names.indexOf(bigN) + d + N) % N];
async function setBig(n) {
  bigN = n;
  await Promise.all(files(n).map(ready));
  if (bigN !== n || !big.open) return;  // пока грузилось, листнули дальше или закрыли
  clearTimeout(timer); const s = bigSet = makeSet(n, true); s.of = n; const old = room.lastChild; room.replaceChildren(...(old ? [old] : []), s); paint(big, n);
  // прежние типсы тают, новые проявляются в такт с фоном
  if (!calm.matches) { s.animate({ opacity: [0, 1] }, SWAP); old?.animate({ opacity: [1, 0] }, SWAP).finished.then(() => old.remove(), () => {}); } else old?.remove();
  sea(big, SETS[n][3], files(n)[0]); rowUp(s, n);
  timer = setTimeout(() => s.classList.add('row'), 650);
  [near(1), near(-1)].forEach(x => files(x).map(ready));  // соседние заранее, чтобы листалось сразу
}
function openBig(n) { clearTimeout(timer); room.replaceChildren(); bigSet = null; big.querySelectorAll('.sea').forEach(e => e.remove()); paint(big, n); big.showModal(); setBig(n); }
const step = d => setBig(near(d));
$('.big .x').onclick = () => big.close(); $('.big .prev').onclick = () => step(-1); $('.big .next').onclick = () => step(1);
room.onclick = () => bigSet?.classList.toggle('row');
big.onkeydown = e => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); };

let loaded = false, seenW;
function layout() {
  const col = phone();
  // на телефоне при прокрутке прячется адресная строка: ширина та же, пересчитывать нечего
  if (col && innerWidth === seenW && !big.open) return;
  seenW = innerWidth;
  nails.forEach(({ n, s }) => { if (s.cut !== col) dress(s, n, col, loaded); });
  if (!col) box.style.height = '';
  const W = box.clientWidth; sizes();
  const closedW = (W - 14 * 7) / 12.4, ow = col ? m.open : closedW * 5.4, oh = col ? m.h : box.clientHeight;
  nails.forEach(({ n, s }) => { const f = fit(s, n, ow * (col ? .9 : .82), oh * .8); fold(s, n, col ? m.w * .78 : closedW * .74, oh * (col ? .8 : .76), f); });
  rows();
  if (big.open && bigSet) rowUp(bigSet, bigSet.of);
}
layout(); addEventListener('resize', layout);
// картинки грузим, когда до галереи остаётся пара экранов
new IntersectionObserver((l, io) => { if (l.some(x => x.isIntersecting)) { io.disconnect(); loaded = true; nails.forEach(({ n, s, w }) => { w.src = `img/bg/water-${n}.webp`; dress(s, n, s.cut, true); }); } }, { rootMargin: '1200px' }).observe(box);
})();
