"""Run against scripts/local-preview.mjs on 4181 with React 18.2 UMD fixtures."""
import json, os, time, statistics
from pathlib import Path
from playwright.sync_api import sync_playwright
def open_review(browser, width, height, destination="review"):
    base="http://127.0.0.1:"+os.environ.get("REVIEW_PORT","4181")+"/"
    context=browser.new_context(viewport=dict(width=width,height=height),has_touch=width<600,service_workers='block',reduced_motion='reduce')
    def local(route):
        url=route.request.url
        if url.startswith(base): return route.continue_()
        if url.startswith('https://cdnjs.cloudflare.com/ajax/libs/react'):
            name='react-dom' if 'react-dom/' in url else 'react'
            return route.fulfill(path=str(Path(os.environ['REACT_UMD_DIR'])/name/'umd'/(name+'.production.min.js')),content_type='application/javascript')
        route.abort()
    context.route('**/*', local)
    context.add_init_script("""localStorage.setItem('tabia_onboarding_seen','1');
    const Native=Worker;
    window.Worker=class extends Native {
      postMessage(r,...args){
        if(r.afterFen && window.stats && !window.stats.elapsed){
          const t=performance.now(), sample=window.stats;
          const end=e=>{if(e.data.id===r.id){
            sample.intervals.push([t,performance.now()]); sample.plies++;
            this.removeEventListener('message',end,true)
          }};
          this.addEventListener('message',end,true);
        }
        super.postMessage(r,...args)
      }
    }""")
    p=context.new_page()
    p.set_default_timeout(10000)
    p.on('pageerror',lambda e:print('ERROR',str(e),flush=True))
    p.goto(base)
    if destination=="puzzles":
        p.locator('[data-home-destination="puzzles"]').first.click()
        return p
    p.locator('[data-home-destination="archive"]').first.click()
    p.locator('.vc-toggle').click()
    btn=p.locator(f'[data-menu-page={destination}]')
    if not btn.is_visible(): btn.locator('..').locator('summary').click()
    btn.click()
    return p

def load(p,pgn):
    p.get_by_placeholder('הדבק PGN כאן').fill(pgn)
    p.get_by_role('button',name='טען משחק',exact=True).click()
    p.locator('.move-item').first.wait_for()

def run(p):
    p.evaluate("""()=>{
      performance.clearResourceTimings();
      window.stats={intervals:[],plies:0};
      const s=stats;
      const watch=new MutationObserver(()=>{
        if(document.body.innerText.includes('הניתוח הסתיים.')){
          watch.disconnect(); s.elapsed=performance.now()-s.start;
          requestAnimationFrame(()=>requestAnimationFrame(()=>s.paint=performance.now()-s.start-s.elapsed))
        }
      });
      watch.observe(document.body,{subtree:true,childList:true,characterData:true});
      const b=[...document.querySelectorAll('button')].find(x=>x.innerText==='נתח משחק');
      s.start=performance.now(); b.click()
    }""")
    p.wait_for_function('window.stats.paint!=null',timeout=180000)
    p.wait_for_timeout(150)
    return p.evaluate("""()=>{
      const res=performance.getEntriesByType('resource').filter(r=>r.startTime>=window.stats.start);
      const ms=re=>res.filter(r=>re.test(r.name)).reduce((n,r)=>n+r.duration,0);
      const {intervals,...stats}=window.stats;
      let last=stats.start;
      stats.worker=0;
      for (const [t,end] of intervals.sort((a,b)=>a[0]-b[0])){
        stats.worker+=Math.max(0, Math.min(end,stats.start+stats.elapsed)-Math.max(last,t));
        last=Math.max(last,end);
      }
      return {...stats, residual:stats.elapsed-stats.worker, asset:ms(/openings.json/), mockSave:ms(/api\\/auth/),
         labels:Array.from(document.querySelectorAll('.move-item [data-class]')).map(x=>x.dataset.class)}
    }""")
if __name__=='__main__':
    with sync_playwright() as a:
        browser=a.chromium.launch(executable_path='/usr/bin/chromium')
        long=os.getenv('LONG')
        for w,h in ([(1024,576)] if long else [(1024,576),(390,844)]):
            p=open_review(browser,w,h)
            for g in [Path('scripts/fixtures/review-benchmark/synthetic135.pgn').read_text()] if long else ['1. e4 Nf6 2. e5 Nd5 3. Nf3 Nc6 *','1. f3 e5 2. g4 Qh4# 0-1']:
                rows=[]
                for _ in range(5):
                    load(p,g)
                    rows.append(run(p))
                    if long and len(rows)==5 and os.environ.get('REVIEW_CAPTURE'):
                        p.get_by_role('button',name='סיכום Review',exact=True).click()
                        p.locator('.review-summary input').press('PageUp')
                        p.screenshot(path=os.environ['REVIEW_CAPTURE'])
                print(json.dumps(dict(width=w,game=g,runs=rows,ms={k:[round(statistics.median(x[k] for x in rows),2),round(max(x[k] for x in rows),2)] for k in ['elapsed','worker','residual','paint','asset','mockSave']})),flush=True)
            p.context.close()
        browser.close()

def check_controls(page):
    """Catch classic unstyled browser buttons on the screen under test."""
    defaults=page.locator("button:visible,select:visible").evaluate_all("""els=>els.filter(el=>{
      const css=getComputedStyle(el);
      return css.borderStyle==='outset'||css.backgroundColor==='rgb(239, 239, 239)'||
        css.backgroundColor==='rgb(107, 107, 107)';
    }).map(el=>el.innerText.slice(0,50))""")
    assert not defaults,defaults
