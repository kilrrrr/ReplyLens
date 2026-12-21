"""Offline reproduction of hiding 24/34 rows, including a tall image."""
from launch import browser
from test_extension import doc, post
from playwright.sync_api import expect

def card(i, views, likes, who='reader', height=42):
    label=f'Views: {views}' if views is not None else 'Views'
    action=(f'<button data-testid="like" aria-label="{likes} 次点赞">{likes}</button>'
            f'<span aria-label="{label}">{views if views is not None else ""}</span>')
    return post(i,who,text=f'<div style="height:{height}px">评论 {i}</div>').replace(
        '>Reply</button>', '>Reply</button>'+action)

def branch(*rows):
    return '<div role="listitem">'+''.join(rows)+'</div>'

def run():
  with browser() as (ctx,url):
    start=doc().split('data-testid="placementTracking">')[0]+'data-testid="placementTracking"></div></section></div></main>'
    ctx.route('https://**/*',lambda r:r.fulfill(body=start,content_type='text/html; charset=utf-8')
              if r.request.is_navigation_request() else r.abort())
    cfg=ctx.new_page()
    cfg.goto(url+'popup.html')
    cfg.locator('#native').check()
    page=ctx.new_page()
    page.set_viewport_size({'width':900,'height':600})
    page.goto('https://x.com/author/status/100')
    loc=page.locator
    def button(key):return loc('[data-rl-ui="'+key+'"]')
    def visible():
        rects=page.evaluate("""()=>[...document.querySelectorAll('#list article:not([data-rl-hidden])')]
           .map(a=>[+a.parentElement.id.slice(1), a.getBoundingClientRect().top,a.getBoundingClientRect().bottom])
           .filter(x=>x[0]!==100 && x[0]!==600).sort((a,b)=>a[1]-b[1])""")
        for a,b in zip(rects,rects[1:]):assert abs(a[2]-b[1])<1,(a,b)
        return [r[0] for r in rects]
    def settle():
        page.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))')
    views=[179,4,85,264,40,932,16,85,2,177]
    likes=[1,1,20,0,8,2,3,4,17,6]
    def ids(values):return sorted(range(200,210),key=lambda i:-values[i-200])
    hidden=[branch(card(400+2*i,99900,900),card(401+2*i,100000,800,'me')) for i in range(12)]
    rows=[branch(card(200+i,v,likes[i],height=465 if i==0 else 56))+hidden[i] for i,v in enumerate(views)]
    feed=branch(post(100,'author','原帖',root=True))+''.join(rows+hidden[10:])
    page.evaluate('html=>document.querySelector("#list").innerHTML=html',feed)
    expect(button('counter')).to_have_text('Hidden 0 / 34')
    done=button('chip').filter(has_text='Unanswered')
    done.click()
    expect(button('counter')).to_have_text('Hidden 24 / 34')
    assert visible()==list(range(200,210))
    button('sort').click()
    order=visible()
    print('24/34 hidden, visible views:',[views[i-200] for i in order],flush=True)
    assert order==ids(views),order
    # A resize cannot change ranks, and hidden groups must occupy no space.
    page.evaluate("document.querySelector('#x200 article').style.paddingBottom='360px'")
    settle();assert visible()==ids(views)
    button('likes').click();assert visible()==ids(likes)
    button('sort').click();assert visible()==ids(views)
    done.click()
    assert len(visible())==34
    done.click()
    assert visible()==ids(views)
    expect(button('sort')).to_have_attribute('aria-pressed','true')
    button('sort').click();assert visible()==list(range(200,210))
    print('OK full loaded range, filters in either order, both metrics, media resize, stable ties and restore',flush=True)
    # X refills newly vacated slots, sometimes delivering counters one frame later.
    button('sort').click()
    page.evaluate("""s=>{
      document.querySelector('#list').insertAdjacentHTML('beforeend',s);
      requestAnimationFrame(()=>document.querySelector('#x210 [aria-label="Views"]').setAttribute('aria-label','Views: 4200'));
    }""",branch(card(210,None,3))+branch(card(211,2048,1)))
    settle();page.wait_for_timeout(155)
    assert visible()==[210,211]+ids(views),visible()
    # A second network page can arrive well after the first render while
    # the user is still on the sort controls and has not started scrolling.
    button('sort').hover()
    page.wait_for_timeout(810)
    page.evaluate("s=>document.querySelector('#list').insertAdjacentHTML('beforeend',s)",branch(card(213,187,0)))
    settle()
    slow=ids(views)
    slow.insert(2,213)
    assert visible()==[210,211]+slow,visible()
    page.mouse.move(470,400);page.mouse.wheel(0,350)
    page.wait_for_timeout(170)
    y=page.evaluate('scrollY')
    assert y>0
    page.evaluate("""s=>{
      document.querySelector('#list').insertAdjacentHTML('beforeend',s);
      document.querySelector('#x201 [aria-label="Views: 4"]').setAttribute('aria-label','Views: 6521');
    }""",branch(card(212,5000,1)))
    settle()
    assert visible()==[210,211]+slow+[212],visible()
    assert page.evaluate('scrollY')==y
    button('rerank').click()
    assert visible()==[201,212,210,211]+[i for i in slow if i!=201],visible()
    expect(button('counter')).to_have_text('Hidden 24 / 38')
    print('OK delayed metrics, scroll freeze, one-click rerank, no lost filters',flush=True)
    done.click()
    blue=button('chip').filter(has_text='Blue only')
    def verified(i,v,name='reader',text=''):
        return post(i,name,text,badge='#1d9bf0').replace('>Reply</button>',f'>Reply</button><span aria-label="Views: {v}">{v}</span>')
    def child(html,parent):
        return html.replace('<article ',f'<article data-in-reply-to-status-id="{parent}" ')
    page.goto('https://x.com/author/status/600')
    root=branch(post(600,'author','主帖',root=True))
    one=branch(card(601,179,1),verified(602,39,'me','The second option.'))
    two=branch(card(603,4,1))+branch(child(verified(604,60,'me','I appreciate the feedback.'),603))
    three=branch(verified(605,1100,'blue','蓝 V 评论'),verified(606,5000,'me','Good point.'))
    four=branch(verified(607,2000,'blue','独立评论'))
    page.evaluate('s=>document.querySelector("#list").innerHTML=s',root+one+two+three+four)
    settle()
    blue.click()
    assert visible()==[607,605,606],visible()
    expect(button('counter')).to_have_text('Hidden 4 / 7')
    assert loc('[data-rl-empty]').count()==3
    button('likes').click()
    assert visible()==[605,606,607],visible()
    button('sort').click()
    done.click();assert visible()==[607]
    expect(button('counter')).to_have_text('Hidden 6 / 7')
    done.click()
    button('chip').filter(has_text='Hide mine').click()
    assert visible()==[607,605]
    button('chip').filter(has_text='Hide mine').click()
    blue.click();assert visible()==[607,605,606,601,602,603,604]
    blue.click()
    page.evaluate("document.querySelector('#x603').parentElement.remove()")
    settle();assert visible()==[607,605,606]
    print('OK blue-only hides both non-blue heads and my verified replies, keeps replies to blue heads, restores without gaps',flush=True)

if __name__=='__main__':run()
