// Админка Снежаны: ученицы, статусы работ, сроки доступа, приглашения и заявки с сайта.
// Подключается из server.mjs. Вход по логину и паролю: дома из admin-login.json, на боевом сервере из ADMIN_LOGIN и ADMIN_PASSWORD
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { write, NAMES, STATUS, human } from './log.mjs';

const STATES = ['new', 'open', 'sent', 'review', 'redo', 'done'];
const PRICE = 10000; // обычная цена курса, у отдельной ученицы её можно поменять
const DAY = 864e5, INVITE = 14 * DAY;
const hash = s => createHash('sha256').update(s).digest('hex');
const fail = (code, text) => Object.assign(new Error(text), { code });

export function createAdmin({ students, save, plays, LESSONS, active, allDone, day, file, PUB, DATA, DEMO, PROD, drop, receipts }) {
  const sessions = new Map();
  const ORDERS = join(DATA, 'orders.json');
  let orders = existsSync(ORDERS) ? JSON.parse(readFileSync(ORDERS, 'utf8')) : [];
  let saving = Promise.resolve();
  const saveOrders = () => saving = saving.then(async () => { await writeFile(ORDERS + '.new', JSON.stringify(orders, null, 1)); await rename(ORDERS + '.new', ORDERS); }).catch(e => console.error('заявки не сохранились:', e.message));

  /* вход: своя печенька, с входом учениц не пересекается */
  const token = req => /(?:^|;\s*)aid=([\w-]{43})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  const cookie = (res, v, age) => res.appendHeader('Set-Cookie', `aid=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${PROD ? '; Secure' : ''}`);
  const inside = req => { const t = token(req), till = t && sessions.get(hash(t)); return !!till && till > Date.now(); };
  /* логин и пароль; без них (или с коротким паролем) на боевом сервере вход по паролю закрыт */
  const KEY = PROD ? { login: process.env.ADMIN_LOGIN, password: process.env.ADMIN_PASSWORD } : JSON.parse(readFileSync(join(PUB, '..', 'admin-login.json'), 'utf8'));
  const ready = !!KEY.login && !!KEY.password && (!PROD || KEY.password.length >= 12), misses = new Map();
  const same = (a, b) => timingSafeEqual(createHash('sha256').update(String(a ?? '')).digest(), createHash('sha256').update(String(b)).digest());
  function login({ login: l, password }, req, res) {
    if (!ready) throw fail(503, 'Вход пока не настроен');
    const ip = req.socket.remoteAddress, now = Date.now(), was = (misses.get(ip) || []).filter(t => now - t < 9e5);
    if (was.length >= 10) throw fail(429, 'Слишком много попыток, подождите 15 минут');
    const okLogin = same(String(l ?? '').trim().toLowerCase(), KEY.login.toLowerCase()), okPass = same(password, KEY.password);
    if (!okLogin || !okPass) { if (misses.size > 5000) misses.clear(); misses.set(ip, [...was, now]); throw fail(400, 'Логин или пароль не подошли'); }
    misses.delete(ip); enter(res);
    return { ok: true };
  }
  function enter(res) {
    const t = randomBytes(32).toString('base64url');
    for (const [k, till] of sessions) if (till < Date.now()) sessions.delete(k);
    sessions.set(hash(t), Date.now() + 30 * DAY);
    cookie(res, t, 2592000);
  }

  /* проверка того, что пришло */
  const line = (v, max = 80) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const get = id => { if (typeof id !== 'string' || !Object.hasOwn(students, id)) throw fail(404, 'Нет такой ученицы'); return students[id]; };
  function chat(v) {
    v = line(v, 200);
    if (!v) return '';
    if (/^@\w{4,32}$/.test(v)) return 'https://t.me/' + v.slice(1);
    let u; try { u = new URL(/^https?:/i.test(v) ? v : 'https://' + v); } catch { throw fail(400, 'Нужна ссылка на ВК или Телеграм'); }
    if (!/^(www\.|m\.)?(vk\.com|vk\.ru|vk\.me|t\.me)$/.test(u.hostname) || u.pathname === '/') throw fail(400, 'Нужна ссылка на ВК или Телеграм');
    return 'https://' + u.hostname + u.pathname + u.search;
  }
  function mail(v, id) {
    v = line(v, 120).toLowerCase();
    if (!v) return '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) throw fail(400, 'Проверьте почту');
    if (Object.entries(students).some(([k, s]) => k !== id && s.mail?.toLowerCase() === v)) throw fail(400, 'Эта почта уже у другой ученицы');
    return v;
  }
  const months = v => { v = Number(v); if (!Number.isInteger(v) || v < 1 || v > 24) throw fail(400, 'Срок от 1 до 24 месяцев'); return v; };
  function plus(from, n) { // 31 января + месяц = последний день февраля
    const [y, m, d] = from.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
  }
  const rub = n => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0') + '\u00a0₽';
  function money(v, min) { v = Number(String(v ?? '').replace(/[\s\u00a0₽]/g, '') || NaN); if (!Number.isInteger(v) || v < min || v > 1e6) throw fail(400, 'Проверьте сумму, нужны целые рубли'); return v; }
  function real(d) { if (typeof d !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(d) || isNaN(new Date(d)) || new Date(d).toISOString().slice(0, 10) !== d) throw fail(400, 'Проверьте дату'); return d; }
  const pay = (s, sum, date, note = '') => { (s.pays ||= []).push({ id: randomBytes(5).toString('hex'), sum, date, note }); s.pays.sort((a, b) => a.date < b.date ? -1 : 1); };
  const kick = id => { for (const [k, p] of plays) if (p.id === id) plays.delete(k); };
  function invite(s, req) {
    const t = randomBytes(24).toString('base64url');
    s.invite = { hash: hash(t), till: Date.now() + INVITE };
    save();
    return `${PROD ? 'https' : 'http'}://${req.headers.host}/i/${t}`;
  }

  const show = (id, s) => ({
    id, name: s.name || '', full: s.full || '', mail: s.mail || '', chat: s.chat || '', months: s.months || 6, until: s.until || null, active: !!s.until && active(id),
    invite: s.until ? null : s.invite?.till || 0, blocked: s.blocked || 0, relink: s.until && s.invite?.till > Date.now() ? s.invite.till : 0, note: s.note || '', cert: allDone(id) && s.cert?.date || null, price: s.price ?? PRICE, pays: s.pays || [], mock: !!s.mock, receipt: receipts.view(s),
    lessons: Object.fromEntries(LESSONS.map(l => [l, { state: s.lessons?.[l]?.state || 'new', when: s.lessons?.[l]?.when || 0 }])),
  });
  const list = () => ({ students: Object.entries(students).map(([id, s]) => show(id, s)), orders, demo: DEMO });

  const api = {
    list,
    status({ id, lesson, state }) {
      const s = get(id);
      if (!LESSONS.includes(lesson) || !STATES.includes(state)) throw fail(400, 'Нет такого статуса');
      s.lessons ||= {};
      write(s, 'me', `«${NAMES[lesson]}»: ${STATUS[s.lessons[lesson]?.state || 'new']} → ${STATUS[state]}`);
      s.lessons[lesson] = { ...s.lessons[lesson], state };
      if (!allDone(id)) delete s.cert;
      save();
    },
    // сразу несколько уроков: { winnie: 'done', … }
    many({ id, states }) {
      const s = get(id), list = Object.entries(states && typeof states === 'object' ? states : {});
      if (!list.length || list.some(([l, v]) => !LESSONS.includes(l) || !STATES.includes(v))) throw fail(400, 'Нет такого статуса');
      s.lessons ||= {};
      const moved = list.filter(([l, v]) => (s.lessons[l]?.state || 'new') !== v), one = new Set(moved.map(([, v]) => v));
      if (one.size === 1 && moved.length > 1) write(s, 'me', `Сразу ${moved.length === 6 ? 'всем урокам' : 'урокам ' + moved.map(([l]) => `«${NAMES[l]}»`).join(', ')}: ${STATUS[moved[0][1]]}`);
      else for (const [l, v] of moved) write(s, 'me', `«${NAMES[l]}»: ${STATUS[s.lessons[l]?.state || 'new']} → ${STATUS[v]}`);
      for (const [l, state] of list) s.lessons[l] = { ...s.lessons[l], state };
      if (!allDone(id)) delete s.cert;
      save();
    },
    // блок: сразу выкидывает и не пускает обратно; срок, работы и сертификат остаются
    block({ id, on }) {
      const s = get(id);
      if (on) { s.blocked = Date.now(); kick(id); drop(id); } else delete s.blocked;
      write(s, 'me', on ? 'Заблокирована' : 'Блок снят');
      save();
    },
    // выйти на всех устройствах: дальше только почта и код
    kick({ id }) { write(get(id), 'me', 'Выход на всех устройствах'); kick(id); drop(id); save(); },
    history: ({ id }) => ({ log: get(id).log || [] }),
    // оплаты Снежана вносит сама, на доступ они не влияют
    pay({ id, sum, date, note }) {
      const s = get(id), n = money(sum, 1), d = real(date);
      if (d > day(Date.now())) throw fail(400, 'Дата оплаты ещё не наступила');
      if ((s.pays || []).length >= 100) throw fail(400, 'Слишком много оплат');
      note = line(note, 120);
      pay(s, n, d, note);
      write(s, 'me', `Оплата ${rub(n)} за ${human(d)}${note ? ', ' + note : ''}`);
      save();
    },
    unpay({ id, pay: p }) {
      const s = get(id), was = (s.pays || []).find(x => x.id === p);
      if (!was) throw fail(404, 'Этой оплаты уже нет');
      s.pays = s.pays.filter(x => x !== was);
      write(s, 'me', `Удалена оплата ${rub(was.sum)} за ${human(was.date)}`);
      save();
    },
    price({ id, sum }) {
      const s = get(id), n = money(sum, 0);
      if (n !== (s.price ?? PRICE)) write(s, 'me', `Стоимость курса: ${rub(s.price ?? PRICE)} → ${rub(n)}`);
      s.price = n;
      save();
    },
    access({ id, add, until }) {
      const s = get(id), today = day(Date.now());
      if (!s.until) throw fail(400, 'Срок начнётся после первого входа');
      if (until !== undefined) {
        s.until = real(until);
      } else s.until = plus(s.until > today ? s.until : today, months(add));
      write(s, 'me', `Доступ до ${human(s.until)}`);
      save();
    },
    edit({ id, full, mail: m, chat: c, note }) {
      const s = get(id), f = line(full);
      if (!f) throw fail(400, 'Нужны имя и фамилия');
      m = mail(m, id); c = chat(c);
      if (s.until && !m) throw fail(400, 'Без почты ученица не сможет войти');
      if (f !== s.full) write(s, 'me', `Имя: ${s.full || 'не было'} → ${f}`);
      if (m !== (s.mail || '')) write(s, 'me', `Почта: ${s.mail || 'не было'} → ${m || 'убрана'}`);
      Object.assign(s, { full: f, name: f.split(' ')[0], mail: m, chat: c, note: String(note ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 600) });
      save();
    },
    add({ full, chat: c, months: n, order, paid }, req) {
      const f = line(full);
      if (!f) throw fail(400, 'Напишите имя');
      const id = 's' + randomBytes(6).toString('hex'), s = { name: f.split(' ')[0], full: f, mail: '', chat: chat(c), months: months(n), until: null, lessons: {} };
      const got = line(paid, 20) ? money(paid, 0) : 0;
      students[id] = s;
      write(s, 'me', `Приглашена${order ? ' по заявке с сайта' : ''}`);
      if (got) { pay(s, got, day(Date.now())); write(s, 'me', `Оплата ${rub(got)}`); }
      if (order) { orders = orders.filter(o => o.id !== order); saveOrders(); }
      return { id, link: invite(s, req) };
    },
    link({ id }, req) {
      // у той, что уже учится, ссылка привязывает новую почту; срок и работы не меняются
      write(get(id), 'me', get(id).until ? 'Сделана ссылка для новой почты' : 'Сделана новая ссылка');
      return { id, link: invite(get(id), req) };
    },
    remove({ id, sure }) { // у той, что уже входила, пропадёт весь прогресс, поэтому нужно явное подтверждение
      if (get(id).until && sure !== true) throw fail(400, 'Подтвердите удаление');
      kick(id); drop(id); receipts.forget(students[id]); delete students[id]; save();
    },
    unreceipt({ id }) { get(id); receipts.drop(id); },
    unorder({ order }) { orders = orders.filter(o => o.id !== order); saveOrders(); },
    logout(_, req, res) { const t = token(req); if (t) sessions.delete(hash(t)); cookie(res, '', 0); },
  };

  // ДЕБАГ: примеры, чтобы посмотреть админку с людьми. На боевом сервере этого нет
  if (DEMO) api.mock = ({ on }) => {
    for (const [id, s] of Object.entries(students)) if (s.mock) { kick(id); delete students[id]; }
    orders = orders.filter(o => !o.mock);
    if (on) {
      const ago = h => Date.now() - h * 36e5, put = (id, full, until, seen, st, more) => students[id] = { mock: true, name: full.split(' ')[0], full, mail: id + '@example.com', chat: 'https://vk.ru/2bonails', months: 6, until, seen, lessons: Object.fromEntries(Object.entries(st).map(([l, [state, h]]) => [l, { state, ...(h && { when: ago(h) }) }])), ...more };
      const p = (sum, h, note = '') => ({ id: randomBytes(5).toString('hex'), sum, date: day(ago(h)), note }), g = (h, by, text) => ({ t: ago(h), by, text });
      put('marina', 'Марина Ковалёва', day(Date.now() + 120 * DAY), ago(1), { winnie: ['done'], marie: ['sent', 51], thumper: ['sent', 3] }, { pays: [p(10000, 1400, 'перевод на карту')], log: [g(1410, 'me', 'Приглашена по заявке с сайта'), g(1400, 'me', `Оплата ${rub(10000)}`), g(1398, 'her', 'Вошла по приглашению'), g(1397, 'her', 'Начала урок «Винни-Пух»'), g(1300, 'her', '«Винни-Пух»: отправила работу'), g(1290, 'me', '«Винни-Пух»: Отправлена → Доработать'), g(1200, 'her', '«Винни-Пух»: отправила работу после доработки'), g(1180, 'me', '«Винни-Пух»: Отправлена → Принята'), g(51, 'her', '«Мари»: отправила работу'), g(3, 'her', '«Топотун»: отправила работу')] });
      put('katya', 'Катя Лебедева', day(Date.now() + 8 * DAY), ago(20), { winnie: ['done'], marie: ['done'], thumper: ['done'], bambi: ['redo', 90], simba: ['review', 30] }, { pays: [p(5000, 3000, 'первая половина')] });
      put('olga', 'Ольга Белова', day(Date.now() + 40 * DAY), ago(200), Object.fromEntries(LESSONS.map(l => [l, ['done']])), { price: 7000, pays: [p(7000, 3600)] });
      put('dasha', 'Даша Орлова', day(Date.now() - 5 * DAY), ago(300), { winnie: ['done'], marie: ['open'] });
      put('lena', 'Лена Фомина', null, 0, {}, { mail: '', invite: { hash: hash(randomBytes(24).toString('hex')), till: Date.now() + 11 * DAY } });
      orders.push({ id: 'mock1', mock: true, name: 'Настя', contact: '@nastya_example', when: ago(2) }, { id: 'mock2', mock: true, name: 'Ирина', contact: 'vk.com/irina_example', when: ago(27) });
    }
    save(); saveOrders();
  };

  /* заявка с сайта, без входа: POST /api/order { name, contact } */
  const calm = new Map();
  function order({ name, contact }, req) {
    const ip = req.socket.remoteAddress, now = Date.now(), was = (calm.get(ip) || []).filter(t => now - t < 36e5);
    if (was.length >= 5) throw fail(429, 'Слишком много заявок, попробуйте позже');
    name = line(name, 60); contact = line(contact, 100);
    if (!name || contact.length < 4) throw fail(400, 'Напишите имя и как с вами связаться');
    if (calm.size > 5000) calm.clear();
    calm.set(ip, [...was, now]);
    orders.push({ id: randomBytes(6).toString('hex'), name, contact, when: now });
    if (orders.length > 1000) orders.shift();
    saveOrders();
    return { ok: true };
  }

  function own(req) {
    const site = req.headers['sec-fetch-site'], origin = req.headers.origin;
    let host; try { host = new URL(origin).host; } catch {}
    if (host !== req.headers.host || (site && site !== 'same-origin')) throw fail(403, 'только с сайта');
  }
  async function body(req) {
    own(req);
    let raw = '';
    for await (const c of req) if ((raw += c).length > 4096) throw fail(413, 'слишком много');
    try { const d = JSON.parse(raw || '{}'); return d && typeof d === 'object' ? d : {}; } catch { throw fail(400, 'не понял'); }
  }
  const send = (res, d) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(d)); };

  // вернёт true, если адрес относится к админке и ответ уже отправлен
  async function handle(req, res, path) {
    if (path === '/api/order') { if (req.method !== 'POST') throw fail(405, 'нет'); send(res, order(await body(req), req)); return true; }
    if (path === '/api/admin/receipt') { // сам файл чека, поэтому мимо общего разбора JSON
      if (req.method !== 'POST') throw fail(405, 'нет');
      own(req);
      if (!inside(req)) throw fail(401, 'нужно войти');
      const id = req.headers['x-student']; get(id);
      await receipts.put(id, req);
      send(res, list()); return true;
    }
    if (path.startsWith('/api/admin/')) {
      const name = path.slice(11);
      if (name === 'login' && req.method === 'POST') { send(res, login(await body(req), req, res)); return true; }
      if (name === 'hint' && DEMO && req.method === 'POST') { await body(req); send(res, { login: KEY.login, password: KEY.password }); return true; } // ДЕБАГ: кнопка «Подставить»
      if (req.method !== 'POST' || !Object.hasOwn(api, name)) throw fail(404, 'нет');
      const d = await body(req);
      if (!inside(req)) throw fail(401, 'нужно войти');
      const out = api[name](d, req, res);
      send(res, name === 'logout' ? {} : name === 'list' ? out : { ...list(), ...out });
      return true;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const check = /^\/admin\/receipt\/(\w+)$/.exec(path)?.[1];
    if (check) { if (!inside(req)) throw fail(401, 'нужно войти'); get(check); await receipts.send(res, check, false); return true; }
    if (path === '/admin') {
      res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
      await file(req, res, PUB, inside(req) ? 'admin.html' : 'admin-enter.html'); return true;
    }
    if (/^\/admin(-enter)?\.(css|js)$/.test(path)) { await file(req, res, PUB, path); return true; }
    return false;
  }
  return { handle, enter };
}
