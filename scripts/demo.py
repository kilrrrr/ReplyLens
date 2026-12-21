from pathlib import Path
import base64,json
root=Path(__file__).resolve().parents[1]
(root/'outputs').mkdir(exist_ok=True)
def read(name):
    return (root/'ReplyLens'/name).read_text(encoding='utf-8')
logo=base64.b64encode((root/'ReplyLens/icons/48.png').read_bytes()).decode()
controls=read('popup.html').split('<body class="popup">')[1].split('</body>')[0]
controls=controls.replace('icons/48.png','data:image/png;base64,'+logo).replace('Reply history &amp; import ›','Reset demo ↺').replace('<main>','<div>').replace('</main>','</div>')
html="""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<title>ReplyLens · Interactive demo</title><style>""" + read('ui.css')+read('content.css')+"""
body{max-width:1160px;padding:28px 24px 36px;margin:auto}
.intro,.layout{display:flex;align-items:flex-start;gap:24px}
.intro{justify-content:space-between;align-items:center;margin-bottom:20px}
.intro h1{font-size:25px;letter-spacing:.01em}
.intro p,.desc{color:var(--sub);font-size:13px;margin-top:9px;line-height:1.7}
.layout{display:grid;grid-template-columns:360px minmax(0,1fr)}
.panel,.feed{border:1px solid var(--line);border-radius:20px;background:var(--card);overflow:hidden}
.panel{position:sticky;top:12px}
.popup{background:var(--bg);padding:2px 16px 4px}
.desc{padding:0 20px 18px}
.tag{border:1px solid var(--line);background:var(--card);padding:6px 12px;border-radius:30px;font-size:12px;white-space:nowrap;color:var(--sub)}
.nav{display:flex;align-items:center;gap:5px;padding:11px 15px;border-bottom:1px solid var(--line)}
.nav button{padding:6px 14px;color:var(--sub);font-size:14px;border-radius:20px}
.nav button[aria-pressed=true]{background:var(--tint);color:var(--blue)}
.nav span{color:var(--sub);font-size:12px;margin-left:auto}
[data-testid=cellInnerDiv]+[data-testid=cellInnerDiv]{border-top:1px solid var(--line)}
[data-testid=cellInnerDiv]:nth-child(2){border-top:none}
article{padding:12px 20px 8px;display:flex;gap:12px}
article .body{flex:1;min-width:0}
[data-testid=User-Name]{display:flex;gap:5px;align-items:center;flex-wrap:wrap}
article a{color:var(--sub);font-size:12px;pointer-events:none;text-decoration:none}
article [data-testid=tweetText]{font-size:15px;margin-top:3px;line-height:1.6}
article.focus [data-testid=tweetText]{font-size:18px;margin:6px 0 10px;font-weight:500}
article.focus{padding-block:16px 12px}
article [role=group]{display:flex;align-items:center;justify-content:space-between;min-height:27px}
article [role=group]>small{color:var(--sub);font-size:13px}article [role=group]>span{font-size:12px;color:var(--sub)}
article [data-testid=reply]{display:none}
article svg{width:16px;height:16px;fill:currentColor;color:rgb(29,155,240);stroke:none}
.avatar{width:36px;height:36px;border-radius:50%;background:var(--tint);color:var(--blue);display:grid;place-items:center;font-weight:700;flex-shrink:0}
[data-rl-ui]{text-decoration:none!important}
[hidden]{display:none!important}
@media(max-width:890px){body{padding:18px 12px}.layout{display:flex;flex-direction:column;gap:14px}.panel,.feed{width:100%;position:static}.intro h1{font-size:21px}.intro{gap:8px;margin-bottom:14px}.tag{display:none}.desc{padding-bottom:10px}.popup{padding:0 12px}.intro p{margin-top:4px}.row{padding:6px 0;min-height:37px}}
</style></head><body>
<div class="intro"><div><h1>Sort replies by views or likes</h1><p>Try Blue only with Likes ↓. Threads stay together and only top-level replies determine the order.</p></div><span class="tag">Offline demo · Sample data</span></div>
<div class="layout"><aside class="panel"><div class="popup">""" +controls+"""
</div><p class="desc">Select ✓ to mark a reply as answered. This demo uses fictional posts and resets when you reload.</p></aside>
<main class="feed" data-testid="primaryColumn">
<nav class="nav"><button id="thread" aria-pressed="true">Replies</button><button id="homePage" aria-pressed="false">Home</button><span>Sample thread</span></nav>
<a hidden data-testid="AppTabBar_Profile_Link" href="https://x.com/local_me"></a>
<section role="region" id="stream"></section></main>
</div><script>""" +read('rules.js')+read('tracker.js')+"""
const $=id=>document.getElementById(id);
const prefs={...ReplyLens.defaults,'reply:local_me:103':true,'reply:local_me:201':true};
const route={href:'https://x.com/local_me/status/100',pathname:'/local_me/status/100'};
let changed,query;
const api={
  runtime:{id:'demo',onMessage:{addListener(f){query=f;}}},
  storage:{onChanged:{addListener(f){changed=f;}},local:{
    get:async()=>({...prefs}),
    set:async data=>{
      const diff={};
      for (const [key,newValue] of Object.entries(data)){prefs[key]=newValue;diff[key]={newValue};}
      changed(diff,'local');sync();
    },
    remove:async key=>{delete prefs[key];changed({[key]:{}},'local');sync();}
  }}
};
const comments=[
 [100,'You','local_me',false,'If you got 200 replies a day, which ones would you read first?','Original post'],
 [101,'Maya Reed','maya_notes',true,'I start with specific questions. Then I look for examples I hadn’t considered.','2m'],
 [102,'Sam Lee','sam_daily',false,'Could we filter by keyword? I keep seeing the same giveaway links.','4m'],
 [103,'Noah Lane','noah_builds',true,'How do you keep track of which questions you’ve already answered?','8m'],
 [105,'You','local_me',false,'I hide the whole thread once I’ve replied.','6m'],
 [104,'Ari Park','ari_log',true,'Shut up. Why even ask?','12m'],
 [106,'Lea Fox','lea_chat',false,'Check out my bio for a free giveaway.','22m'],
 [107,'Kai Hart','kai_studio',true,'I always look for a good counterexample. It’s often buried near the bottom.','35m']
];
const homeRows=[
 [201,'Noah Lane','noah_builds',true,'Have you tried hiding posts you’ve replied to on Home?','now'],
 [202,'Sam Lee','sam_daily',false,'I wrote down five little things that help me read more.','6m'],
 [203,'Kai Hart','kai_studio',true,'Day 12 of building my app. I cut the settings page in half.','32m']
];
const icon='<svg data-testid="icon-verified" viewBox="0 0 20 20"><circle cx="10" cy="10" r="9"/><path d="m5.7 10.2 2.8 2.8 5.9-6" stroke="white" stroke-width="2" fill="none"/></svg>';
function draw(home){
  route.pathname=home?'/home':'/local_me/status/100';
  route.href='https://x.com'+route.pathname;
  $('thread').setAttribute('aria-pressed',!home);$('homePage').setAttribute('aria-pressed',home);
  $('stream').innerHTML=(home?homeRows:comments).map(([id,n,u,v,text,when])=>{
    const color=['#dbeafe;color:#1647a4','#e0f2e5;color:#176c43','#fbe6cd;color:#894810','#ede7fa;color:#63409a'][id%4];
    const views=[0,185,918,560,3100,72,500,1570][id-100];
    const likes=[0,41,126,28,211,95,3,37][id-100];
    const rendered='<div data-testid="cellInnerDiv"><article data-testid="tweet" class="'+(id===100?'focus':'')+'"><span class="avatar" style="background:'+color+'">'+n[0]+'</span><div class="body"><div data-testid="User-Name"><b>'+n+'</b>'+(v?icon:'')+'<a tabindex="-1" href="https://x.com/'+u+'/status/'+id+'">@'+u+' · <time>'+when+'</time></a></div><div data-testid="tweetText">'+text+'</div>'+(home||id===100?'':'<div role="group"><i data-testid="reply"></i><small data-testid="like" aria-label="'+likes+' likes">'+likes+' likes</small><small aria-label="Views: '+views+'">'+views+' views</small><span></span></div>')+'</div></article></div>';
    return (id===103?'<div role="listitem">':'')+rendered+(id===105?'</div>':'');
  }).join('');
  sync();
}
let timer;
function sync(){
  $('powerLabel').textContent=prefs.enabled?'On':'Paused';
  for(const el of document.querySelectorAll('input[type=checkbox],input[name=ranking]'))el.checked=ReplyLens.selected(prefs,el.id);
  const length=ReplyLens.terms(prefs.keywords).length;
  $('wordCount').textContent=length?length+' · Separate with commas':'Separate with commas';
  for(const a of document.querySelectorAll('article [role=group]>span')){
    const id=ReplyLens.status(a.closest('article').querySelector('a').href).id;
    a.textContent=prefs['reply:local_me:'+id]?'Answered':'';
  }
  clearTimeout(timer);
  timer=setTimeout(()=>query({type:'rl-status'},{id:'demo'},s=>{
    const home=route.pathname==='/home';
    $('status').textContent=!prefs.enabled?'Filters paused':home?'Home · 3 posts':'Thread · 7 replies';
    $('count').textContent=s.folded+' hidden';
  }),230);
}
for (const k of [...Object.keys(ReplyLens.defaults),'native','likes']) if($(k)){
  const key=k==='keywords';
  $(k).addEventListener(key?'input':'change',()=>{api.storage.local.set(ReplyLens.optionChange(k,key?$(k).value:$(k).checked));if(k==='home')draw(true);});
}
$('history').onclick=()=>location.reload();
document.addEventListener('click',e=>{if(e.target.closest('[data-rl-ui="original"]'))e.preventDefault()},true);
$('thread').onclick=()=>draw(false);
$('homePage').onclick=()=>draw(true);
draw(false);
((chrome,location)=>{""" +read('content.js')+"""
})(api,route);
</script></body></html>"""
version=json.loads(read('manifest.json'))['version']
(root/'outputs'/f'ReplyLens-Demo-{version}.html').write_text(html,encoding='utf-8')
