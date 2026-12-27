// История по ученице: students[id].log = [{ t, by, text }], by: 'her' (сделала сама) или 'me' (сделала Снежана)
export const NAMES = { winnie: 'Винни-Пух', marie: 'Мари', thumper: 'Топотун', bambi: 'Бэмби', simba: 'Симба', mushu: 'Мушу' };
export const STATUS = { new: 'Не начат', open: 'Начат', sent: 'Отправлена', review: 'На проверке', redo: 'Доработать', done: 'Принята' };
export const human = d => new Date(d + 'T12:00Z').toLocaleDateString('ru', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(' г.', '');
const MAX = 500;
export function write(s, by, text) {
  s.log ||= [];
  s.log.push({ t: Date.now(), by, text });
  if (s.log.length > MAX) s.log.splice(0, s.log.length - MAX);
}
