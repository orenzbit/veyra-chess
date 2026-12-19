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
 page.on('pageerror',lambda e:print('PAGE ERROR',str(e)[:250],flush=True))
 page.goto(os.environ.get('VEYRA_PREVIEW','http://127.0.0.1:4181'));page.locator('[data-home-destination="archive"]').first.click()
 page.locator('.vc-toggle').click();page.locator('[data-menu-page=dna]').click()
 page.locator('.archive-input-wrap input').fill('localcourse')
 page.locator('[data-dna-count-input=blitz]').fill('30')
 page.get_by_role('button',name='יצירת / עדכון דוח DNA').click()
 try:page.locator('[data-dna-recommendation]').wait_for(timeout=45000)
 except: print(page.locator('.dna-status').inner_text(),page.locator('.dna-error').all_text_contents(),fixture.counter,flush=True);raise
 print('SAVED',len(fixture.states[fixture.owner]['courseGames']),page.locator('[data-dna-recommendation]').inner_text(),flush=True)

 before=page.locator('.dna-report-meta').first.inner_text()
 saved=fixture.saved_reports[fixture.owner]
 def fail(route):
  req=route.request
  if req.method=='POST' and req.post_data_json.get('action')=='save-report':
   return route.fulfill(status=503,json={'ok':False})
  return route.fallback()
 c.route('**/api/chess-dna*',fail)
 page.get_by_role('button',name='יצירת / עדכון דוח DNA').click()
 page.locator('.dna-error').wait_for(timeout=45000)
 assert 'שמירת דוח' in page.locator('.dna-error').inner_text()
 assert before==page.locator('.dna-report-meta').first.inner_text()
 assert saved==fixture.saved_reports[fixture.owner]
 c.unroute('**/api/chess-dna*',fail)
 page.get_by_role('button',name='ניסיון נוסף לסריקת DNA').click()
 page.locator('.dna-status').filter(has_text='הדוח נשמר בשרת').wait_for(timeout=45000)
 assert saved!=fixture.saved_reports[fixture.owner]
 print('PASS save failure preserved previous report and retry replaced it')
 b.close()
