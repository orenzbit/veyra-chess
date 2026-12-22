from review_profile import *
with sync_playwright() as a:
    b=a.chromium.launch(executable_path='/usr/bin/chromium')
    for width,height in [(1024,576),(390,844)]:
        p=open_review(b,width,height)
        load(p,'[White "Alfa"]\n[Black "Beta"]\n\n1. f3 e5 2. g4 Qh4# 0-1')
        p.wait_for_timeout(350)
        board=p.locator('.board-col div.board')
        rect=board.bounding_box()
        print(width,rect,flush=True)
        assert rect['y']>=0 and rect['y']+rect['height']<=height
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        stats=run(p)
        assert len(stats['labels'])==4
        chart=p.locator('.coach-card input[type=range]')
        initial=board.get_attribute('data-position')
        chart.press('End')
        p.locator('.move-item.selected').filter(has_text='Qh4').wait_for()
        assert 'שחור נתן מט' in chart.get_attribute('aria-valuetext')
        assert 'מט' in p.locator('.coach-header').inner_text()
        assert p.locator('.eval-panel > span').inner_text()=='0.0%'
        assert board.get_attribute('data-position')!=initial
        assert p.locator('.position-data input').input_value()==board.get_attribute('data-position')
        chart.press('Home')
        assert board.get_attribute('data-position')==initial
        plot=p.locator('.coach-card .chart-plot')
        if width<600:
            plot.tap(position={'x':plot.bounding_box()['width']-3,'y':15})
            assert 'Qh4' in p.locator('.move-item.selected').inner_text()
            p.get_by_text('חזרה לציר ההערכה',exact=True).click()
        else: chart.press('ArrowRight')
        assert chart.input_value()==('3' if width<600 else '1')
        summary=p.get_by_role('button',name='סיכום Review',exact=True)
        summary.click()
        dialog=p.locator('dialog.review-summary')
        assert 'Alfa' in dialog.inner_text() and 'Beta' in dialog.inner_text()
        dialog.evaluate('d=>d.scrollTop=d.scrollHeight')
        assert dialog.get_by_text('סגור',exact=True).bounding_box()['y']>0
        p.keyboard.press('Escape')
        dialog.wait_for(state='hidden')
        assert summary.evaluate('b=>document.activeElement===b')
        summary.click()
        summaryPlot=dialog.locator('.chart-plot')
        pos={'x':int(summaryPlot.bounding_box()['width']*.75),'y':30}
        if width>=600:
            before=board.get_attribute('data-position')
            summaryPlot.hover(position=pos)
            assert 'מט ב־1 לשחור' in summaryPlot.locator('.chart-tip').inner_text()
            assert before==board.get_attribute('data-position')
            summaryPlot.click(position=pos)
        else: summaryPlot.tap(position=pos)
        dialog.wait_for(state='hidden')
        assert 'מט ב־1 לשחור' in p.locator('.score-pill').inner_text()
        assert p.locator('.move-item.selected').get_attribute('aria-current')=='step'
        assert 'g4' in p.locator('.move-item.selected').inner_text()
        p.get_by_text('חזרה לציר ההערכה',exact=True).click()
        summary.click()
        dialog.locator('input[type=range]').press('Home')
        dialog.get_by_text('הצג על הלוח').click()
        p.wait_for_timeout(200)
        assert board.get_attribute('data-position')==initial
        assert p.locator('.review-anchor').evaluate('a=>a===document.activeElement')
        p.locator('.move-item').nth(2).click()
        assert chart.input_value()=='2'
        p.wait_for_timeout(250)
        p.screenshot(path=f'/workspace/scratch/logs/review-{width}.png')
        print('PASS',width,flush=True)
        p.context.close()
    b.close()
