"""Local-only launcher for the unmodified October/December course scenarios."""
import os
import runpy
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

ROOT = Path(__file__).resolve().parents[1]


class Preview(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path != '/api/auth?action=status':
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(b'{"configured":true}')




if __name__ == '__main__':
    if len(sys.argv) != 2 or sys.argv[1] not in ('better', 'pending', 'worse'):
        raise SystemExit('Specify better, pending or worse')
    handler = partial(Preview, directory=str(ROOT / 'dist'))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        os.environ['VEYRA_PREVIEW'] = f'http://127.0.0.1:{server.server_port}'
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            runpy.run_path(str(ROOT / 'scripts/check-personal-course-browser.py'), run_name='__main__')
        finally:
            server.shutdown()
