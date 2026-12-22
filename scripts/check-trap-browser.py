"""No injected verdicts. Use the real local Worker and two legal PGNs."""
from review_profile import open_review,load,run,sync_playwright
from pathlib import Path
import os
out=Path(os.environ.get('LESSON_CAPTURE','/tmp'))
with sync_playwright() as a:
 b=a.chromium.launch(executable_path='/usr/bin/chromium')
 for w,h in [(1024,576),(390,844)]:
  p=open_review(b,w,h)
  p.set_default_timeout(16000)
  errors=[];requests=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.on('request',lambda req:requests.append(req.url))
  def analyze(pgn):
   load(p,pgn);run(p)
   p.locator('.move-item').first.click()
   p.get_by_role('button',name='בדיקת מהלך טריקי').click()
  analyze('[SetUp "1"]\n[FEN "K7/1n6/4k3/6R1/8/5r2/1B6/8 w - - 0 1"]\n\n1. Kb8 Rf8+ 2. Kxb7 *')
  p.locator('.tricky-note').wait_for()
  print(w,p.locator('.tricky-note').inner_text(),flush=True)
  p.locator('.move-class-square .tricky-badge').wait_for()
  assert p.locator('.move-item').first.locator('.tricky-badge').count()==1
  assert p.locator('.move-item').first.locator('[data-class]').count()==1
  assert p.locator('.tricky-note [data-trap-sample="0"]').count()
  badge=p.locator('.move-class-square .tricky-badge')
  assert badge.evaluate("el=>getComputedStyle(el).backgroundColor")=='rgb(132, 57, 214)'
  p.locator('.board-col div.board').scroll_into_view_if_needed()
  p.wait_for_timeout(420)
  p.screenshot(path=str(out/f'practical-{w}.png'))
  p.locator('.move-item').nth(1).click()
  p.locator('.move-class-square .tricky-badge').wait_for(state='hidden')
  p.locator('.move-item').first.click()
  p.locator('.move-class-square .tricky-badge').wait_for()
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  analyze('1. e4 e5 2. Nf3 *')
  p.locator('[data-trap-sample="854"]').wait_for()
  assert not p.locator('.tricky-badge').count()
  assert any('/data/move-replies.json' in u for u in requests)
  assert not any('championship-replies' in u for u in requests)
  assert not errors,errors
  print('PASS',w,'positive and negative, navigation, two badges, correct source',flush=True)
  p.context.close()
 b.close()
