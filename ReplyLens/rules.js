/* Shared by the popup, content script, archive reader and offline tests. */
(() => {
  'use strict';
  const defaults = Object.freeze({
    enabled: true, blue: false, rude: true, done: false, own: false,
    promo: false, home: false, keywords: '', auto: true, sort:true, sortBy:'views'
  });
  // Only the sort modes share state. Filters always keep their own values.
  const metric = p => p.sortBy==='likes' ? 'likes' : 'views';
  function selected(p,key) {
    if (key==='native') return !p.sort;
    if (key==='sort' || key==='likes') return p.sort && metric(p)===(key==='sort'?'views':'likes');
    return p[key];
  }
  function optionChange(key,value) {
    if (key==='native') return {sort:false};
    if (key==='sort' || key==='likes') return {sort:value,sortBy:key==='likes'?'likes':'views'};
    return {[key]:value};
  }
  const norm = s => String(s ?? '').normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/gu, '').toLowerCase();
  const handle = s => /^@?[a-z0-9_]{1,15}$/i.test(s || '') ? s.replace(/^@/,'').toLowerCase() : '';
  const validId = s => typeof s === 'string' && /^[1-9]\d{0,19}$/.test(s);
  function status(href) {
    try {
      const u = new URL(href, 'https://x.com');
      if (u.protocol !== 'https:' || !/^(?:www\.)?(?:x\.com|twitter\.com)$/.test(u.hostname)) return null;
      const m = /^\/([a-z0-9_]{1,15}|i\/web)\/status\/([1-9]\d{0,19})\/?$/i.exec(u.pathname);
      return m && { user: handle(m[1]), id: m[2] };
    } catch { return null; }
  }
  // Bounded patterns for direct insults. Disagreement and negative opinions alone are allowed.
  const cnAbuse = /傻[逼比屄哔叉]|煞笔|蠢[货猪狗逼]|狗东西|脑残玩意|死全家|[你妳]妈[死炸]了|[操艹草][你尼泥]妈|去[死屎]吧|滚[你尼]妈|[你妳]给我滚|滚一边去|废物东西|人渣玩意|臭傻|[你妳](?:(?:就|真|可真|他妈|简直|也|才|这|是|个|的){0,6})(?:白痴|废物|脑残|智障|弱智|垃圾|畜生|有病|蠢|傻子|傻狗|有毛病|丢人现眼|没脑子|脑子进水|脑子有病|算个屁|算个什么东西)|[你妳](?:怎么|咋)(?:这么|那么|这麽)(?:蠢|傻|笨)|闭上你的[狗臭]嘴|^(?:白痴|智障|废物|脑残|弱智|滚蛋|滚|去死|畜生|狗屎|垃圾|[你真是个]*s[b比])$/u;
  const enAbuse = /\b(?:f+u+c+k+\s*(?:off|you|u)|go\s+(?:kill|fuck)\s+yourself|kill\s+urself|shut\s+(?:the\s+fuck\s+)?up|you(?:['’]?re|r)?\s+(?:(?:are|a|an|such|complete|fucking|so|total|absolute)\s+){0,5}(?:idiots?|morons?|stupid|trash|losers?|pathetic|dumb|clowns?|worthless|disgusting)|dumbass|asshole|piece of shit)\b|^(?:idiot|moron|stfu|loser|kys)[!. ]*$/i;
  function abusive(text) {
    const s = norm(text);
    const flat = s.replace(/[\s\p{P}\p{S}]/gu, '');
    return cnAbuse.test(flat) || enAbuse.test(s.replace(/[\s\p{P}]+/gu,' ').trim()) || enAbuse.test(s);
  }
  const ad = /(?:私信我|加我|加微|加v|联系我).{0,10}(?:带你|进群|赚钱|领[取福]|返[佣利]|免费|稳赚|福利|看主页)|(?:日赚|月入)\d{3,}|稳赚不赔|点我头像.{0,6}(?:领|看福利|有惊喜)|主页有福利|带单群|免费进群|扫码进群|互[关粉]必回|\b(?:dm me (?:for|to) (?:a |an )?(?:promo|collab|earn|profit|invest|free)|follow (?:me )?for follow|guaranteed (?:returns?|profit)|claim (?:your )?free (?:crypto|airdrop)|check (?:out )?my bio)\b/iu;
  function terms(s) {
    return [...new Set(norm(s).split(/[\n,，、;；]/u).map(t => t.trim()).filter(Boolean))];
  }
  function reasons(row,prefs,words = terms(prefs.keywords)) {
    if (!prefs.enabled) return [];
    if (row.home) return prefs.home && row.done ? ['Already replied'] : [];
    if (row.self) return prefs.own ? ['My reply'] : [];
    const result = [];
    if (prefs.done && row.done) result.push('Answered');
    if (prefs.blue && row.blue === false) result.push('No blue check');
    if (prefs.rude && abusive(row.text)) result.push('Possible abuse');
    if (prefs.promo && ad.test(norm(row.text))) result.push('Possible promotion');
    if (words.length) {
      const s = norm(row.text);
      if (words.some(t => s.includes(t))) result.push('Muted word');
    }
    return result;
  }
  // A colored badge must be distinctly blue. Grey/corporate badges don't pass.
  function blueColor(color) {
    if (/^#[a-f\d]{6}$/i.test(color)) {
      const [r,g,b]=color.slice(1).match(/../g).map(s=>parseInt(s,16));
      return blueColor('rgb('+[r,g,b].join(',')+')');
    }
    if (/^(oklch|oklab|color|lab|lch)\(/i.test(color) && typeof OffscreenCanvas!=='undefined') {
      const c=new OffscreenCanvas(1,1).getContext('2d');
      c.fillStyle=color;c.fillRect(0,0,1,1);
      const [r,g,b]=c.getImageData(0,0,1,1).data;
      return blueColor('rgb('+[r,g,b].join(',')+')');
    }
    const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(color);
    if (!m) return false;
    const [r,g,b] = m.slice(1).map(Number);
    return b >= 145 && b - r >= 48 && b - g >= 25 && g >= r - 10;
  }
  function archiveIds(raw) {
    const clean = raw.trim().replace(/^window\.YTD\.tweets?\.part\d+\s*=\s*/i, '').replace(/;\s*$/, '');
    const rows = JSON.parse(clean);
    if (!Array.isArray(rows) || (rows.length > 0 && !rows.some(x => x?.tweet || x?.id_str || x?.in_reply_to_status_id_str)))
      throw Error('Invalid X archive');
    const ids = new Set();
    for (const item of rows) {
      const t = item?.tweet ?? item;
      const val = t?.in_reply_to_status_id_str ?? t?.in_reply_to_status_id;
      const id = Number.isSafeInteger(val) ? String(val) : val;
      if (validId(id)) ids.add(id);
    }
    return [...ids];
  }
  const markKey = (user,id) => 'reply:' + user + ':' + id;
  const archiveKey = user => 'archive:' + user;
  function parseViews(raw) {
    const text = norm(raw).trim().replace(/[\u00a0\u202f]/g,' ');
    const n = text.match(/^(?:(?:views?|impressions?|浏览量?|瀏覽量?|曝光量?|查看次数|观看次数)\s*[:：]?\s*)?(\d{1,3}(?:[, ]\d{3})+|\d+)(\.\d+)?\s*(万|萬|亿|億|千|k|m|b)?\s*(?:次)?\s*(?:views?|impressions?|浏览量?|瀏覽量?|曝光量?|查看(?:次数)?|观看(?:次数)?)?(?:[.。·,， ]*(?:view post analytics|view analytics|查看帖子分析|查看分析|查看貼文分析))?[.。]?$/u);
    if (!n) return null;
    const value=Number(n[1].replace(/[, ]/g,'')+(n[2]||''));
    const scale=({k:1e3,千:1e3,万:1e4,萬:1e4,m:1e6,亿:1e8,億:1e8,b:1e9})[n[3]]||1;
    const result=Math.round(value*scale);
    return Number.isSafeInteger(result) ? result : null;
  }
  // Prefer the number immediately tied to the like label. Mixed action bars
  // also contain reply, repost, bookmark and impression counts.
  const likeNumber=/(\d+(?:,\d{3})*(?:\.\d+)?\s*[kmb万萬亿億千]?)\s*(?:(?:次|个|個|人)?\s*(?:点赞|點讚|喜欢|喜歡|赞|讚)|(?:件の)?いいね|likes?\b)/u;
  function parseLikes(raw,standalone=false) {
    const text=norm(raw).trim().replace(/[\u00a0\u202f]/g,' ');
    const match=text.match(likeNumber) ||
      text.match(/^(?:likes?|点赞数?|點讚數?|喜欢|喜歡|赞|讚|いいね)\s*[:：]?\s*(\d+(?:,\d{3})*(?:\.\d+)?\s*[kmb万萬亿億千]?)$/u);
    if (match) return parseViews(match[1]);
    return standalone && /^\d+(?:,\d{3})*(?:\.\d+)?\s*[kmb万萬亿億千]?$/u.test(text) ? parseViews(text) : null;
  }
  // A conversation is identified by its top reply, never by the author's name.
  // The map holds one entry per status, including rows currently recycled by X.
  function plan(records,prefs,words,done) {
    const threads = new Map(), hidden=new Map(), visible=[], heads=new Map();
    let answered=0;
    for (const row of records.values()) {
      const key=row.group||row.id;
      if (!threads.has(key)) threads.set(key,[]);
      threads.get(key).push(row);
    }
    for (const [key,rows] of threads) {
      const whole=prefs.enabled && prefs.done && rows.some(r=>done(r.id) || (r.self && r.id!==key));
      // Check the head before applying the exception for my own replies.
      // A blue badge on a follow-up cannot rescue a non-blue conversation.
      const head=records.get(key);
      const hideBranch=prefs.enabled && prefs.blue && head?.blue===false && !head.self;
      if (whole) answered++;
      for (const r of rows) {
        const why=whole?['Answered thread']:hideBranch && r.id!==key?['No blue check on parent']:reasons({...r,done:false},prefs,words);
        if (why.length) hidden.set(r.id,why);
        else {
          visible.push(r);
          // A hidden or unloaded parent never lends its place to a child.
          if (r.id===key) heads.set(key,r);
        }
      }
    }
    return {visible,hidden,heads,answered,groups:threads.size};
  }
  function byMetric(rows,key) {
    return [...rows].sort((a,b)=>((b[key]??-1)-(a[key]??-1)) || (a.order-b.order));
  }
  const byViews = rows => byMetric(rows,'views');
  const articleSel = 'article,[role="article"]';
  const replySel = '[data-testid="reply"],[data-engagement-action="reply"],button[aria-label$="。回复"],button[aria-label$="。回覆"],button[aria-label$=". Reply" i],[role="button"][aria-label$="。回复"],[role="button"][aria-label$=". Reply" i]';
  globalThis.ReplyLens = Object.freeze({defaults, articleSel, replySel, norm, handle, validId, status, abusive, terms,
    reasons, blueColor, archiveIds, markKey, archiveKey, parseViews, parseLikes, plan, byViews,
    metric, selected, optionChange, byMetric});
})();
