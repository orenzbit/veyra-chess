"""Verify the same piece sprite in guided study, dragging, replies and promotion."""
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
    ctx = browser.new_context(service_workers='block', viewport={'width': 1200, 'height': 900})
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
    menu = page.locator('[data-menu-page=openings]')
    menu.locator('..').locator('summary').click()
    menu.click()

    def choose(query, target):
        page.locator('.st-family').click()
        page.locator('.st-picker input').fill(query)
        page.locator(target).first.click()
        page.locator('[data-study-go]').click()
        page.locator('[data-study=learn]').wait_for()

    def cell(square):
        return page.locator(f'.vcell[data-square="{square}"]')

    def check_board():
        page.wait_for_function("""() => {
            const pieces=[...document.querySelectorAll('.vcell use')];
            return pieces.length===32 && pieces.every(el=>el.getBBox().width>0 && el.getBBox().height>0);
        }""")
        assert set(page.locator('.vcell use').evaluate_all("els=>els.map(el=>el.getAttribute('href'))")) == expected

    page.locator('[data-study-go]').click()
    check_board()
    page.locator('.st-quiet').click()
    choose('Sicilian Defence', '[data-study-family="sicilian"]')
    check_board()
    assert page.locator('.vcell').first.get_attribute('data-square') == 'h1'
    if os.environ.get('STUDY_CAPTURE'):
        page.locator('.st-stage').screenshot(path=os.environ['STUDY_CAPTURE'])
    cell('c7').hover()
    page.mouse.down()
    cell('c5').hover()
    assert page.locator('.vfloat use').get_attribute('href') == sprite+'bp'
    page.mouse.up()
    cell('c5').locator('use').wait_for()
    page.locator('.st-quiet').click()
    choose('d4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2 fxg1=N+', '[data-study-variation]')
    for uci in ['d7d5','e7e5','d5d4','f8b4','d4e3','e3f2','f2g1']:
        cell(uci[:2]).click()
        cell(uci[2:]).click()
        if uci=='d7d5':
            assert cell('c4').locator('use').get_attribute('href') == sprite+'wp'
    assert set(page.locator('.vpromo use').evaluate_all("els=>els.map(el=>el.getAttribute('href'))")) == {sprite+'b'+k for k in 'qrbn'}
    page.locator('.vpromo [aria-label="פרש"]').click()
    page.locator('[data-study=ready]').wait_for()
    assert not any('prmi' in url.lower() for url in requests)
    assert not errors, errors
    print('PASS standard pieces, both orientations, black pawn drag, reply, promotion, no cat assets')
    browser.close()
    server.shutdown()
