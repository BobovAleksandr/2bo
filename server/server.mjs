// Сервер сайта: раздаёт site/, кабинет ученицы и видео уроков. Запуск: node server/server.mjs
// Видео не имеет ссылки на файл: куски шифруются отдельным ключом на каждый просмотр, ключ по сети не ходит (ECDH).
import http from 'node:http';
import { createECDH, createCipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { readFile, stat, writeFile, rename } from 'node:fs/promises';
import { createReadStream, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auth } from './auth.mjs';
import { createAdmin } from './admin.mjs';
import { createReceipts } from './receipts.mjs';
import { write, NAMES } from './log.mjs';

const here = dirname(fileURLToPath(import.meta.url)), SITE = join(here, '..', 'site'), PUB = join(here, 'public');
const PORT = +process.env.PORT || 4174, HOST = process.env.HOST || '127.0.0.1';
const PROD = process.env.NODE_ENV === 'production';
const DEMO = !PROD; // дебаг-панель, код входа 1234 и демо-ученица; на боевом сервере выключено
const SNEZHANA = 'https://t.me/snezhana_2bo_primer'; // МОК: сюда ученицы отправляют работы, поставить настоящий ник Снежаны
const LESSONS = ['winnie', 'marie', 'thumper', 'bambi', 'simba', 'mushu'];
const HOUR = 3600e3, AHEAD = 24, PACE = 1600; // запас 24 куска (полторы минуты), чтобы прыгать по главам без остановок; дальше по одному в 1,6 с: хватает для просмотра на 2x

/* ученицы */
const DATA = process.env.DATA || join(here, 'data'), DB = join(DATA, 'students.json');
mkdirSync(DATA, { recursive: true }); // в свежей копии проекта папки с данными ещё нет
const students = existsSync(DB) ? JSON.parse(readFileSync(DB, 'utf8')) : {
  demo: { name: 'Аня', full: 'Анна Смирнова', mail: 'anya@example.com', until: '2027-06-20', lessons: { winnie: { state: 'done' }, marie: { state: 'done' }, thumper: { state: 'review' }, bambi: { state: 'open' } } },
};
let saving = Promise.resolve();
const save = () => saving = saving.then(async () => { await writeFile(DB + '.new', JSON.stringify(students, null, 1)); await rename(DB + '.new', DB); }).catch(e => console.error('не сохранилось:', e.message));

/* просмотры живут в памяти; вход и сессии в auth.mjs */
const plays = new Map(), info = {};
const active = id => new Date(students[id].until + 'T23:59:59+05:00') > new Date();
setInterval(() => {
  const n = Date.now();
  for (const [k, p] of plays) if (n - p.seen > HOUR) plays.delete(k);
}, 600e3).unref();

/* главы уроков в секундах; пока моковые, потом поменять в server/lessons/chapters.json */
const chapters = JSON.parse(readFileSync(join(here, 'lessons', 'chapters.json'), 'utf8'));
const day = t => new Date(t).toLocaleDateString('sv', { timeZone: 'Asia/Yekaterinburg' }); // дата по Перми
const allDone = id => LESSONS.every(l => students[id].lessons[l]?.state === 'done');
const fail = (code, text) => Object.assign(new Error(text), { code });
const receipts = createReceipts({ students, save, fail, dir: DATA });
const door = auth({ students, save, fail, day, PROD, dir: DATA, to: SNEZHANA, boss: { mail: (process.env.ADMIN_MAIL || '').trim().toLowerCase(), enter: res => admin.enter(res) } }), who = door.who;
const lessonInfo = async l => info[l] ||= JSON.parse(await readFile(join(here, 'lessons', l, 'info.json'), 'utf8'));

const api = {
  me: id => { students[id].seen = Date.now(); const { name, full, mail, until, lessons } = students[id]; return { name, full, mail, until, active: active(id), lessons, chapters, to: SNEZHANA, receipt: receipts.view(students[id]), demo: DEMO }; },
  receipt(id) { receipts.ask(id); return api.me(id); },

  // начать просмотр: браузер присылает открытый ключ, общий секрет каждая сторона считает сама
  async play(id, { lesson, key }) {
    if (!LESSONS.includes(lesson)) throw fail(404, 'нет такого урока');
    if (!active(id)) throw fail(403, 'доступ закончился');
    const { mime, parts } = await lessonInfo(lesson), dh = createECDH('prime256v1'), salt = randomBytes(16);
    let secret;
    try { dh.generateKeys(); secret = dh.computeSecret(Buffer.from(String(key), 'base64')); } catch { throw fail(400, 'плохой ключ'); }
    for (const [k, p] of plays) if (p.id === id) plays.delete(k); // одновременно смотреть можно в одном окне
    const play = randomBytes(18).toString('base64url');
    plays.set(play, { id, lesson, parts: parts.length, aes: Buffer.from(hkdfSync('sha256', secret, salt, 'lesson', 32)), left: AHEAD, at: Date.now(), seen: Date.now() });
    if (!students[id].lessons[lesson]) write(students[id], 'her', `Начала урок «${NAMES[lesson]}»`);
    const was = students[id].lessons[lesson] ||= { state: 'open' };
    save();
    return { play, mime, parts, key: dh.getPublicKey('base64'), salt: salt.toString('base64'), mark: students[id].mail, from: was.at || 0 };
  },

  // один зашифрованный кусок; 0 это заголовок, дальше видео
  async part(id, { play, n }) {
    const p = plays.get(play);
    if (!p || p.id !== id) throw fail(410, 'просмотр закрыт');
    if (!active(id)) throw fail(403, 'доступ закончился');
    if (!Number.isInteger(n) || n < 0 || n > p.parts) throw fail(404, 'нет куска');
    const now = Date.now(), add = Math.floor((now - p.at) / PACE);
    p.left = Math.min(AHEAD, p.left + add); p.at = p.left === AHEAD ? now : p.at + add * PACE; p.seen = now;
    if (n) { if (!p.left) throw fail(429, 'чуть позже'); p.left--; }
    const iv = Buffer.alloc(12); iv.writeUInt32BE(n, 8);
    const c = createCipheriv('aes-256-gcm', p.aes, iv);
    const body = await readFile(join(here, 'lessons', p.lesson, n ? `part${n - 1}.m4s` : 'init.mp4'));
    return Buffer.concat([c.update(body), c.final(), c.getAuthTag()]);
  },

  place(id, { lesson, at }) {
    const l = students[id].lessons[lesson];
    if (l && Number.isFinite(at) && at >= 0 && at < 36000) { l.at = Math.round(at); save(); }
    return {};
  },
  // единственный статус, который ставит ученица: «Отправлена».
  // «На проверке», «Доработать» и «Принята» ставит Снежана в админке, см. admin.mjs
  sent(id, { lesson }) {
    if (!LESSONS.includes(lesson)) throw fail(404, 'нет такого урока');
    const l = students[id].lessons[lesson] ||= {};
    if (!['sent', 'review', 'done'].includes(l.state)) { write(students[id], 'her', `«${NAMES[lesson]}»: отправила работу${l.state === 'redo' ? ' после доработки' : ''}`); l.state = 'sent'; l.when = Date.now(); save(); }
    return api.me(id);
  },
  // данные для сертификата отдаём только после шести принятых работ, дата ставится один раз
  cert(id) {
    if (!allDone(id)) throw fail(403, 'ещё не все работы приняты');
    const s = students[id];
    if (!s.cert) { s.cert = { date: day(Date.now()) }; write(s, 'her', 'Получила сертификат'); save(); }
    return { name: s.full, date: s.cert.date };
  },
  logout(id, _, req, res) {
    for (const [k, p] of plays) if (p.id === id) plays.delete(k);
    door.logout(req, res);
    return {};
  },
};

// ДЕБАГ: менять статусы и срок доступа. На боевом сервере этого нет совсем
if (DEMO) api.debug = (id, { lesson, state, days }) => {
  const s = students[id];
  if (['new', 'open', 'sent', 'review', 'redo', 'done'].includes(state)) for (const l of LESSONS) if (lesson === l || lesson === 'all') s.lessons[l] = { state };
  if (Number.isInteger(days) && Math.abs(days) < 1000) s.until = day(Date.now() + days * 24 * HOUR);
  if (!allDone(id)) delete s.cert;
  save();
  return api.me(id);
};

async function callApi(req, res, name) {
  const origin = req.headers.origin, site = req.headers['sec-fetch-site'];
  const free = Object.hasOwn(door.open, name);
  if (req.method !== 'POST' || !free && !Object.hasOwn(api, name)) throw fail(404, 'нет');
  if (!origin || new URL(origin).host !== req.headers.host || (site && site !== 'same-origin')) throw fail(403, 'только с сайта');
  const id = who(req);
  if (!id && !free) throw fail(401, 'нужно войти');
  let raw = '';
  for await (const c of req) if ((raw += c).length > 4096) throw fail(413, 'слишком много');
  let data;
  try { data = JSON.parse(raw || '{}'); } catch { throw fail(400, 'не понял'); }
  if (!data || typeof data !== 'object') data = {};
  const out = await (free ? door.open[name](data, req, res) : api[name](id, data, req, res)), bin = Buffer.isBuffer(out);
  res.writeHead(200, { 'Content-Type': bin ? 'application/octet-stream' : 'application/json', 'Cache-Control': 'no-store' });
  res.end(bin ? out : JSON.stringify(out));
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
async function file(req, res, root, path) {
  const full = normalize(join(root, path));
  const s = full.startsWith(root + sep) && TYPES[extname(full)] && await stat(full).catch(() => null);
  if (!s || !s.isFile()) throw fail(404, 'нет такой страницы');
  const r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), a = r ? +r[1] : 0, b = r && r[2] ? Math.min(+r[2], s.size - 1) : s.size - 1;
  if (a > b) throw fail(416, 'нет');
  res.writeHead(r ? 206 : 200, { 'Content-Type': TYPES[extname(full)], 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache', ...(r && { 'Content-Range': `bytes ${a}-${b}/${s.size}` }) });
  if (req.method === 'HEAD') return res.end();
  createReadStream(full, { start: a, end: b }).on('error', () => res.destroy()).pipe(res);
}

// админка; admin.enter(res) впускает Снежану, вызывать только после проверки её почты
const admin = createAdmin({ students, save, plays, LESSONS, active, allDone, day, file, PUB, DATA, DEMO, PROD, drop: door.drop, receipts });

http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (await admin.handle(req, res, path)) return;
    if (path.startsWith('/api/')) return await callApi(req, res, path.slice(5));
    if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'нет');
    const guest = path === '/login' || /^\/i\/[\w-]+$/.test(path), go = to => { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); };
    if (path === '/cabinet' || guest) {
      if (path === '/cabinet' && !who(req)) return go('/login');
      if (path === '/login' && who(req)) return go('/cabinet');
      res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; media-src blob:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
      return await file(req, res, PUB, guest ? 'enter.html' : 'cabinet.html');
    }
    if (path === '/cabinet/receipt') { const id = who(req); if (!id) return go('/login'); return await receipts.send(res, id, true); }
    const ref = /^\/cabinet\/ref\/([a-z]+)$/.exec(path)?.[1];
    if (ref) { if (!who(req)) throw fail(401, 'нужно войти'); return await file(req, res, join(here, 'refs'), ref + '.jpg'); }
    if (/^\/(cabinet|enter)\.(css|js)$/.test(path)) return await file(req, res, PUB, path);
    await file(req, res, SITE, path === '/' ? 'index.html' : path);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    if (!e.code || typeof e.code !== 'number') console.error(e);
    const code = typeof e.code === 'number' ? e.code : 500;
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: code === 500 ? 'ошибка сервера' : e.message }));
  }
}).listen(PORT, HOST, () => console.log(`http://localhost:${PORT}/cabinet`));
