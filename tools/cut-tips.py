"""Режет сеты из site/img на отдельные типсы с тенью (site/img/tips) для телефона.
Запуск из корня проекта: python tools/cut-tips.py. Нужен Pillow. Запускать после правок в site/tips.js или фото сетов."""
import json, os, re
from PIL import Image, ImageChops, ImageDraw, ImageFilter
s = open('site/tips.js', encoding='utf8').read()
tips = json.JSONDecoder().raw_decode(s[s.index('window.TIPS = ') + 14:])[0]
os.makedirs('site/img/tips', exist_ok=True)
cut, S = {}, 4
for n, list_ in tips.items():
    im = Image.open(f'site/img/{n}.webp').convert('RGBA'); W, H = im.size
    k = max(W / 230, H / 287)  # пикселей картинки в одном пикселе карусели
    dy, blur = 7 * k, 5 * k; pad = round(blur * 2.2)
    cut[n] = []
    for i, q in enumerate(list_):
        p = [tuple(float(z.strip(' %')) / 100 for z in a.split()) for a in q['p'].split(',')]
        p = [(x * W, y * H) for x, y in p]
        x0, x1 = int(min(a for a, _ in p)) - pad, int(max(a for a, _ in p)) + pad + 1
        y0, y1 = int(min(a for _, a in p)) - pad + round(dy), int(max(a for _, a in p)) + pad + round(dy) + 1
        y0 = min(y0, int(min(a for _, a in p)) - 2)
        w, h = x1 - x0, y1 - y0
        m = Image.new('L', (w * S, h * S)); ImageDraw.Draw(m).polygon([((x - x0) * S, (y - y0) * S) for x, y in p], fill=255)
        m = m.resize((w, h), Image.LANCZOS)
        tip = Image.new('RGBA', (w, h)); tip.paste(im, (-x0, -y0))
        tip.putalpha(ImageChops.multiply(m, tip.getchannel('A')))
        sh = Image.new('L', (w, h)); sh.paste(tip.getchannel('A'), (0, round(dy)))
        sh = sh.filter(ImageFilter.GaussianBlur(blur)).point(lambda v: v * .24)
        out = Image.new('RGBA', (w, h), (72, 48, 40, 0)); out.putalpha(sh); out.alpha_composite(tip)
        out.save(f'site/img/tips/{n}-{i}.webp', quality=88, alpha_quality=90, method=6)
        cut[n].append([round(v, 3) for v in (x0 / W * 100, y0 / H * 100, w / W * 100, h / H * 100)])
open('site/tips-cut.js', 'w', encoding='utf8', newline='\n').write('// Место каждой нарезанной типсы в сете: слева, сверху, ширина, высота в %. Делает tools/cut-tips.py\nwindow.CUT = ' + json.dumps(cut, separators=(',', ':')) + ';\n')
