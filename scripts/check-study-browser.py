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
all_families=os.environ.get('STUDY_ALL')=='1'
react=Path(os.environ.get('VEYRA_REACT_UMD','artifacts/react-umd'))
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p, ThreadingHTTPServer(
        ('127.0.0.1',0),partial(preview,directory=str(root/'dist'))) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    fixture=Path(tmp)/'empty.json'
    fixture.write_text('{"games":[],"later":[]}')
    url=f'http://127.0.0.1:{server.server_port}/'
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
    for width,lang in ([(390,'he')] if all_families else [(390,'he'),(1280,'en')]):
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
        page.goto(url)
        page.locator('.vc-toggle').click()
        item=page.locator('[data-menu-page=openings]')
        item.locator('..').locator('summary').click()
        item.click()
        page.on('pageerror',lambda e:print(str(e)[:170],flush=True))
        def stage(name): page.locator('[data-study="'+name+'"]').wait_for()
        def shot(name):
            page.wait_for_timeout(310)
            page.screenshot(path=f'/tmp/study-{width}-{name}.png')
        def go(): page.locator('[data-study-go]').click()
        stage('intro')
        if all_families:
            catalog=page.evaluate("""async()=>{
              const {units}=await import('/src/study-flow.js');
              const data=await (await fetch('/data/repertoire.json')).json();
              return data.map(o=>({id:o.id,name:o.name,side:o.color,
                move:units(o)[0].moves.slice(0,o.color==='b'?2:1).map(m=>m[0])}));
            }""")
            for op in catalog:
                page.locator('.st-family').click()
                page.locator('.st-picker input').fill(op['name'])
                page.locator('[data-study-family="'+op['id']+'"]').click()
                assert page.locator('.st-app').get_attribute('data-study-id')==op['id']
                go()
                stage('learn')
                assert page.locator('.vcell').first.get_attribute('data-square')==('h1' if op['side']=='b' else 'a8')
                uci=page.evaluate("""async sans=>{
                  const {Chess}=await import('/vendor/veyra-rules/chess-compat.js');
                  const game=new Chess();
                  const m=sans.map(x=>game.move(x)).pop();
                  return m.from+m.to;
                }""",op['move'])
                assert page.locator('.vmarks path').count()==1
                for square in [uci[:2],uci[2:]]:
                    page.locator('.vcell[data-square="'+square+'"]').click()
                page.wait_for_function("""()=>document.querySelector('[data-study=ready]') ||
                    document.querySelector('.st-strip span')?.textContent.includes('מסע 2 ')""")
                page.locator('.st-quiet').click()
                stage('intro')
                print('PASS',op['id'],uci,flush=True)
            assert not errors,errors
            print('Families',len(catalog))
            ctx.close()
            continue
        shot('intro')
        print(page.locator('.st-card').inner_text(),flush=True)
        go()
        stage('learn')
        shot('learn')
        def sq(s):return page.locator('.vcell[data-square="'+s+'"]')
        def play(move,drag=False):
            a,b=sq(move[:2]),sq(move[2:])
            if drag:
                start,end=a.bounding_box(),b.bounding_box()
                page.mouse.move(start['x']+12,start['y']+13)
                page.mouse.down()
                page.mouse.move(end['x']+12,end['y']+13,steps=8)
                page.mouse.up()
            else:
                a.click()
                assert b.get_attribute('data-target')
                b.click()
            page.wait_for_timeout(550)
        arrow=page.locator('.vmarks path')
        assert arrow.count()==1
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        for m in ['e2e4','g1f3','f1c4']:play(m,m=='e2e4')
        stage('ready')
        go()
        stage('practice')
        page.reload()
        page.locator('.vc-toggle').click()
        item.locator('..').locator('summary').click()
        item.click()
        stage('intro')
        assert page.locator('[data-study-go]').inner_text()=='המשך'
        go()
        stage('practice')
        assert not arrow.count()
        play('d2d4')
        assert arrow.get_attribute('fill')=='#cc302b'
        page.wait_for_timeout(450)
        assert arrow.get_attribute('fill')=='#168440'
        play('e2e4')
        for i in range(3):
            page.locator('[data-study-hint]').click()
            assert arrow.count()==int(i==2)
        play('g1f3')
        play('f1c4')
        stage('hard')
        assert not arrow.count()
        play('e2e4')
        play('g1f3')
        stage('recall')
        assert not arrow.count()
        for m in ['e2e4','g1f3','f1c4']:play(m)
        stage('done')
        shot('done')
        assert '97' in page.locator('.st-card').inner_text()
        go()
        stage('intro')
        assert 'יחידה 2 ' in page.locator('.st-card').inner_text()
        page.locator('.st-family').click()
        page.locator('.st-picker input').fill('sicilian')
        page.locator('.st-option').first.click()
        go()
        stage('learn')
        assert page.locator('.vcell').first.get_attribute('data-square')=='h1'
        page.locator('.st-quiet').click()
        page.locator('.st-library').click()
        page.locator('[aria-label="פתיחה לשיעור"],[aria-label="Lesson opening"]').select_option(label='Sicilian Defence')
        page.locator('[aria-label="וריאציה לשיעור"],[aria-label="Lesson variation"]').select_option(label='Dragon Variation, Yugoslav rook lift')
        page.locator('.open-learn-toggle').click()
        expected=json.loads((root/'public/data/opening-explanations.json').read_text())['sicilian/dragon-variation-yugoslav-rook-lift'][lang]
        page.locator('.open-learn').filter(has_text=expected).wait_for()
        assert not errors,errors
        print(width,'PASS',flush=True)
        ctx.close()
    browser.close()
    server.shutdown()
