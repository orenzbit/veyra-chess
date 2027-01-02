"""Run against the built local preview using the project's Chromium fixture."""
from review_profile import open_review,sync_playwright
import os
with sync_playwright() as api:
    browser=api.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'))
    for width,height in [(1080,800),(390,844)]:
        page=open_review(browser,width,height,'puzzles')
        page.emulate_media(reduced_motion='no-preference')
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.locator('#ptab-mate').click()
        page.get_by_role('button',name='מט ב־5',exact=True).click()
        stage=page.locator('[data-remaining="5"]')
        stage.wait_for()
        page.wait_for_timeout(700)
        page.evaluate("""()=>{
          const proto=ChessBoardLib.Chessboard.prototype;
          window.log=[];window.seen=new Set();
          for(const name of ['setPosition','movePiece','destroy','setOrientation']){
            const f=proto[name];proto[name]=function(...args){
              seen.add(this);
              log.push([name,performance.now(),args[0],args[1]]);
              return f.apply(this,args)
            }
          }
        }""")
        for n in range(int(os.getenv('ROUNDS','5'))):
            page.evaluate("""()=>{
              log.length=0;window.rootBoard=document.querySelector('.lesson-stage svg.cm-chessboard');
              window.track=[];window.tracing=true;
              function sample(){
                const k=rootBoard.querySelector('use[href$="#wk"],use[*|href$="#wk"]');
                if(k)track.push(k.getBoundingClientRect().y);
                if(tracing)requestAnimationFrame(sample)
              }sample()
            }""")
            def square(s):return page.locator('.lesson-stage svg.cm-chessboard rect[data-square="'+s+'"]').first
            if n%2==1:
                a,b=[square(s).bounding_box() for s in ('g7','g5')]
                page.mouse.move(a['x']+a['width']/2,a['y']+a['height']/2)
                page.mouse.down()
                page.mouse.move(b['x']+b['width']/2,b['y']+b['height']/2,steps=7)
                page.mouse.up()
            else:
                for sq in ('g7','g5'):
                    if width<600:square(sq).tap(force=True)
                    else:square(sq).click(force=True)
            page.locator('[data-state=question][data-remaining="4"]').wait_for()
            page.wait_for_timeout(510)
            page.evaluate("tracing=false")
            data=page.evaluate("""()=>({log,track,count:seen.size,same:rootBoard===document.querySelector('.lesson-stage svg.cm-chessboard')})""")
            trace=[e[2].split()[0] for e in data['log'] if e[0]=='setPosition']
            path=data['track']
            print(width,n,data['count'],data['same'],trace,len(path),round(path[0]-path[-1],1),sum(y>x+1 for x,y in zip(path,path[1:])),flush=True)
            assert data['same'] and data['count']==1 and not errors,errors
            assert len(path)>3 and path[0]-path[-1]>18 and all(y<=x+1 for x,y in zip(path,path[1:])), 'Reversed white king motion'
            assert len(trace)==len(set(trace)) and len(trace)<=2
            if n+1<int(os.getenv('ROUNDS','5')):
                page.get_by_role("button",name="חזרה לדוגמה",exact=True).click()
                page.wait_for_timeout(600)
        page.context.close()
    browser.close()
