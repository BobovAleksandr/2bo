// Кабинет ученицы. Видео приходит зашифрованными кусками и собирается прямо в памяти: адреса файла нет нигде
const $ = s => document.querySelector(s), box = $('.player'), video = $('video'), tips = [...document.querySelectorAll('.tips button')];
const line = $('.line'), time = $('.time'), mark = $('.mark'), oops = $('.oops'), cover = $('.cover');
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const pause = ms => new Promise(r => setTimeout(r, ms));
const Source = window.ManagedMediaSource || window.MediaSource; // первый вариант для айфонов

async function ask(name, data = {}) {
  const r = await fetch('/api/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!r.ok) throw Object.assign(new Error('api'), { status: r.status });
  return r.headers.get('content-type').startsWith('application/json') ? r.json() : r.arrayBuffer();
}

/* ---- урок на экране ---- */
let me, lesson, run = 0;
const state = l => me.lessons[l]?.state || 'new';
const WORD = { new: 'Не начат', open: 'Начат', sent: 'Отправлена', redo: 'Доработать', review: 'На проверке', done: 'Принята' };
const SIGN = { done: '<path d="M5 12.5l4.500 4.500L19 7.500"/>', review: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.500l3.500 2"/>', sent: '<path d="M12 19V5.500M6 11l6-6 6 6"/>', redo: '<path d="M9.500 4.500L4 10l5.500 5.500M4 10h10.500a5 5 0 0 1 5 5v4"/>' };
const sign = s => SIGN[s] ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SIGN[s]}</svg>` : '';
const TASK = {
  new: 'Посмотрите урок и нарисуйте персонажа вместе со мной. Готовую работу сфотографируйте и отправьте мне, отвечу в течение 2 дней',
  sent: 'Вы отправили работу. Когда начну проверять, статус изменится, отвечу в течение 2 дней. Пока можно смотреть следующий урок',
  redo: 'Есть что поправить, подробности я написала вам в чате. Доработайте и отправьте ещё раз, пересдавать можно сколько угодно',
  review: 'Ваша работа у меня на проверке, отвечу в течение 2 дней. Пока можно смотреть следующий урок',
  done: 'Работа принята! Урок можно пересматривать сколько угодно, пока открыт доступ',
};
TASK.open = TASK.new;
// акварель под референсом, те же цвета, что у уроков на странице курса
const WATER = { winnie: 'beauty', marie: 'dragon', thumper: 'fan', bambi: 'fox', simba: 'nut', mushu: 'alice' };

function draw() {
  tips.forEach((t, i) => {
    const s = state(t.dataset.lesson);
    t.dataset.state = s;
    t.querySelector('small').innerHTML = sign(s) + WORD[s];
    t.setAttribute('aria-pressed', t.dataset.lesson === lesson);
    t.setAttribute('aria-label', `Урок ${i + 1}, ${t.dataset.name}, ${WORD[s].toLowerCase()}`);
  });
  const i = tips.findIndex(t => t.dataset.lesson === lesson), s = state(lesson), done = tips.filter(t => t.dataset.state === 'done').length;
  $('.num').textContent = `Урок ${i + 1}`;
  $('h1').textContent = tips[i].dataset.name;
  const all = done === 6;
  $('.task').textContent = all ? 'Все шесть работ приняты, вы прошли курс! Сертификат готов. Напишите мне, и договоримся о созвоне: разберём ваши росписи' : TASK[s];
  $('.send').hidden = s === 'done' && !all;
  $('.send').textContent = s === 'sent' || s === 'review' || all ? 'Написать Снежане' : s === 'redo' ? 'Отправить ещё раз' : 'Отправить работу Снежане';
  $('.send').classList.toggle('soft', all);
  $('.send').href = me.to + (['sent', 'review'].includes(s) || all ? '' : '?text=' + encodeURIComponent(`Снежана, отправляю работу: урок ${i + 1}, ${tips[i].dataset.name}`));
  document.querySelectorAll('.get').forEach(b => b.hidden = !all);
  $('.next').hidden = !['sent', 'review', 'done'].includes(s) || i === tips.length - 1 || all;
  $('.score b').textContent = `${done} из 6`;
  $('.score span').textContent = 'работ принято';
  $('.goal h2').textContent = all ? 'Ваш сертификат' : 'До сертификата';
  $('.goal').classList.toggle('ready', all);
  $('.about-cert').textContent = all ? 'Именной, в формате PDF. Можно распечатать или показать клиентам' : 'Когда приму все шесть работ, здесь появится ваш именной сертификат. А ещё созвонимся и разберём ваши росписи';
  if (all) certificate(); else { paper = null; $('canvas').hidden = true; }
  const pic = `/cabinet/ref/${lesson}`, ref = $('.ref img');
  if (ref.getAttribute('src') !== pic) { ref.src = pic; ref.alt = `Референс: ${tips[i].dataset.name}`; document.querySelectorAll('.ref a').forEach(a => a.href = pic); $('.save').download = `Референс ${tips[i].dataset.name}.jpg`; $('.ref').style.setProperty('--water', `url(/img/bg/water-${WATER[lesson]}.webp)`); }
  // превью сертификата: принятые работы в цвете, остальные пока набросками
  $('.sheet').hidden = all;
  $('.sheet em').textContent = me.full || me.name;
  $('.sheet span').innerHTML = tips.map((t, n) => `<img src="/img/${t.dataset.state === 'done' ? 'six' : 'sketch'}-${t.dataset.lesson}.webp" class="${t.dataset.state === 'done' ? 'done' : ''}" style="--n:${n - 2.5}" alt="">`).join('');
}

function choose(name) {
  if (lesson) keep();
  lesson = name;
  stop();
  marks();
  // на телефоне вкладки листаются вбок: подвигаем только сам ряд, страница остаётся на месте
  const t = tips.find(t => t.dataset.lesson === name), row = t.parentElement;
  if (row.scrollWidth > row.clientWidth) row.scrollTo({ left: t.offsetLeft - row.offsetLeft - (row.clientWidth - t.offsetWidth) / 2, behavior: 'smooth' });
  cover.src = `/video/${name}.webp`;
  draw();
  history.replaceState(null, '', '#' + name);
}

/* ---- просмотр ---- */
let ready = false, starting = false, total = 0, link = null, want, poke;
const nap = ms => new Promise(r => { poke = r; setTimeout(r, ms); }); // перемотка будит загрузку сразу
const say = text => { oops.textContent = text; oops.hidden = !text; };
const wait = on => box.classList.toggle('wait', on);

function stop() {
  run++;
  ready = starting = false;
  video.pause();
  if (link) { URL.revokeObjectURL(link); link = null; video.removeAttribute('src'); video.srcObject = null; video.load(); }
  box.classList.remove('going', 'playing', 'wait');
  say('');
}

async function start(at) {
  if (starting) { if (at !== undefined) want = at; return; } // пока открывается, выбрали другую главу
  want = at;
  if (!Source || !crypto.subtle) return say('Этот браузер не умеет показывать уроки. Обновите его или откройте кабинет в Chrome');
  starting = true;
  const my = run, name = lesson;
  say(''); wait(true);
  try {
    // ключ просмотра: обе стороны считают его сами, по сети он не проходит и из браузера не выгружается
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const it = await ask('play', { lesson: name, key: b64(await crypto.subtle.exportKey('raw', pair.publicKey)) });
    if (my !== run) return;
    const server = await crypto.subtle.importKey('raw', raw(it.key), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const secret = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'ECDH', public: server }, pair.privateKey, 256), 'HKDF', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: raw(it.salt), info: new TextEncoder().encode('lesson') }, secret, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const part = async (n, stale) => {
      for (let tries = 0; ;) {
        try {
          const iv = new Uint8Array(12); new DataView(iv.buffer).setUint32(8, n);
          return await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, await ask('part', { play: it.play, n }));
        } catch (e) {
          if (my !== run) throw e;
          if (e.status === 429) { await nap(500); if (stale?.()) return null; } // уже перемотали, этот кусок не нужен
          else if ((!e.status || e.status >= 500) && tries++ < 4) await pause(800 * tries); // моргнул интернет
          else throw e;
        }
      }
    };

    const src = new Source();
    if (!Source.isTypeSupported(it.mime)) throw Object.assign(new Error('mime'), { status: 415 });
    const open = new Promise(r => src.addEventListener('sourceopen', r, { once: true }));
    video.src = link = URL.createObjectURL(src);
    video.play().catch(() => {}); // разрешение на звук браузер даёт прямо по клику
    await open;
    if (my !== run) return;
    URL.revokeObjectURL(link);
    const buf = src.addSourceBuffer(it.mime), put = f => new Promise((r, no) => { buf.onupdateend = r; buf.onerror = no; f(); });
    const head = await part(0);
    if (my !== run) return;
    await put(() => buf.appendBuffer(head));
    const begin = []; total = it.parts.reduce((t, d) => (begin.push(t), t + d), 0);
    src.duration = total;
    mark.textContent = it.mark;
    notches();
    if (want !== undefined) video.currentTime = want + .05;
    else if (it.from > 5 && it.from < total - 5) video.currentTime = it.from;
    ready = true;
    fill();

    async function fill() {
      const have = new Set();
      try {
        while (my === run) {
          const now = video.currentTime, at = Math.max(0, begin.findLastIndex(b => b <= now + .05));
          let n = at; while (n < begin.length && have.has(n)) n++;
          if (n < begin.length && begin[n] < now + 26) {
            const d = await part(n + 1, () => begin[n] > video.currentTime + 26 || begin[n] + it.parts[n] < video.currentTime);
            if (my !== run) return;
            if (!d) continue;
            await put(() => buf.appendBuffer(d));
            have.add(n);
            const b = video.buffered;
            if (n === at && b.length && video.currentTime < b.start(0) && b.start(0) < .5) video.currentTime = b.start(0) + .01;
            if (have.size === begin.length && src.readyState === 'open') src.endOfStream();
          } else {
            const old = [...have].filter(k => begin[k] + it.parts[k] < now - 60);
            if (old.length && src.readyState === 'open') { const end = begin[Math.max(...old)] + it.parts[Math.max(...old)]; await put(() => buf.remove(0, end)); old.forEach(k => have.delete(k)); }
            await nap(250);
          }
        }
      } catch (e) { broke(e); }
    }
  } catch (e) { broke(e); }

  function broke(e) {
    if (my !== run) return;
    const at = video.currentTime;
    stop();
    if (at > 5) me.lessons[name] = { ...me.lessons[name], at };
    say(e.status === 410 ? 'Урок открыт в другом окне. Чтобы смотреть здесь, нажмите ещё раз'
      : e.status === 403 ? 'Срок доступа закончился. Напишите Снежане, она подскажет, как продлить'
      : e.status === 401 ? 'Нужно войти заново, обновите страницу'
      : e.status === 415 ? 'Этот браузер не умеет показывать уроки. Откройте кабинет в Chrome'
      : 'Не получилось загрузить видео. Проверьте интернет и нажмите ещё раз');
  }
}

// главы: ряд кнопок под видео. Нажал: видео всегда играет с начала этой главы, на паузу они не ставят
let chaps = [], chap = -1;
function marks() {
  chap = -1;
  document.querySelectorAll('.track span').forEach(s => s.remove());
  chaps = (me.chapters[lesson] || []).map(([at, name], i) => {
    const b = document.createElement('button'), t = document.createElement('small');
    b.type = 'button'; t.textContent = clock(at); b.append(name, t);
    b.onclick = () => { light(i); if (ready) seek(at + .05, true); else start(at); };
    return { at, b };
  });
  $('.chaps').replaceChildren(...chaps.map(c => c.b)); $('.chaps').scrollLeft = 0;
}
function light(n) {
  if (n === chap) return;
  chap = n;
  chaps.forEach((c, i) => c.b.toggleAttribute('aria-current', i === n));
  const b = chaps[n]?.b, row = b?.parentElement;
  if (b && row.scrollWidth > row.clientWidth) row.scrollTo({ left: b.offsetLeft - row.offsetLeft - 40, behavior: 'smooth' });
}
// любая перемотка идёт отсюда: полоса и глава меняются сразу, не дожидаясь загрузки
function seek(t, go) {
  if (!ready) return;
  video.currentTime = Math.max(0, Math.min(t, total - .1));
  tick();
  if (go && video.paused) video.play().catch(() => {});
}
document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) $('.tools').prepend($('.chaps')); else box.after($('.chaps')); });
function notches() {
  chaps.forEach(({ at }) => { if (at && at < total) { const s = document.createElement('span'); s.style.left = at / total * 100 + '%'; $('.track').append(s); } });
}

const toggle = () => { if (!ready) return start(); if (video.paused) { if (video.ended) video.currentTime = 0; video.play().catch(() => {}); } else video.pause(); };
const keep = () => { if (ready && video.currentTime > 0) ask('place', { lesson, at: video.ended ? 0 : video.currentTime }).catch(() => {}); };
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

video.onplaying = () => {
  box.classList.add('going', 'playing'); wait(false); say('');
  if (state(lesson) === 'new') { me.lessons[lesson] = { state: 'open' }; draw(); }
};
video.onseeking = () => poke?.();
video.onpause = () => { box.classList.remove('playing'); wait(false); $('.go').setAttribute('aria-label', 'Смотреть'); keep(); };
video.onplay = () => $('.go').setAttribute('aria-label', 'Пауза');
video.onwaiting = () => wait(true);
video.onseeked = () => { if (video.paused) wait(false); };
const tick = video.ontimeupdate = () => {
  if (!ready) return;
  const p = video.currentTime / total * 100;
  line.value = p; line.style.setProperty('--at', p + '%');
  line.setAttribute('aria-valuetext', clock(video.currentTime));
  light(chaps.findLastIndex(c => c.at <= video.currentTime + .2));
  time.textContent = `${clock(video.currentTime)} / ${clock(total)}`;
};
line.oninput = () => seek(line.value / 100 * total);
$('.big-play').onclick = $('.go').onclick = video.onclick = toggle;
$('.back').onclick = () => seek(video.currentTime - 10);
$('.mute').onclick = e => { video.muted = !video.muted; e.currentTarget.setAttribute('aria-pressed', video.muted); };
const speeds = [1, 1.5, 2, .5];
$('.speed').onclick = e => {
  const v = speeds[(speeds.indexOf(video.playbackRate) + 1) % speeds.length];
  video.playbackRate = video.defaultPlaybackRate = v;
  e.currentTarget.textContent = String(v).replace('.', ',') + '×';
  e.currentTarget.setAttribute('aria-label', 'Скорость: ' + (v === 1 ? 'обычная' : String(v).replace('.', ',')));
};
$('.full').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (box.requestFullscreen) box.requestFullscreen().catch(() => {});
  else video.webkitEnterFullscreen?.(); // айфон
};
box.oncontextmenu = e => e.preventDefault();
box.onkeydown = e => {
  if (e.target.closest('button') && e.key === ' ' || !ready) return;
  if (e.key === ' ') { e.preventDefault(); toggle(); }
  if (e.target !== line && e.key === 'ArrowLeft') seek(video.currentTime - 5);
  if (e.target !== line && e.key === 'ArrowRight') seek(video.currentTime + 5);
};
let rest;
box.onpointermove = box.onpointerdown = () => { box.classList.remove('idle'); clearTimeout(rest); rest = setTimeout(() => box.classList.add('idle'), 2600); };

// почта ученицы плавает по кадру: если урок снимут с экрана, видно, чья это запись
// на весь экран по бокам или сверху бывают чёрные поля, почта должна оставаться на самом кадре
function drift() {
  const W = box.clientWidth, H = box.clientHeight, k = document.fullscreenElement && video.videoWidth ? Math.min(W / video.videoWidth, H / video.videoHeight) : 0;
  const w = k ? video.videoWidth * k : W, h = k ? video.videoHeight * k : H;
  mark.style.left = (W - w) / 2 + w * (.05 + Math.random() * .45) + 'px';
  mark.style.top = (H - h) / 2 + h * (.08 + Math.random() * .62) + 'px';
}
setInterval(drift, 9000);
document.addEventListener('fullscreenchange', drift);
setInterval(() => { if (!video.paused) keep(); }, 10000);

tips.forEach(t => t.onclick = () => { if (t.dataset.lesson !== lesson) choose(t.dataset.lesson); });
$('.next').onclick = () => { choose(tips[tips.findIndex(t => t.dataset.lesson === lesson) + 1].dataset.lesson); };
$('.send').onclick = async () => { if (['sent', 'review', 'done'].includes(state(lesson))) return; try { me = await ask('sent', { lesson }); draw(); } catch {} };

/* ---- профиль и срок доступа ---- */
const date = (d, year = true) => new Date(d + 'T12:00').toLocaleDateString('ru', { day: 'numeric', month: 'long', ...(year && { year: 'numeric' }) }).replace(' г.', '');
function person() {
  $('.who').textContent = me.name; $('.me i').textContent = me.name[0];
  $('.full-name').textContent = me.full; $('.mail').textContent = me.mail;
  document.querySelectorAll('.until').forEach(u => u.textContent = (me.active ? 'доступ до ' : 'доступ закончился ') + date(me.until));
  receipt();
  const p = $('.profile .until'); p.textContent = p.textContent.replace('д', 'Д');
  const left = Math.round((new Date(me.until + 'T12:00') - new Date(new Date().toDateString() + ' 12:00')) / 864e5);
  const days = left === 0 ? 'сегодня' : left === 1 ? 'завтра' : `через ${left} ${new Intl.PluralRules('ru').select(left) === 'one' ? 'день' : new Intl.PluralRules('ru').select(left) === 'few' ? 'дня' : 'дней'}`;
  $('.soon').hidden = me.active && left > 14;
  $('.soon').textContent = me.active ? `Доступ к урокам закончится ${days}, ${date(me.until, false)}. Успейте ${tips.every(t => state(t.dataset.lesson) === 'done') ? 'пересмотреть любимые уроки' : 'досмотреть и отправить работы'}` : 'Доступ к урокам закончился. Напишите Снежане, она подскажет, как продлить';
}
// чек: попросить, подождать, скачать
function receipt() {
  const r = me.receipt;
  $('button.check').hidden = !!(r.asked || r.when);
  $('.check-note').hidden = !r.asked || !!r.when;
  $('.check-note').textContent = 'Просьба о\u00a0чеке у\u00a0Снежаны. Когда загрузит, он появится здесь';
  $('a.check').hidden = !r.when;
  $('.me').classList.toggle('fresh', r.fresh); $('.burger').classList.toggle('fresh', r.fresh);
  $('.me > button').setAttribute('aria-label', me.name + (r.fresh ? ', чек готов' : ''));
}
$('button.check').onclick = async e => {
  e.target.disabled = true;
  try { me = await ask('receipt'); person(); } catch { $('.check-note').hidden = false; $('.check-note').textContent = 'Не\u00a0получилось. Проверьте интернет и\u00a0нажмите ещё раз'; }
  e.target.disabled = false;
};
$('a.check').onclick = () => { me.receipt.fresh = false; receipt(); };
// вдруг чек уже загрузили, пока страница была открыта
const peek = () => { if (me?.receipt.asked && !me.receipt.when) ask('me').then(m => { me.receipt = m.receipt; receipt(); }).catch(() => {}); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) peek(); });
const card = $('.me'), opener = $('.me > button');
const profile = o => { card.classList.toggle('on', o); opener.setAttribute('aria-expanded', o); };
opener.onclick = () => { profile(!card.classList.contains('on')); peek(); };
addEventListener('click', e => { if (!card.contains(e.target)) profile(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && card.classList.contains('on')) { profile(false); opener.focus(); } });
$('.out').onclick = async () => { keep(); stop(); await ask('logout').catch(() => {}); location.href = '/login'; };

/* ---- сертификат: рисуем на холсте и заворачиваем в PDF прямо в браузере ---- */
let paper = null;
const pic = src => new Promise((r, no) => { const i = new Image(); i.onload = () => r(i); i.onerror = no; i.src = src; });
function certificate() { return paper ||= paint().catch(e => { paper = null; throw e; }); }
async function paint() {
  const { name, date: day } = await ask('cert'), cv = $('canvas'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
  const svg = $('.logo svg').cloneNode(true); svg.setAttribute('width', 777); svg.setAttribute('height', 520); svg.setAttribute('color', '#2A2B31');
  const [spill, stroke, logo, ...six] = await Promise.all([pic('/img/bg/water-spill.webp'), pic('/img/bg/stroke-yellow.webp'), pic('data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))),
    ...tips.map(t => pic(`/img/six-${t.dataset.lesson}.webp`)), document.fonts.load('100px Gabriela', 'Сертификат ' + name), document.fonts.load('600 60px Nunito', 'Сертификат 2bo nail'), document.fonts.load('500 60px Nunito', 'Сертификат 2bo nail')]);
  g.fillStyle = '#FAF9F7'; g.fillRect(0, 0, W, H);
  g.drawImage(spill, W * .47, -260, 1950, 973);
  g.save(); g.translate(W * .47, H + 200); g.rotate(Math.PI); g.globalAlpha = .75; g.drawImage(spill, 0, 0, 1700, 848); g.restore();
  const text = (s, x, y, font, color, max) => { g.font = font; g.fillStyle = color; for (let px = +/(\d+)px/.exec(font)[1]; max && g.measureText(s).width > max; ) g.font = font.replace(/\d+px/, (px -= 6) + 'px'); g.fillText(s, x, y); return g.measureText(s).width; };
  const x = 210;
  text('Сертификат', x - 8, 470, '250px Gabriela', '#2A2B31');
  text('за прохождение онлайн-курса', x, 640, '500 62px Nunito', '#5F6069');
  text('«Nail Art: персонажи с нуля»', x, 725, '500 62px Nunito', '#5F6069');
  g.font = '190px Gabriela';
  const wide = Math.min(g.measureText(name).width, 1720);
  g.drawImage(stroke, x - 30, 985, wide + 90, 105);
  text(name, x, 1040, '190px Gabriela', '#2A2B31', 1720);
  text('Набросок, контур, заливка цветом,', x, 1240, '500 54px Nunito', '#5F6069');
  text('тени и блики', x, 1312, '500 54px Nunito', '#5F6069');
  g.drawImage(logo, x - 20, 1560, 440, 294);
  text('Снежана 2bo', x + 470, 1735, '80px Gabriela', '#2A2B31');
  text('nail artist, автор курса', x + 470, 1805, '500 50px Nunito', '#5F6069');
  text(date(day), x, 1960, '600 56px Nunito', '#2A2B31');
  // шесть работ веером
  six.slice(0, 6).forEach((im, i) => {
    g.save(); g.translate(2230, 2620); g.rotate((i - 2.5) * 9.2 * Math.PI / 180);
    g.shadowColor = 'rgba(72,48,40,.3)'; g.shadowBlur = 34; g.shadowOffsetY = 14;
    const h = 640, w = h * im.width / im.height; g.drawImage(im, -w / 2, -1560, w, h); g.restore();
  });
  cv.hidden = false;
  return { name, jpg: await new Promise(r => cv.toBlob(r, 'image/jpeg', .92)), W, H };
}
async function pdf({ jpg, W, H }) {
  const img = new Uint8Array(await jpg.arrayBuffer()), enc = new TextEncoder(), out = [], at = [];
  let size = 0; const add = d => { d = typeof d === 'string' ? enc.encode(d) : d; out.push(d); size += d.length; };
  const obj = (n, ...d) => { at[n] = size; add(`${n} 0 obj\n`); d.forEach(add); add('\nendobj\n'); };
  const draw = 'q 841.89 0 0 595.28 0 0 cm /I Do Q';
  add('%PDF-1.4\n'); add(new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>');
  obj(3, '<</Type/Page/Parent 2 0 R/MediaBox[0 0 841.89 595.28]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>');
  obj(4, `<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${img.length}>>\nstream\n`, img, '\nendstream');
  obj(5, `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`);
  const x = size;
  add('xref\n0 6\n0000000000 65535 f \n' + at.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(out, { type: 'application/pdf' });
}
document.querySelectorAll('.get').forEach(b => b.onclick = async () => {
  b.disabled = true;
  try {
    const p = await certificate(), a = document.createElement('a');
    a.href = URL.createObjectURL(await pdf(p)); a.download = `Сертификат 2bo, ${p.name}.pdf`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch { $('.about-cert').textContent = 'Не получилось собрать сертификат. Проверьте интернет и нажмите ещё раз'; }
  b.disabled = false;
});

/* ---- ДЕБАГ: статусы и срок доступа вручную, на боевом сервере не появляется ---- */
function debug() {
  const d = document.createElement('details'); d.className = 'debug';
  d.innerHTML = `<summary>Дебаг</summary><div>${tips.map(t => `<label>${t.dataset.name}<select data-l="${t.dataset.lesson}"><option value="new">Не начат</option><option value="open">Начат</option><option value="sent">Отправлена</option><option value="review">На проверке</option><option value="redo">Доработать</option><option value="done">Принята</option></select></label>`).join('')}
    <p><button data-mix>Все статусы</button><button data-all="done">Все приняты</button><button data-all="new">Сбросить</button></p>
    <p>Доступ: <button data-days="180">полгода</button><button data-days="9">9 дней</button><button data-days="-1">закончился</button></p></div>`;
  const show = () => d.querySelectorAll('select').forEach(s => s.value = state(s.dataset.l));
  const send = async data => { me = await ask('debug', data); person(); draw(); show(); };
  d.onchange = e => send({ lesson: e.target.dataset.l, state: e.target.value });
  d.onclick = e => { const b = e.target.closest('button'); if (b && 'mix' in b.dataset) ['done', 'review', 'redo', 'sent', 'open', 'new'].reduce((p, s, i) => p.then(() => send({ lesson: tips[i].dataset.lesson, state: s })), Promise.resolve());
    else if (b) send(b.dataset.all ? { lesson: 'all', state: b.dataset.all } : { days: +b.dataset.days }); };
  d.ontoggle = show;
  document.body.append(d);
}

/* меню на телефоне, как на остальных страницах */
const burger = $('.burger'), root = document.documentElement;
const menu = o => { root.classList.toggle('open', o); burger.setAttribute('aria-expanded', o); burger.setAttribute('aria-label', o ? 'Закрыть меню' : 'Открыть меню'); };
burger.onclick = () => { menu(!root.classList.contains('open')); peek(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && root.classList.contains('open')) { menu(false); burger.focus(); } });

try {
  me = await ask('me');
  person();
  if (me.demo) debug();
  const want = location.hash.slice(1), is = (...w) => tips.find(t => w.includes(state(t.dataset.lesson))), fresh = is('redo') || is('open', 'new') || tips[0];
  choose((tips.find(t => t.dataset.lesson === want) || fresh).dataset.lesson);
} catch { say('Не получилось открыть кабинет, обновите страницу'); }
