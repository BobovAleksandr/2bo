// Вход в админку по логину и паролю
const $ = s => document.querySelector(s), form = $('form'), err = $('.err');
async function ask(name, body = {}) {
  let r;
  try { r = await fetch('/api/admin/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Error('Нет связи. Проверьте интернет и попробуйте ещё раз'); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status < 500 || r.status === 503 ? out.error : 'Что-то сломалось, попробуйте ещё раз');
  return out;
}
const mark = on => form.querySelectorAll('input').forEach(i => on ? i.setAttribute('aria-invalid', true) : i.removeAttribute('aria-invalid'));
form.oninput = () => { err.textContent = ''; mark(false); };
form.onsubmit = async e => {
  e.preventDefault();
  const b = $('.btn'), login = form.elements.login, password = form.elements.password;
  if (b.disabled) return;
  if (!login.value.trim() || !password.value) { err.textContent = 'Введите логин и пароль'; (login.value.trim() ? password : login).focus(); return; }
  b.disabled = true; err.textContent = '';
  try { await ask('login', { login: login.value, password: password.value }); location.reload(); }
  catch (x) { b.disabled = false; err.textContent = x.message; mark(true); password.value = ''; password.focus(); }
};
form.elements.login.focus();

/* ---- ДЕБАГ: моковые логин и пароль, на боевом сервере панели нет ---- */
if (['localhost', '127.0.0.1'].includes(location.hostname)) ask('hint').then(({ login, password }) => {
  const d = document.createElement('div'), b = document.createElement('button');
  d.className = 'debug'; b.type = 'button'; b.textContent = 'Подставить';
  b.onclick = () => { form.elements.login.value = login; form.elements.password.value = password; form.oninput(); };
  d.append('Дебаг. Моковый вход', b); document.body.append(d);
}).catch(() => {});
