"""Exercise the same course actions on unrelated openings via the primary selector."""
from review_profile import open_review, sync_playwright
from pathlib import Path
import json,os,re
out=Path(os.environ.get('LESSON_CAPTURE','/tmp'))
catalog=json.loads(Path('public/data/repertoire.json').read_text())
with sync_playwright() as a:
 b=a.chromium.launch(executable_path='/usr/bin/chromium')
 for w,h in [(1024,576),(390,844)]:
  p=open_review(b,w,h,'openings')
  p.set_default_timeout(15000)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  def btn(s):return p.get_by_role('button',name=s,exact=True)
  def choose(key,i):
   idx=next(n for n,o in enumerate(catalog) if o['id']==key)
   p.get_by_label('פתיחה לשיעור',exact=True).select_option(str(idx))
   p.get_by_label('וריאציה לשיעור',exact=True).select_option(str(i))
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   p.locator('[data-path=selected]').click()
   p.locator('[data-state=question]').wait_for()
  def type_move(u):
   box=p.locator('input[name=move]')
   if not box.is_visible():p.get_by_text('הקלדה במקום גרירה',exact=True).click()
   box.fill(u);box.press('Enter')
  def clue():
   btn('רמז 1 מתוך 2').click()
   p.locator('[data-hint-square]').wait_for()
   btn('רמז 2 מתוך 2').click()
   p.locator('.lesson-position .arrow-layer polygon').wait_for()
   return ''.join(re.search(r'([a-h][1-8]) → ([a-h][1-8])',p.locator('.lesson-message').inner_text()).groups())
  def jump():
   p.get_by_text('מסעים ואפשרויות',exact=True).click()
   btn('ישירות להמשך המנוע').click()
   p.locator('[data-state=question]').wait_for()
   assert 'המשך מנוע' in p.locator('.lesson-progress').inner_text()
  p.get_by_label('פתיחה לשיעור',exact=True).wait_for()
  assert p.get_by_label('פתיחה לשיעור',exact=True).locator('option').count()==78
  for key,i in [('italian',2),('french',4),('london-system',1)]:
   choose(key,i);jump()
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   btn('חזרה לפתיחות').click()
   print('PASS',w,key,i,'menu, side, engine boundary',flush=True)
  choose('old-benoni-defense',0)
  btn('לבן').click();p.locator('[data-state=question]').wait_for()
  jump()
  first=p.locator('.lesson-position').get_attribute('data-fen')
  p.screenshot(path=str(out/f'benoni-{w}.png'))
  for i in range(8):
   p.locator('[data-state=question]').wait_for()
   type_move(clue())
   p.locator('[data-state=correct]').wait_for()
   btn('המשך').click()
   if p.locator('[data-state=reply]').count():btn('המשך').click()
  p.locator('[data-state=done]').wait_for()
  final=p.locator('.lesson-position').get_attribute('data-fen')
  assert first!=final
  btn('אתגר יישום על הלוח').click()
  p.locator('[data-state=transfer]').wait_for()
  type_move('a3a4')
  p.locator('[data-wrong-square=a4]').wait_for()
  btn('נסה שוב').click()
  assert final==p.locator('.lesson-position').get_attribute('data-fen')
  type_move('g2f3')
  p.locator('[data-correct-square]').wait_for()
  assert 'באותו טור' in p.locator('.lesson-message').inner_text()
  p.screenshot(path=str(out/f'benoni-task-{w}.png'))
  btn('חזרה לסיכום').click()
  assert final==p.locator('.lesson-position').get_attribute('data-fen')
  btn('חזרה לפתיחות').click()
  p.locator('[data-path=selected]').click()
  p.locator('[data-state=done]').wait_for()
  assert final==p.locator('.lesson-position').get_attribute('data-fen')
  assert not errors,errors
  print('PASS',w,'Old Benoni, 8 decisions, transfer, immutable source, resume',flush=True)
  p.context.close()
 b.close()
