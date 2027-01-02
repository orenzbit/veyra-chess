"""Real local app with simulated account, no external requests."""
import os, runpy, tempfile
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
    sweep=os.environ.get('STUDY_DEPTH_ALL')=='1'
    for width,lang in ([(390,'he')] if sweep else [(390,'he'),(1280,'en')]):
        ctx=browser.new_context(service_workers='block',viewport={'width':width,'height':850},reduced_motion='reduce',has_touch=True)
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
        page.route('**/data/study-depth.json',lambda route:route.abort(),times=1)
        page.goto(url)
        page.locator('.vc-toggle').click()
        item=page.locator('[data-menu-page=openings]')
        item.locator('..').locator('summary').click()
        item.click()
        page.on('pageerror',lambda e:print(str(e)[:170],flush=True))
        def stage(name): page.locator('[data-study="'+name+'"]').wait_for()
        def go(): page.locator('[data-study-go]').click()
        stage('intro')
        assert page.locator('.st-card').is_visible()
        assert not page.locator('[data-study-depth]').count()
        page.get_by_text('חלק מהפתיחות לא נטענו',exact=False).click()
        page.locator('[data-study-depth]').wait_for()
        if sweep:
            families=page.evaluate("""async()=>{
              const {studyEco}=await import('/src/study-eco.js');
              const {studyCatalog}=await import('/src/study-catalog.js');
              const {depthChapters,focusStart}=await import('/src/study-depth.js');
              const {units,decisions}=await import('/src/study-flow.js');
              const {Chess}=await import('/vendor/veyra-rules/chess-compat.js');
              const load=async f=>(await fetch('/data/'+f+'.json')).json();
              const all=studyEco(studyCatalog(await load('repertoire')),await load('study-eco'));
              return depthChapters(all,await load('study-depth')).map(o=>{
                const l=units(o)[0],side=l.studyColor||o.color;
                const m=decisions(Chess,o,l)[focusStart(l)];
                return {id:o.id,name:o.name,line:l.id,side,uci:m.from+m.to};
              });
            }""")
            assert len(families)>=153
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
                  const deep=el('[data-pick-depth]');
                  if(deep.getAttribute('aria-pressed')!=='true')deep.click();
                  await wait(()=>el('[data-pick-depth]').getAttribute('aria-pressed')==='true');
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
            assert not errors,errors
            ctx.close()
            continue
        page.locator('.st-family').click()
        page.locator('.st-picker input').fill('Carr Defense')
        page.locator('[data-study-family="eco-family-carr-defense"]').click()
        page.locator('[data-study-depth]').click()
        stage('intro')
        app=page.locator('main.st-app')
        assert app.get_attribute('data-study-source')=='depth'
        assert 'Chessy' in page.locator('.st-card').inner_text()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert page.locator('.st-node').count()<=5
        page.screenshot(path=f'/tmp/veyra-depth-{width}.png',full_page=True)
        def square(sq):return page.locator('.vcell[data-square="'+sq+'"]')
        def move(uci):
            for sq in (uci[:2],uci[2:4]):
                cell=square(sq)
                if width==390:cell.tap()
                else:cell.click()
        arrow=page.locator('.vmarks path')
        sans=app.get_attribute('data-study-line').removeprefix('extend-').split('_')
        assert sans[:4]==['e4','h6','d4','e5']
        moves=page.evaluate("""async sans=>{
          const {Chess}=await import('/vendor/veyra-rules/chess-compat.js');
          const c=new Chess();
          return sans.map(s=>{const m=c.move(s);return m.from+m.to}).filter((_,i)=>i%2);
        }""",sans)
        assert len(moves)>=10
        go()
        stage('learn')
        assert 'מתוך '+str(len(moves)-2) in page.locator('.st-strip').inner_text()
        assert square('h6').get_attribute('data-capture')
        for uci in moves[2:]:
            arrow.wait_for()
            move(uci)
        stage('ready')
        go()
        stage('practice')
        assert arrow.count()==0
        page.locator('[data-study-hint]').click()
        assert arrow.count()==0
        page.route('**/data/study-depth.json',lambda route:route.abort(),times=1)
        page.reload()
        page.locator('.vc-toggle').click()
        if not item.is_visible():item.locator('..').locator('summary').click()
        item.click()
        stage('intro')
        assert app.get_attribute('data-study-id')=='eco-family-carr-defense'
        page.get_by_text('חלק מהפתיחות לא נטענו',exact=False).click()
        page.locator('[data-study-source=depth]').wait_for()
        assert app.get_attribute('data-study-source')=='depth'
        go()
        stage('practice')
        assert 'רמז 2' in page.locator('[data-study-hint]').inner_text()
        assert arrow.count()==0
        for uci in moves[2:]:move(uci)
        stage('hard')
        move(moves[2])
        stage('recall')
        assert not arrow.count()
        assert not square('h6').get_attribute('data-capture')
        move('a7a6')
        page.locator('.vmarks path[fill="#cc302b"]').wait_for()
        page.locator('.vmarks path[fill="#168440"]').wait_for()
        for uci in moves:move(uci)
        stage('hard')
        move(moves[0])
        stage('recall')
        for uci in moves:move(uci)
        stage('done')
        assert '1 מתוך' in page.locator('.st-card').inner_text()
        go()
        stage('intro')
        page.locator('[data-study-parent]').click()
        assert app.get_attribute('data-study-source')=='eco'
        assert '0 מתוך 2' in page.locator('.st-map').inner_text()
        page.locator('.st-family').click()
        page.locator('[data-pick-depth]').click()
        page.locator('.st-picker input').fill('Najdorf')
        page.locator('[data-study-variation]').first.click()
        assert app.get_attribute('data-study-source')=='depth'
        assert 'Najdorf' in page.locator('.st-card h1').inner_text()
        if width==390:
            def game(i,title):
                return (f'[Event "Blitz"]\n[Site "https://lichess.org/test{i}"]\n'
                  f'[White "Other"]\n[Black "LocalCourse"]\n[Result "1-0"]\n[Opening "{title}"]\n'
                  '[ECO "B90"]\n\n1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6 1-0')
            payload=game(1,'Sicilian Defense: Najdorf Variation')+'\n\n'+game(2,'Example Variation')
            ctx.route('https://lichess.org/api/games/user/**',lambda route:route.fulfill(body=payload))
            page.locator('.st-quiet').click()
            page.locator('.vc-toggle').click()
            archive=page.locator('[data-menu-page=archive]')
            if not archive.is_visible():archive.locator('..').locator('summary').click()
            archive.click()
            page.locator('.archive-provider-tabs button').last.click()
            page.locator('.archive-input-wrap input').fill('LocalCourse')
            page.locator('.archive-search-row .archive-fetch-button').click()
            page.locator('.archive-study-link').filter(has_text='בלבד').click()
            stage('intro')
            assert not page.locator('[data-study-depth]').count()
            page.locator('.st-family').click()
            page.locator('.st-origin button').click()
            page.locator('.st-option-main').filter(has_text='Najdorf').click()
            mentor=page.locator('[data-study-mentor]').get_attribute('data-study-mentor')
            page.locator('[data-study-depth]').click()
            assert app.get_attribute('data-study-id').startswith('depth-mine-')
            assert page.locator('[data-study-mentor]').get_attribute('data-study-mentor')==mentor
            assert page.locator('.vcell').first.get_attribute('data-square')=='h1'
            assert app.get_attribute('data-study-line').startswith('extend-e4_c5_Nf3_d6_d4_cxd4_Nxd4_Nf6_Nc3_a6_')
            print('PASS imported chapter, color, verified prefix, mentor and site-only guard')
        assert not errors,errors
        print('PASS',width,'offline fallback, focus, hints, resume, hard, recall, progress, search',flush=True)
        ctx.close()
    browser.close()
