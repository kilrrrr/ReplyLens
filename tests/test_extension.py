# Isolated Chromium. All https requests are fulfilled locally by the fixture.
from launch import browser, base
from playwright.sync_api import expect
import json
expect.set_options(timeout=2200)
def post(i,who='reader',text='普通留言',badge='',quote=False,root=False):
    a=f'<a href="/{who}/status/{i}"><time>1h</time></a>'
    b=f'<svg data-testid="icon-verified" style="color:{badge};fill:currentColor"><path/></svg>' if badge else ''
    quoted='<div role="link"><div data-testid="User-Name"><svg data-testid="icon-verified" style="color:rgb(29,155,240)"></svg></div><div data-testid="tweetText">你是个白痴</div><a href="/quote/status/888"><time>no</time></a></div>' if quote else ''
    return f'''<div data-testid="cellInnerDiv" id="x{i}"><article data-testid="tweet">
    <div data-testid="User-Name"><a href="/{who}">{who}</a>{b}{"" if root else a}</div>
    <div data-testid="tweetText">{text}</div>{quoted}{a if root else ""}
    <div role="group"><button data-testid="reply">Reply</button></div>
    </article></div>'''
def doc():
    rows=[post(80),post(100,'author','主帖',quote=True,root=True),post(101,'blue','有数据来源吗？','#1d9bf0'),post(102,'plain','不同意',quote=True),
          post(103,'blue2','你就是个白痴','#1d9bf0'),post(104,'me','自己的回复'),post(105,'business','金色','#ffd700'),post(106,'grey','灰色','#848e96'),
          post(107,'ads','免费进群','#1d9bf0'),post(108,'more','AI 视频教程','#1d9bf0')]
    return '''<!DOCTYPE html><meta charset="utf-8"><title>Local fixture</title>
    <style>body{font:15px Arial;color:#26394c;margin:0 auto;max-width:590px}article{padding:8px 18px;border-bottom:1px solid #ddd}svg{width:16px;height:16px}div[role=group]{display:flex;justify-content:space-between}a{color:#333}</style>
    <a data-testid="AppTabBar_Profile_Link" href="/Me">@Me</a>
    <main><div data-testid="primaryColumn"><section role="region"><div id="list" data-testid="placementTracking">''' + ''.join(rows)+'''</div>
    <button data-testid="tweetButtonInline">inline send</button></section></div></main>'''
def run():
  with browser() as (ctx,url):
    failures=[]
    def err(e):
        failures.append(str(e));print('ERROR:',str(e),flush=True)
    def watch(p):
        p.on('pageerror',err)
        p.on('console',lambda msg:err(msg.text) if msg.type=='error' else None)
    ctx.on('page',watch)
    ctx.route('https://**/*',lambda r:r.fulfill(body=doc(),content_type='text/html; charset=utf-8') if r.request.is_navigation_request() else r.abort())
    cfg=ctx.new_page()
    cfg.goto(url+'popup.html')
    page=ctx.new_page()
    page.goto('https://x.com/author/status/100')
    loc=page.locator
    def flush(): page.wait_for_timeout(210)
    def toggle(key,state):
        cfg.bring_to_front()
        if key in ('sort','likes'):
            cfg.locator('#'+(key if state else 'native')).check()
        else:cfg.locator('#'+key).set_checked(state)
        page.bring_to_front()
        flush()
    def hidden(i,x=True):
        a=loc(f'#x{i} article')
        if x:
            expect(a).to_be_hidden()
            assert loc(f'#x{i} article[data-rl-hidden]').count()==1
        else: expect(a).to_be_visible()
    def marks(): return cfg.evaluate('async()=>await chrome.storage.local.get(null)')
    def act(i,tag): loc(f'#x{i} [data-rl-ui="{tag}"]').click();flush()
    def inspect_hidden(i,undo=False):
        loc('[data-rl-ui=counter]').click()
        result=loc(f'[data-rl-ui=result][data-rl-id="{i}"]')
        expect(result).to_be_visible()
        if undo:
            result.locator('[data-rl-ui=mark-result]').click()
            flush()
        loc('[data-rl-ui=close]').click()
        flush()
    def switch(name):
        page.evaluate('u=>document.querySelector("[data-testid=AppTabBar_Profile_Link]").href="/"+u',name);flush()
    def modal(i):
        loc(f'#x{i} [data-testid=reply]').click()
        page.evaluate("""()=>document.body.insertAdjacentHTML('beforeend','<div role="dialog"><div data-testid="tweetTextarea_0"></div><button data-testid="tweetButton">发送</button></div>')""")
        flush()
    def remove_modal(): page.evaluate("""document.querySelector('[role=dialog]').remove()""")
    def send(msg):
        loc('[data-testid=tweetButton]').click()
        remove_modal()
        page.evaluate("""msg=>document.body.insertAdjacentHTML('beforeend','<div data-testid="toast">'+msg+'</div>')""",msg)
        flush()
        page.evaluate('document.querySelector("[data-testid=toast]").remove()')
        flush()
    expect(loc('[data-rl-ui=bar]')).to_be_visible()
    hidden(103); hidden(101,False);hidden(102,False);hidden(100,False);hidden(80,False)
    print('OK focal post with embedded quote, parent, normal disagreement, default abuse',flush=True)
    loc('[data-rl-ui=chip]').first.click();flush()
    for i in [102,103,105,106]:hidden(i)
    for i in [80,100,101,104,107,108]:hidden(i,False)
    inspect_hidden(102);hidden(102)
    expect(loc('[data-rl-ui=fold]')).to_have_count(0)
    print('OK badge colors, quoted badge exclusion, self, separate hidden list',flush=True)
    toggle('promo',True);hidden(107)
    cfg.locator('#keywords').fill('教程，交易');flush(); hidden(108)
    toggle('own',True);hidden(104)
    toggle('own',False);hidden(104,False)
    toggle('enabled',False);hidden(102,False);hidden(103,False);hidden(107,False)
    toggle('enabled',True);hidden(102)
    cfg.reload();expect(cfg.locator('#blue')).to_be_checked()
    toggle('blue',False);toggle('done',True)
    print('OK popup controls, keywords, ads, own, master and persistence',flush=True)
    act(101,'mark');hidden(101)
    switch('another');hidden(101,False)
    switch('me');hidden(101)
    inspect_hidden(101,True);hidden(101,False)
    modal(101);remove_modal();flush();hidden(101,False)
    modal(101);send('Your post was not sent. Try again.');hidden(101,False)
    modal(101);send('你的回复已发送。');hidden(101)
    assert marks()['reply:me:101']
    modal(102);send('Your post was sent. <a href="/Me/status/9999">View</a>');hidden(102)
    print('OK manual mark/undo, account isolation, cancel, failure, sent in two languages',flush=True)
    page.reload();hidden(102);hidden(101)
    page.evaluate('s=>document.getElementById("list").insertAdjacentHTML("beforeend",s)',post(109,'last','You are an idiot!'))
    hidden(109)
    page.evaluate('s=>document.getElementById("list").insertAdjacentHTML("beforeend",s)',post(115,'other','蠢货').replace('<a href="/other/status/115"><time>1h</time></a>','<a href="/other/status/115/analytics">Views</a>'))
    hidden(115)
    page.evaluate('document.querySelector("#x100").remove()')
    page.evaluate('s=>document.getElementById("list").insertAdjacentHTML("beforeend",s)',post(110,'last','蠢货'))
    hidden(110);hidden(80,False)
    page.evaluate('document.querySelector("#x110 [data-testid=tweetText]").textContent="纠正后"')
    hidden(110,False)
    page.evaluate("history.pushState({},'','/plain/status/102')")
    flush();page.wait_for_timeout(750)
    hidden(102,False);hidden(101,False)
    expect(loc('#x102 [data-rl-ui=bar]')).to_be_visible()
    page.evaluate("history.pushState({},'','/home')")
    page.wait_for_timeout(900)
    hidden(101,False);hidden(103,False)
    toggle('home',True)
    hidden(101);hidden(102);hidden(103,False);hidden(107,False)
    page.evaluate("history.pushState({},'','/explore')")
    page.wait_for_timeout(900)
    hidden(101,False)
    print('OK reload, new replies, virtual scrolling, SPA navigation and home isolation',flush=True)
    page.goto('https://x.com/author/status/100')
    expect(loc('[data-rl-ui=bar]')).to_be_visible()
    loc('[data-testid=tweetButtonInline]').click()
    page.evaluate("""document.body.insertAdjacentHTML('beforeend','<div data-testid="toast">Your reply was sent.</div>')""")
    flush()
    assert marks()['reply:me:100']
    hidden(100,False)
    history=ctx.new_page()
    history.on('dialog',lambda d:d.accept())
    history.goto(url+'history.html#me')
    expect(history.locator('#account')).to_have_value('@me')
    history.locator('#files').set_input_files({'name':'tweets.js','mimeType':'text/javascript','buffer':b'window.YTD.tweets.part0 = [{"tweet":{"in_reply_to_status_id_str":"105","full_text":"SECRET"}}];'})
    expect(history.locator('#result')).to_contain_text('Import complete')
    hidden(105)
    assert 'SECRET' not in json.dumps(marks())
    inspect_hidden(105,True);hidden(105,False)
    history.locator('#clear').click();flush();hidden(101,False);hidden(102,False)
    assert not any(k.startswith(('archive:','reply:')) for k in marks())
    history.locator('#auto').uncheck();flush()
    modal(101);send('Your post was sent.');hidden(101,False)
    print('OK inline compose, archive merge, data minimization, undo, clear, auto off',flush=True)
    # X may expose only semantic HTML on an article, its timestamp and the badge.
    page.evaluate("""() => {
      const main=document.querySelector("main");
      main.querySelectorAll("article").forEach(a=>{a.removeAttribute('data-testid');a.setAttribute('role','article')});
      main.querySelectorAll('time').forEach(t=>t.replaceWith(t.textContent));
      main.querySelectorAll('[data-testid="tweetText"]').forEach(t=>{
        t.removeAttribute('data-testid'); t.lang='zh';t.dir='auto';
      });
      main.querySelectorAll('[data-testid="User-Name"]').forEach(x=>x.removeAttribute('data-testid'));
      main.querySelectorAll('[data-testid="icon-verified"]').forEach(s=>{
        const outside=document.createElement('button');outside.setAttribute('aria-label','认证账号');
        s.removeAttribute('data-testid');s.replaceWith(outside);outside.append(s);
      });
      const prof=document.querySelector('[data-testid=AppTabBar_Profile_Link]');
      const nav=document.createElement('nav');prof.replaceWith(nav);nav.append(prof);
      prof.removeAttribute('data-testid');prof.setAttribute('aria-label','个人资料');
    }""")
    flush();toggle('blue',True)
    expect(loc('#x100 [data-rl-ui=bar]')).to_be_visible()
    hidden(101,False);hidden(102);hidden(103);hidden(104,False)
    expect(loc('#x101 [data-rl-ui=mark]')).to_be_visible()
    print('OK semantic markup, non-time permalinks, nested badges and profile link',flush=True)
    page.evaluate("""() => {
      for (const [id,kind] of [[101,'premium'],[103,'premium'],[105,'business']]) {
        const a=document.querySelector('#x'+id+' article');
        const parent=a.parentElement;
        parent.setAttribute('role','link');
        const time=a.querySelector('a[href*="/status/"]');
        parent.dataset.href=time.pathname;
        time.remove();
        a.querySelector('svg').outerHTML='<svg><use href="#icon-verified-'+kind+'-color"></use></svg>';
        const text=a.querySelector('div[lang]');
        text.removeAttribute('lang');text.className='whitespace-pre-wrap';
        const reply=a.querySelector('[data-testid="reply"]');
        reply.removeAttribute('data-testid');reply.dataset.engagementAction='reply';
      }
    }""")
    flush()
    hidden(101,False);hidden(103);hidden(105)
    cfg.locator('#keywords').fill('数据来源');flush();hidden(101)
    cfg.locator('#keywords').fill('');flush();hidden(101,False)
    history.locator('#auto').check();flush()
    loc('#x101 [data-engagement-action=reply]').click()
    page.evaluate("""()=>document.body.insertAdjacentHTML('beforeend','<div role="dialog"><div contenteditable="true" role="textbox"></div><button>回复</button></div>')""")
    flush()
    loc('[role=dialog] button').click();remove_modal()
    page.evaluate("""document.body.insertAdjacentHTML('beforeend','<div data-slot="toast">回复已发送</div>')""")
    flush()
    assert marks().get('reply:me:101') is True
    hidden(101)
    print('OK sprite badges, translated body, linked article wrappers and reply receipts',flush=True)
    toggle('blue',False); toggle('own',False);toggle('sort',True)
    page.goto('https://x.com/author/status/200')
    def metric(i,author,v,kind='label',**kwargs):
        html=post(i,author,**kwargs)
        if v is None:return html
        data = f'<div role="group" aria-label="Views: {v}">{v}</div>' if kind=='label' else f'<a href="/{author}/status/{i}/analytics">{v}</a>'
        return html.replace('>Reply</button>','>Reply</button><span>330/h</span>'+data)
    def branch(*rows):
        return '<div role="listitem">'+''.join(rows)+'</div>'
    group1=branch(metric(202,'reader','185'),metric(203,'Me','12'),metric(204,'other','9,000'))
    group2=branch(metric(205,'reader','9'),metric(206,'other','1.2万','analytics'))
    group3=branch(metric(207,'unknown',None))
    group4=branch(metric(208,'other','888,888',text='你是个白痴'))
    ad=branch(metric(210,'seller','199999').replace('</article>','<a href="https://example.org">来自 example.org 的广告</a></article>'))
    body=branch(post(200,'author','主帖',root=True))+branch(metric(201,'Me','800'))+ad+group1+group2+group3+group4
    page.evaluate('html=>document.querySelector("#list").innerHTML=html',body)
    flush()
    for i in [202,203,204,208]:hidden(i)
    for i in [200,201,205,206,207]:hidden(i,False)
    expect(loc('[data-rl-ui=counter]')).to_have_text('Hidden 4 / 8')
    assert loc('[data-rl-ui=fold]').count()==0
    def ranking(ids):
        expect(loc('dialog')).to_have_count(0)
        rects=page.evaluate("""()=>[...document.querySelectorAll('#list article:not([data-rl-hidden])')]
          .map(n=>[Number(n.parentElement.id.slice(1)),n.getBoundingClientRect().top,n.getBoundingClientRect().bottom])
          .filter(x=>x[0]!==200).sort((a,b)=>a[1]-b[1])""")
        assert [r[0] for r in rects]==ids,(ids,rects)
        for a,b in zip(rects,rects[1:]):assert abs(b[1]-a[2])<1,(a,b)
    # The 12,000 views on follow-up 206 cannot outrank conversation 201.
    ranking([201,205,206,207])
    loc('[data-rl-ui=sort]').click()
    ranking([201,205,206,207])
    loc('[data-rl-ui=sort]').click()
    ranking([201,205,206,207])
    act(206,'mark');ranking([201,207])
    inspect_hidden(206,True)
    ranking([201,205,206,207])
    page.evaluate("document.querySelector('#x206 article').style.paddingBottom='100px'")
    flush();ranking([201,205,206,207])
    page.evaluate("document.querySelector('#x202').parentNode.remove()")
    page.evaluate("document.querySelector('#x201').parentNode.remove()")
    flush()
    expect(loc('[data-rl-ui=counter]')).to_have_text('Hidden 4 / 8')
    page.evaluate('html=>document.querySelector("#list").insertAdjacentHTML("beforeend",html)',group1+group3)
    flush()
    expect(loc('[data-rl-ui=counter]')).to_have_text('Hidden 4 / 8')
    ranking([205,206,207])
    page.evaluate('document.querySelector("#x205 [aria-label]").setAttribute("aria-label","Views: 23,000")')
    flush();ranking([205,206,207])
    loc('[data-rl-ui=sort]').click()
    loc('[data-rl-ui=sort]').click()
    flush();ranking([205,206,207])
    toggle('done',False)
    for i in [202,203,204,205,206]:hidden(i,False)
    toggle('done',True);switch('someone');hidden(202,False);switch('me');hidden(202)
    print('OK conversation detection, no adjacent bleed, views, hidden exclusion, mark/undo, recycled and duplicate IDs',flush=True)
    # Two original comments and their own replies. The tied 33s used to
    # cause a false pairing even with all filters off and zero hidden rows.
    for k in ['blue','rude','own','done','promo','sort']:toggle(k,False)
    page.set_viewport_size({'width':900,'height':600})
    root200=branch(post(200,'author','主帖',root=True))
    aa=metric(220,'first','33',text='How long does it take?')
    ab=metric(221,'Me','26',text='About two hours.')
    ba=metric(222,'second','36',text='What is your setup?')
    bb=metric(223,'Me','33',text='I can share it later.')
    def thread200(s):
        page.reload()
        page.evaluate('s=>document.querySelector("#list").innerHTML=s',root200+s)
        flush()
    def resort():
        loc('[data-rl-ui=sort]').click();flush()
    thread200(branch(aa,ab)+branch(ba,bb))
    ranking([220,221,222,223])
    expect(loc('[data-rl-ui=counter]')).to_have_text('Hidden 0 / 4')
    resort();ranking([222,223,220,221])
    assert loc('[role=listitem] [data-rl-move]').count()==0
    for i in [220,221,222,223]:
        assert page.evaluate("""i=>{
          const a=document.querySelector('#x'+i+' article'), rect=a.getBoundingClientRect();
          return a.contains(document.elementFromPoint(rect.x+10,rect.y+10))
        }""",i)
    page.evaluate("document.querySelector('#x221 [aria-label]').setAttribute('aria-label','Views: 90000')")
    page.evaluate("document.querySelector('#x223 article').style.paddingBottom='110px'")
    flush();ranking([222,223,220,221])
    resort();ranking([220,221,222,223])
    resort();ranking([222,223,220,221])
    toggle('own',True);ranking([222,220])
    toggle('own',False);ranking([222,223,220,221])
    toggle('done',True)
    expect(loc('[data-rl-ui=counter]')).to_have_text('Hidden 4 / 4')
    toggle('done',False);ranking([222,223,220,221])
    # Explicit parent metadata in separate native rows, including a reply
    # added after the sort and a child with a higher count than either parent.
    def linked(s,i):
        return s.replace('<article ',f'<article data-in-reply-to-status-id="{i}" ')
    thread200(branch(aa)+branch(linked(ab,220))+branch(ba)+branch(linked(bb,222)))
    ranking([222,223,220,221])
    page.evaluate('s=>document.querySelector("#list").insertAdjacentHTML("beforeend",s)',
        branch(linked(metric(224,'other','91000'),223)))
    flush();ranking([222,223,224,220,221])
    resort();ranking([220,221,222,223,224])
    resort();ranking([222,223,224,220,221])
    print('OK 33+26 vs 36+33, whole-branch movement, click targets, late replies, nested links, filters and original order',flush=True)
    def reaction(i,user,views,button,**kwargs):
        return metric(i,user,views,**kwargs).replace('>Reply</button>','>Reply</button>'+button)
    first=reaction(230,'verified','80','<button data-testid="unlike" aria-label="4 次点赞。已点赞">4</button>',badge='#1d9bf0')
    child=reaction(231,'me','15000','<button data-testid="like">99K</button>')
    second=reaction(232,'plain','180','<button data-engagement-action="like" aria-label="1,501 likes. Like">1.5K</button>')
    third=reaction(233,'third','30','<button data-testid="like">4.2K</button>',quote=True).replace('no</time>', 'no</time><button data-testid="like">888K</button>')
    fourth=reaction(234,'other','40','<span role="group" aria-label="13 条回复、10 转帖、6 次点赞、4 次收藏"></span>',badge='#1d9bf0')
    rest=branch(metric(235,'plain','66',text='9M likes'))
    testFeed=branch(first,child)+branch(second)+branch(third)+branch(fourth)+rest
    toggle('sort',False);toggle('blue',True)
    thread200(testFeed)
    ranking([230,231,234]);hidden(232)
    resort();ranking([230,231,234])
    expect(cfg.locator('#blue')).to_be_checked()
    # No timeout, navigation or second click. The 99K on a follow-up must
    # not outrank a parent with 6 likes. Both blue-only and likes are on.
    loc('[data-rl-ui=likes]').click()
    ranking([234,230,231])
    expect(loc('[data-rl-ui=chip]').first).to_have_attribute('aria-pressed','true')
    expect(loc('[data-rl-ui=counter]')).to_have_text('Hidden 3 / 6')
    expect(cfg.locator('#blue')).to_be_checked()
    expect(cfg.locator('#likes')).to_be_checked()
    loc('[data-rl-ui=chip]').first.click()
    ranking([233,232,234,230,231,235])
    expect(cfg.locator('#blue')).not_to_be_checked()
    toggle('blue',True);ranking([234,230,231])
    toggle('sort',True);ranking([230,231,234])
    expect(cfg.locator('#blue')).to_be_checked()
    toggle('blue',False);ranking([232,230,231,235,234,233])
    loc('[data-rl-ui=likes]').click()
    ranking([233,232,234,230,231,235])
    expect(cfg.locator('#likes')).to_be_checked()
    expect(loc('[data-rl-ui=sort]')).to_have_attribute('aria-pressed','false')
    expect(loc('[data-rl-ui=counter]')).to_have_text('Hidden 0 / 6')
    page.evaluate("document.querySelector('#x230 [data-testid=unlike]').setAttribute('aria-label','5001 次点赞。已点赞')")
    flush();ranking([233,232,234,230,231,235])
    loc('[data-rl-ui=likes]').click();flush()
    ranking([230,231,232,233,234,235])
    toggle('likes',True);ranking([230,231,233,232,234,235])
    cfg.reload();expect(cfg.locator('#likes')).to_be_checked()
    thread200(testFeed);ranking([233,232,234,230,231,235])
    toggle('done',True);ranking([233,232,234,235])
    toggle('done',False);toggle('blue',True);ranking([234,230,231])
    cfg.reload();expect(cfg.locator('#blue')).to_be_checked();expect(cfg.locator('#likes')).to_be_checked()
    # Disabling ranking keeps the filter enabled.
    loc('[data-rl-ui=likes]').click();ranking([230,231,234])
    expect(cfg.locator('#native')).to_be_checked();expect(cfg.locator('#blue')).to_be_checked()
    toggle('blue',False);ranking([230,231,232,233,234,235])
    # Explicitly linked follow-ups in a separate cell never supply a sort
    # key. Keep a missing parent's reply at the end even if it has 99K likes.
    thread200(branch(first)+branch(linked(child,230))+branch(fourth))
    toggle('likes',True);ranking([234,230,231])
    thread200(branch(linked(child,999))+branch(first)+branch(fourth))
    ranking([234,230,231])
    resort();ranking([230,234,231])
    resort();ranking([231,230,234])
    print('OK independent filters and ranking, immediate likes, no reply or quote scores, persistence, restore and reading stability',flush=True)
    # A promoted card can have a normal status URL but an "Ad" profile
    # link where the timestamp would be. Do not hide a user named Ad.
    sponsored=reaction(236,'seller','9000','<button aria-label="3334 次点赞。点赞"></button>').replace(
        '<a href="/seller/status/236"><time>1h</time></a>','<a href="/seller">@seller</a><a href="/seller">广告</a>')
    sponsored=sponsored.replace('<article ', '<article role="link" data-href="/seller/status/236" ')
    ordinary=reaction(237,'Ad','101','<button aria-label="5 次点赞。点赞"></button>',
        text='讨论<a href="/Ad">广告</a>',quote=True).replace('no</time>','no</time></a><a href="/Ad">广告')
    paid=reaction(238,'brand','2300','<button aria-label="50 次点赞。点赞"></button>').replace(
        '</article>','<a href="https://example.org/?utm_medium=paid-social&amp;utm_source=x&amp;twclid=example">了解更多</a></article>')
    thread200(branch(ordinary)+branch(sponsored)+branch(paid)+branch(second))
    toggle('likes',True)
    hidden(236);hidden(238);ranking([232,237])
    expect(loc('[data-rl-ui=counter]')).to_have_text('Hidden 0 / 2')
    resort();hidden(236);hidden(238);ranking([232,237])
    resort();ranking([237,236,238,232])
    print('OK profile-link ads excluded from both rankings and counts, normal names, quoted links and comment text retained',flush=True)
    # 306 hidden out of 332, as in the screen recording. Insert high-view
    # replies during scrolling, including from an animation-frame callback.
    for k in ['blue','rude','own','done','promo','sort']:toggle(k,True)
    page.goto('https://x.com/author/status/250')
    page.set_viewport_size({'width':900,'height':600})
    def blue(i,v):
        return branch(metric(i,'blue',str(v),badge='#1d9bf0'))
    def box(i):
        return page.evaluate("""i=>{
          const r=document.querySelector('#x'+i+' article').getBoundingClientRect();
          return [r.top+scrollY,r.bottom+scrollY]}""",i)
    def append(html):
        page.evaluate("s=>document.querySelector('#list').insertAdjacentHTML('beforeend',s)",html)
    page.evaluate('html=>document.querySelector("#list").innerHTML=html',
        branch(post(250,'author','主帖',root=True))+''.join(blue(i,i) for i in range(300,312)))
    flush()
    page.mouse.move(450,340)
    page.mouse.wheel(0,390)
    flush()
    before={i:box(i) for i in range(300,312)}
    assert page.evaluate('scrollY')>100
    anchor=page.evaluate('scrollY')
    for n in range(6):
        start=500+100*n
        html=''.join(branch(metric(i,'other','9000',badge='#1d9bf0'),metric(i+1,'me','200')) for i in range(start,start+50,2))
        html+=branch(metric(start+50,'plain','50',text='你是个白痴'))
        html+=blue(400+2*n,10000)+blue(401+2*n,30000)
        hidden_first=page.evaluate("""s=>new Promise(resolve=>requestAnimationFrame(()=>{
          document.querySelector('#list').insertAdjacentHTML('beforeend',s);
          const first=document.querySelector('#x'+%d+' article');
          requestAnimationFrame(()=>resolve(!first.getBoundingClientRect().height))
        }))"""%start,html)
        assert hidden_first,'remounted reply flashed for a frame'
        assert page.evaluate('scrollY')==anchor
        assert box(401+2*n)[0]<box(400+2*n)[0]
        assert box(401+2*n)[0]>=max(b[1] for b in before.values())-1
    append(blue(412,40000)+blue(413,50000))
    flush()
    expect(loc('[data-rl-ui=counter]')).to_have_text('Hidden 306 / 332')
    after={i:box(i) for i in before}
    assert before==after,[(i,before[i],after[i]) for i in before if before[i]!=after[i]]
    all_boxes=sorted(box(i) for i in [*before,*range(400,414)])
    assert all(abs(a[1]-b[0])<1 for a,b in zip(all_boxes,all_boxes[1:])),all_boxes
    # Replace one row, change its views, and temporarily lose the profile link.
    page.evaluate("""s=>{
      document.querySelector('#x304').parentElement.outerHTML=s;
      document.querySelector('[data-testid=AppTabBar_Profile_Link]').removeAttribute('href');
    }""",blue(304,999999))
    flush()
    hidden(500)
    switch('me')
    after={i:box(i) for i in before}
    assert before==after,[(i,before[i],after[i]) for i in before if before[i]!=after[i]]
    page.evaluate("""()=>{
      window.writes=0;
      new MutationObserver(changes=>window.writes+=changes.length).observe(
        document.querySelector('#list'),{attributes:true,subtree:true,attributeFilter:['data-rl-move','style','data-rl-hidden','data-rl-empty']});
    }""")
    for change in [180,240,360,200,-350,-180]:
        page.mouse.wheel(0,change)
        page.wait_for_timeout(50)
    flush()
    assert page.evaluate('window.writes')==0
    after={i:box(i) for i in before}
    assert before==after,[(i,before[i],after[i]) for i in before if before[i]!=after[i]]
    # X's positioned rows ignore margins. Model that extra pixel on every
    # hidden item, then unmount the entire leading stretch of hidden rows.
    page.add_style_tag(content='#list [data-rl-empty]{margin-bottom:0!important}')
    page.evaluate("document.querySelector('#x400 [aria-label]').setAttribute('aria-label','Views: 11111')")
    flush()
    compact=sorted(box(i) for i in [*before,*range(400,414)])
    assert all(abs(a[1]-b[0])<1 for a,b in zip(compact,compact[1:])),compact
    frozen=box(401)
    page.evaluate("""()=>{
      const row=document.querySelector('#x400').parentElement;
      const spacer=document.createElement('div');spacer.id='spacer';
      // A virtualizer preserves the native slot, not its visual translation.
      const shift=parseFloat(row.style.getPropertyValue('--rl-y')||0);
      spacer.style.height=(row.getBoundingClientRect().top-shift-document.querySelector('#list').getBoundingClientRect().top)+'px';
      while(row.previousElementSibling) row.previousElementSibling.remove();
      row.before(spacer);
    }""")
    flush()
    assert box(401)==frozen,(box(401),frozen)
    page.evaluate("document.querySelector('#spacer').style.height='0px'")
    page.reload()
    page.evaluate('html=>document.querySelector("#list").innerHTML=html',
        branch(post(250,'author','主帖',root=True))+''.join(blue(i,i) for i in range(300,312))+
        branch(metric(500,'other','9000',badge='#1d9bf0'),metric(501,'me','200')))
    flush()
    all_boxes=sorted(box(i) for i in before)
    # A slot outside a virtual spacer must not get translated into the viewport.
    append('<div style="height:3000px"></div>'+blue(420,80000)+blue(421,99999))
    flush()
    assert box(421)[0]-all_boxes[-1][1]>=2999
    assert box(421)[1]==box(420)[0]
    # While pressed, the clicked row stays put even if it changes.
    loc('#x304 article').scroll_into_view_if_needed()
    rect=loc('#x304 article').bounding_box()
    page.mouse.move(rect['x']+160,rect['y']+40)
    page.mouse.down()
    page.evaluate("document.querySelector('#x304 [data-testid=tweetText]').textContent='你就是个白痴'")
    flush()
    hidden(304,False)
    page.mouse.up()
    flush()
    hidden(304)
    toggle('rude',False)
    hidden(304,False)
    toggle('enabled',False)
    hidden(500,False)
    assert loc('[data-rl-move],[data-rl-empty],[data-rl-hidden]').count()==0
    print('OK 306/332, before-paint masking, scroll stability, click guard, recycled slots, native spacers and instant restore',flush=True)
    # X desktop: only a short slice of absolute LI rows is mounted. On a
    # return to the top, the UL can be re-estimated at over 44,000px.
    toggle('enabled',True);toggle('rude',True)
    page.goto('https://x.com/author/status/700')
    def item(y,html):
        return f'<li style="position:absolute;top:0;transform:translateY({y}px);width:100%">{html}</li>'
    def visible(i,v,y):
        return item(y,metric(i,'blue',str(v),badge='#1d9bf0'))
    header=item(0,post(700,'author','主帖',root=True).replace('<article ','<article style="height:760px" '))
    first=visible(701,27,850)+visible(702,22,935)
    masked=''.join(item(1010+i,metric(1000+i*2,'other','52',badge='#1d9bf0')+
                        metric(1001+i*2,'me','9')) for i in range(145))
    page.evaluate("""s=>{
      const host=document.querySelector('#list');
      host.innerHTML='<ul style="position:relative;margin:0;padding:0;list-style:none;height:44239px">'+s+'</ul><div id="tail" style="height:580px"></div>';
    }""",header+first+masked)
    flush()
    def adjacent(a,b):
        assert abs(box(a)[1]-box(b)[0])<1,(a,box(a),b,box(b))
    adjacent(701,702)
    assert loc('#list[data-rl-limit]').count()==1
    assert loc('#list ul').bounding_box()['height']==44239
    page.mouse.move(440,280)
    page.mouse.wheel(0,8000)
    flush()
    def end_on_screen(i):
        return page.evaluate('i=>document.querySelector("#x"+i).getBoundingClientRect().bottom',i)
    assert 190<end_on_screen(702)<600,end_on_screen(702)
    saved=page.evaluate('scrollY')
    # The next batch initially carries stale Y estimates in both directions.
    def more(s):
        page.evaluate('s=>document.querySelector("#list ul").insertAdjacentHTML("beforeend",s)',s)
        flush()
    more(visible(703,90,17000)+visible(704,3,17002))
    adjacent(702,703);adjacent(703,704)
    assert page.evaluate('scrollY')==saved
    assert loc('#x703 article').is_visible()
    page.evaluate("""()=>{
        document.querySelector('#x703').parentElement.style.transform='translateY(1155px)';
        document.querySelector('#x704').parentElement.style.transform='translateY(1230px)';
        document.querySelector('#x703 article').style.paddingBottom='250px';
    }""")
    flush();adjacent(702,703);adjacent(703,704)
    # A native footer action must not get clipped, and a recycled hidden
    # element must not transfer its classification to a new ID.
    page.evaluate("document.querySelector('#tail').innerHTML='<button>Show more</button>'")
    flush();assert loc('[data-rl-limit]').count()==0
    page.evaluate("document.querySelector('#tail').replaceChildren();document.querySelector('#list ul').style.height='1340px'")
    flush();assert loc('[data-rl-limit]').count()==1
    page.evaluate("""()=>{
      const list=document.querySelector('#list ul');
      list.style.height='44239px';
      for(const row of list.querySelectorAll('li[data-rl-empty]'))row.remove();
      document.querySelector('#x703').parentElement.remove();document.querySelector('#x704').parentElement.remove();
    }""")
    flush()
    assert page.evaluate("""s=>new Promise(resolve=>requestAnimationFrame(()=>{
      const list=document.querySelector('#list ul');list.insertAdjacentHTML('beforeend',s);
      requestAnimationFrame(()=>resolve(list.querySelectorAll('li[data-rl-empty]').length));
    }))""",masked)==145
    flush()
    page.evaluate("s=>document.querySelector('#list li:last-child').innerHTML=s",metric(8000,'newuser','15',badge='#1d9bf0'))
    flush();hidden(8000,False);adjacent(702,8000)
    toggle('enabled',False)
    assert loc('[data-rl-limit],[data-rl-move],[data-rl-empty],[data-rl-hidden]').count()==0
    assert page.evaluate('document.documentElement.scrollHeight')>44000
    print('OK virtual list 44,239px, masked tail, large scroll, stale positions, media resize, footer, remount and reset',flush=True)
    assert not failures,failures
    print('All integration checks passed.',flush=True)
if __name__=='__main__':run()
