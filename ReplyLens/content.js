(() => {
  'use strict';
  const R = globalThis.ReplyLens;
  const store = chrome.storage.local;
  const tweet = R.articleSel;
  const nameSel = '[data-testid="User-Name"],[data-testid="UserName"],.x-middot-group';
  const cellSel = '[data-testid="cellInnerDiv"]';
  const ext = '[data-rl-ui]';
  const ownParts = new Map();
  let prefs = {...R.defaults}, words = [], marks = {}, archive = new Set(), account = '';
  let refreshTimer = 0, scanFrame=0, ready = false, stopped = false, lastPath = '';
  let count = {seen:0, folded:0, page:'other'}, source = '', sec = null;
  let thread = null, position = new Map();
  // Scoped to the current account and focused post. No texts or metrics are saved to disk.
  const records=new Map(), masks=new Set(), emptyCells=new Set();
  let plan=null, panel=null, panelKey='', undoMark='', cache=new WeakMap();
  // Freeze the selected metric per conversation, independent of row height.
  // A user action starts a fresh ranking of all mounted conversations.
  const ranks=new Map(), insets=new Map();
  let epoch=0, fillUntil=0, reading=false, pressed=false, deferred=false, accountTimer=0;
  let missingUserSince=0;
  function startReading() {
    if (thread && records.size && prefs.enabled) reading=true;
  }
  function press(e) {
    if (!(e.target instanceof Element) || e.target.closest(ext) || !e.target.closest(tweet)) return;
    startReading();
    pressed=true;
  }
  function release() {
    if (!pressed) return;
    pressed=false;
    if (deferred) {deferred=false;schedule(true);}
  }
  const toUser = link => {
    const path = link?.pathname;
    return path ? R.handle(path.replace(/^\/|\/$/g,'')) : '';
  };
  function readUser() {
    const link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]') ||
      [...document.querySelectorAll('nav a[href],[role="navigation"] a[href]')].find(n=>
        /^(个人资料|个人主页|個人資料|個人檔案|Profile|プロフィール)$/i.test((n.getAttribute('aria-label')||n.textContent).trim()));
    const handle = toUser(link);
    if (handle && handle !== 'i') return handle;
    const switcher = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
    return R.handle(switcher?.textContent.match(/@([a-z0-9_]{1,15})\s*$/i)?.[1]);
  }
  // The outer post and its accessible article can be two nested elements.
  // Only split them when the inner content is a separate linked/quoted post.
  function belongs(article,node) {
    const quote = node.closest('[data-testid="quoteTweet"],[data-slot="embedded-tweet-frame"],div[role="link"]');
    if (quote && article.contains(quote) && article!==quote) {
      if (quote.matches('[data-testid="quoteTweet"],[data-slot="embedded-tweet-frame"]')) return false;
      if (!quote.hasAttribute('data-href') && !quote.querySelector('[data-engagement-action="reply"]')) return false;
      const outer=R.status(article.closest('[data-href]')?.dataset.href);
      const inner=R.status(quote.dataset.href);
      if (outer && inner && outer.id!==inner.id) return false;
    }
    return true;
  }
  function ownNode(article,selector) {
    return [...article.querySelectorAll(selector)].find(node=>belongs(article,node));
  }
  function readPost(article) {
    const name = ownNode(article, nameSel);
    const time = name?.querySelector('time') || ownNode(article,'a[href*="/status/"] time');
    const link = time?.closest('a[href]') || name?.querySelector('a[href*="/status/"]');
    const card=article.closest('[role="link"][data-href*="/status/"]');
    let post = R.status(card?.dataset.href) || R.status(link?.href);
    if (!post) {
      // Some builds render the timestamp as an ordinary link without a time element.
      for (const a of article.querySelectorAll('a[href*="/status/"]')) {
        if (!belongs(article,a) || a.closest('[data-testid="tweetText"],[data-testid="postText"],.whitespace-pre-wrap')) continue;
        const candidate=R.status(a.href);
        if (candidate && !/^https?:\/\//i.test(a.textContent.trim())) {post=candidate;break;}
      }
    }
    if (!post) {
      const stats = ownNode(article,'a[href*="/status/"][href*="/analytics"]');
      if (stats) post = R.status(stats.href.replace(/\/analytics(?:[?#].*)?$/,''));
    }
    if (!post) return null;
    if (!post.user || post.user === 'i') post.user = toUser(name?.querySelector('a[href]'));
    return {...post, name, article};
  }
  // Permalink discovery can traverse an entire quote/media card. The DOM
  // observer invalidates the same entry as soon as its card is recycled.
  function currentPost(article) {
    const saved=cache.get(article);
    if (saved?.post) return saved.post;
    return readPost(article);
  }
  const notAuthor = '[data-slot="embedded-tweet-frame"],[data-testid="quoteTweet"],[data-testid="tweetText"],[data-testid="postText"]';
  const badgeSel = '[data-icon*="verif" i],svg use,[data-testid="icon-verified"],[aria-label*="verified" i],[aria-label*="认证"],[aria-label*="認證"],[aria-label*="認証"],button:has(svg)';
  function badge(article) {
    let ambiguous=false;
    const icons = article.querySelectorAll(badgeSel);
    for (const candidate of icons) {
      if (!belongs(article,candidate)) continue;
      const omit=candidate.closest(notAuthor);
      if (omit && article.contains(omit) && omit!==article) continue;
      const icon=candidate.closest('svg')||candidate.querySelector('svg')||candidate;
      const sprite=icon.querySelector('use');
      const type=[candidate.dataset.icon,icon.dataset.icon,sprite?.getAttribute('href'),sprite?.getAttribute('xlink:href')].join(' ');
      const title = candidate.getAttribute('aria-label') || candidate.textContent.trim();
      if (/verified[-_]*(?:business|organization|government|gold|grey|gray)|(?:gold|grey|gray|government|business)[-_]*verified/i.test(type)) return 'other';
      if (/verified[-_]*(?:premium|blue)|(?:premium|blue)[-_]*verified/i.test(type)) return 'blue';
      if (!/verifi|认证|認證|認証/i.test(title+' '+type) && !candidate.matches('[data-testid="icon-verified"]')) continue;
      if (/organi[sz]ation|gold|gr[ae]y|government|business|企业|政府|金色|灰色|组织|組織|機構/i.test(title)) return 'other';
      if (icon.querySelector('linearGradient,radialGradient,[fill^="url("]')) return 'other';
      for (const part of [candidate,icon,...icon.querySelectorAll('path,circle,polygon,use')]) {
        const paint=getComputedStyle(part);
        if (R.blueColor(paint.fill) || R.blueColor(paint.color) || R.blueColor(part.getAttribute('fill')||'')) return 'blue';
      }
      const rgb=getComputedStyle(icon).color.match(/\d+/g)?.slice(0,3).map(Number);
      if (rgb?.length===3) {
        const [r,g,b]=rgb;
        if ((r>175 && g>95 && r>b+65) || (r>95 && r<190 && Math.max(r,g,b)-Math.min(r,g,b)<35)) return 'other';
      }
      ambiguous=true;
    }
    return ambiguous ? 'unknown' : 'none';
  }
  function postText(article) {
    const direct=ownNode(article,'[data-testid="tweetText"],[data-testid="postText"],[dir="auto"].whitespace-pre-wrap') ||
      ownNode(article,'.whitespace-pre-wrap,div[lang][dir],p[lang],div[lang]:not([role="button"])');
    if (direct) return direct.textContent;
    // Keep visible comment text when automatic translation replaces the usual container.
    // Exclude actions, quoted posts, navigation and the extension's own labels.
    const skip='[data-slot="embedded-tweet-frame"],[data-testid="quoteTweet"],[data-rl-ui],button,[role="button"],svg,time,header,footer,nav,[role="group"],[role="status"],[contenteditable],.x-middot-group,.sr-only,[hidden],script,style';
    const walker=document.createTreeWalker(article,NodeFilter.SHOW_TEXT);
    const pieces=[];
    for (let n=walker.nextNode();n;n=walker.nextNode()) {
      const p=n.parentElement;
      if (!p || !n.data.trim() || !belongs(article,p)) continue;
      const omit=p.closest(skip);
      if (omit && article.contains(omit)) continue;
      if (p.closest('a[href]') || /^(@\w+|[·•]|翻译自.*|Translated from.*|显示原文|Show original|[\d,.]+[kKmM]?\/h)$/.test(n.data.trim())) continue;
      const style=getComputedStyle(p);
      if (style.display==='none' || style.visibility==='hidden') continue;
      if (/^(?:pre-wrap|break-spaces|pre-line)$/.test(style.whiteSpace)) {
        const body=p.closest('[dir="auto"]');
        if (body && article.contains(body) && !body.querySelector(tweet) && !body.querySelector('button')) return body.textContent;
      }
      pieces.push(n.data);
    }
    if (pieces.length) return pieces.join(' ').trim();
    const raw=article.querySelector('[dir="auto"].whitespace-pre-wrap,.whitespace-pre-wrap');
    if (raw && !raw.closest('[data-slot="embedded-tweet-frame"],[data-testid="quoteTweet"]') && !raw.closest('div[role="link"]:not([data-href])')) return raw.textContent;
    return '';
  }
  function viewCount(article,id) {
    const targets = article.querySelectorAll('a[href*="/analytics"],[aria-label*="view" i],[aria-label*="浏览"],[aria-label*="瀏覽"],[aria-label*="查看次数"],[title*="views" i],[data-testid="viewCount"],[data-engagement-action="analytics"],[data-engagement-action="views"]');
    for (const el of targets) {
      if (!belongs(article,el) || el.closest(notAuthor) || el.closest(ext)) continue;
      const analytics=el.closest('a[href*="/analytics"]');
      if (analytics && !analytics.pathname.endsWith('/status/'+id+'/analytics')) continue;
      const labels=[el.getAttribute('aria-label'),el.title].filter(Boolean);
      for (const label of labels) {
        const n=R.parseViews(label);
        if (n!==null) return n;
      }
      if (analytics || el.matches('[data-testid="viewCount"],[data-engagement-action="analytics"],[data-engagement-action="views"]') ||
          labels.some(x=>/^(?:views?|浏览量?|瀏覽量?|查看次数)$/i.test(x))) {
        const n=R.parseViews(el.textContent);
        if (n!==null) return n;
      }
    }
    return null;
  }
  const likeAction='[data-testid="like"],[data-testid="unlike"],[data-testid="likeCount"],[data-engagement-action="like"],[data-engagement-action="unlike"]';
  function likeCount(article) {
    const actions=article.querySelectorAll(likeAction+',button[aria-label],[role="button"][aria-label],[role="group"][aria-label]');
    let fallback=null;
    for (const el of actions) {
      if (!belongs(article,el) || el.closest(notAuthor) || el.closest(ext)) continue;
      const dedicated=el.matches(likeAction);
      const label=el.getAttribute('aria-label')||'';
      if (el.matches('[role="group"]') && !dedicated) {
        fallback??=R.parseLikes(label);
        continue;
      }
      if (!dedicated && !/likes?\b|点赞|點讚|喜欢|喜歡|赞|讚|いいね/i.test(label)) continue;
      const value=R.parseLikes(label,dedicated) ?? R.parseLikes(el.title,dedicated) ??
        R.parseLikes(el.textContent,true);
      if (value!==null) return value;
    }
    return fallback;
  }
  function groupCell(el) {
    const cell=el.closest('[role="listitem"],li') || el.closest(cellSel);
    return cell && cell!==sec && sec.contains(cell) && !cell.contains(sec) ? cell : el;
  }
  function authorLabel(post) {
    if (!post.user) return '';
    const links=post.article.querySelectorAll('a[href]');
    for (const a of links) {
      if (!belongs(post.article,a) || toUser(a)!==post.user) continue;
      const s=a.textContent.trim();
      if (s && !s.startsWith('@') && s.length<=80) return s;
    }
    return '';
  }
  function promoted(article,user) {
    if (ownNode(article,'[data-testid="promotedIndicator"],[data-testid="placementTracking"] [data-testid="adBadge"],a[href*="how-twitter-ads-work"],[data-promoted="true"]')) return true;
    const tag=/^(?:来自\s*.+\s*的广告|來自\s*.+\s*的廣告|ad (?:by|from)\s+.+|sponsored by\s+.+|promoted by\s+.+)$/i;
    // Some X cards show an advertiser profile link labelled "Ad" instead
    // of a timestamp after @handle. An author's display name can also be Ad.
    const adLabel=/^(?:Ad|广告|廣告|Promoted|Sponsored)$/i;
    let seenHandle=false;
    for (const a of article.querySelectorAll('a[href],[aria-label="Ad"],[aria-label="广告"],[aria-label="廣告"],[aria-label="Promoted"]')) {
      if (!belongs(article,a) || a.closest(notAuthor) || a.closest(ext)) continue;
      const label=(a.getAttribute('aria-label')||'').trim();
      const text=a.textContent.trim();
      if (adLabel.test(label) || tag.test(label) || tag.test(text)) return true;
      if (adLabel.test(text) && (seenHandle || !ownNode(article,'time')) &&
          (!user || toUser(a)===user) && !a.closest('.whitespace-pre-wrap')) return true;
      if (text.startsWith('@') && toUser(a)===user) seenHandle=true;
      // Paid video cards sometimes have only an outbound call to action,
      // without the visible Ad badge. Never infer an ad from likes alone.
      if (a.href && /[?&]utm_source=(?:twitter|x)(?:[&#]|$)/i.test(a.href) &&
          /[?&]utm_medium=(?:cpm|paid[-_+]?social|paid%20social)(?:[&#]|$)/i.test(a.href)) return true;
    }
    return false;
  }
  function describe(post) {
    const {article,id,user}=post;
    const cached=cache.get(article);
    if (cached && cached.id===id && cached.user===user) return cached;
    const data={id,user,post,ad:promoted(article,user),badge:badge(article),label:authorLabel(post),
      text:postText(article).trim(),views:viewCount(article,id),likes:likeCount(article)};
    cache.set(article,data);
    return data;
  }
  const historyKey = id => R.markKey(account,id);
  function done(id) {
    if (!account) return false;
    return marks[historyKey(id)] ?? archive.has(id);
  }
  function setAccount(name) {
    account = name;
    archive = new Set(marks[R.archiveKey(name)] || []);
  }
  async function mark(who,id,state) {
    if (!who || !R.validId(id) || who !== readUser()) return;
    const key = R.markKey(who,id);
    try {
      if (state === archive.has(id)) await store.remove(key);
      else await store.set({[key]:state});
      if (state && who===account && records.has(id)) undoMark=id;
      else if (undoMark===id) undoMark='';
      schedule();
    } catch { warn(); }
  }
  function schedule(urgent=false) {
    if (!ready || stopped || scanFrame) return;
    if (urgent && !document.hidden) {
      clearTimeout(refreshTimer);
      refreshTimer=0;
      // Batch DOM insertions, then classify new rows before their first paint.
      scanFrame=requestAnimationFrame(()=>{scanFrame=0;scan();});
    } else if (!refreshTimer) refreshTimer=setTimeout(scan,90);
  }
  const tracker = makeReplyTracker({readPost,user:readUser,active:()=>ready && prefs.enabled && prefs.auto,save:mark});
  function element(tag,kind,text) {
    const node = document.createElement(tag);
    node.setAttribute('data-rl-ui',kind);
    if (text) node.textContent = text;
    return node;
  }
  function button(label,kind,click) {
    const b = element('button',kind,label);
    b.type='button';
    b.addEventListener('click',e=>{
      e.stopPropagation();
      e.preventDefault();
      if (e.isTrusted) click(b);
    });
    b.addEventListener('keydown',e=>e.stopPropagation());
    return b;
  }
  function warn() {
    const n=element('div','warning','ReplyLens couldn’t save your changes. Check the extension or reload the page.');
    document.body.append(n);
    setTimeout(()=>n.remove(),4500);
  }
  function forget(article) {
    const part=ownParts.get(article);
    if (part) part.node.remove();
    ownParts.delete(article);
  }
  function mount(article,host,key,node) {
    if (host === article) article.after(node);
    else host.append(node);
    ownParts.set(article,{key,node});
  }
  function mounted(article,key,host=article) {
    const part=ownParts.get(article);
    if (part?.key === key && part.node.isConnected && (host===article ?
          article.nextElementSibling===part.node : part.node.parentElement===host)) return true;
    forget(article);
    return false;
  }
  function toolbar(article,theme) {
    const key = ['bar',theme,account,prefs.enabled,prefs.blue,prefs.rude,prefs.done,prefs.sort,prefs.sortBy,prefs.own].join('/');
    if (mounted(article,key)) return;
    const bar=element('div','bar');
    bar.dataset.rlTheme=theme;
    bar.setAttribute('role','group');
    bar.setAttribute('aria-label','ReplyLens filters');
    const write = k=>{
      const patch=R.optionChange(k,!R.selected(prefs,k));
      const keys=Object.keys(patch);
      const old=Object.fromEntries(keys.map(name=>[name,prefs[name]]));
      Object.assign(prefs,patch);
      refreshNow(true);
      store.set(patch).catch(()=>{
        if (keys.every(name=>prefs[name]===patch[name])) {Object.assign(prefs,old);refreshNow(true);}
        warn();
      });
    };
    const sw = button('ReplyLens','switch',()=>write('enabled'));
    sw.title = prefs.enabled?'Pause filtering':'Resume filtering';
    sw.setAttribute('aria-pressed',String(prefs.enabled));
    bar.append(sw);
    if (prefs.enabled) {
      for (const [k,label] of [['blue','Blue only'],['rude','Hide abuse'],['done','Unanswered'],['own','Hide mine']]) {
        const b = button(label,'chip',()=>write(k));
        b.setAttribute('aria-pressed',String(R.selected(prefs,k)));
        b.title=({
          blue:'Show blue checks only. Hide the entire thread under a reply without a blue check, including your replies.',
          rude:'Hide replies that match common insults in English or Chinese.',
          done:'Hide entire conversations you’ve replied to, including your replies.',
          own:'Hide your own replies without hiding the rest of the conversation.'
        })[k];
        if ((k==='done'||k==='own')&&!account) {
          b.disabled = true; b.title='Sign in to X and reload this page.';
        }
        bar.append(b);
      }
      for (const [name,label,unit] of [['sort','Views ↓','views'],['likes','Likes ↓','likes']]) {
        const sort=button(label,name,()=>write(name));
        const on=R.selected(prefs,name);
        sort.title='Sort loaded threads by '+unit+' on the top-level reply only. '+(on?'Click to restore X order.':'Your filters stay on.');
        sort.setAttribute('aria-pressed',String(on));
        bar.append(sort);
      }
      if (prefs.sort) {
        const rerank=button('↻','rerank',b=>{
          refreshNow(true);
          b.textContent='✓';
          setTimeout(()=>{if (b.isConnected) b.textContent='↻';},750);
        });
        rerank.title='Sort loaded replies again using the latest counts. Keep all filters.';
        rerank.setAttribute('aria-label','Re-sort loaded replies');
        bar.append(rerank);
      }
      const n=button('','counter',showPanel);
      n.title='Review hidden replies. Each loaded reply counts once, including nested replies.';
      n.setAttribute('aria-haspopup','dialog');
      bar.append(n);
    } else bar.append(button('Paused · Resume','chip',()=>write('enabled')));
    mount(article,article,key,bar);
  }
  function render(post,theme) {
    const {article,id,user} = post;
    const checked = done(id);
    const canMark = account && user && user!==account;
    const key = [theme,id,account,checked,canMark].join('/');
    if (!canMark) {forget(article);return;}
    if (ownParts.get(article)?.key===key && ownParts.get(article).node.isConnected) return;
    const reply = ownNode(article,R.replySel);
    const group = reply?.closest('[role="group"]');
    const host = group && article.contains(group) ? group : article;
    if (mounted(article,key,host)) return false;
    const controls = element('div',host===article?'tools':'tools-inline');
    controls.dataset.rlTheme=theme;
    if (canMark) {
      const label = checked?'Remove answered mark':'Mark as answered';
      const b = button(checked?'✓✓':'✓','mark',()=>mark(account,id,!checked));
      b.setAttribute('aria-label',label);
      b.title=label;
      b.setAttribute('aria-pressed',String(!!checked));
      controls.append(b);
    }
    mount(article,host,key,controls);
    return false;
  }
  function themeFor(el) {
    for (let n=el;n;n=n.parentElement) {
      const color=getComputedStyle(n).backgroundColor;
      if (color==='rgba(0, 0, 0, 0)' || color==='transparent') continue;
      const rgb=color.match(/\d+/g)?.slice(0,3).map(Number);
      if (rgb?.length===3) return rgb[0]+rgb[1]+rgb[2]<390?'dark':'light';
    }
    return matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
  }
  const formatViews = v => v==null?'Unavailable':v.toLocaleString('en-US');
  function closePanel() {
    if (!panel) return;
    const old=panel;
    panel=null;
    panelKey='';
    old.close();
    old.remove();
  }
  function showPanel() {
    if (!prefs.enabled || !plan || !thread) return false;
    closePanel();
    const dialog=element('dialog','panel');
    dialog.dataset.rlTheme=themeFor(sec);
    dialog.setAttribute('aria-label','Review hidden replies');
    const head=element('div','panel-head');
    const title=element('div','panel-title','Hidden replies');
    const note=element('div','panel-note');
    const doneBtn=button('Close','close',closePanel);
    head.append(title,doneBtn);
    const list=element('div','results');
    list.setAttribute('role','list');
    list.tabIndex=0;
    dialog.append(head,note,list);
    dialog.addEventListener('cancel',e=>{e.preventDefault();closePanel();});
    dialog.addEventListener('click',e=>{
      if (e.target===dialog) {
        const r=dialog.getBoundingClientRect();
        if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) closePanel();
      }
      e.stopPropagation();
    });
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    document.body.append(dialog);
    panel=dialog;
    updatePanel();
    dialog.showModal();
    return true;
  }
  function updatePanel() {
    if (!panel || !plan) return;
    const rows=[...plan.hidden.keys()].map(id=>records.get(id));
    const key=JSON.stringify([records.size,plan.hidden.size,undoMark,rows.map(r=>[r.id,r.views,r.text,r.label,r.badge,done(r.id),plan.hidden.get(r.id)])]);
    if (key===panelKey) return;
    panelKey=key;
    const list=panel.querySelector('[data-rl-ui="results"]');
    const note=panel.querySelector('[data-rl-ui="panel-note"]');
    const y=list.scrollTop;
    note.textContent=rows.length+' hidden · '+plan.answered+' answered '+(plan.answered===1?'thread':'threads')+'. Open a reply in a new tab to see it on X.';
    if (undoMark && done(undoMark) && plan.hidden.has(undoMark)) {
      note.append(button('Undo last mark','undo',()=>mark(account,undoMark,false)));
    }
    const body=document.createDocumentFragment();
    if (!rows.length) body.append(element('div','empty','No hidden replies yet.'));
    for (const row of rows) {
      const item=element('div','result');
      item.setAttribute('role','listitem');
      item.dataset.rlId=row.id;
      const content=element('div','summary');
      const top=element('div','meta');
      const author=element('span','byline',row.label || (row.user?'@'+row.user:'X user'));
      if (row.label && row.user) author.append(element('span','handle',' @'+row.user));
      top.append(author,element('span','views',row.views==null?'Views unavailable':formatViews(row.views)+(row.views===1?' view':' views')));
      const text=element('p','comment',row.text||'Open this reply on X to see the media or quoted post.');
      const actions=element('div','actions');
      actions.append(element('span','reason',plan.hidden.get(row.id).join(' · ')));
      if (account && !row.self && done(row.id)) {
        const checked=done(row.id);
        const edit=button(checked?'Remove mark':'Mark as answered','mark-result',()=>mark(account,row.id,!checked));
        actions.append(edit);
      }
      const link=element('a','original','Open on X ↗');
      link.href='https://x.com/'+(R.handle(row.user)||'i/web')+'/status/'+row.id;
      link.target='_blank';
      link.rel='noopener noreferrer';
      actions.append(link);
      content.append(top,text,actions);
      item.append(content);
      body.append(item);
    }
    list.replaceChildren(body);
    list.scrollTop=y;
  }
  function masksFor(next,empty) {
    for (const old of masks) if (!next.has(old)) {
      old.removeAttribute('data-rl-hidden'); masks.delete(old);
    }
    for (const old of emptyCells) if (!empty.has(old)) {
      old.removeAttribute('data-rl-empty'); emptyCells.delete(old);
    }
    for (const a of next) {
      if (!a.hasAttribute('data-rl-hidden')) a.setAttribute('data-rl-hidden','');
      masks.add(a);
    }
    for (const cell of empty) {
      if (!cell.hasAttribute('data-rl-empty')) cell.setAttribute('data-rl-empty','');
      emptyCells.add(cell);
    }
  }
  // X owns the rows and their event handlers. Use each live card's actual
  // height and an independent CSS translate, never reparent React nodes.
  const shifted=new Map(), watched=new Set(), bridges=new Set();
  let slots=[], frame=0, toolbarNode=null;
  function queueLayout() {
    if (!frame && slots.length && !stopped) frame=requestAnimationFrame(layout);
  }
  // Reconcile in the resize delivery, before the resized reply can paint on
  // top of its neighbour. Translations never change observed box sizes.
  const sizing=new ResizeObserver(()=>layout());
  // A virtual row can move without resizing after X finishes measuring it.
  // Observe only its native positioning properties, never our own --rl-y.
  const nativePositions=new Map();
  const nativePosition=el=>[el.style.top,el.style.transform,el.style.translate,el.style.insetBlockStart].join('|');
  const positioning=new MutationObserver(changes=>{
    let changed=false;
    for (const {target} of changes) {
      const value=nativePosition(target);
      if (nativePositions.get(target)===value) continue;
      nativePositions.set(target,value);
      changed=true;
    }
    if (changed) layout();
  });
  function moveCard(node,dy) {
    const y=Math.round(dy*64)/64;
    if (Math.abs(y)<0.02) {
      if (shifted.has(node)) {
        node.removeAttribute('data-rl-move');
        node.style.removeProperty('--rl-y');
        shifted.delete(node);
      }
    } else if (shifted.get(node)!==y || node.style.getPropertyValue('--rl-y')!==y+'px') {
      node.style.setProperty('--rl-y',y+'px');
      node.setAttribute('data-rl-move','');
      shifted.set(node,y);
    }
  }
  // A tall image must not split an otherwise continuous ranking. Only a real
  // gap in X's list or an earlier reading position separates two runs.
  function orderLoaded(cards) {
    const key=R.metric(prefs);
    const now=performance.now();
    // Filtering frees several slots at once. X can populate those slots in
    // successive frames or a later network response. While still on the
    // toolbar, merge slow arrivals too. Never reopen an already frozen run.
    if (!ranks.size && cards.length) fillUntil=now+650;
    const filling=!reading && epoch===0 && (now<=fillUntil || toolbarNode?.matches(':hover'));
    let arrival=null;
    const groups=[], output=[];
    for (const card of cards) {
      const last=groups.at(-1);
      if (last && !card.boundary && card.id===last.id) {
        last.parts.push(card);
        continue;
      }
      let rank=ranks.get(card.id);
      if (!rank) {
        // Once reading, keep newly mounted groups behind the existing run.
        if (arrival===null) arrival=filling?0:++epoch;
        rank={epoch:arrival,value:card[key]};
        ranks.set(card.id,rank);
      } else if (filling && rank.value==null && card[key]!=null) {
        rank.value=card[key];
      }
      groups.push({id:card.id,epoch:rank.epoch,value:rank.value,order:card.order,
        boundary:card.boundary,parts:[card]});
    }
    for (let i=0;i<groups.length;) {
      let j=i+1;
      while (j<groups.length && !groups[j].boundary && groups[j].epoch===groups[i].epoch) j++;
      const part=R.byMetric(groups.slice(i,j),'value');
      for (const group of part) output.push(...group.parts);
      i=j;
    }
    return output;
  }
  // X uses absolutely positioned list items. Only bridge a gap if every
  // sibling in it is a reply we actually masked. A loader, show-more button,
  // unrelated spacer or second list must remain a hard boundary.
  function adjacent(a,b,hidden) {
    if (!a || a.node!==a.cell || b.node!==b.cell || a.cell.parentElement!==b.cell.parentElement ||
        !b.cell.matches('li,[role="listitem"]') || getComputedStyle(b.cell).position!=='absolute') return false;
    let next=a.cell.nextElementSibling;
    while (hidden>0 && emptyCells.has(next)) {next=next.nextElementSibling;hidden--;}
    return !hidden && next===b.cell;
  }
  let guarded=null, virtualList=null;
  function clearLimit() {
    if (!guarded) return;
    guarded.removeAttribute('data-rl-limit');
    guarded.style.removeProperty('--rl-limit');
    guarded=null;
  }
  // When many consecutive replies disappear X can still reserve tens of
  // thousands of pixels for unmounted rows. Clip only the *outer* viewport
  // of the thread. Keep the actual list size, 1px measurement boxes and
  // native positioning intact so X can keep mounting the next rows.
  function limitTail(end,trailing,offset) {
    const list=virtualList;
    let last=slots.at(-1)?.cell;
    const wrap=list?.parentElement;
    while (last && emptyCells.has(last.nextElementSibling)) {
      last=last.nextElementSibling;
      trailing++;
    }
    if (!wrap || !last?.isConnected || last!==list.lastElementChild ||
        !Number.isFinite(end) || (!trailing && emptyCells.size<3 && count.folded<12)) {
      clearLimit();return;
    }
    // A real footer action (e.g. "show more replies") must remain reachable.
    const controls='button,a,[role="button"],[contenteditable="true"]';
    for (let el=list.nextElementSibling;el;el=el.nextElementSibling) {
      if (el.matches(controls) || el.querySelector(controls)) {clearLimit();return;}
    }
    const viewport=window.innerHeight;
    // Retain reading context while allowing enough forward travel to expose
    // hundreds of compressed cells. Do not reduce the current scroll offset.
    const room=Math.max(viewport*.4,trailing+offset+48);
    const edge=Math.ceil(Math.max(viewport+1,end+room));
    // Some X builds put a second, almost viewport-high loading area after
    // the list. Keep its spinner in view but don't let it become a blank page.
    if (Math.max(list.getBoundingClientRect().bottom, wrap.lastElementChild.getBoundingClientRect().bottom)<=edge+1) {
      clearLimit();return;
    }
    const limit=Math.ceil(edge-wrap.getBoundingClientRect().top)+'px';
    if (guarded!==wrap) {
      clearLimit();
      guarded=wrap;
      wrap.setAttribute('data-rl-limit','');
    }
    if (wrap.style.getPropertyValue('--rl-limit')!==limit) wrap.style.setProperty('--rl-limit',limit);
  }
  function layout() {
    if (frame) cancelAnimationFrame(frame);
    frame=0;
    if (!slots.length || stopped) return;
    if (pressed) {deferred=true;return;}
    const cards=[];
    let bottom=null, hidden=0, inset=0, start=null;
    const maxInset=Math.min(260,Math.floor(window.innerHeight/3));
    for (const slot of slots) {
      const {node}=slot;
      if (!node.isConnected) continue;
      if (slot.empty) {
        if (!cards.length && !hidden) start=node.getBoundingClientRect().top;
        hidden++;
        continue;
      }
      const rect=node.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const y=rect.top-(node.hasAttribute('data-rl-move') && node.style.getPropertyValue('--rl-y') ? shifted.get(node)||0 : 0);
      const height=rect.height+(slot.extra?.getBoundingClientRect().height||0);
      const gap=y-(bottom??start??y);
      const previous=cards.at(-1);
      const joined=(hidden>0 || gap<Math.max(160,window.innerHeight/2)) && adjacent(previous,slot,hidden);
      const boundary=!joined && (gap < -1 || gap > hidden+12);
      // Absolute lists ignore negative margins. Only subtract measured
      // 1px hidden rows, capped well inside X's overscan. Carry the previous
      // inset across unmounts above us instead of snapping back to zero.
      const removed=boundary ? 0 : Math.min(Math.max(0,gap),hidden,Math.max(0,maxInset-inset));
      if (bottom===null) {
        inset=Math.max(removed,insets.get(slot.id)||0);
        if (toolbarNode?.isConnected) inset=Math.min(inset,Math.max(0,y-toolbarNode.getBoundingClientRect().bottom));
      }
      else if (boundary) inset=insets.get(slot.id)??inset;
      else inset+=removed;
      insets.set(slot.id,inset);
      // Use the actual bottom edge across sorted runs, even while X still
      // reports the old Y of a just-collapsed card. Never store that large
      // provisional correction as an inset for a later remount.
      let top=joined ? previous.top+previous.height : y-inset;
      if (!previous && toolbarNode?.isConnected) {
        const parent=toolbarNode.closest('li,[role="listitem"]');
        if (parent && adjacent({cell:parent,node:parent},slot,hidden)) top=parent.getBoundingClientRect().bottom;
      }
      cards.push({...slot,y,height,boundary,top,space:joined ? 0 : Math.max(0,gap-removed)});
      bottom=y+height;
      hidden=0;
    }
    const output=prefs.sort ? orderLoaded(cards) : cards;
    let cursor=0, end=toolbarNode?.isConnected ? toolbarNode.getBoundingClientRect().bottom : null;
    for (let k=0;k<output.length;k++) {
      const item=output[k];
      if (!k || !prefs.sort || cards[k].boundary || ranks.get(item.id).epoch!==ranks.get(output[k-1].id).epoch) cursor=cards[k].top;
      else cursor+=cards[k].space;
      const shift=cursor-item.y;
      moveCard(item.node,shift);
      if (item.extra) moveCard(item.extra,shift);
      cursor+=item.height;
      end=Math.max(end??-Infinity,cursor);
    }
    limitTail(end,hidden,inset);
  }
  function arrange(rows=[],bar=null) {
    const keep=new Set(), through=new Set();
    slots=rows;
    toolbarNode=bar;
    const last=rows.at(-1)?.cell;
    const list=last?.parentElement;
    virtualList=last?.matches('li,[role="listitem"]') && list?.matches('ul,[role="list"]') &&
      list.parentElement?.matches('div,section') && getComputedStyle(last).position==='absolute' ? list : null;
    if (virtualList) keep.add(virtualList);
    else clearLimit();
    if (bar && virtualList) keep.add(bar.closest('li,[role="listitem"]')||bar);
    for (const slot of slots) {
      if (slot.empty) continue;
      keep.add(slot.node);
      if (slot.extra) keep.add(slot.extra);
      for (let el=slot.node.parentElement;el && el!==sec && el!==document.body;el=el.parentElement) {
        if (el.matches('[role="list"],[role="region"]')) break;
        if (el.firstElementChild!==el.lastElementChild && el.contains(bar||null)) break;
        through.add(el);
        if (el===slot.cell) break;
      }
    }
    for (const el of shifted.keys()) if (!keep.has(el) || masks.has(el) || emptyCells.has(el)) moveCard(el,0);
    for (const el of bridges) if (!through.has(el)) {el.removeAttribute('data-rl-through');bridges.delete(el);}
    for (const el of through) if (!bridges.has(el)) {el.setAttribute('data-rl-through','');bridges.add(el);}
    let changed=false;
    for (const el of watched) if (!keep.has(el)) {sizing.unobserve(el);watched.delete(el);changed=true;}
    for (const el of keep) if (!watched.has(el)) {sizing.observe(el);watched.add(el);changed=true;}
    if (changed) {
      positioning.disconnect();
      nativePositions.clear();
      for (const el of new Set([...watched,...through])) {
        nativePositions.set(el,nativePosition(el));
        positioning.observe(el,{attributes:true,attributeFilter:['style']});
      }
    }
    layout();
  }
  window.addEventListener('resize',queueLayout,{passive:true});
  window.addEventListener('scroll',startReading,{passive:true});
  window.addEventListener('wheel',startReading,{passive:true});
  window.addEventListener('pointerdown',press,true);
  for (const event of ['pointerup','pointercancel','blur']) window.addEventListener(event,release,true);
  function resetOrder() {
    ranks.clear();
    insets.clear();
    epoch=fillUntil=0;
    reading=pressed=deferred=false;
  }
  function reset() {
    closePanel();
    resetOrder();
    arrange();
    masksFor(new Set(),new Set());
    records.clear();
    cache=new WeakMap();
    plan=null;
    undoMark='';
    for (const a of ownParts.keys()) forget(a);
    thread=null;
    sec=null;
    position.clear();
  }
  function timeline(root,main) {
    return root.closest('[role="region"],[role="list"],[aria-label^="Timeline:"],[aria-label^="时间线"]') ||
      root.closest(cellSel)?.parentElement || main;
  }
  function filterThread(posts,theme,touched,root) {
    const perCell=new Map(), next=new Set(), empty=new Set(), live=new Set(), ads=new Set();
    // A list item can hold an entire branch. Consecutive, unrelated list items
    // must never be joined just because one happens to be authored by us.
    for (const post of posts) {
      const {article,id,user}=post;
      const cell=groupCell(article);
      const data=describe(post);
      // Platform ads can also have a status ID. They do not belong in either
      // the numerator or denominator of the comment counter.
      if (data.ad) {
        if (!live.has(id)) records.delete(id);
        ads.add(article);
        if (prefs.sort || prefs.promo || (prefs.blue && ['none','other'].includes(data.badge))) {
          next.add(article);
          if (cell===article || [...cell.querySelectorAll(tweet)].every(x=>article.contains(x))) empty.add(cell);
        }
        if (!perCell.has(cell)) perCell.set(cell,{ad:true,posts:[]});
        continue;
      }
      let group=perCell.get(cell);
      if (!group) {
        group={id:records.get(id)?.group||id,posts:[]};
        perCell.set(cell,group);
      }
      group.posts.push(post);
      if (live.has(id)) {next.add(article);continue;}
      live.add(id);
      const prev=records.get(id);
      // During remounts the text, badge and permalink do not always arrive
      // together. Retain known data for that ID, never for a reused DOM slot.
      const same=prev && prev.user===user;
      const badgeType=reading && same && prev.badge==='blue' && ['none','unknown'].includes(data.badge)
        ? prev.badge:data.badge;
      const parent=article.getAttribute('data-in-reply-to-status-id') || cell.getAttribute('data-in-reply-to-status-id');
      const anchor=R.validId(parent) && parent!==thread ? (records.get(parent)?.group||parent) : group.id;
      const body=data.text;
      records.set(id,{
        id,user,group:anchor,order:prev?.order??records.size,self:!!account && user===account,
        text:body || (same?prev.text:''),label:data.label||prev?.label||'',
        badge:badgeType,blue:badgeType==='unknown'?null:badgeType==='blue',
        views:data.views??prev?.views??null, likes:data.likes??prev?.likes??null
      });
    }
    plan=R.plan(records,prefs,words,done);
    count.seen=records.size;
    count.folded=plan.hidden.size;
    count.visible=plan.visible.length;
    count.answered=plan.answered;
    count.groups=plan.groups;
    count.ads=ads.size;
    count.rated=0;
    count.visibleHeads=plan.heads.size;
    for (const row of records.values()) {
      count.badges[row.badge]++;
      if (row.text) count.bodies++;
      if (plan.heads.has(row.id) && row[prefs.sort?R.metric(prefs):'views']!=null) count.rated++;
    }
    const targets=[];
    for (const [cell,group] of perCell) {
      if (group.ad) {
        targets.push({node:cell,cell,empty:empty.has(cell),views:null,order:targets.length});
        continue;
      }
      for (const post of group.posts) {
        const {article,id}=post;
        if (plan.hidden.has(id) || next.has(article)) {
          forget(article);
          next.add(article);
        } else {
          render(post,theme);
          touched.add(article);
        }
      }
      if (group.posts.every(p=>next.has(p.article)) && !cell.contains(root?.article||null) &&
          !cell.querySelector('[data-rl-ui="bar"]') && !cell.querySelector('[contenteditable="true"]')) {
        empty.add(cell);
        targets.push({node:cell,cell,empty:true});
        continue;
      }
      // Move the original conversation container, including its connector,
      // action buttons and all visible descendants. Never detach individual
      // replies or use their own impression counts as competing sort keys.
      const first=group.posts.find(p=>!next.has(p.article));
      if (!first || cell.contains(root?.article||null)) continue;
      const id=records.get(first.id)?.group||first.id;
      const head=plan.heads.get(id);
      const tools=ownParts.get(first.article)?.node;
      const extra=tools && !cell.contains(tools)?tools:null;
      targets.push({id,node:cell,cell,extra,views:head?.views,likes:head?.likes,order:targets.length});
    }
    masksFor(next,empty);
    const bar=root && ownParts.get(root.article)?.node;
    if (prefs.sort || empty.size || insets.size) arrange(targets,bar); else arrange();
    updatePanel();
  }
  function refreshNow(explicit=false) {
    if (!ready || stopped) return;
    clearTimeout(refreshTimer);
    cancelAnimationFrame(scanFrame);
    scanFrame=0;
    if (explicit) {
      // Read live counts on the click itself, even before a queued DOM
      // observer runs. Background changes must not reshuffle existing rows.
      cache=new WeakMap();
      resetOrder();
    }
    scan();
  }
  function scan() {
    refreshTimer=0;
    if (!chrome.runtime?.id) { stop(); return; }
    tracker.check();
    if (pressed && source===R.status(location.href)?.id) {deferred=true;return;}
    const who = readUser();
    if (account && !who) {
      if (!missingUserSince) missingUserSince=Date.now();
      if (Date.now()-missingUserSince<450) {
        if (!accountTimer) accountTimer=setTimeout(()=>{accountTimer=0;schedule(true);},460);
        return;
      }
    }
    clearTimeout(accountTimer);
    accountTimer=missingUserSince=0;
    if (who !== account) {setAccount(who); reset();}
    const path = location.pathname;
    const focus = R.status(location.href)?.id;
    const home = path==='/home';
    const route = focus || (home?'home':'other');
    count={seen:0,folded:0,page:focus?'thread':route};
    // X keeps the underlying timeline while its reply dialog is open.
    if (/^\/compose\//.test(path) && document.querySelector('[role="dialog"]')) return;
    const main = document.querySelector('[data-testid="primaryColumn"]') || document.querySelector('main,[role="main"]');
    if (source !== route) {reset(); source=route;}
    if (!main || (!focus && (!home || !prefs.home || !prefs.enabled))) {
      if (ownParts.size || masks.size || emptyCells.size || slots.length) reset();
      return;
    }
    const list = [...main.querySelectorAll(tweet)].filter(a=>!a.closest('[role="dialog"],aside,[role="complementary"],[data-testid="sidebarColumn"]') &&
      !a.parentElement.closest(tweet) && !a.querySelector('a[href*="how-twitter-ads-work"]'));
    const rows = list.map(currentPost).filter(Boolean);
    const root = focus && rows.find(p=>p.id===focus);
    count.cards=list.length;
    count.links=rows.length;
    count.found=!!root;
    count.bodies=0;
    count.badges={blue:0,other:0,none:0,unknown:0};
    const theme = themeFor(main);
    const touched = new Set(), replies=[], homeMasked=new Set(), homeEmpty=new Set();
    if (root) {
      sec=timeline(root.article,main);
      thread=focus;
      toolbar(root.article,theme);
      touched.add(root.article);
    }
    // No guessing from the first visible tweet. The focused post must have been
    // seen in this timeline, even when the virtual scroller unmounts it later.
    if (home || (thread===focus && sec?.isConnected)) {
      let after=!root, stopHere = false;
      const heading = !home && [...sec.querySelectorAll('h2,[role="heading"]')].find(n =>
        !n.closest(tweet) && /^(discover more|more posts|explore more|you might like|相关帖子|发现更多|探索更多|更多帖子|更多貼文|為你推薦|为你推荐)/i.test(n.textContent.trim()));
      for (const post of rows) {
        const {article,id,name,user} = post;
        if (!home) {
          if (!sec.contains(article)) continue;
          if (id===focus) {after=true; continue;}
          if (heading && (heading.compareDocumentPosition(article) & Node.DOCUMENT_POSITION_FOLLOWING)) stopHere=true;
          if (!after || stopHere) {position.set(id,false);continue;}
          if (!root && (position.get(id)===false || BigInt(id)<BigInt(focus))) continue;
          position.set(id,true);
        }
        if (!prefs.enabled) continue;
        if (!home) { replies.push(post);continue; }
        const row = {home, done:done(id)};
        const why=R.reasons(row,prefs,words);
        count.seen++;
        if (why.length) {
          count.folded++;
          homeMasked.add(article);
          const cell=article.closest('[role="listitem"],li,'+cellSel)||article;
          if (cell===article || [...cell.querySelectorAll(tweet)].every(x=>article.contains(x))) homeEmpty.add(cell);
        }
      }
    }
    if (!home && prefs.enabled && thread===focus && sec?.isConnected) {
      filterThread(replies,theme,touched,root);
    } else {
      arrange();
      masksFor(homeMasked,homeEmpty);
      closePanel();
    }
    for (const a of ownParts.keys()) if (!touched.has(a)) forget(a);
    const n = root && ownParts.get(root.article)?.node.querySelector('[data-rl-ui="counter"]');
    const text='Hidden '+count.folded+' / '+count.seen;
    if (n && n.textContent!==text) n.textContent=text;
    if (n) {
      const title=count.seen+' loaded · '+count.folded+' hidden · '+(count.seen-count.folded)+' shown · '+(count.answered||0)+' answered. Review hidden replies.';
      if (n.title!==title) n.title=title;
    }
  }
  function update(changes,area) {
    if (area!=='local') return;
    let resetOpen = false;
    for (const [key,delta] of Object.entries(changes)) {
      if (delta.newValue===undefined) delete marks[key]; else marks[key]=delta.newValue;
      if (Object.hasOwn(R.defaults,key)) {
        const value=delta.newValue ?? R.defaults[key];
        if (value!==prefs[key]) {
          prefs[key]=value;
          resetOpen=true;
        }
      }
      if (key===R.archiveKey(account)) setAccount(account);
    }
    if (resetOpen) words=R.terms(prefs.keywords);
    refreshNow(resetOpen);
  }
  function message(msg,from,reply) {
    if (from.id!==chrome.runtime.id) return;
    if (msg?.type==='rl-status' && from.id===chrome.runtime.id) {
      reply({...count,account,ready});
    }
  }
  function stop() {
    stopped=true;
    clearInterval(timer);
    clearTimeout(accountTimer);
    clearTimeout(refreshTimer);
    cancelAnimationFrame(scanFrame);
    observer.disconnect();
    tracker.stop();
    reset();
    window.removeEventListener('resize',queueLayout);
    window.removeEventListener('scroll',startReading);
    window.removeEventListener('wheel',startReading);
    window.removeEventListener('pointerdown',press,true);
    for (const event of ['pointerup','pointercancel','blur']) window.removeEventListener(event,release,true);
  }
  const contextSel='nav,[role="navigation"],[data-testid="AppTabBar_Profile_Link"],[data-testid="SideNav_AccountSwitcher_Button"],[data-testid="toast"],[data-slot="toast"],[role="alert"],[role="status"],[role="dialog"],[role="heading"],h2';
  // On the return trip X recreates many already classified rows in small
  // groups. Mask those synchronously and reconcile them together. Any new
  // ID, visible reply, changed account, or recycled link takes the full path.
  function maskReturningRows(cells) {
    if (!cells.size || !virtualList || !plan || !prefs.enabled || pressed ||
        thread!==R.status(location.href)?.id || account!==readUser()) return false;
    const articles=[];
    for (const cell of cells) {
      if (!cell.isConnected) {
        if (emptyCells.has(cell)) continue;
        return false;
      }
      if (cell.parentElement!==virtualList || !cell.matches('li,[role="listitem"]') ||
          cell.querySelector('[contenteditable="true"],[data-rl-ui="bar"]')) return false;
      const group=[...cell.querySelectorAll(tweet)].filter(a=>!a.parentElement.closest(tweet));
      if (!group.length) return false;
      for (const a of group) {
        const post=readPost(a);
        if (!post || !plan.hidden.has(post.id) || records.get(post.id)?.user!==post.user) return false;
        articles.push(a);
      }
    }
    for (const cell of cells) if (cell.isConnected) {
      cell.setAttribute('data-rl-empty','');
      emptyCells.add(cell);
    }
    for (const a of articles) {
      a.setAttribute('data-rl-hidden','');
      masks.add(a);
    }
    return true;
  }
  const observer=new MutationObserver(changes=>{
    let dirty=lastPath!==location.pathname, urgent=false;
    let returning=!dirty && !!virtualList;
    const cells=new Set();
    for (const m of changes) {
      const el=m.target.nodeType===1?m.target:m.target.parentElement;
      if (!el || el.closest(ext+',aside,[role="complementary"],[data-testid="sidebarColumn"]')) continue;
      const changed=m.type==='childList'?[...m.addedNodes,...m.removedNodes].filter(n=>!n.matches?.(ext)):null;
      if (changed && !changed.length) continue;
      if (guarded && changed && (el===virtualList || el===guarded ||
          (guarded.contains(el) && !virtualList?.contains(el)))) dirty=true;
      let node=el.closest(tweet);
      if (node || el.closest(contextSel)) dirty=true;
      if (m.type==='attributes' && (m.attributeName==='data-href' || (node && m.attributeName==='href'))) {
        urgent=dirty=true;
        returning=false;
        if (!node) for (const a of el.querySelectorAll(tweet)) cache.delete(a);
      }
      while (node) {
        cache.delete(node);
        node=node.parentElement?.closest(tweet);
      }
      if (changed) for (const n of changed) {
        if (n.nodeType!==1) continue;
        if (n.matches(tweet) || n.querySelector(tweet)) {
          urgent=dirty=true;
          if (el===virtualList) cells.add(n); else returning=false;
          cache.delete(n);
          for (const child of n.querySelectorAll(tweet)) cache.delete(child);
        } else if (!dirty && (n.matches(contextSel) || n.querySelector(contextSel))) dirty=true;
      }
    }
    // Structural changes can occur inside X's own animation frame. Apply
    // masks in this microtask before paint, even in that case. Never listen
    // for our own translate/style changes or schedule work from scrolling.
    if (returning && urgent && maskReturningRows(cells)) schedule();
    else if (ready && !stopped && urgent && !document.hidden) refreshNow();
    else if (dirty) schedule(urgent);
  });
  const timer=setInterval(()=>{
    if (!chrome.runtime?.id) {stop();return;}
    if (lastPath!==location.pathname) {lastPath=location.pathname; schedule();}
  },700);
  store.get(null).then(all=>{
    marks = all;
    for (const k of Object.keys(R.defaults)) prefs[k]=all[k] ?? R.defaults[k];
    words=R.terms(prefs.keywords);
    chrome.storage.onChanged.addListener(update);
    chrome.runtime.onMessage.addListener(message);
    observer.observe(document.body,{subtree:true,childList:true,characterData:true,
      attributes:true,attributeFilter:['href','data-href','data-testid','aria-label','data-icon','data-engagement-action','data-in-reply-to-status-id','data-promoted','title']});
    lastPath=location.pathname;
    ready=true;
    scan();
  }).catch(()=>{stop();warn();});
})();
