"""Real local app with simulated account, no external requests."""
import os, tempfile
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
from course_fixture import CourseArchive

root=Path(__file__).resolve().parents[1]
class preview(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        if self.path!='/api/auth?action=status':return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(b'{"configured":true}')

react=Path(os.environ.get('VEYRA_REACT_UMD','artifacts/react-umd'))
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p, ThreadingHTTPServer(
        ('127.0.0.1',0),partial(preview,directory=str(root/'dist'))) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    fixture=Path(tmp)/'empty.json'
    fixture.write_text('{"games":[],"later":[]}')
    url=f'http://127.0.0.1:{server.server_port}/'
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
    for width,lang in [(390,'he'),(1280,'en')]:
        ctx=browser.new_context(service_workers='block',viewport={'width':width,'height':850})
        CourseArchive(fixture).install(ctx)
        for lib in ['react','react-dom']:
            data=(react/lib/'umd'/(lib+'.production.min.js')).read_bytes()
            ctx.route('https://cdnjs.cloudflare.com/ajax/libs/'+lib+'/**',
                      lambda route,req,data=data:route.fulfill(content_type='text/javascript',body=data))
        ctx.add_init_script(f"localStorage.setItem('tabia_onboarding_seen','1');localStorage.setItem('tabia_language','{lang}')")
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)[:180]))
        page.set_default_timeout(8000)
        session={'enabled':False,'ok':True,'timezoneId':None,'atTime':None,'latestReport':None}
        writes=[]
        fail=[False]
        def endpoint(route,req):
            if fail[0]:
                route.fulfill(status=503,json={'error':'unavailable'})
                return
            if req.method=='POST':
                payload=req.post_data_json
                assert sorted(payload)==['atTime','enabled','timezoneId']
                writes.append(payload)
                session.update(payload,firstDay='2026-12-01')
            route.fulfill(json=session)
        page.route('**/api/daily-analysis?*',endpoint)
        page.goto(url)
        panel=page.locator('.auto-daily')
        panel.locator('summary').click()
        assert not writes
        panel.locator('input').fill('07:25')
        panel.locator('select').select_option('Asia/Jerusalem')
        panel.locator('button').first.click()
        panel.locator('button').nth(1).wait_for()
        assert writes==[{'enabled':True,'timezoneId':'Asia/Jerusalem','atTime':'07:25'}]
        fail[0]=True
        panel.locator('button').nth(1).click()
        panel.locator('[role=alert]').wait_for()
        assert '07:25' in panel.locator('summary').inner_text()
        fail[0]=False
        panel.locator('button').nth(1).click()
        panel.locator('button').nth(1).wait_for(state='detached')
        assert not writes[-1]['enabled']
        session.update(enabled=True,latestReport={'day':'2026-12-02','excluded':0,
            'games':[['fixture',[{'fen':'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1','ply':1,'suggested':'e2e4','playedUci':'d2d4'}]]],
            'sources':{'fixture':{'sourceUrl':'https://example.invalid/game'}}})
        page.reload()
        panel.locator('.schedule-spot svg').first.wait_for()
        assert 'e4' in panel.inner_text() and 'd4' in panel.inner_text()
        assert not panel.locator('a').count()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        panel.locator('summary').click()
        panel.screenshot(path=f'/tmp/daily-ui-{width}.png')
        page.route('**/api/daily-analysis?*',lambda route:route.fulfill(status=503,json={'error':'DISABLED'}))
        page.reload()
        page.locator('.vc-toggle').wait_for()
        page.wait_for_timeout(500)
        assert not panel.count()
        assert not errors,errors
        print('PASS',width,'opt in, cancel, failed write, linked position, safe link, disabled')
        ctx.close()
    browser.close()
