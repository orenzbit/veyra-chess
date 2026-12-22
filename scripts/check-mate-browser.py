"""Use the built app, local React fixture and a real chromium browser."""
from review_profile import check_controls, open_review,sync_playwright
import os
from pathlib import Path
out=Path(os.environ.get('LESSON_CAPTURE','/tmp'))
with sync_playwright() as a:
 b=a.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'))
 for w,h in [(1024,576),(390,844)]:
  p=open_review(b,w,h,'puzzles')
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  def btn(s):return p.get_by_role('button',name=s,exact=True)
  def stage(state,n):p.locator(f'[data-state="{state}"][data-remaining="{n}"]').wait_for()
  def shot(tag):p.screenshot(path=str(out/f'mate-{tag}-{w}.png'))
  def fen():return p.locator('[data-remaining]').get_attribute('data-fen')
  def move(u):
   p.wait_for_timeout(300)
   for square in [u[:2],u[2:]]:
    s=p.locator(f'svg.cm-chessboard rect[data-square="{square}"]').first
    if w<600:s.tap(force=True)
    else:s.click(force=True)
  tab=p.locator('#ptab-mate')
  tab.click();stage('question',1)
  start=fen()
  btn('הדגמת פט').click();stage('stalemate',1)
  assert not p.locator('.wrong-mark').count()
  btn('נסה שוב').click();assert fen()==start
  move('g5g6');stage('stalemate',1)
  p.locator('[data-wrong-square="g6"]').wait_for()
  btn('נסה שוב').click();assert fen()==start
  btn('רמז 1 מתוך 2').click()
  p.locator('[data-hint-square="g5"]').wait_for()
  btn('רמז 2 מתוך 2').click()
  p.locator('.arrow-layer polygon').wait_for()
  move('g5g7');stage('done',0)
  p.locator('[data-correct-square="g7"]').wait_for()
  btn('לשיעור הבא').click();stage('question',2)
  p.get_by_text('הקלדה במקום גרירה',exact=True).click()
  p.locator('input[name=move]').fill('f6g6')
  p.locator('input[name=move]').press('Enter')
  stage('question',1)
  print('PASS',w,'demo, stalemate, retry, two hints, mate and alternate via keyboard',flush=True)
  btn('מט ב־5').click();stage('question',5);p.wait_for_timeout(350)
  shot('first')
  check_controls(p)
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  rect=p.locator('.board').first.bounding_box()
  assert rect['y']>=0 and rect['y']+rect['height']<=h,(rect,w,h)
  before=fen()
  for i,u in enumerate(['g7g5','e5e4','e4f3','f3f2','g5h5']):
   move(u)
   p.locator(f'[data-correct-square="{u[2:]}"]').wait_for()
   if i<4:
    stage('question',4-i)
    assert not p.locator('.correct-mark').count()
   if i==0:
    saved=fen();p.locator('#ptab-endgames').click()
    btn('שיעור ותרגול · מט ב־1 עד 5').click();stage('question',4);assert saved==fen()
  stage('done',0)
  p.wait_for_timeout(300);shot('done')
  btn('עמדה נוספת').click();stage('question',5)
  assert fen()!=before
  print('PASS',w,'5 moves with replies, reload, new card',flush=True)
  if w>600:
   p.locator('#ptab-endgames').click()
   p.route('**/data/mate-r.bin',lambda r:r.fulfill(body=b'incorrect'))
   tab.click();p.get_by_text('לא ניתן לאמת',exact=False).wait_for()
   assert not p.locator('[data-remaining]').count()
   p.unroute('**/data/mate-r.bin')
   btn('נסה שוב').click();stage('question',5)
   print('PASS corrupt table rejected, retry',flush=True)
  assert not errors,errors
  p.context.close()
 b.close()
