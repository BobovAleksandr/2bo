// Чеки об оплате: ученица просит в кабинете, Снежана загружает файл в админке, ученица скачивает.
// Файлы лежат в DATA/receipts, прямой ссылки на них нет: отдаём только своей ученице и Снежане
import { mkdir, writeFile, rename, rm, readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { write } from './log.mjs';

const MAX = 8 * 1024 * 1024;
const TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };
// тип узнаём по самому файлу, а не по имени
const kind = b => b.subarray(0, 5).toString('latin1') === '%PDF-' ? 'pdf' : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpg' : b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'png' : null;

export function createReceipts({ students, save, fail, dir }) {
  const DIR = join(dir, 'receipts');
  const wipe = name => name && rm(join(DIR, name), { force: true }).catch(e => console.error('чек не удалился:', e.message));

  return {
    // asked: когда попросила, when: когда загружен, fresh: ещё не скачивала
    view: s => s.receipt ? { asked: s.receipt.asked || 0, when: s.receipt.file ? s.receipt.when : 0, fresh: !!s.receipt.file && !s.receipt.got } : { asked: 0, when: 0, fresh: false },
    ask(id) {
      const r = students[id].receipt ||= {};
      if (!r.file && !r.asked) { r.asked = Date.now(); write(students[id], 'her', 'Попросила чек'); save(); }
    },
    async put(id, req) {
      if (+req.headers['content-length'] > MAX) throw fail(413, 'Файл больше 8 МБ');
      const parts = []; let size = 0;
      for await (const c of req) { if ((size += c.length) > MAX) throw fail(413, 'Файл больше 8 МБ'); parts.push(c); }
      const body = Buffer.concat(parts), ext = kind(body);
      if (!ext) throw fail(400, 'Подойдёт PDF, JPG или PNG');
      const name = randomBytes(12).toString('hex') + '.' + ext;
      await mkdir(DIR, { recursive: true });
      await writeFile(join(DIR, name + '.new'), body); await rename(join(DIR, name + '.new'), join(DIR, name));
      if (!Object.hasOwn(students, id)) { wipe(name); throw fail(404, 'Нет такой ученицы'); } // удалили, пока файл грузился
      const old = students[id].receipt || {};
      students[id].receipt = { asked: old.asked || 0, file: name, when: Date.now() };
      write(students[id], 'me', old.file ? 'Чек заменён' : 'Чек загружен'); save(); wipe(old.file);
    },
    // убрать файл; если ученица просила чек, просьба остаётся
    drop(id) {
      const r = students[id].receipt; if (!r?.file) return;
      wipe(r.file);
      if (r.asked) students[id].receipt = { asked: r.asked }; else delete students[id].receipt;
      write(students[id], 'me', 'Чек убран'); save();
    },
    forget: s => wipe(s.receipt?.file),
    async send(res, id, own) {
      const r = students[id].receipt;
      const body = r?.file && await readFile(join(DIR, r.file)).catch(() => null);
      if (!body) throw fail(404, 'Чека пока нет');
      const ext = r.file.split('.').pop();
      res.writeHead(200, { 'Content-Type': TYPES[ext], 'Content-Length': body.length, 'Cache-Control': 'no-store', 'Content-Disposition': `${own ? 'attachment' : 'inline'}; filename="receipt.${ext}"; filename*=UTF-8''${encodeURIComponent('Чек, курс 2bo.' + ext)}` });
      res.end(body);
      if (own && !r.got) { r.got = Date.now(); write(students[id], 'her', 'Скачала чек'); save(); }
    },
  };
}
