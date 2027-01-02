"""Real local app with simulated account, no external requests."""
import json, os, runpy, tempfile
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
from course_fixture import CourseArchive

root=Path(__file__).resolve().parents[1]
preview=runpy.run_path(str(root/'scripts/check-course-timeline.py'))['Preview']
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
        page.set_default_timeout(20000)
        page.add_init_script('window.shift=0; const realNow=Date.now; Date.now=()=>realNow()+shift')
        page.goto(url)
        def enter():
            page.locator('[data-home-destination=blindfold]').first.click()
            page.locator('.vsn').wait_for()
        enter()
        board=page.locator('.vsn .vboard').first
        panel=page.locator('.vsn .panel')
        def txt(he,en):return he if lang=='he' else en
        def press(he,en):
            panel.get_by_role('button',name=txt(he,en),exact=True).click()
        def mode(name):page.locator('[data-mode='+name+']').wait_for()
        def select(sq):board.locator('[data-square="'+sq+'"]').click()
        def put(pairs):
            for sq,piece in pairs:
                panel.locator('.tools svg[aria-label="'+piece+'"]').click()
                select(sq)
        assert board.locator('button').count()==64
        page.screenshot(path=f'/tmp/vision-{width}-squares.png',full_page=True)
        def run(mistake):
            return page.evaluate("""async mistake=>{
              const pause=()=>new Promise(resolve=>setTimeout(resolve,4))
              for(let i=0;i<100;i++){
                const m=document.querySelector('.vsn .coach-header strong').textContent.match(/[a-h][1-8]/);
                if(!m)throw Error('Missing target '+i);
                const sq=mistake&&i===0?(m[0]==='a1'?'h8':'a1'):m[0]
                document.querySelector('.vsn [data-square="'+sq+'"]').click()
                await pause()
                if(i<99)document.querySelector('.vsn .panel button').click()
                await pause()
              }
              return document.querySelector('.vsn .stats span b').textContent
            }""",mistake)
        if width==390:
            assert run(True)=='99'
            assert page.locator('.vsn').get_by_role('button',name='זיכרון',exact=True).is_disabled()
            press('סבב חדש','New round')
        assert run(False)=='100'
        press('זיכרון','Memory')
        mode('idle')
        for n in range(3):
            press('התחלה','Start')
            mode('watch')
            saved=board.locator('button:has(svg)').evaluate_all("""els=>els.map(el=>[el.dataset.square,el.querySelector('svg').getAttribute('aria-label')])""")
            assert len(saved)==3+n
            assert board.locator('use').first.get_attribute('href').startswith('/vendor/cm-chessboard/pieces/standard.svg#')
            if n==0:page.screenshot(path=f'/tmp/vision-{width}-memory.png',full_page=True)
            seconds=int(panel.locator('.clock').inner_text().split()[0])
            page.evaluate('s=>window.shift+=s*1000',seconds)
            mode('place')
            assert not board.locator('svg').count()
            put(saved)
            press('בדיקה','Check')
            mode('review')
            assert not board.locator('.error').count()
            if n!=2:press('המשך','Continue')
        press('חישוב','Calculation')
        mode('choose')
        for sq in ['b1','c2','c3','e5','c2','d3']:select(sq)
        press('הגש קו','Submit line')
        mode('place')
        put([('d3','wk'),('e5','bb'),('g6','br'),('g8','bk')])
        press('בדיקה','Check')
        mode('review')
        page.locator('[data-assessment=evaluated]').wait_for()
        page.screenshot(path=f'/tmp/vision-{width}-review.png',full_page=True)
        assert not panel.locator('.error').count()
        page.locator('.vsn').get_by_role('button',name=txt('רעיונות','Ideas'),exact=True).click()
        press('כלי לא מוגן','Loose piece')
        select('g6')
        press('בדיקה','Check')
        press('לשחזור','Reconstruct')
        mode('place')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors
        print('PASS vision',width,flush=True)
        ctx.close()
    browser.close()
