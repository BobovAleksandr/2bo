# Локальный просмотр сайта: как http.server, но не теряет картинки, когда браузер просит много файлов сразу.
# Вход, кабинет и админка живут на соседнем сервере (4174), поэтому эти адреса переводим туда, а заявку с курса передаём ему
import functools, http.server, re, urllib.error, urllib.request
CAB = 'http://localhost:4174'
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()
    def do_GET(self):
        if re.match(r'/(login|admin|cabinet|i/[\w-]+)/?(\?|$)', self.path):
            self.send_response(302); self.send_header('Location', CAB + self.path); self.end_headers()
        else: super().do_GET()
    def do_POST(self):
        size = int(self.headers.get('Content-Length') or 0)
        if self.path != '/api/order' or size > 4096 or self.headers.get('Origin') != 'http://' + self.headers.get('Host', ''): return self.send_error(404)
        r = urllib.request.Request(CAB + self.path, self.rfile.read(size), {'Content-Type': 'application/json', 'Origin': CAB})
        try:
            with urllib.request.urlopen(r, timeout=10) as a: code, body = a.status, a.read()
        except urllib.error.HTTPError as e: code, body = e.code, e.read()
        except OSError: code, body = 502, b'{}'
        self.send_response(code); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
class S(http.server.ThreadingHTTPServer):
    request_queue_size = 256
S(('127.0.0.1', 4173), functools.partial(H, directory='site')).serve_forever()
