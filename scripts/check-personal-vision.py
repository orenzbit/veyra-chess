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
        # Synthetic authenticated account, prepared progress and engine report.
        payload={'ok':True,'enabled':True,'ownerId':'local-preview-user','latestReport':{
            'day':'2026-06-03','sources':{'game':{'playerColor':'black'}},
            'games':[['game',[{'fen':'4k3/8/8/8/8/8/8/4K2R b - - 0 1','playedUci':'e8d7','suggested':'e8f7','ply':2}]]]}}
        page.route('**/api/daily-analysis?*',lambda r:r.fulfill(json=payload))
        page.goto(url)
        def enter():
            page.locator('[data-home-destination=blindfold]').first.click()
            page.locator('.vsn').wait_for()
        def press(he,en):
            page.locator('.vsn').get_by_role('button',name=he if lang=='he' else en,exact=True).first.click()
        def mode(name):page.locator('[data-mode='+name+']').wait_for()
        def board_targets(page):
            return set(page.locator('.vsn .vboard [data-legal]').evaluate_all('els=>els.map(x=>x.dataset.square)'))
        def click(sq):page.locator('.vsn .vboard').first.locator('[data-square="'+sq+'"]').click()
        def put(pairs):
            for sq,piece in pairs:
                page.locator('.tools svg[aria-label="'+piece+'"]').click()
                click(sq)
        key='veyra.vision.v1.local-preview-user'
        enter()
        assert page.locator('[data-personal]').count()==0
        click('a1')
        page.wait_for_function('k=>!!localStorage[k]',arg=key)
        page.evaluate("""k=>{const s=JSON.parse(localStorage[k]);Object.assign(s,{tab:1,cleared:true,unlocked:true,streak:3});
          localStorage[k]=JSON.stringify(s)}""",key)
        page.reload()
        enter()
        press('אימון מהמשחקים שלי','Train from my games')
        page.locator('[data-personal]').wait_for()
        assert 'e8d7' not in page.locator('.vsn').inner_text()
        press('התחלה','Start')
        mode('watch')
        assert page.locator('.vboard svg').count()==3
        seconds=int(page.locator('.clock').inner_text().split()[0])
        page.evaluate('s=>window.shift+=s*1000',seconds)
        mode('place')
        press('בדיקה','Check')
        mode('review')
        comparison=page.locator('[data-comparison]').inner_text()
        assert 'e8d7' in comparison and 'e8f7' in comparison
        assert page.locator('.error').count()>=3
        press('המשך','Continue')
        mode('idle')
        press('חישוב','Calculation')
        press('אימון מהמשחקים שלי','Train from my games')
        assert 'e8f7' not in page.locator('.vsn').inner_text()
        assert page.locator('[data-square=e8] svg').first.get_attribute('aria-label')=='bk'
        page.screenshot(path=f'/tmp/vision-from-games-{width}.png',full_page=True)
        click('e8')
        assert board_targets(page)=={'d7','e7','f7','d8','f8'}
        click('d7')
        assert not board_targets(page)
        click('h1')
        assert 'h7' in board_targets(page)
        click('h7')
        click('d7')
        assert 'd6' in board_targets(page)
        assert 'd8' in board_targets(page)
        click('d6')
        press('הגש קו','Submit line')
        mode('place')
        put([('e1','wk'),('h7','wr'),('d6','bk')])
        press('בדיקה','Check')
        page.locator('[data-assessment=evaluated]').wait_for()
        assert not page.locator('.panel .error').count()
        press('המשך','Continue')
        page.wait_for_function('k=>Object.keys(JSON.parse(localStorage[k]).personalHistory).length===2',arg=key)
        state=page.evaluate('k=>JSON.parse(localStorage[k])',key)
        assert state['personal']==None and state['reviews']=={} and state['tests']==2 and state['exact']==1
        assert not page.locator('[data-personal]').count()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        payload['ownerId']='different-account'
        page.reload()
        with page.expect_response('**/api/daily-analysis?*'):enter()
        page.wait_for_timeout(250)
        assert not page.locator('.vsn').get_by_role('button',name='אימון מהמשחקים שלי' if lang=='he' else 'Train from my games').count()
        press('חזרה','Back')
        page.locator('.vc-toggle').first.click()
        item=page.locator('[data-menu-page=dna]').first
        if not item.is_visible():
            item.locator('xpath=../summary').click()
        item.click()
        summary=page.locator('[data-vision-summary]')
        assert '1/2' in summary.inner_text()
        summary.locator('button').click()
        page.locator('.vsn').wait_for()
        # The server is unavailable. A scoped local review is enough to train.
        page.unroute('**/api/daily-analysis?*')
        page.route('**/api/daily-analysis?*',lambda r:r.fulfill(status=503,json={'error':'DISABLED'}))
        page.add_init_script("""{
          const day=new Date();day.setDate(day.getDate()-1);
          const date=[day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');
          localStorage.setItem('chesscom_username','localcourse');
          localStorage.setItem('veyra_daily_review_v1',JSON.stringify({
            version:1,owner:'local-preview-user',provider:'chesscom',username:'localcourse',date,status:'ready',
            games:[{playerColor:'white',pgn:'1. e4 e5 2. Nf3 Nc6',moves:[{index:2,classification:'mistake',bestUci:'f1c4'}]}]
          }));
        }""")
        page.reload()
        enter()
        press('אימון מהמשחקים שלי','Train from my games')
        assert page.locator('[data-square=e4] svg').first.get_attribute('aria-label')=='wp'
        assert page.locator('[data-square=e5] svg').first.get_attribute('aria-label')=='bp'
        assert 'f1c4' not in page.locator('.vsn').inner_text()
        assert not errors,errors
        print('PASS personal recall, calculation, isolation',width,flush=True)
        ctx.close()
    browser.close()
