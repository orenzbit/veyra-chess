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
all_families=os.environ.get('STUDY_EXPANDED')=='1'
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
        page.set_default_timeout(20000)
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
            families=page.evaluate("""async()=>{
              const {studyEco}=await import('/src/study-eco.js');
              const {studyCatalog}=await import('/src/study-catalog.js');
              const {units}=await import('/src/study-flow.js');
              const {Chess}=await import('/vendor/veyra-rules/chess-compat.js');
              const load=async f=>(await fetch('/data/'+f+'.json')).json();
              const all=studyEco(studyCatalog(await load('repertoire')),await load('study-eco'));
              return all.map(o=>{
                const l=units(o)[0],side=l.studyColor||o.color,game=new Chess();
                const m=l.moves.slice(0,side==='b'?2:1).map(m=>game.move(m[0])).pop();
                return {id:o.id,name:o.name,line:l.id,side,uci:m.from+m.to};
              });
            }""")
            assert len(families)>77
            for op in families:
                page.evaluate("""async op=>{
                  const el=s=>document.querySelector(s);
                  const wait=async fn=>{
                    for(let i=0;i<240;i++){
                      if(fn())return;
                      await new Promise(r=>setTimeout(r,20));
                    }
                    throw Error('Timeout '+op.id+' '+fn.toString());
                  };
                  el('.st-family').click();
                  await wait(()=>el('.st-picker input'));
                  const input=el('.st-picker input');
                  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,op.name);
                  input.dispatchEvent(new Event('input',{bubbles:true}));
                  const family=()=>el('[data-study-family="'+op.id+'"]');
                  await wait(family);
                  family().click();
                  await wait(()=>el('.st-app').dataset.studyId===op.id && !el('.st-picker'));
                  if(el('.st-app').dataset.studyLine!==op.line)throw Error('first line '+op.id);
                  el('[data-study-go]').click();
                  await wait(()=>el('[data-study=learn] .vmarks path'));
                  if(el('.vcell').dataset.square!==(op.side==='b'?'h1':'a8'))throw Error(op.id);
                  const square=s=>el('.vcell[data-square="'+s+'"]');
                  square(op.uci.slice(0,2)).click();
                  await wait(()=>square(op.uci.slice(2)).dataset.target);
                  square(op.uci.slice(2)).click();
                  await wait(()=>el('[data-study=ready]')||el('.st-strip span')?.textContent.includes('מסע 2 '));
                  el('.st-quiet').click();
                  await wait(()=>el('[data-study=intro]'));
                }""",op)
                print('PASS',op['id'],op['uci'],flush=True)
            print('Families',len(families))
        else:
            def find(text):
                page.locator('.st-family').click()
                page.locator('.st-picker input').fill(text)
            variations=page.locator('[data-study-variation]')
            find('נאידורף')
            assert 'Najdorf' in variations.first.inner_text()
            shot('search')
            assert page.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth")
            page.locator('.st-picker input').fill('דרקון')
            assert 'Dragon' in variations.first.inner_text()
            page.locator('.st-picker input').fill('B90')
            assert 'B90' in variations.first.inner_text()
            page.locator('.st-picker input').fill('1. e4 c5 2. Nf3 d6')
            assert 0<variations.count()<=7
            page.locator('.st-picker input').fill('Sicilian Defence')
            page.locator('.st-option-browse').first.click()
            assert variations.count()==7
            page.locator('.st-picker input').fill('Dragon Variation, Yugoslav rook lift')
            variations.first.click()
            assert page.locator('.st-app').get_attribute('data-study-line')=='dragon-variation-yugoslav-rook-lift'
            go()
            stage('learn')
            page.reload()
            page.locator('.vc-toggle').click()
            item.locator('..').locator('summary').click()
            item.click()
            stage('intro')
            assert page.locator('.st-app').get_attribute('data-study-line')=='dragon-variation-yugoslav-rook-lift'
            find('Carr Defense')
            page.locator('[data-study-family="eco-family-carr-defense"]').click()
            assert page.locator('.st-app').get_attribute('data-study-source')=='eco'
            go()
            for phase in ['learn','practice','recall']:
                stage(phase)
                for sq in ('h7','h6'):
                    page.locator('.vcell[data-square="'+sq+'"]').click()
                if phase=='learn':
                    stage('ready')
                    go()
            stage('done')
            assert '1 מתוך 2' in page.locator('.st-card').inner_text()
            assert page.evaluate("Object.keys(localStorage).some(k=>k.endsWith('/extras')&&localStorage[k].includes('eco-family-carr-defense/'))")
            go()
            stage('intro')
            assert 'יחידה 2 ' in page.locator('.st-card').inner_text()
            page.route('**/data/study-eco.json',lambda route:route.abort())
            page.reload()
            page.locator('.vc-toggle').click()
            item.locator('..').locator('summary').click()
            item.click()
            stage('intro')
            assert page.locator('.st-app').get_attribute('data-study-id')=='alien'
            page.unroute('**/data/study-eco.json')
            page.get_by_text('חלק מהפתיחות לא נטענו',exact=False).click()
            page.locator('[data-study-id="eco-family-carr-defense"]').wait_for()
            assert 'יחידה 2 ' in page.locator('.st-card').inner_text()
            find('d4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2 fxg1=N+')
            variations.first.click()
            assert page.locator('.st-app').get_attribute('data-study-source')=='trap'
            go()
            stage('learn')
            assert page.locator('.vcell').first.get_attribute('data-square')=='h1'
            for uci in ['d7d5','e7e5','d5d4','f8b4','d4e3','e3f2','f2g1']:
                for sq in (uci[:2],uci[2:]):
                    page.locator('.vcell[data-square="'+sq+'"]').click()
            page.locator('.vpromo [aria-label="פרש"]').click()
            stage('ready')
            print('PASS search, selection, resume, ECO completion, recovery, underpromotion',width,flush=True)
        assert not errors,errors
        ctx.close()
    browser.close()
    server.shutdown()
