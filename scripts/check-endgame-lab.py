"""Local preview only. Run with REACT_UMD_DIR, CHROMIUM and REVIEW_PORT."""
from review_profile import open_review,sync_playwright
import os
with sync_playwright() as api:
    b=api.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'))
    for width in (1080,390):
        p=open_review(b,width,844,'puzzles')
        p.emulate_media(reduced_motion='no-preference')
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.locator('#ptab-endgames').click()
        p.locator('[data-open-mate]').click()
        host=p.locator('[data-endgame-lab]')
        def phase(value):
            p.locator('[data-endgame-lab][data-phase="'+value+'"]').wait_for(timeout=18000)
        def move(uci):
            p.wait_for_timeout(360)
            for s in [uci[:2],uci[2:4]]:
                sq=host.locator('svg.cm-chessboard rect[data-square="'+s+'"]').first
                if width<600:sq.tap(force=True)
                else:sq.click(force=True)
        phase('play')
        move('c2c8')
        phase('waiting')
        phase('play')
        assert host.get_attribute('data-fen').startswith('2R1r2k')
        move('c8e8')
        phase('won')
        p.wait_for_function("document.querySelector('[data-endgame-lab] progress').value===1")
        host.get_by_role('button',name='עמדה הבאה').click()
        assert host.get_attribute('data-fen').split()[1]=='b'
        host.locator('select').select_option('8')
        phase('play')
        assert host.locator('progress').get_attribute('value')=='0'
        p.wait_for_timeout(350)
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        def check_side():
            a=host.locator('rect[data-square=a1]').first.bounding_box()
            b=host.locator('rect[data-square=a8]').first.bounding_box()
            assert (a['y']>b['y'])==(host.get_attribute('data-fen').split()[1]=='w'),(a,b,host.get_attribute('data-fen'))
        check_side()
        p.screenshot(path=f'/tmp/endgame-lab-{width}.png',full_page=True)
        hint=p.evaluate("""async fen=>(await import('/src/endgame-deck.js')).deck.find(x=>x.fen===fen).hint""",host.get_attribute('data-fen'))
        move(hint)
        phase('waiting')
        host.get_by_role('button',name='מההתחלה').click()
        phase('play')
        initial=host.get_attribute('data-fen')
        p.wait_for_timeout(850)
        assert host.get_attribute('data-fen')==initial
        for i in range(10):
            host.locator('select').select_option(str(i))
            p.locator(f'[data-endgame-lab="{i}"]').wait_for()
        p.wait_for_timeout(550)
        check_side()
        assert not errors,errors
        print('PASS',width,'actual Chessy defence, forced mate, progress, black, stale reply, ten groups',flush=True)
        p.context.close()
    b.close()
