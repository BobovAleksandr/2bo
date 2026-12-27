// Админка Снежаны: всё приходит одним списком, любое действие возвращает его свежим
const $ = (s, el = document) => el.querySelector(s), dlg = $('.sheet-d'), pane = $('.in'), menu = $('.menu-d'), toast = $('.toast');
const LESSONS = { winnie: 'Винни-Пух', marie: 'Мари', thumper: 'Топотун', bambi: 'Бэмби', simba: 'Симба', mushu: 'Мушу' };
const WORD = { new: 'Не начат', open: 'Начат', sent: 'Отправлена', review: 'На проверке', redo: 'Доработать', done: 'Принята' };
// значки те же, что в cabinet.js
const SIGN = { done: '<path d="M5 12.5l4.500 4.500L19 7.500"/>', review: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.500l3.500 2"/>', sent: '<path d="M12 19V5.500M6 11l6-6 6 6"/>', redo: '<path d="M9.500 4.500L4 10l5.500 5.500M4 10h10.500a5 5 0 0 1 5 5v4"/>' };
const sign = s => SIGN[s] ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SIGN[s]}</svg>` : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const tip = (l, s) => `<img src="/img/${s === 'done' ? 'six' : s === 'new' ? 'sketch' : 'flat'}-${l}.webp" width="333" height="760" alt="">`;
const plural = (n, a, b, c) => ({ one: a, few: b }[new Intl.PluralRules('ru').select(n)] || c);
const date = d => new Date(d + 'T12:00').toLocaleDateString('ru', { day: 'numeric', month: 'long', ...(d.slice(0, 4) !== String(new Date().getFullYear()) && { year: 'numeric' }) }).replace(' г.', '');
const left = d => Math.round((new Date(d + 'T12:00') - new Date(new Date().toDateString() + ' 12:00')) / 864e5);
const days = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
function ago(t) {
  const h = (Date.now() - t) / 36e5, d = Math.floor(h / 24);
  return h < 1 ? 'только что' : h < 24 ? `${Math.floor(h)} ${plural(Math.floor(h), 'час', 'часа', 'часов')} назад` : d === 1 ? 'вчера' : `${days(d)} назад`;
}

const rub = n => `${n.toLocaleString('ru')}\u00a0₽`, paid = s => s.pays.reduce((t, p) => t + p.sum, 0), debt = s => paid(s) < s.price;
const money = s => debt(s) ? paid(s) ? `оплачено ${rub(paid(s))} из ${rub(s.price)}` : 'не оплачено' : s.price ? `оплачено ${rub(paid(s))}` : 'бесплатно';
let db = { students: [], orders: [] }, only = 'all', opened = null;
async function ask(name, data = {}, head) {
  let r;
  try { r = await fetch('/api/admin/' + name, { method: 'POST', headers: head || { 'Content-Type': 'application/json' }, body: head ? data : JSON.stringify(data) }); }
  catch { throw new Error('Нет связи. Проверьте интернет и попробуйте ещё раз'); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { location.reload(); throw new Error('Нужно войти заново'); }
  if (!r.ok) throw new Error(r.status >= 500 ? 'Что-то сломалось, попробуйте ещё раз' : d.error);
  if (d.students) { d.students.forEach(s => s.full ||= 'Без имени'); db = d; draw(); }
  return d;
}
const some = (s, ...w) => Object.entries(s.lessons).filter(([, v]) => w.includes(v.state)).map(([l]) => LESSONS[l]);
const girl = id => db.students.find(s => s.id === id);

/* ---- всплывашка с отменой ---- */
let hide, undo;
function tell(text, back) {
  undo = back; $('span', toast).textContent = text; $('button', toast).hidden = !back; toast.hidden = false;
  (dlg.open ? dlg : document.body).append(toast); // поверх открытого окна
  clearTimeout(hide); hide = setTimeout(() => toast.hidden = true, back ? 8000 : 4000);
}
$('button', toast).onclick = async () => { toast.hidden = true; const u = undo; undo = null; if (u) await safe(u); };
const safe = f => f().catch(e => tell(e.message));

// окно с шестью статусами: из списка, из очереди
function pick(id, lesson) {
  const s = girl(id), now = s.lessons[lesson].state;
  $('p', menu).textContent = `${s.name || s.full}, ${LESSONS[lesson]}`;
  $('div', menu).innerHTML = Object.entries(WORD).map(([k, w]) => `<button type="button" data-state="${k}" aria-pressed="${k === now}"><i>${sign(k)}</i>${w}</button>`).join('');
  $('div', menu).onclick = e => { const b = e.target.closest('button'); if (b) { menu.close(); safe(() => setState(id, lesson, b.dataset.state)); } };
  menu.showModal();
}
menu.onclick = e => { if (e.target === menu) menu.close(); };
// чек уходит на сервер самим файлом
$('.file').onchange = e => {
  const f = e.target.files[0], id = e.target.dataset.id; if (!f) return;
  safe(async () => {
    if (f.size > 8 * 1024 * 1024) throw new Error('Файл больше 8 МБ');
    tell('Загружаю чек…');
    await ask('receipt', f, { 'X-Student': id });
    tell(`Чек загружен, ${girl(id).name || girl(id).full} скачает его в кабинете`);
    if (opened === id) card(id);
  });
};
async function block(id, on) {
  const n = girl(id).name || girl(id).full;
  await ask('block', { id, on });
  tell(on ? `${n}: доступ заблокирован` : `${n}: блок снят`, async () => { await ask('block', { id, on: !on }); if (opened === id) card(id); });
  if (opened === id) card(id);
}
async function setMany(id, state, text) {
  const was = Object.fromEntries(Object.entries(girl(id).lessons).map(([l, v]) => [l, v.state]));
  await ask('many', { id, states: Object.fromEntries(Object.keys(LESSONS).map(l => [l, state])) });
  tell(text, async () => { await ask('many', { id, states: was }); if (opened === id) card(id); });
  if (opened === id) card(id);
}
async function setState(id, lesson, state) {
  const was = girl(id).lessons[lesson].state;
  if (was === state) return;
  await ask('status', { id, lesson, state });
  const full = state === 'done' && Object.values(girl(id).lessons).every(l => l.state === 'done');
  tell(full ? `${girl(id).name} прошла курс, сертификат открыт` : `${girl(id).name}, ${LESSONS[lesson]}: ${WORD[state].toLowerCase()}`, async () => { await ask('status', { id, lesson, state: was }); if (opened === id) card(id); });
  if (opened === id) card(id);
}

/* ---- страница ---- */
function draw() {
  // очередь: сначала те, кто ждёт дольше
  const queue = db.students.flatMap(s => Object.entries(s.lessons).filter(([, l]) => l.state === 'sent' || l.state === 'review').map(([l, v]) => ({ s, l, ...v }))).sort((a, b) => (a.when || Infinity) - (b.when || Infinity));
  $('.wait').hidden = !queue.length; $('.wait h2 span').textContent = queue.length;
  $('.wait ul').innerHTML = queue.map(({ s, l, state, when }) => `<li data-id="${esc(s.id)}" data-lesson="${l}">${tip(l, state)}<div><button type="button" class="name" data-open="${esc(s.id)}"><b>${esc(s.full)}</b></button><p>${LESSONS[l]}, <span class="st">${sign(state)}${WORD[state].toLowerCase()}</span></p>${when ? `<p class="${Date.now() - when > 1728e5 ? 'late' : ''}">Прислала ${ago(when)}</p>` : ''}</div>
    <div class="acts" style="grid-column:1/-1;margin-top:0">${s.chat ? `<a class="quiet" href="${esc(s.chat)}" target="_blank" rel="noopener">Открыть чат</a>` : ''}${state === 'sent' ? '<button class="quiet" data-state-to="review">На проверке</button>' : ''}<button class="quiet" data-state-to="redo">Доработать</button><button class="quiet main" data-state-to="done">Принять</button></div></li>`).join('');

  $('.orders').hidden = !db.orders.length; $('.orders h2 span').textContent = db.orders.length;
  $('.orders ul').innerHTML = [...db.orders].sort((a, b) => b.when - a.when).map(o => `<li data-order="${esc(o.id)}"><div><b>${esc(o.name)}</b><p>${esc(o.contact)}, ${ago(o.when)}</p></div><div class="acts"><button class="quiet main" data-take>Пригласить</button><button class="quiet" data-drop>Убрать</button></div></li>`).join('');

  const asks = db.students.filter(s => s.receipt.asked && !s.receipt.when).sort((a, b) => a.receipt.asked - b.receipt.asked);
  $('.checks').hidden = !asks.length; $('.checks h2 span').textContent = asks.length;
  $('.checks ul').innerHTML = asks.map(s => `<li><div><b>${esc(s.full)}</b><p>Попросила ${ago(s.receipt.asked)}</p></div><div class="acts"><button class="quiet main" data-upload="${esc(s.id)}">Загрузить чек</button></div></li>`).join('');

  const kind = s => s.blocked ? 'blocked' : !s.until ? 'invited' : s.active ? 'on' : 'off', word = $('.find').value.trim().toLowerCase();
  const seen = db.students.filter(s => (only === 'all' || kind(s) === only || only === 'debt' && debt(s) || only === 'redo' && some(s, 'redo').length || only === 'done' && some(s, 'done').length === 6) && (!word || (s.full + ' ' + s.mail).toLowerCase().includes(word)));
  const rank = { on: 0, invited: 1, off: 2, blocked: 3 };
  seen.sort((a, b) => rank[kind(a)] - rank[kind(b)] || a.full.localeCompare(b.full, 'ru'));
  $('h1 span').textContent = db.students.length || '';
  $('.tools-row').hidden = db.students.length < 2;
  document.querySelectorAll('.only button').forEach(b => b.setAttribute('aria-pressed', b.dataset.only === only));
  $('.list').innerHTML = seen.map(s => {
    const done = some(s, 'done').length, id = esc(s.id);
    return `<li><div><button type="button" class="name" data-open="${id}"><b>${esc(s.full)}</b></button></div>
      <dl class="facts">${facts(s, done)}</dl>
      <div class="six" role="group" aria-label="Уроки, нажмите, чтобы поменять статус">${Object.entries(s.lessons).map(([l, v]) => `<button type="button" data-pick="${l}" data-who="${id}">${tip(l, 'done')}<span>${LESSONS[l]}<small>${sign(v.state)}${WORD[v.state]}</small></span></button>`).join('')}</div>
      <div class="deeds"><button class="quiet" type="button" data-open="${id}" aria-label="Меню: ${esc(s.full)}">Меню</button></div></li>`;
  }).join('');
  $('.none').hidden = !!seen.length;
  $('.none').textContent = db.students.length ? 'Никого не нашлось' : 'Здесь появятся ученицы. Нажмите «Пригласить», и получите ссылку, которую можно отправить в чат';
}
// три столбца: срок, работы, оплата; красным только то, что требует внимания
function facts(s, done) {
  const cell = (name, value, bad) => `<div${bad ? ' class="bad"' : ''}><dt>${name}</dt><dd>${value}</dd></div>`, n = s.until && left(s.until), got = paid(s);
  const w = Math.ceil((s.invite - Date.now()) / 864e5);
  return (s.blocked ? cell('Доступ', 'заблокирован', true)
    : !s.until ? w > 0 ? cell('Приглашение', `ждём ещё ${days(w)}`) : cell('Приглашение', 'ссылка устарела', true)
    : !s.active ? cell('Доступ закончился', date(s.until), true)
    : cell(n > 14 ? 'Доступ' : n ? `Ещё ${days(n)}` : 'Последний день', `до ${date(s.until)}`, n <= 14))
    + cell('Принято работ', `${done} из 6`)
    + (debt(s) ? cell('Оплата', got ? `${got.toLocaleString('ru')} из ${rub(s.price)}` : 'не оплачено', true) : cell('Оплата', s.price ? rub(got) : 'бесплатно'));
}

/* ---- карточка ученицы ---- */
const show = html => { pane.innerHTML = html; dlg.classList.remove('tall'); if (!dlg.open) dlg.showModal(); };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// окно ученицы разбито на вкладки, в каждой отдельные белые блоки
const TABS = { works: 'Работы', access: 'Доступ', pay: 'Оплата', account: 'Аккаунт', log: 'История' };
let tab = 'works';
const PRICE = 10000; // обычная цена, такая же стоит в admin.mjs
const box = (title, html, look = '') => `<section class="box${look && ' ' + look}"><h3>${title}</h3>${html}</section>`;
const PAGE = {
  works: s => box('Уроки', `<div class="works-l">${Object.entries(s.lessons).map(([l, v]) => `<label data-state="${v.state}">${tip(l, 'done')}<b>${LESSONS[l]}${sign(v.state)}</b><select data-l="${l}">${Object.entries(WORD).map(([k, w]) => `<option value="${k}"${k === v.state ? ' selected' : ''}>${w}</option>`).join('')}</select></label>`).join('')}</div>
      <div class="row"><button class="quiet" data-all="done">Принять все</button><button class="quiet" data-all="new">Сбросить все</button></div>`)
    + box('Сертификат', `<p>${some(s, 'done').length < 6 ? `Откроется после шести принятых работ, сейчас ${some(s, 'done').length}` : s.cert ? `Получен, дата в нём ${date(s.cert)}` : 'Открыт, ученица его ещё не скачала'}</p>`),
  access: s => box(s.blocked || !s.active ? 'Доступ закрыт' : 'Доступ открыт', `<p class="total${!s.active || s.blocked ? ' bad' : ''}">${s.blocked ? 'Заблокирована' : s.active ? `До ${date(s.until)}` : `Закончился ${date(s.until)}`}</p><p>${s.blocked ? `Срок: до ${date(s.until)}` : s.active ? left(s.until) ? `Ещё ${days(left(s.until))}` : 'Сегодня последний день' : 'Уроки не открываются'}</p>`)
    + box('Продлить доступ', `<div class="row"><button class="quiet" data-add="1">На 1 месяц</button><button class="quiet" data-add="3">На 3 месяца</button><button class="quiet" data-add="6">На 6 месяцев</button><button class="quiet" data-add="12">На год</button></div>
      <div class="row till"><label for="until">или до даты</label><input id="until" type="date" value="${s.until}" min="2026-01-01" max="2099-12-31"><button class="quiet" data-do="until">Поставить дату</button></div>`),
  pay: s => box('Оплачено', `<p class="total${debt(s) ? ' bad' : ''}">${debt(s) ? `${paid(s).toLocaleString('ru')} из ${rub(s.price)}` : s.price ? rub(paid(s)) : 'Бесплатно'}</p>
      ${s.pays.length ? `<ul class="pays">${s.pays.map(p => `<li><b>${rub(p.sum)}</b><span>${date(p.date)}${p.note ? ', ' + esc(p.note) : ''}</span><button class="quiet" data-unpay="${esc(p.id)}">Убрать</button></li>`).join('')}</ul>` : ''}
      <p class="own">${s.price === PRICE ? '' : `Индивидуальная цена, обычная ${rub(PRICE)}`}</p>
      <button class="quiet" type="button" data-price>${s.price === PRICE ? 'Установить индивидуальную цену' : 'Изменить цену'}</button>
      <form class="line" data-form="price" novalidate hidden><label>Цена курса для этой ученицы<input name="sum" inputmode="numeric" maxlength="9" value="${s.price.toLocaleString('ru')}" autocomplete="off"></label><button class="quiet main">Сохранить</button>${s.price === PRICE ? '' : `<button class="quiet" type="button" data-usual>Вернуть ${rub(PRICE)}</button>`}<small>Для остальных и на сайте цена не изменится. 0, если учится бесплатно</small><p class="err" role="alert" hidden></p></form>`)
    + box('Записать оплату', `<form class="line" data-form="pay" novalidate><label>Сумма<input name="sum" inputmode="numeric" maxlength="9" value="${debt(s) ? (s.price - paid(s)).toLocaleString('ru') : ''}" autocomplete="off"></label><label>Дата<input name="date" type="date" value="${today()}" max="${today()}"></label><label>Комментарий<input name="note" maxlength="120" placeholder="Карта" autocomplete="off"></label><button class="quiet main">Записать</button><p class="err" role="alert" hidden></p></form>`)
    + (s.until ? box('Чек', `<p>${s.receipt.when ? `Загружен ${ago(s.receipt.when)}, ученица ${s.receipt.fresh ? 'ещё не скачала' : 'скачала'}` : s.receipt.asked ? `Попросила ${ago(s.receipt.asked)}` : 'PDF, JPG или PNG. Ученица скачает его в кабинете'}</p>
      <div class="row"><button class="quiet${s.receipt.asked && !s.receipt.when ? ' main' : ''}" data-upload="${esc(s.id)}">${s.receipt.when ? 'Заменить' : 'Загрузить'}</button>${s.receipt.when ? `<a class="quiet" href="/admin/receipt/${esc(s.id)}" target="_blank" rel="noopener">Посмотреть</a><button class="quiet" data-do="unreceipt">Убрать</button>` : ''}</div>`) : ''),
  account: s => box('Данные', `<form data-form="edit" novalidate>
      <label>Имя и фамилия, как в сертификате<input name="full" maxlength="80" value="${s.name ? esc(s.full) : ''}" autocomplete="off"></label>
      <label>Почта для входа<input name="mail" type="email" maxlength="120" value="${esc(s.mail)}" placeholder="${s.until ? '' : 'Впишет сама по ссылке'}" autocomplete="off"></label>
      <label>Чат<input name="chat" maxlength="200" value="${esc(s.chat)}" placeholder="Ссылка на ВК или @ник" autocomplete="off"></label>
      <label>Заметка, видите только вы<textarea name="note" maxlength="600">${esc(s.note)}</textarea></label>
      <p class="err" role="alert" hidden></p><button class="quiet main">Сохранить</button></form>`)
    + box('Вход', s.until ? `${s.relink ? '<p>Новая ссылка сделана, ученица по ней ещё не вошла</p>' : ''}<div class="row"><button class="quiet" data-do="kick">Выйти на всех устройствах</button><button class="quiet" data-do="link">Ссылка для новой почты</button></div>`
      : `<p>${s.invite > Date.now() ? `Ссылка работает ещё ${days(Math.ceil((s.invite - Date.now()) / 864e5))}` : 'Ссылка устарела'}</p><div class="row"><button class="quiet" data-do="link">Новая ссылка</button></div>`)
    + box('Блокировка', `<p>${s.blocked ? 'Ученица не может войти' : 'Закроет вход, но ничего не удалит'}</p><div class="row"><button class="quiet" data-block="${esc(s.id)}">${s.blocked ? 'Снять блок' : 'Заблокировать'}</button></div>`)
    + box('Удаление', `<p>Сотрёт всё навсегда</p><div class="row"><button class="quiet risk" data-do="remove">Удалить ученицу</button></div>`),
  log: () => '<p class="load">Загружаю…</p>',
};
function card(id, to) {
  const s = girl(id), y = dlg.scrollTop, same = opened === id && dlg.open && (!to || to === tab);
  if (!s) return dlg.close();
  if (opened !== id && !to) to = 'works';
  opened = id; tab = to || tab;
  const own = Object.keys(TABS).filter(t => s.until || !['works', 'access'].includes(t));
  if (!own.includes(tab)) tab = 'account';
  show(`<div class="who-h"><h2 id="d-title">${esc(s.full)}</h2>${s.chat ? `<a class="quiet" href="${esc(s.chat)}" target="_blank" rel="noopener">Открыть чат</a>` : ''}</div>
    <div class="tabs" role="group" aria-label="Разделы">${own.map(t => `<button type="button" data-tab="${t}" aria-pressed="${t === tab}">${TABS[t]}</button>`).join('')}</div>
    <div class="page">${PAGE[tab](s)}</div>`);
  dlg.classList.add('tall');
  dlg.scrollTop = same ? y : 0;
  if (tab === 'log') safe(() => history(id));
}
// история: свежее сверху, по дням
async function history(id) {
  const { log } = await ask('history', { id }), byDay = new Map();
  if (opened !== id || tab !== 'log') return;
  for (const e of [...log].reverse()) { const k = new Date(e.t).toLocaleDateString('sv'); byDay.set(k, [...(byDay.get(k) || []), e]); }
  $('.page', pane).innerHTML = byDay.size ? [...byDay].map(([d, list]) => box(date(d), `<ul class="log">${list.map(e => `<li><time>${new Date(e.t).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}</time><span>${esc(e.text)}</span><small>${e.by === 'her' ? 'ученица' : 'вы'}</small></li>`).join('')}</ul>`)).join('') : box('Пока пусто', '<p>Здесь появятся входы, сдачи работ и ваши изменения</p>');
}

/* ---- приглашение ---- */
function inviting(o) {
  opened = null;
  const c = o ? o.contact.trim() : '', link = /^@\w{4,32}$|^(https?:\/\/)?(www\.|m\.)?(vk\.com|vk\.ru|vk\.me|t\.me)\/./i.test(c) ? c : '';
  show(`<h2 id="d-title">Новая ученица</h2><p>Получится одноразовая ссылка. Срок доступа пойдёт с&nbsp;первого входа</p>
    <form data-form="add" data-order="${esc(o?.id || '')}" novalidate style="margin-top:28px">
      <label>Имя<input name="full" maxlength="80" value="${esc(o?.name || '')}" autocomplete="off"><small>Можно без фамилии, ученица допишет сама</small></label>
      <label>Чат с ученицей<input name="chat" maxlength="200" value="${esc(link)}" placeholder="Ссылка на ВК или @ник в Телеграме" autocomplete="off"><small>${c && !link ? `В заявке: ${esc(c)}` : 'Не обязательно, но так удобнее открывать переписку'}</small></label>
      <fieldset class="pick"><legend>Доступ</legend>${[[1, '1 месяц'], [3, '3 месяца'], [6, '6 месяцев'], [12, 'Год']].map(([n, w]) => `<label><input type="radio" name="months" value="${n}"${n === 6 ? ' checked' : ''}><span>${w}</span></label>`).join('')}</fieldset>
      <label>Уже оплатила, ₽<input name="paid" inputmode="numeric" maxlength="9" placeholder="Например, 10 000" autocomplete="off"><small>Если ещё нет, оставьте пустым</small></label>
      <p class="err" role="alert" hidden></p>
      <button class="btn">Сделать ссылку</button>
    </form>`);
  $('input', pane).focus();
}
function linkReady(id, link) {
  const s = girl(id), again = !!s.until, text = again ? `${s.name}, вот новая ссылка для входа на курс:\n${link}\n\nОткройте её и впишите почту, на которую теперь будут приходить коды. Все работы и срок доступа останутся на месте. Ссылка личная и работает 14 дней` : `${s.name ? s.name + ', здравствуйте' : 'Здравствуйте'}! Вот ваша ссылка на курс «Nail Art: персонажи с нуля»:\n${link}\n\nОткройте её, впишите имя и почту, и уроки ваши. Ссылка личная и работает 14 дней`;
  opened = null;
  show(`<h2 id="d-title">Ссылка готова</h2><p>Скопируйте сообщение и отправьте ученице. Эта ссылка больше нигде не покажется, но всегда можно сделать новую</p>
    <p class="letter"></p><div class="acts"><button class="quiet main" data-copy="text">Скопировать сообщение</button><button class="quiet" data-copy="link">Только ссылку</button>${s.chat ? `<a class="quiet" href="${esc(s.chat)}" target="_blank" rel="noopener">Открыть чат</a>` : ''}</div>`);
  $('.letter', pane).textContent = text;
  pane.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy === 'text' ? text : link); tell('Скопировано'); }
    catch { getSelection().selectAllChildren($('.letter', pane)); tell('Текст выделен, скопируйте его вручную'); }
  });
}

/* ---- действия ---- */
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset, li = b.closest('li');
  if (d.open) card(d.open);
  else if (d.stateTo) safe(() => setState(li.dataset.id, li.dataset.lesson, d.stateTo));
  else if (d.only) { only = d.only; draw(); }
  else if ('take' in d) inviting(db.orders.find(o => o.id === li.dataset.order));
  else if ('drop' in d) { if (sure(b, 'Точно убрать?')) safe(async () => { await ask('unorder', { order: li.dataset.order }); tell('Заявка убрана'); }); }
  else if (d.block) {
    const s = girl(d.block), go = () => safe(() => block(d.block, !s.blocked));
    if (s.blocked) go();
    else confirmed('Заблокировать ученицу?', `${s.full || s.name} сразу выйдет из кабинета и не сможет войти. Срок, работы и сертификат сохранятся, блок можно снять в любой момент`, 'Заблокировать').then(yes => yes && go());
  }
  else if (d.add) safe(async () => { await ask('access', { id: opened, add: +d.add }); tell(`Доступ до ${date(girl(opened).until)}`); card(opened); });
  else if (d.do === 'until') safe(async () => { await ask('access', { id: opened, until: $('#until').value }); tell(`Доступ до ${date(girl(opened).until)}`); card(opened); });
  else if (d.do === 'remove') {
    const id = opened, s = girl(id), n = s.full || s.name;
    confirmed('Удалить ученицу?', s.until ? `${n}: пропадут кабинет, статусы работ, сертификат, история и записи об оплатах. Вернуть их будет нельзя` : `${n}: приглашение перестанет работать`, 'Удалить навсегда')
      .then(yes => yes && safe(async () => { await ask('remove', { id, sure: true }); dlg.close(); tell(`Удалено: ${n}`); }));
  }
  else if (d.upload) { const f = $('.file'); f.dataset.id = d.upload; f.value = ''; f.click(); }
  else if (d.do === 'unreceipt') { if (sure(b, 'Точно убрать?')) safe(async () => { await ask('unreceipt', { id: opened }); tell('Чек убран'); card(opened); }); }
  else if (d.pick) pick(d.who, d.pick);
  else if (d.tab) card(opened, d.tab);
  else if ('price' in d) { const f = $('[data-form=price]', pane); f.hidden = false; b.hidden = true; f.sum.select(); }
  else if ('usual' in d) safe(async () => { await ask('price', { id: opened, sum: PRICE }); card(opened); tell(`Цена снова ${rub(PRICE)}`); });
  else if (d.unpay) { if (sure(b, 'Точно убрать?')) safe(async () => { const id = opened, p = girl(id).pays.find(x => x.id === d.unpay); await ask('unpay', { id, pay: p.id }); tell(`Убрана оплата ${rub(p.sum)}`, async () => { await ask('pay', { id, ...p }); if (opened === id) card(id); }); card(id); }); }
  else if (d.all) { if (sure(b, d.all === 'done' ? 'Точно принять все?' : 'Точно сбросить все?')) safe(() => setMany(opened, d.all, d.all === 'done' ? 'Все работы приняты, сертификат открыт' : 'Все уроки сброшены')); }
  else if (d.do === 'kick') { if (sure(b, 'Точно выйти везде?')) safe(async () => { await ask('kick', { id: opened }); tell('Готово, теперь вход только по коду из письма'); }); }
  else if (d.do === 'link') safe(async () => { const r = await ask('link', { id: opened }); linkReady(r.id, r.link); });
});
// опасное действие просит второе нажатие
// блокировка и удаление: только через отдельное окно, по умолчанию выбрана «Отмена»
const askD = $('.ask-d');
function confirmed(title, text, yes) {
  $('h2', askD).textContent = title; $('p', askD).textContent = text; $('.yes', askD).textContent = yes;
  askD.returnValue = ''; askD.showModal();
  return new Promise(r => askD.addEventListener('close', () => r(askD.returnValue === 'yes'), { once: true }));
}
askD.onclick = e => { if (e.target === askD) askD.close(''); else if (e.target.closest('button')) askD.close(e.target.closest('.yes') ? 'yes' : ''); };
// остальное, что можно вернуть: второе нажатие на ту же кнопку
function sure(b, text) {
  if (b.dataset.sure) return true;
  const was = b.textContent; b.dataset.sure = 1; b.textContent = text;
  setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = was; } }, 4000);
  return false;
}
pane.addEventListener('change', e => { if (e.target.dataset.l) safe(() => setState(opened, e.target.dataset.l, e.target.value)); });
pane.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, err = $('.err', f), b = $('button', f), v = Object.fromEntries(new FormData(f));
  err.hidden = true; b.disabled = true;
  try {
    if (f.dataset.form === 'add') { const r = await ask('add', { ...v, months: +v.months, order: f.dataset.order || undefined }); linkReady(r.id, r.link); }
    else if (f.dataset.form === 'pay') { await ask('pay', { id: opened, ...v }); card(opened); tell(`Записано: ${money(girl(opened))}`); }
    else if (f.dataset.form === 'price') { await ask('price', { id: opened, ...v }); card(opened); tell(`Цена для ученицы: ${rub(girl(opened).price)}`); }
    else { await ask('edit', { id: opened, ...v }); card(opened); tell('Сохранено'); }
  } catch (x) { err.textContent = x.message; err.hidden = false; }
  b.disabled = false;
});
$('.add').onclick = () => inviting();
$('.find').oninput = draw;
$('.x').onclick = () => dlg.close();
dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
dlg.onclose = () => { if (dlg.open) return; opened = null; tab = 'works'; document.body.append(toast); };
$('.out').onclick = async () => { await ask('logout').catch(() => {}); location.href = '/admin'; };
// пока страница открыта, список сам обновляется раз в минуту и при возвращении на вкладку
const fresh = () => { if (!document.hidden && !dlg.open && !menu.open && !askD.open) ask('list').catch(() => {}); };
setInterval(fresh, 60000); document.addEventListener('visibilitychange', fresh);

try {
  await ask('list');
  if (db.demo) {
    const t = document.createElement('div'); t.className = 'toy';
    t.innerHTML = '<button>Добавить примеры</button><button>Убрать примеры</button>';
    [...t.children].forEach((b, i) => b.onclick = () => safe(() => ask('mock', { on: !i })));
    document.body.append(t);
  }
} catch (e) { $('.broken').textContent = e.message; $('.broken').hidden = false; }
