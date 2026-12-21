"""Render the offline sample with its own controls. No X session is used."""
import json
from playwright.sync_api import expect
from launch import base, browser

version = json.loads((base/'ReplyLens/manifest.json').read_text(encoding='utf-8'))['version']
with browser() as (ctx, url):
    page = ctx.new_page()
    page.set_viewport_size({'width': 1180, 'height': 840})
    page.goto((base/f'outputs/ReplyLens-Demo-{version}.html').as_uri())
    page.locator('#promo').check()
    page.locator('#done').check()
    page.locator('#likes').check()
    expect(page.locator('#count')).to_have_text('4 hidden')
    expect(page.locator('[data-rl-ui=counter]')).to_have_text('Hidden 4 / 7')
    page.mouse.move(10,10)
    rects = page.locator('article:visible').evaluate_all("""els=>els.map(e=>[e.getBoundingClientRect().top,e.querySelector('[data-testid=like]')?.innerText]).sort((a,b)=>a[0]-b[0])""")
    assert [item[1] for item in rects[1:]] == ['126 likes','41 likes','37 likes'], rects
    page.screenshot(path=str(base/'assets/replies.png'),clip={'x':10,'y':90,'width':1160,'height':670},animations='disabled')
    page.locator('[data-rl-ui=counter]').click()
    expect(page.locator('[data-rl-ui=result]')).to_have_count(4)
    page.locator('dialog').screenshot(path=str(base/'assets/hidden.png'),animations='disabled')
    page.locator('[data-rl-ui=close]').click()
    for path in ['popup.html','history.html','privacy.html']:
        page.goto(url+path)
        assert page.locator('html').get_attribute('lang')=='en'
        assert not any('\u4e00'<=x<='\u9fff' for x in page.locator('body').inner_text())
    print('Verified English pages and rendered synthetic examples.')
