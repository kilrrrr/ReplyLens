(async () => {
  'use strict';
  const $=id=>document.getElementById(id);
  const R=globalThis.ReplyLens, db=chrome.storage.local;
  const options=await db.get(R.defaults);
  const showError = () => {
    $('error').hidden=false;
    $('error').textContent='Couldn’t save changes. Check your browser storage.';
  };
  function display() {
    $('powerLabel').textContent=options.enabled?'On':'Paused';
    for (const el of document.querySelectorAll('input[type="checkbox"],input[name="ranking"]')) el.checked=R.selected(options,el.id);
    const n=R.terms(options.keywords).length;
    $('wordCount').textContent=n?n+' · Separate with commas':'Separate with commas';
  }
  let tab, statusTimer;
  async function showStatus() {
    const state=tab && await chrome.tabs.sendMessage(tab.id,{type:'rl-status'}).catch(()=>null);
    let label = 'Open a post on X. If it’s already open, save your draft and reload the page.';
    $('count').textContent='';
    $('coverage').hidden=true;
    if (!options.enabled) label='Filters and reply tracking are paused.';
    else if (state?.ready) {
      if (!state.account && (options.home || options.done || options.own)) label='Sign in to X and reload to use account filters.';
      else if (state.page==='thread' || (state.page==='home'&&options.home)) {
        label=state.page==='home'?'Home · '+state.seen+' loaded':state.seen+' loaded';
        $('count').textContent=state.folded+' hidden · '+(state.seen-state.folded)+' shown';
        if (state.page==='thread' && state.seen && state.badges) {
          const b=state.badges;
          const metric=R.selected(options,'likes')?'likes':'views';
          $('coverage').textContent=(state.answered||0)+' answered · '+b.blue+' blue checks · '+(state.rated||0)+'/'+(state.visibleHeads||0)+' with '+metric;
          $('coverage').title='Only visible top-level replies count toward sorting. Nested replies and ads are excluded.';
          $('coverage').hidden=false;
        }
        if (state.page==='thread' && !state.found && !state.seen) {
          label=state.cards?'Scroll up to the original post.':'Waiting for the original post…';
          $('count').textContent=state.cards?'Links '+state.links+' / '+state.cards:'';
        } else if (state.page==='thread' && state.seen && state.bodies===0) {
          label=state.seen+' loaded · No text found';
        }
      } else label='Open a post on X to filter and sort replies.';
      if (state.account) sessionStorage.setItem('rl-account',state.account);
    }
    $('status').textContent=label;
  }
  for (const key of [...Object.keys(options),'native','likes']) {
    const el=$(key);
    if (!el) continue;
    const word=key==='keywords';
    if (word) el.value=options[key];
    el.addEventListener(word?'input':'change',()=>{
      const patch=R.optionChange(key,word?el.value:el.checked);
      Object.assign(options,patch);
      display();
      $('error').hidden=true;
      db.set(patch).then(()=>{
        clearTimeout(statusTimer);
        statusTimer=setTimeout(showStatus,40);
      }).catch(showError);
    });
  }
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area!=='local') return;
    for (const [key,delta] of Object.entries(changes)) {
      if (Object.hasOwn(R.defaults,key)) options[key]=delta.newValue??R.defaults[key];
    }
    display();
  });
  display();
  $('history').onclick=()=>{
    const user=R.handle(sessionStorage.getItem('rl-account'));
    chrome.tabs.create({url:chrome.runtime.getURL('history.html')+(user?'#'+user:'')});
  };
  [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  await showStatus();
  setInterval(showStatus,1200);
})();
