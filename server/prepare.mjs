// Готовит урок к защищённому просмотру: node server/prepare.mjs <урок> <файл> [доп. параметры ffmpeg перед -i через запятую]
// Результат лежит в server/lessons/<урок> и наружу как файл не отдаётся
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const [name, file, before = ''] = process.argv.slice(2);
if (!/^[a-z]+$/.test(name || '') || !file) { console.error('node server/prepare.mjs <урок латиницей> <файл>'); process.exit(1); }
const dir = join(dirname(fileURLToPath(import.meta.url)), 'lessons', name);
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) if (/^(init\.mp4|part\d+\.m4s|list\.m3u8|info\.json)$/.test(f)) rmSync(join(dir, f));

const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...before.split(',').filter(Boolean), '-i', file,
  '-vf', "scale='min(1440,iw)':-2,fps=30", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-bf', '0',
  '-force_key_frames', 'expr:gte(t,n_forced*4)', '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
  '-f', 'hls', '-hls_time', '4', '-hls_playlist_type', 'vod', '-hls_segment_type', 'fmp4',
  '-hls_fmp4_init_filename', 'init.mp4', '-hls_segment_filename', 'part%d.m4s', 'list.m3u8'], { cwd: dir, stdio: 'inherit' });
if (r.status) process.exit(r.status);

const parts = [...readFileSync(join(dir, 'list.m3u8'), 'utf8').matchAll(/#EXTINF:([\d.]+)/g)].map(m => +m[1]);
const init = readFileSync(join(dir, 'init.mp4')), at = init.indexOf('avcC') + 5;
const mime = `video/mp4; codecs="avc1.${init.subarray(at, at + 3).toString('hex')}${init.includes('mp4a') ? ',mp4a.40.2' : ''}"`;
writeFileSync(join(dir, 'info.json'), JSON.stringify({ mime, parts }));
rmSync(join(dir, 'list.m3u8'));
console.log(name, parts.length, 'кусков', parts.reduce((a, b) => a + b, 0).toFixed(1), 'с', mime);
