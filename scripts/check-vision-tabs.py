from playwright.sync_api import sync_playwright
from pathlib import Path
from course_fixture import CourseArchive
import os, tempfile, json
root=Path(os.environ.get('VEYRA_REACT_UMD','artifacts/react-umd'))
tmp=tempfile.TemporaryDirectory(); fixture=Path(tmp.name)/'empty.json'; fixture.write_text('{"games":[],"later":[]}')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 for width in [390]:
  c=b.new_context(service_workers='block',viewport={'width':width,'height':850})
  CourseArchive(fixture).install(c)
  for lib in ['react','react-dom']:
   f=root/lib/'umd'/(lib+'.production.min.js')
   c.route('https://cdnjs.cloudflare.com/ajax/libs/'+lib+'/**',lambda r,req,f=f:r.fulfill(content_type='text/javascript',body=f.read_bytes()))
  c.add_init_script("localStorage.setItem('tabia_onboarding_seen','1')")
  page=c.new_page();page.set_default_timeout(4500)
  page.on('pageerror',lambda e:print('PAGE ERROR',str(e)[:180]))
  page.goto('http://127.0.0.1:4183/')
  page.locator('[data-home-destination="blindfold"]').first.click()
  page.locator('.vsn').wait_for()
  other=c.new_page()
  other.goto('http://127.0.0.1:4183/')
  other.locator('[data-home-destination="blindfold"]').first.click()
  other.locator('.vsn').wait_for()
  page.locator('.vsn .vboard button').first.click()
  page.wait_for_function("Object.keys(localStorage).some(k=>k.startsWith('veyra.vision.v1.') && JSON.parse(localStorage[k]).r.count===1)")
  other.locator('.vsn .vboard button').last.click()
  other.locator('.vsn [role=alert]').wait_for(timeout=2500)
  assert 'בלשונית אחרת' in other.locator('.vsn [role=alert]').inner_text()
  print('PASS conflict')
  other.reload()
  other.locator('[data-home-destination="blindfold"]').first.click()
  other.locator('.vsn .vboard').wait_for()
  assert other.locator('.vsn .coach-header strong').inner_text()==page.locator('.vsn .coach-header strong').inner_text()
  print('PASS restore')
