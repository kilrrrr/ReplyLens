from pathlib import Path
import os,sys,contextlib,tempfile
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parent.parent
d=(base/'ReplyLens').resolve()
if (Path.home()/'AppData/Local/ms-playwright').exists():
    os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH',str(Path.home()/'AppData/Local/ms-playwright'))
os.environ['TMP']=os.environ['TEMP']=tempfile.tempdir=str(Path(__file__).resolve().parent)
@contextlib.contextmanager
def browser():
    with sync_playwright() as p:
        ctx=p.chromium.launch_persistent_context('',channel='chromium',headless=True,args=['--disable-crashpad-for-testing','--disable-crash-reporter',f'--disable-extensions-except={d}',f'--load-extension={d}','--disable-background-networking','--no-first-run'],timeout=15000)
        ctx.set_default_timeout(3500)
        tab=ctx.pages[0]
        tab.goto('chrome://extensions')
        tab.locator('extensions-item').first.wait_for(state='attached')
        uid=tab.locator('extensions-item').first.get_attribute('id')
        print('Extension loaded',uid,flush=True)
        tab.close()
        try: yield ctx,'chrome-extension://'+uid+'/'
        finally:ctx.close()
if __name__=='__main__':
    with browser() as (ctx,url):
        t=ctx.new_page()
        t.on('pageerror',lambda e:print('ERROR',e))
        t.set_viewport_size({'width':360,'height':600})
        t.goto(url+'popup.html')
        t.wait_for_timeout(180)
        print(t.title(), t.evaluate("document.documentElement.scrollHeight"),t.evaluate("document.body.getBoundingClientRect().height"))
