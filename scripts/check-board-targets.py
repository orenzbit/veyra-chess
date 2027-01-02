"""Exercise actual input, locked input and read-only diagrams on the local preview."""
from review_profile import open_review,sync_playwright
import os
with sync_playwright() as api:
    b=api.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'))
    for width in (1080,390):
        p=open_review(b,width,844,'puzzles')
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.locator('#ptab-mate').click()
        p.get_by_role('button',name='מט ב־5',exact=True).click()
        p.locator('[data-remaining="5"]').wait_for()
        def select(square,host='.lesson-stage'):
            target=p.locator(host+' svg.cm-chessboard rect[data-square="'+square+'"]').first
            if width<600:target.tap(force=True)
            else:target.click(force=True)
        select('g7')
        p.locator('.lesson-stage [data-destination=g5]').wait_for()
        select('g5')
        assert p.locator('.lesson-stage [data-destination]').count()==0
        p.evaluate("""()=>{
          const host=document.createElement('div');
          host.id='inspect';
          Object.assign(host.style,{position:'fixed',top:0,left:0,width:'320px',zIndex:9999});
          document.body.append(host);
          window.sample=new ChessBoardLib.Chessboard(host,{position:'4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1',
            assetsUrl:'/vendor/cm-chessboard/',style:{pieces:{file:'pieces/standard.svg'}}})
        }""")
        select('e4','#inspect')
        p.locator('#inspect [data-destination=d5][data-kind=capture]').wait_for()
        assert p.locator('#inspect [data-kind=move]').count()==1
        select('d5','#inspect')
        assert p.locator('#inspect [data-destination]').count()==0
        assert p.evaluate("sample.getPiece('e4')==='wp'&&sample.getPiece('d5')==='bp'")
        p.evaluate("""async()=>{
          await sample.setPosition('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2');
          sample.enableMoveInput(()=>true,'w');
        }""")
        select('e5','#inspect')
        p.locator('#inspect [data-destination=d6][data-kind=capture]').wait_for()
        p.evaluate("sample.cancelMoveInput()")
        assert not p.locator('#inspect [data-destination]').count()
        p.evaluate("sample.destroy()")
        assert not errors,errors
        print('PASS mate, read-only, capture, en passant, cancel',width,flush=True)
        p.context.close()
    b.close()
