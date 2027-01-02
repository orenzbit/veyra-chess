"""Run the production UI and its real module Worker against local provider responses."""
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
moves='1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6'
title='Sicilian Defense: Najdorf Variation'
def pgn(num, lichess=False, unknown=False):
    white,black=('Other','LocalCourse') if lichess else ('LocalCourse','Other')
    url='https://lichess.org/test'+str(num) if lichess else 'Chess.com'
    tag='[Opening "'+('Example Variation' if unknown else title)+'"]' if lichess else '[ECOUrl "https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation"]'
    return f'[Event "Blitz"]\n[Site "{url}"]\n[Date "2024.10.02"]\n[White "{white}"]\n[Black "{black}"]\n[Result "1-0"]\n[ECO "B90"]\n{tag}\n\n{moves} 1-0'

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw, ThreadingHTTPServer(
    ('127.0.0.1',0),partial(preview,directory=str(root/'dist'))) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    fixture=Path(tmp)/'sample.json'
    fixture.write_text(json.dumps({'games':[{'fp':str(i),'cache':{},'raw':{'pgn':pgn(i),'end_time':1727877677+i,'url':'https://www.chess.com/game/live/'+str(i)}} for i in [1,2]],'later':[]}))
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
    for width,provider in [(1280,'chesscom'),(390,'lichess')]:
        ctx=browser.new_context(service_workers='block',viewport={'width':width,'height':880},has_touch=True)
        CourseArchive(fixture).install(ctx)
        for lib in ['react','react-dom']:
            ctx.route('https://cdnjs.cloudflare.com/ajax/libs/'+lib+'/**',
              lambda route, request, lib=lib:route.fulfill(path=react/lib/'umd'/(lib+'.production.min.js')))
        ctx.route('https://lichess.org/api/games/user/**',lambda route:route.fulfill(body=pgn(1,True)+'\n\n'+pgn(2,True,True)))
        ctx.add_init_script("localStorage.setItem('tabia_onboarding_seen','1');localStorage.setItem('tabia_language','he')")
        page=ctx.new_page()
        page.set_default_timeout(12000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('pageerror',lambda e:print('ERROR',str(e)[:170],flush=True))
        workers=[]
        page.on('worker',lambda w:workers.append(w.url) if 'personal-opening-worker' in w.url else None)
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        def nav(name):
            page.locator('.vc-toggle').click()
            item=page.locator('[data-menu-page='+name+']')
            if not item.is_visible():item.locator('..').locator('summary').click()
            item.click()
        nav('archive')
        if provider=='lichess':page.locator('.archive-provider-tabs button').last.click()
        page.locator('.archive-input-wrap input').fill('LocalCourse')
        fetch=page.locator('.archive-search-row .archive-fetch-button')
        if provider=='chesscom':
            ctx.route('**/personal-opening-worker.js',lambda route:route.abort(),times=1)
            fetch.click()
            page.locator('.archive-search-panel [role=status]').filter(has_text='לא נשמר').wait_for()
            assert page.locator('.archive-analyze-button').count()>=2
            assert not page.locator('.archive-study-link').count()
            workers.clear()
            print('PASS worker failure keeps archive usable',flush=True)
        fetch.click()
        link=page.locator('.archive-study-link')
        try: link.first.wait_for()
        except Exception:
            print(page.locator('.archive-search-panel').inner_text(),workers,errors)
            raise
        assert link.count()==2
        assert len(workers)==1
        page.locator('.archive-search-row .archive-fetch-button').click()
        page.wait_for_timeout(400)
        assert len(workers)==1
        if provider=='lichess':
            unknown=link.filter(has_text='בלבד')
            unknown.click()
            assert page.locator('.st-card h1').inner_text()=='Example Variation'
            assert page.locator('.st-node').count()==1
            assert 'בלבד' in page.locator('.st-from-game').inner_text()
            page.locator('.st-family').click()
            page.locator('.st-origin button').click()
            page.locator('.st-option-main').filter(has_text='Najdorf').click()
        else:link.first.click()
        assert page.locator('.st-card h1').inner_text()==title
        assert page.locator('.st-node').count()==5
        assert page.locator('.vcell').first.get_attribute('data-square')==('h1' if provider=='lichess' else 'a8')
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        print(width,provider,page.locator('.st-map').inner_text()[:175],flush=True)
        if os.environ.get('OPENING_SHOTS'):
            page.screenshot(path=os.environ['OPENING_SHOTS']+str(width)+'.png',full_page=True)
        if provider=='chesscom':
            page.locator('[data-study-mentor]').click()
            page.locator('.bot-side-panel').wait_for()
            def cell(s):return page.locator('rect.square[data-square="'+s+'"]').first
            start,end=cell('e2').bounding_box(),cell('e4').bounding_box()
            page.mouse.move(start['x']+14,start['y']+18)
            page.mouse.down()
            markers=page.locator('.markers-top-layer circle')
            assert markers.count()==2,markers.count()
            page.mouse.move(end['x']+14,end['y']+18,steps=8)
            ghost=page.locator('.cm-chessboard-draggable-piece').bounding_box()
            assert abs(ghost['x']-end['x'])<3 and abs(ghost['y']-end['y'])<3,(ghost,end)
            page.mouse.up()
            page.wait_for_function("()=>!document.querySelector('.cm-chessboard-draggable-piece')")
            assert not markers.count()
            page.locator('g[data-square="c5"] use').first.wait_for(timeout=15000)
        else:
            page.locator('[data-study-go]').tap()
            for sq in ['c7','c5']:page.locator('.vcell[data-square="'+sq+'"]').tap()
            page.wait_for_function("()=>document.querySelector('.st-strip span')?.textContent.includes('מסע 2 ')")
            page.reload()
            nav('openings')
            assert len(workers)==1
            assert page.locator('.st-card h1').inner_text()==title
            assert page.locator('[data-study-go]').inner_text()=='המשך'
        assert not errors,errors
        print('PASS',provider,flush=True)
        ctx.close()
    browser.close()
