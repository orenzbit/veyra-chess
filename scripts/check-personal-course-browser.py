import sys,os

from course_fixture import CourseArchive
from playwright.sync_api import sync_playwright
from pathlib import Path
import json
name=sys.argv[1] if len(sys.argv)>1 else 'better'
out=Path(os.environ.get('VEYRA_SIMULATION_DIR','artifacts/personal-course'))
os.environ['COURSE_FIXTURE']=str(out/(name+'.json'))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox'])
 c=b.new_context(service_workers='block',viewport={'width':1200,'height':900});fixture=CourseArchive();fixture.install(c)
 for libname in ['react','react-dom']:
  path=os.environ.get('VEYRA_REACT_UMD','artifacts/react-umd')+'/'+libname+'/umd/'+libname+'.production.min.js'
  c.route('https://cdnjs.cloudflare.com/ajax/libs/'+libname+'/**',(lambda f: lambda r:r.fulfill(content_type='text/javascript',body=Path(f).read_bytes()))(path))
 c.add_init_script("localStorage.setItem('tabia_onboarding_seen','1')")
 page=c.new_page();page.set_default_timeout(9000)
 # Simulated lesson completion must fall between the two immutable fixture cohorts.
 page.clock.set_fixed_time("2026-11-15T12:00:00Z")
 page.on('pageerror',lambda e:print('PAGE ERROR',str(e)[:250],flush=True))
 page.goto(os.environ.get('VEYRA_PREVIEW','http://127.0.0.1:4181'));page.locator('[data-home-destination="archive"]').first.click()
 page.locator('.vc-toggle').click();page.locator('[data-menu-page=dna]').click()
 page.locator('.archive-input-wrap input').fill('localcourse')
 page.locator('[data-dna-count-input=blitz]').fill('30')
 page.get_by_role('button',name='יצירת / עדכון דוח DNA').click()
 try:page.locator('[data-dna-recommendation]').wait_for(timeout=45000)
 except: print(page.locator('.dna-status').inner_text(),page.locator('.dna-error').all_text_contents(),fixture.counter,flush=True);raise
 print('SAVED',len(fixture.states[fixture.owner]['courseGames']),page.locator('[data-dna-recommendation]').inner_text(),flush=True)
 page.locator('[data-dna-recommendation] button').click()
 print('lesson',page.locator('[data-evo-lesson-stage]').get_attribute('data-evo-lesson-stage'),flush=True)
 page.locator('[data-evo-lesson-stage]').screenshot(path=out/(name+'-lesson.png'),animations='disabled')
 page.locator('[data-course-start-drills]').click()
 for k in range(2):
  state=page.evaluate("JSON.parse(localStorage.getItem('veyra_evolution_state_v2:local-preview-user'))").get('inProgressLesson')
  drill=state['lessonSnapshot']['drills'][k]
  uc=drill['acceptedUci'][0]
  print('DRILL',k,uc,flush=True)
  if k==0 and name=='better':
   assert uc=='f4e5'
   def move(u):
    for sq in (u[:2],u[2:4]):
     page.locator('svg.cm-chessboard rect[data-square="'+sq+'"]').first.click()
   page.wait_for_timeout(350)
   move('h2h3')
   page.locator('[data-wrong-square="h3"]').wait_for()
   page.get_by_role('button',name='נסה שוב מעמדת המקור').click()
   assert not page.locator('.wrong-mark').count()
   page.get_by_role('button',name='רמז 1 מתוך 2').click()
   page.locator('[data-hint-square="f4"]').wait_for()
   page.get_by_role('button',name='רמז 2 מתוך 2').click()
   page.locator('.arrow-layer polygon').wait_for()
   assert not page.locator('.hint-mark').count()
  for sq in (uc[:2],uc[2:4]):
   page.locator('svg.cm-chessboard rect[data-square="'+sq+'"]').first.click(force=True)
  page.locator('[data-correct-square="'+uc[2:4]+'"]').wait_for(timeout=15000)
  page.locator('[data-course-next-drill]').click()
 print('sparring',page.locator('[data-evo-lesson-stage]').get_attribute('data-evo-lesson-stage'),page.locator('[data-evo-lesson-stage] button').all_text_contents(),flush=True)
 def getpin():
  return page.evaluate("JSON.parse(localStorage.getItem('veyra_evolution_state_v2:local-preview-user')).inProgressLesson")
 def enter_archive():
  page.locator('[data-home-destination="archive"]').first.click()
 def board_move(uci):
  for square in (uci[:2],uci[2:4]):
   page.locator('svg.cm-chessboard rect[data-square="'+square+'"]').first.click(force=True)
 page.get_by_role('button',name='פתח משחק מלא מול המורה מעמדה זו ⚔️').click()
 playing=page.locator('.botgame-page');playing.wait_for()
 initial=getpin()
 assert playing.get_attribute('data-playing-bot')==initial['teacherBotId']
 assert playing.get_attribute('data-playing-fen')==initial['boardFen']
 board_move(initial['lessonSnapshot']['drills'][0]['acceptedUci'][0])
 page.wait_for_function("JSON.parse(localStorage.getItem('veyra_evolution_state_v2:local-preview-user')).inProgressLesson.courseBotGame.moves.length>=2",timeout=15000)
 reached=getpin()['courseBotGame']['reachedFen']
 playing.screenshot(path=out/(name+'-game.png'),animations='disabled')
 page.get_by_role('button',name='חזרה לקורסים').click()
 page.reload();enter_archive();page.locator('.vc-toggle').click();page.locator('[data-menu-page=courses]').locator('..').locator('summary').click();page.locator('[data-menu-page=courses]').click()
 page.locator('[data-evo-in-progress] button').click()
 page.get_by_role('button',name='פתח משחק מלא מול המורה מעמדה זו ⚔️').click()
 assert playing.get_attribute('data-playing-fen')==reached
 page.get_by_role('button',name='חזרה לקורסים').click()
 page.locator('[data-complete-practice]').click()
 page.locator('[data-course-lesson-done]').wait_for()
 fixture.games.extend(fixture.later)
 page.get_by_role('button',name='חזרה לארכיון',exact=True).click()
 page.locator('.vc-toggle').click();page.locator('[data-menu-page=dna]').click()
 page.get_by_role('button',name='יצירת / עדכון דוח DNA').click()
 target=2 if name=='pending' else 10
 page.wait_for_function("n=>JSON.parse(localStorage.getItem('veyra_evolution_state_v2:local-preview-user')).lessonFollowUps[0].trackedFingerprints.length===n",arg=target,timeout=55000)
 tracker=page.evaluate("JSON.parse(localStorage.getItem('veyra_evolution_state_v2:local-preview-user')).lessonFollowUps[0]")
 assert tracker['mistakeGamesCount']=={'better':1,'worse':8,'pending':0}[name],tracker
 page.locator('.vc-toggle').click();page.locator('[data-menu-page=courses]').locator('..').locator('summary').click();page.locator('[data-menu-page=courses]').click()
 status=page.locator('[data-course-tracker]').first
 assert ('סימן לשיפור' in status.inner_text())==(name=='better')
 status.scroll_into_view_if_needed()
 page.screenshot(path=out/(name+'-course-result.png'),animations='disabled')
 print('RESULT',json.dumps({'scenario':name,'baseline':[tracker['baselineMistakeGames'],tracker['baselineOpportunityGames']],'after':[tracker['mistakeGamesCount'],target],'improved':name=='better'},ensure_ascii=False),flush=True)
 fixture.owner='another-test-account';page.reload();enter_archive();page.locator('.vc-toggle').click();page.locator('[data-menu-page=courses]').locator('..').locator('summary').click();page.locator('[data-menu-page=courses]').click()
 assert page.locator('[data-evo-in-progress],[data-course-tracker],[data-personal-recommendation]').count()==0
 print('PASS isolated second account')
