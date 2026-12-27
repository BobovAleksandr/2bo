// Вход учениц: одноразовое приглашение, потом почта и код. Паролей нет.
import { randomBytes, randomInt, createHash } from 'node:crypto';
import { write, human } from './log.mjs';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';

const HOUR = 3600e3, DAY = 24 * HOUR;
const INVITE_DAYS = 14, SESSION_DAYS = 220, CODE_MIN = 10, TRIES = 5;
const hash = s => createHash('sha256').update(String(s)).digest('hex');
const token = () => randomBytes(24).toString('base64url');

export function auth({ students, save, fail, day, PROD, dir, boss, to }) {
  /* сессии: в файле только хеши, поэтому перезапуск сервера никого не выкидывает */
  const FILE = dir + '/sessions.json';
  const sessions = new Map(existsSync(FILE) ? Object.entries(JSON.parse(readFileSync(FILE, 'utf8'))) : []);
  const keep = () => { try { writeFileSync(FILE + '.new', JSON.stringify(Object.fromEntries(sessions))); renameSync(FILE + '.new', FILE); } catch (e) { console.error('сессии не сохранились:', e.message); } };
  const cookie = req => /(?:^|;\s*)sid=([\w-]{32,43})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  const setCookie = (res, value, age) => res.setHeader('Set-Cookie', `sid=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${PROD ? '; Secure' : ''}`);

  function login(id, res) {
    const t = token();
    sessions.set(hash(t), { id, till: Date.now() + SESSION_DAYS * DAY });
    keep();
    setCookie(res, t, SESSION_DAYS * 86400);
  }
  function who(req) {
    const t = cookie(req), s = t && sessions.get(hash(t));
    return s && s.till > Date.now() && Object.hasOwn(students, s.id) && !students[s.id].blocked ? s.id : null;
  }
  function logout(req, res) { const t = cookie(req); if (t && sessions.delete(hash(t))) keep(); setCookie(res, '', 0); }
  function drop(id) { for (const [k, s] of sessions) if (s.id === id) sessions.delete(k); keep(); }

  /* приглашения (их же создаёт admin.mjs, вид записи общий: { hash, till }): новая ссылка отменяет прежнюю, в базе лежит только хеш */
  function invite(id) {
    const t = token(), till = Date.now() + INVITE_DAYS * DAY;
    students[id].invite = { hash: hash(t), till };
    save();
    return { path: '/i/' + t, till };
  }
  const invited = t => {
    const h = typeof t === 'string' && hash(t);
    return h && Object.keys(students).find(id => students[id].invite?.hash === h && students[id].invite.till > Date.now()) || null;
  };

  /* коды живут в памяти 10 минут */
  const tickets = new Map(), asked = new Map();
  setInterval(() => {
    const n = Date.now();
    for (const [k, t] of tickets) if (t.till < n) tickets.delete(k);
    for (const [k, a] of asked) if (a.till < n) asked.delete(k);
    let cut = false;
    for (const [k, s] of sessions) if (s.till < n) cut = sessions.delete(k);
    if (cut) keep();
  }, 600e3).unref();

  function limit(key, max) {
    const a = asked.get(key);
    if (!a || a.till < Date.now()) return void asked.set(key, { n: 1, till: Date.now() + HOUR });
    if (++a.n > (PROD ? max : 100)) throw fail(429, 'Слишком много попыток, попробуйте через час');
  }
  async function send(mail, code) {
    if (!PROD) return; // МОК: письмо не уходит, код всегда 1234
    throw fail(503, 'Письма пока не отправляются, напишите Снежане'); // здесь подключить почтовый сервис
  }
  const cleanMail = m => {
    m = String(m ?? '').trim().toLowerCase();
    if (m.length > 120 || !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"'.]{2,}$/.test(m)) throw fail(400, 'Проверьте почту, кажется, в ней опечатка');
    return m;
  };

  /* запросы, для которых вход не нужен */
  const open = {
    invite: ({ invite: t }) => { const id = invited(t); return { ok: !!id, full: id ? students[id].full || '' : '', to }; }, // имя могла вписать Снежана

    // шаг 1: почта (и имя, если это приглашение). Есть ли такая почта среди учениц, не рассказываем
    async code({ invite: t, full, mail }) {
      mail = cleanMail(mail);
      let id;
      const owner = Object.keys(students).find(k => students[k].mail === mail);
      if (t) {
        if (!(id = invited(t))) throw fail(410, 'Ссылка больше не работает');
        full = String(full ?? '').trim().replace(/\s+/g, ' ');
        if (!/^[\p{L}][\p{L}'’-]*( [\p{L}][\p{L}'’.-]*)+$/u.test(full) || full.length > 60) throw fail(400, 'Напишите имя и фамилию, например: Анна Смирнова');
        if (owner && owner !== id) throw fail(409, 'Эта почта уже привязана к другому кабинету. Войдите по ней или укажите другую');
      } else id = owner || null;
      const own = !!boss.mail && mail === boss.mail; // почта Снежаны (ADMIN_MAIL) ведёт в админку
      if (own && t) throw fail(409, 'Эта почта уже привязана к другому кабинету. Войдите по ней или укажите другую');
      limit('mail ' + mail, 6);
      const code = PROD ? String(randomInt(1e6)).padStart(6, '0') : '1234', ticket = token();
      if (id || own) await send(mail, code);
      tickets.set(ticket, { id, own, mail, full, invite: t ? students[id].invite.hash : null, code: hash(ticket + code), tries: TRIES, till: Date.now() + CODE_MIN * 60e3 });
      return { ticket, length: PROD ? 6 : 4, ...(!PROD && { mock: code }) };
    },

    // шаг 2: код. Приглашение сгорает только здесь, и с этого дня идёт срок доступа
    enter({ ticket, code }, req, res) {
      const t = typeof ticket === 'string' && tickets.get(ticket);
      if (!t || t.till < Date.now()) throw fail(410, 'Код устарел, запросите новый');
      if (--t.tries < 0) { tickets.delete(ticket); throw fail(410, 'Слишком много попыток, запросите новый код'); }
      if (!t.id && !t.own || hash(ticket + String(code ?? '').trim()) !== t.code) throw fail(400, 'Код не подошёл, проверьте цифры');
      if (t.own) { tickets.delete(ticket); boss.enter(res); return { to: '/admin' }; }
      const s = Object.hasOwn(students, t.id) && students[t.id];
      tickets.delete(ticket);
      if (!s) throw fail(410, 'Кабинет не найден, напишите Снежане');
      if (s.blocked) throw fail(403, 'Кабинет заблокирован, напишите Снежане'); // ставит Снежана в админке
      if (t.invite) {
        if (s.invite?.hash !== t.invite) throw fail(410, 'Ссылка больше не работает');
        if (Object.keys(students).some(k => k !== t.id && students[k].mail === t.mail)) throw fail(409, 'Эта почта уже привязана к другому кабинету');
        const end = new Date(); end.setMonth(end.getMonth() + (s.months || 6));
        const first = !s.until, moved = s.mail !== t.mail;
        Object.assign(s, { full: t.full, name: t.full.split(' ')[0], mail: t.mail, until: s.until || day(end) });
        delete s.invite;
        write(s, 'her', first ? `Вошла по приглашению, доступ до ${human(s.until)}` : moved ? `Вошла по новой ссылке, почта теперь ${s.mail}` : 'Вошла по новой ссылке');
        save();
      } else if (s.mail !== t.mail) throw fail(410, 'Почта изменилась, войдите заново');
      else { write(s, 'her', 'Вошла в кабинет по коду'); save(); }
      login(t.id, res);
      return { to: '/cabinet' };
    },
  };
  // ДЕБАГ: приглашение без админки, на боевом сервере этого нет
  if (!PROD) open.demoinvite = () => {
    const id = 'test' + randomBytes(4).toString('hex');
    students[id] = { name: '', full: '', mail: '', until: null, months: 6, lessons: {} };
    return invite(id);
  };

  return { who, login, logout, drop, invite, open };
}
