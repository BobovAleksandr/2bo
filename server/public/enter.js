// Приглашение (/i/…) и вход по почте (/login)
const $ = s => document.querySelector(s), main = $('main'), who = $('.who-form'), codeForm = $('.code-form'), err = $('.err'), links = $('.links');
const invite = /^\/i\/([\w-]+)$/.exec(location.pathname)?.[1];
let ticket, data, timer;

async function ask(name, body = {}) {
  let r;
  try { r = await fetch('/api/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Error('Нет связи. Проверьте интернет и попробуйте ещё раз'); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(r.status < 500 || r.status === 503 ? out.error : 'Что-то сломалось, попробуйте ещё раз'), { status: r.status });
  return out;
}
function show(step, title, lead) {
  main.dataset.step = step;
  $('h1').textContent = title; $('.lead').textContent = lead;
  who.hidden = step !== 'who'; codeForm.hidden = step !== 'code'; links.hidden = true; err.textContent = '';
}
const button = (text, href, soft) => { const a = document.createElement('a'); a.className = 'btn' + (soft ? ' soft' : ''); a.textContent = text; a.href = href; if (/^https/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
function wrong(e, input) {
  err.textContent = e.message;
  document.querySelectorAll('.ask input').forEach(i => i.setAttribute('aria-invalid', i === input));
  input?.focus();
}
const clear = () => { err.textContent = ''; document.querySelectorAll('.ask input').forEach(i => i.removeAttribute('aria-invalid')); };

function first() {
  if (invite) show('who', 'Добро пожаловать на\u00a0курс', 'Осталось открыть ваш кабинет. Пароль придумывать не\u00a0нужно: для входа будем присылать код на\u00a0почту');
  else show('who', 'Вход для учениц', 'Укажите почту, на\u00a0которую открывали доступ, и\u00a0мы пришлём код');
  $('.full').hidden = !invite;
}
let chat = '';
function dead() {
  show('dead', 'Ссылка больше не\u00a0работает', 'Она уже использована или устарела. Если вы\u00a0уже открывали кабинет, войдите по\u00a0почте. Если ещё нет, напишите мне, и\u00a0я\u00a0пришлю новую');
  links.replaceChildren(button('Войти по почте', '/login'), ...(chat ? [button('Написать Снежане', chat, true)] : []));
  links.hidden = false;
}

async function send() {
  const r = await ask('code', data);
  ticket = r.ticket;
  show('code', 'Введите код', `Отправили письмо на\u00a0${data.mail}. Если его нет пару минут, загляните в\u00a0спам и\u00a0проверьте, нет\u00a0ли опечатки в\u00a0адресе`);
  const i = codeForm.code; i.value = ''; i.maxLength = r.length; i.style.setProperty('--n', r.length); clear(); i.focus();
  if (r.mock) debug(`Письма пока не уходят, код: ${r.mock}`);
  let left = 30; clearInterval(timer);
  const again = $('.resend'), tick = () => { again.disabled = left > 0; again.textContent = left > 0 ? `Новый код через ${left} с` : 'Прислать новый код'; if (left-- <= 0) clearInterval(timer); };
  tick(); timer = setInterval(tick, 1000);
}
const busy = async (form, job) => {
  const b = form.querySelector('.btn'); if (b.disabled) return;
  b.disabled = true; clear();
  try { await job(); } finally { b.disabled = false; }
};

who.onsubmit = e => {
  e.preventDefault();
  busy(who, async () => {
    data = { mail: who.mail.value.trim(), ...(invite && { invite, full: who.full.value }) };
    try { await send(); } catch (x) {
      if (x.status === 410) return dead();
      wrong(x, /имя и фамилию/.test(x.message) ? who.full : who.mail);
    }
  });
};
codeForm.onsubmit = e => {
  e.preventDefault();
  busy(codeForm, async () => {
    try {
      const { to } = await ask('enter', { ticket, code: codeForm.code.value });
      show('in', 'Готово!', to === '/admin' ? 'Открываем админку' : 'Открываем ваш кабинет');
      setTimeout(() => location.replace(to), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1500);
    } catch (x) { if (x.status === 410 && /Ссылка/.test(x.message)) return dead(); codeForm.code.value = ''; wrong(x, codeForm.code); }
  });
};
codeForm.code.oninput = e => { const i = e.target; i.value = i.value.replace(/\D/g, ''); if (i.value.length) clear(); if (i.value.length === i.maxLength) codeForm.requestSubmit(); };
$('.resend').onclick = async e => { e.target.disabled = true; try { await send(); } catch (x) { wrong(x); e.target.disabled = false; } };
$('.change').onclick = () => { clearInterval(timer); first(); clear(); who.mail.focus(); };

/* ---- ДЕБАГ: на боевом сервере запроса demoinvite нет, и панель не появится ---- */
function debug(text, ...buttons) {
  document.querySelector('.debug')?.remove();
  const d = document.createElement('div'); d.className = 'debug'; d.append('Дебаг. ' + text, ...buttons); document.body.append(d);
}
const knob = (text, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = f; return b; };

/* меню на телефоне */
const burger = $('.burger'), root = document.documentElement;
const menu = o => { root.classList.toggle('open', o); burger.setAttribute('aria-expanded', o); burger.setAttribute('aria-label', o ? 'Закрыть меню' : 'Открыть меню'); };
burger.onclick = () => menu(!root.classList.contains('open'));
addEventListener('keydown', e => { if (e.key === 'Escape' && root.classList.contains('open')) { menu(false); burger.focus(); } });

if (invite) { const r = await ask('invite', { invite }).catch(() => ({ ok: true })); chat = r.to || ''; if (r.ok) { first(); who.full.value = r.full || ''; } else dead(); }
else {
  first();
  if (['localhost', '127.0.0.1'].includes(location.hostname)) debug('Письма не уходят, код всегда 1234', knob('Почта Ани', () => { who.mail.value = 'anya@example.com'; }), knob('Создать приглашение', async () => { location.href = (await ask('demoinvite')).path; }));
}
