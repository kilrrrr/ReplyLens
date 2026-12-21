/* A click opens a draft. Only a new X success notification can confirm a send. */
(() => {
  'use strict';
  const R = globalThis.ReplyLens;
  const TWEET = R.articleSel;
  const DIALOG = '[role="dialog"],[data-testid="sheetDialog"]';
  const EDITOR = '[data-testid^="tweetTextarea_"],[contenteditable="true"][role="textbox"],[contenteditable="true"][data-lexical-editor],textarea[placeholder],[contenteditable="true"][aria-label]';
  const SEND = '[data-testid="tweetButton"],[data-testid="tweetButtonInline"]';
  const TOAST = '[data-testid="toast"],[data-slot="toast"],[role="alert"],[role="status"]';
  const COLUMN = '[data-testid="primaryColumn"],main,[role="main"]';
  function sendButton(b) {
    if (!b || b.closest('[data-rl-ui]')) return false;
    if (b.matches(SEND)) return true;
    if (!/^(回复|回覆|回復|Reply)$/i.test(b.textContent.trim()) || b.closest(R.replySel)) return false;
    const panel=b.closest(DIALOG) || b.closest(COLUMN);
    return !!panel?.querySelector(EDITOR);
  }
  const success = /(?:\b(?:your )?(?:post|reply|tweet) (?:has been |was )?sent\b|^(?:posted|replied|reply sent)\b|(?:你的|您的)?(?:回复|回覆|推文|帖子|貼文|貼子|帖文)(?:已(?:成功)?)?(?:发送|發送|送出|发布|發佈|發出)(?:成功)?|^(?:发送成功|已发送|已傳送|已發送))/i;
  const failed = /fail|error|couldn.t|not sent|try again|went wrong|scheduled|draft|undo|失败|失敗|错误|錯誤|无法|無法|未发送|未傳送|定时|排程|草稿|撤销|取消发送/i;

  function tracker({readPost, user, active, save}) {
    let draft, sending;
    const clock = () => Date.now();
    function capture(button) {
      const author = user();
      sending = null;
      if (!active() || !author || button.matches('[disabled],[aria-disabled="true"]')) return;
      const modal = button.closest(DIALOG);
      let target;
      if (modal) {
        // The reply dialog often has a shortened preview with no time link.
        const preview = modal.querySelector(TWEET);
        const info = preview && readPost(preview);
        if (draft && draft.user === author && (draft.modal === modal || (!draft.modal && clock() - draft.start < 8000))) {
          if (info && info.id !== draft.id) return;
          target = draft.id;
        }
      } else if (!button.matches('[data-testid="tweetButton"]') && button.closest(COLUMN)) {
        target = R.status(location.href)?.id;
      }
      if (!target) return;
      sending = {user:author, id:target, until:clock()+25000,
        old: new Map([...document.querySelectorAll(TOAST)].map(n => [n,n.textContent]))};
    }
    function click(e) {
      if (!e.isTrusted || !(e.target instanceof Element)) return;
      const reply = e.target.closest(R.replySel);
      if (reply) {
        const article = reply.closest(TWEET);
        const post = article && readPost(article);
        const name = user();
        draft = post && name && active() ? {id:post.id,user:name,start:clock()} : null;
        sending = null;
      } else {
        const b=e.target.closest(SEND+',button,[role="button"]');
        if (sendButton(b)) capture(b);
        else if (e.target.closest('[data-testid="SideNav_NewTweet_Button"],[data-testid="app-bar-close"],[data-testid="confirmationSheetConfirm"]')) draft = null;
      }
    }
    function key(e) {
      if (!e.isTrusted || !(e.target instanceof Element)) return;
      if (e.key === 'Escape') draft = null;
      if (e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey) || !e.target.closest(EDITOR)) return;
      const panel = e.target.closest(DIALOG) || e.target.closest(COLUMN);
      const btn = panel?.querySelector(SEND) || (panel && [...panel.querySelectorAll('button')].find(sendButton));
      if (btn) capture(btn);
    }
    function check() {
      if (draft && !draft.modal && clock() - draft.start < 8000) {
        draft.modal = [...document.querySelectorAll(DIALOG)].find(n => n.querySelector(EDITOR));
      }
      if (draft && ((draft.modal && !draft.modal.isConnected) || (!draft.modal && clock()-draft.start >= 8000))) draft = null;
      if (!sending) return;
      if (clock() > sending.until || !active() || user() !== sending.user) { sending = null; return; }
      for (const node of document.querySelectorAll(TOAST)) {
        if (node.closest(TWEET) || node.closest(EDITOR) || node.querySelector(TWEET)) continue;
        const msg = node.textContent.trim();
        if (!msg || msg.length > 280 || sending.old.get(node) === node.textContent) continue;
        if (failed.test(msg)) { sending=null; return; }
        const link = R.status(node.querySelector('a[href*="/status/"]')?.href);
        const ownLink = link && link.user === sending.user && link.id !== sending.id;
        if ((link && link.user && !ownLink) || (!ownLink && !success.test(msg))) continue;
        const {user:name,id} = sending;
        sending = draft = null;
        save(name,id,true);
        return;
      }
    }
    document.addEventListener('click',click,true);
    document.addEventListener('keydown',key,true);
    return {check, stop() {
      document.removeEventListener('click',click,true);
      document.removeEventListener('keydown',key,true);
    }};
  }
  globalThis.makeReplyTracker = tracker;
})();
