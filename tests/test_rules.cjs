const assert = require('node:assert/strict');
const test = require('node:test');
require('../ReplyLens/rules.js');
const R = globalThis.ReplyLens, opts={...R.defaults,sort:false,blue:true,done:true,home:true,promo:true,keywords:'机票，AirDrop'};
const base={blue:true,done:false,self:false,text:'我不太认同，能不能给个出处？'};
test('total views only, CJK and compact English; stable order, unknown last',()=>{
 for (const [raw,n] of [['Views: 185',185],['浏览量：2,693,975',2693975],['1.2万 次浏览',12000],['2.8M Views. View post analytics',2800000],['3.5K',3500],['0 次查看',0],['4/h',null],['12 likes',null],['9 replies, 100 views',null],['1 条回复、1 次点赞',null]]) assert.equal(R.parseViews(raw),n,raw);
 assert.deepEqual(R.byViews([null,0,99,10,99].map((views,order)=>({views,order}))).map(r=>r.order),[2,4,3,1,0]);
});
test('like counts are distinct from impressions, bookmarks and rates',()=>{
 for (const [label,n] of [['1 次点赞。已点赞',1],['3 条回复、4 转帖、82 次点赞、700 次观看',82],
  ['0 likes. Like',0],['2,530 Likes. Unlike',2530],['Like: 1.2K',1200],['2.7万 次点赞',27000],['15 個喜歡',15],
  ['7 replies, 3 reposts, 5 likes, 9 bookmarks',5],['4.1M likes',4100000],['1 件のいいね',1],
  ['赞',null],['100 views',null],['555',null],['330/h',null],['4 bookmarks, 1 reply',null]])assert.equal(R.parseLikes(label),n,label);
 assert.equal(R.parseLikes('2.3K',true),2300);
 assert.equal(R.parseLikes('5 views',true),null);
});
test('only ranking modes are exclusive, all filters stay on across switches',()=>{
 for(const key of ['sort','likes']){
  const p={...opts,...R.optionChange(key,true)};
  assert.equal(R.selected(p,'blue'),true);
  assert.deepEqual(R.reasons({...base,blue:false},p),['No blue check']);
  assert.deepEqual(R.reasons({...base,blue:false,text:'你是个白痴'},p),['No blue check','Possible abuse']);
  assert.equal(R.selected({...p,...R.optionChange('native',true)},'blue'),true);
  for (const option of ['blue','own','done','rude','promo','home']){
    for(const on of [true,false]){
      const change=R.optionChange(option,on);
      assert.deepEqual(change,{[option]:on});
      assert.equal(R.selected({...p,...change},key),true);
    }
  }
  assert.deepEqual(R.reasons({...base,blue:false},{...p,blue:false}),[]);
  const other=key==='likes'?'sort':'likes';
  const q={...p,...R.optionChange(other,true)};
  assert.equal(R.selected(q,other),true);
  assert.equal(R.selected(q,key),false);
  assert.equal(q.blue,true);
  const rows=[null,2,5,5,0].map((n,order)=>({views:n,likes:n,order,blue:order===1||order===3}));
  assert.deepEqual(R.byMetric(rows,R.metric(p)).map(x=>x.order),[2,3,1,4,0]);
 }
});
test('only visible conversation heads supply ranking counts, never children',()=>{
 const records=new Map([['1','1',4,false],['2','1',999,true],['3','3',5,true],['4','7',888,true]].map(
   ([id,group,n,blue])=>[id,{...base,id,group,likes:n,views:n,blue}]));
 for (const key of ['views','likes']) {
   const ids=blue=>R.byMetric(R.plan(records,{...opts,blue,sort:true,sortBy:key},[],()=>false).heads.values(),key).map(r=>r.id);
   assert.deepEqual(ids(false),['3','1']);
   assert.deepEqual(ids(true),['3']);
 }
});
test('whole conversation with mine anywhere below the top; no leakage to same author',()=>{
 const records=new Map([['1','1',false],['2','1',true],['3','1',false],['4','4',false],['5','5',true]].map(([id,group,self])=>[id,{...base,id,group,self}]));
 const calc=(prefs,id)=>R.plan(records,prefs,[],k=>k===id);
 const a=calc(opts);
 assert.equal(a.answered,1);
 assert.deepEqual([...a.hidden.keys()],['1','2','3']);
 assert.deepEqual(a.visible.map(x=>x.id),['4','5']);
 assert.deepEqual([...calc({...opts,done:false,own:true}).hidden.keys()],['2','5']);
 assert.equal(calc(opts,'4').hidden.size,4);
 records.get('2').self=false;
 assert.equal(calc(opts,'3').hidden.size,3);
 assert.equal(calc(opts).hidden.size,0);
});
test('blue-only masks non-blue conversations including my replies, without double counting',()=>{
 const rows=[['1','1',false,false],['2','1',true,true],['3','1',true,false],
             ['4','4',true,false],['5','4',true,true],['6','6',true,true]];
 const records=new Map(rows.map(([id,group,blue,self])=>[id,{...base,id,group,blue,self}]));
 const calc=changes=>R.plan(records,{...opts,done:false,...changes},[],()=>false);
 assert.deepEqual([...calc({}).hidden.keys()],['1','2','3']);
 assert.deepEqual(calc({}).hidden.get('2'),['No blue check on parent']);
 assert.deepEqual(calc({}).visible.map(r=>r.id),['4','5','6']);
 assert.equal(calc({done:true}).hidden.size,5);
 assert.equal(calc({done:true}).answered,2);
 assert.equal(calc({blue:false}).hidden.size,0);
 assert.equal(calc({enabled:false}).hidden.size,0);
});
test('normal disagreement stays',()=>{
 for (const text of ['我不同意，这个结论是错的。','研究方法有问题','I disagree, this is a bad idea.','That assumption is wrong','这条消息我没看懂','我觉得这次成绩不理想','This analysis is incomplete.','分享一下你的工作流','你怎么测的？']) assert.equal(R.abusive(text),false,text);
});
test('direct insults in mixed scripts',()=>{
 for (const text of ['你是真傻逼','蠢 货！','你这个白痴','你就是个废物','滚！','你怎么这么蠢','You are an idiot!','ＹＯＵ are such a loser.','shut up','FUCK OFF','傻\u200b逼']) assert.equal(R.abusive(text),true,text);
});
test('case-insensitive literal keywords, delimiter, no regex',()=>{
 assert.deepEqual(R.terms('  abc，ＡＢＣ;.*、  , ,约稿'),['abc','.*','约稿']);
 assert.deepEqual(R.reasons({...base,text:'AIRDROP'},opts),['Muted word']);
 assert.deepEqual(R.reasons(base,{...opts,keywords:'.*'}),[]);
});
test('only flag known absence of blue, own protected',()=>{
 assert.deepEqual(R.reasons({...base,blue:false},opts),['No blue check']);
 assert.deepEqual(R.reasons({...base,blue:null},opts),[]);
 assert.deepEqual(R.reasons({...base,blue:false,self:true,done:true,text:'滚！'},opts),[]);
 assert.deepEqual(R.reasons({...base,self:true},{...opts,own:true}),['My reply']);
});
test('home opt-in, pause, combined reasons',()=>{
 const row={...base,blue:false,text:'你是个白痴，私信我进群',done:true};
 assert.deepEqual(R.reasons(row,opts),['Answered','No blue check','Possible abuse','Possible promotion']);
 assert.deepEqual(R.reasons({...row,home:true},opts),['Already replied']);
 assert.deepEqual(R.reasons({...row,home:true},{...opts,home:false}),[]);
 assert.deepEqual(R.reasons(row,{...opts,enabled:false}),[]);
});
test('badge colors',()=>{
 assert.equal(R.blueColor('rgb(29, 155, 240)'),true);
 for (const c of ['rgb(255, 196, 0)','rgb(131, 138, 145)','rgb(255, 255, 255)','rgb(241, 188, 67)']) assert.equal(R.blueColor(c),false);
});
test('status IDs and handles',()=>{
 assert.deepEqual(R.status('/a_B/status/1999999999999999999?s=20'),{user:'a_b',id:'1999999999999999999'});
 assert.equal(R.status('https://bad.example/u/status/77'),null);
 assert.equal(R.status('/home'),null);
 assert.equal(R.status('/foo/status/770/photo/1'),null);
 assert.equal(R.handle('@Bad-name'),'');
});
test('archive never executes JS, preserves digit strings and ignores unsafe numbers',()=>{
 const r='window.YTD.tweets.part0 = [{"tweet":{"in_reply_to_status_id_str":"1900123456789012345"}},{"tweet":{"in_reply_to_status_id_str":"1900123456789012345"}},{"tweet":{"in_reply_to_status_id":1900123456789012345}},{"tweet":{"id_str":"8"}},{"tweet":{"in_reply_to_status_id_str":"x"}}];';
 assert.deepEqual(R.archiveIds(r),['1900123456789012345']);
 assert.throws(()=>R.archiveIds('window.YTD.tweets.part0 = [];globalThis.bad=1'));
 assert.equal(globalThis.bad,undefined);
});
