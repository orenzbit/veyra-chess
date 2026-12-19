"""Local preview seed, real browser Worker, no real puzzle accounts."""
from review_profile import open_review, sync_playwright
with sync_playwright() as a:
    b=a.chromium.launch(executable_path='/usr/bin/chromium')
    p=open_review(b,1080,760,'puzzles')
    p.locator('.puzzle-stat').first.wait_for()
    p.wait_for_timeout(500)
    def move(uci):
        for square in [uci[:2],uci[2:4]]:
            p.locator('svg.cm-chessboard rect[data-square="'+square+'"]').first.click(force=True)
    def pieces():
        return sorted(p.locator('.board g[data-piece][data-square]').evaluate_all("gs=>gs.map(g=>g.dataset.piece+g.dataset.square)"))
    before=pieces()
    assert before
    move('e1a1')
    p.get_by_role('button',name='נסה שוב',exact=True).wait_for()
    assert 'המהלך הנכון' not in p.locator('.puzzle-feedback').inner_text()
    p.get_by_role('button',name='נסה שוב',exact=True).click()
    p.wait_for_timeout(400)
    assert before==pieces()
    p.get_by_role('button',name='רמז',exact=True).click()
    assert 'e8' not in p.locator('.puzzle-hint').inner_text()
    move('e1e8')
    p.locator('.puzzle-feedback.is-ok').wait_for()
    assert 'Re8#' in p.locator('.bot-side-panel').inner_text()
    p.wait_for_timeout(1200)
    assert p.locator('.puzzle-stat div').first.inner_text().startswith('1/')
    print('PASS legal response, retry, graded hint and mate explanation')
    b.close()
