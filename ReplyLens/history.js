(async () => {
  'use strict';
  const R=globalThis.ReplyLens, db=chrome.storage.local;
  const $=id=>document.getElementById(id);
  const name=()=>R.handle($('account').value.trim());
  const note=(msg,err=false)=>{
    $('result').textContent=msg;
    $('result').classList.toggle('error',err);
  };
  let busy=false;
  function setBusy(on) {
    busy=on;
    $('account').disabled=on;
    $('choose').disabled=on || !name();
    $('clear').disabled=on || !name();
  }
  async function display() {
    const user=name();
    const data=await db.get(null);
    if (name()!==user) return;
    const prefix='reply:'+user+':';
    const set=new Set(data[R.archiveKey(user)]||[]);
    const users=new Set();
    for (const [key,val] of Object.entries(data)) {
      if (/^(reply|archive):/.test(key)) users.add(key.split(':')[1]);
      if (key.startsWith(prefix)) {
        const id=key.slice(prefix.length);
        if(val) set.add(id); else set.delete(id);
      }
    }
    $('accounts').replaceChildren(...[...users].map(x=>new Option('@'+x,'@'+x)));
    $('stats').textContent=user?set.size+(set.size===1?' record':' records'):'Enter a valid X handle';
    $('choose').disabled=busy || !user;
    $('clear').disabled=busy || !user || (!data[R.archiveKey(user)] && !Object.keys(data).some(k=>k.startsWith(prefix)));
  }
  const me=R.handle(location.hash.slice(1));
  if (me) $('account').value='@'+me;
  $('auto').checked=(await db.get({auto:true})).auto;
  $('auto').onchange=async()=>{
    try {await db.set({auto:$('auto').checked});}
    catch {$('auto').checked=!$('auto').checked;note('Couldn’t save changes. Check your available storage.',true);}
  };
  $('account').oninput=()=>{note('');display();};
  $('choose').onclick=()=>{if (name()) $('files').click();};
  $('files').onchange=async()=>{
    const files=Array.from($('files').files);
    $('files').value='';
    const user=name();
    if (!files.length || !user || busy) return;
    setBusy(true);
    try {
      const key=R.archiveKey(user);
      const saved=await db.get(key);
      const ids=new Set(saved[key]||[]);
      const before=ids.size;
      for (const [i,file] of files.entries()) {
        note('Reading file '+(i+1)+' of '+files.length+'…');
        if (file.size>200*1024*1024) {note('Choose files of 200 MB or less. You can import multiple parts.',true);return;}
        let batch;
        try {batch=R.archiveIds(await file.text());}
        catch {note('Unrecognized file. Choose data/tweets.js from your extracted X archive.',true);return;}
        for (const id of batch) ids.add(id);
      }
      if (ids.size===before) {note('No new reply records found. Your history is unchanged.');return;}
      if (!confirm('Add '+(ids.size-before)+' new reply IDs to the history for @'+user+'? Check the account before continuing.')) {note('Import canceled.');return;}
      await db.set({[key]:[...ids]});
      note('Import complete. Previously removed marks stay cleared.');
    } catch {note('Import failed. Check your storage or try smaller files.',true);}
    finally {setBusy(false);await display();}
  };
  $('clear').onclick=async()=>{
    const user=name();
    if (busy || !user || !confirm('Clear all local reply history for @'+user+'? This cannot be undone.')) return;
    setBusy(true);
    try {
      const data=await db.get(null);
      await db.remove(Object.keys(data).filter(k=>k.startsWith('reply:'+user+':') || k===R.archiveKey(user)));
      note('Cleared local history for @'+user+'.');
    } catch {note('Couldn’t clear history. Try again.',true);}
    finally {setBusy(false);await display();}
  };
  chrome.storage.onChanged.addListener(()=>{if(!busy) display();});
  await display();
})();
