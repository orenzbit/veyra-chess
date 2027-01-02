"""Pointer and keyboard checks on app review and individual board components."""
import os
import runpy
import tempfile
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
from course_fixture import CourseArchive

root = Path(__file__).resolve().parents[1]
react = Path(os.environ.get('VEYRA_REACT_UMD', 'artifacts/react-umd'))
preview = runpy.run_path(str(root/'scripts/check-course-timeline.py'))['Preview']
sprite = '/vendor/cm-chessboard/pieces/standard.svg#'
expected = {sprite + side + kind for side in 'wb' for kind in 'kqrbnp'}
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw, ThreadingHTTPServer(
        ('127.0.0.1', 0), partial(preview, directory=str(root/'dist'))) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    fixture = Path(tmp)/'empty.json'
    fixture.write_text('{"games":[],"later":[]}')
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
    ctx = browser.new_context(service_workers='block', has_touch=True, viewport={'width': 1200, 'height': 900})
    CourseArchive(fixture).install(ctx)
    for lib in ['react', 'react-dom']:
        ctx.route('https://cdnjs.cloudflare.com/ajax/libs/'+lib+'/**',
                  lambda route, request, lib=lib: route.fulfill(path=react/lib/'umd'/(lib+'.production.min.js')))
    ctx.add_init_script("localStorage.setItem('tabia_onboarding_seen','1');localStorage.setItem('tabia_language','he')")
    page = ctx.new_page()
    page.set_default_timeout(10000)
    requests, errors = [], []
    page.on('request', lambda r: requests.append(r.url))
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(f'http://127.0.0.1:{server.server_port}/')
    page.locator('.vc-toggle').click()
    menu=page.locator('[data-menu-page=review]')
    if not menu.is_visible():menu.locator('..').locator('summary').click()
    menu.click()
    def square(s):return page.locator('rect.square[data-square="'+s+'"]').first
    def marked():return page.locator('.markers-top-layer circle')
    def ready(s):
        page.locator('g[data-square="'+s+'"] use').first.wait_for()
        page.wait_for_timeout(300)
    ready('e2')
    square('e2').click()
    assert marked().count()==2
    square('e4').click()
    ready('e4')
    square('d7').click()
    assert marked().count()==2
    square('d5').click()
    ready('d5')
    square('e4').click()
    assert marked().count()==2
    assert page.locator('.markers-top-layer circle[stroke]').count()==1
    square('e4').click()
    assert not marked().count()
    print('PASS review, both colors, click and capture',flush=True)
    # Mount actual production components with a fixed legal position and stub verdict only.
    page.evaluate("""async()=>{
      const {PuzzleBoard}=await import('/src/puzzle/board-view.js');
      const {CourseBoard}=await import('/src/bot-courses-ui.js');
      const host=document.createElement('div');
      host.style.cssText='position:fixed;inset:0 auto auto 0;width:520px;z-index:100000;background:white;direction:ltr';
      document.body.appendChild(host);
      window.hostBoard=host;host.className='open-board-wrap';
      window.showBoard=(kind,locked)=>{
        const fen='4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 2';
        ReactDOM.render(React.createElement(kind==='puzzle'?PuzzleBoard:CourseBoard,
          {fen,orientation:kind==='puzzle'?'w':'white',locked,animate:false,interactive:!locked,arrows:[],onMove:()=>'wrong',onUserMove:()=>false}),host);
      };
      host.id='test-boards';
    }""")
    target=page.locator('#test-boards rect[data-square="e4"]')
    marks=page.locator('#test-boards .markers-top-layer circle')
    for kind in ('puzzle','course'):
        page.evaluate("k=>showBoard(k,false)",kind)
        page.locator('#test-boards g[data-square="e4"] use').first.wait_for()
        target.tap()
        assert marks.count()==2,(kind,marks.count())
        assert page.locator('#test-boards .markers-top-layer circle[stroke]').count()==1
        page.evaluate("hostBoard.style.width='472px'")
        page.wait_for_timeout(150)
        assert marks.count()==2
        center=marks.first.bounding_box()
        moving=target.bounding_box()
        assert abs(center['y']+center['height']/2-(moving['y']-moving['height']/2))<2
        target.tap()
        assert not marks.count()
        # Real Chromium touch dispatch with a grip near the left edge.
        session=ctx.new_cdp_session(page)
        r=target.bounding_box()
        for action,dx in [('touchStart',0),('touchMove',25),('touchCancel',0)]:
            points=[dict(x=r['x']+12+dx,y=r['y']+20)] if action!='touchCancel' else []
            session.send('Input.dispatchTouchEvent',dict(type=action,touchPoints=points))
            if action=='touchMove':
                ghost=page.locator('.cm-chessboard-draggable-piece')
                ghost.wait_for(state='attached')
                assert abs(ghost.bounding_box()['x']-(r['x']+25))<3
        assert not marks.count() and not page.locator('.cm-chessboard-draggable-piece').count()
        page.evaluate("k=>showBoard(k,true)",kind)
        target.tap()
        assert not marks.count()
        print('PASS',kind,'selection, capture, touch drag, cancel and input lock',flush=True)
    page.evaluate("""async()=>{
      ReactDOM.unmountComponentAtNode(hostBoard);
      const {attachQuizBoardKeyboard}=await import('/src/opening-board-input.js');
      const surface=document.createElement('div');surface.style.height='520px';hostBoard.appendChild(surface);
      const Chess=ChessLib.Chess;
      window.detachStudy=attachQuizBoardKeyboard(hostBoard,surface,Chess,{getState:()=>({fen:new Chess().fen(),active:true,expected:'e4'}),isWhite:()=>true,en:()=>true});
      hostBoard.focus();
    }""")
    page.keyboard.press('Enter')
    assert page.locator('.quiz-kb-target:visible').count()==2
    page.keyboard.press('Escape')
    assert not page.locator('.quiz-kb-target').count()
    page.evaluate("()=>{detachStudy();hostBoard.replaceChildren()}")
    page.evaluate("""async()=>{
      const {StudyBoard}=await import('/src/study-board.js');
      const Chess=ChessLib.Chess;
      const game=new Chess('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
      const render=animate=>ReactDOM.render(React.createElement(StudyBoard,{
        Chess,fen:game.fen(),black:false,animate,onMove:uci=>{
          if(uci!=='e1g1')throw Error('wrong castle');
          game.move('O-O');
          render({uci,ms:150});
        }}),hostBoard);
      window.castle=()=>render(null);
      window.slides=[];
      hostBoard.addEventListener('animationstart',event=>{
        if(event.animationName==='vstudy-slide')slides.push(event.target.parentElement.dataset.square)
      });
      castle();
    }""")
    for s in ['e1','g1']:page.locator(f'#test-boards [data-square="{s}"]').click()
    page.wait_for_function('slides.length===2')
    assert sorted(page.evaluate('slides'))==['f1','g1']
    assert page.locator('#test-boards .vcell use').count()==3
    page.emulate_media(reduced_motion='reduce')
    assert page.locator('#test-boards .vslide').first.evaluate("el=>getComputedStyle(el).animationName")=='none'
    page.evaluate('ReactDOM.unmountComponentAtNode(hostBoard);hostBoard.remove()')
    print('PASS castling, one slide per piece, reduced motion',flush=True)
    print('PASS keyboard markers and Escape',flush=True)
    assert not errors,errors
    browser.close()
