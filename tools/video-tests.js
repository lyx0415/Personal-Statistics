// 所有网址、页面与封面均在测试内存中构造，不访问真实服务、不进入小程序资源。
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const sharp = require('sharp');
const { instance, event, reset, toasts } = require('./mini-mock');
const V = require('./verify-videos');
const P = require('./douyin-public');
const G = require('../miniprogram/utils/guide-index');
const { topics, matches } = require('./guide-topics');
const videos = require('../miniprogram/utils/guide-videos');
const videoId = '1000000000000000000';
const secondId = '1000000000000000001';
const name = '谭成义';
const secUid = 'fixture_public_uid_0000';
const author = { nickname:name,secUid };
const url = P.link(videoId);
const short = 'https://v.douyin.com/sample-test/';
const cover = 'https://p0.douyinpic.com/unit-test.jpg?expires=1';
const review = { date:'2024-02-29',second:5,observation:'测试用动作核对说明',matched:true,mobile:true,coverApproved:true };
const item = (patch={}) => ({
  aweme_id:videoId, desc:'杠铃卧推教学', author:{nickname:name,sec_uid:secUid},video:{cover:{url_list:[cover]}}, ...patch,
});
function html(...items) {
  const json=JSON.stringify({loaderData:{current:{videoInfoRes:{item_list:items}}}});
  return '<script>window._ROUTER_DATA = ' + json + ';</script>';
}
function response(body,mime='text/html',status=200) {
  return new Response(body,{status,headers:{'content-type':mime}});
}
function redirect(to) {
  return new Response('',{status:302,headers:{location:to}});
}
function transport({ patch, bytes, calls=[] }={}) {
  return async (address, opts) => {
    calls.push(address);
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.redirect,'manual');
    if(address === short) return redirect('https://www.douyin.com/video/'+videoId+'?drop=1');
    if(address === cover) return response(bytes || await sharp({create:{width:400,height:600,channels:3,background:'#644488'}}).jpeg().toBuffer(),'image/jpeg');
    if(address===url || address==='https://www.douyin.com/video/'+videoId) {
      return response(html(item({aweme_id:secondId}),item(patch)));
    }
    throw Error('unexpected URL');
  };
}
async function fixture() {
  const {draft}=await V.inspect('bench',url,author,transport());
  return { author, entries:[{...draft,review}] };
}
beforeEach(reset);

test('精选动作与视频核对范围一致，排除相近变式和错误部位', () => {
  assert.deepEqual(Object.keys(topics).sort(),G.selection(0).map((r)=>r.id).sort());
  assert.equal(matches('bench','平板杠铃卧推教学'),true);
  assert.equal(matches('bench','上斜杠铃卧推教学'),false);
  assert.equal(matches('bench','杠铃划船'),false);
  assert.equal(matches('incline','上斜哑铃卧推'),true);
  assert.equal(matches('cableY','龙门架 Y 举'),true);
  assert.equal(matches('reverseHyper','山羊挺身'),false);
  assert.equal(matches('adduction','坐姿髋外展'),false);
  assert.equal(matches('rdl','硬拉'),false);
});

test('只认真实作品路由，拒绝非 HTTPS、混淆域名、登录页、多个链接和跨域跳转', async () => {
  for(const bad of [
    'http://www.douyin.com/video/'+videoId, 'https://user@www.douyin.com/video/'+videoId,
    'https://www.douyin.com.evil.invalid/video/'+videoId, 'https://www.douyin.com/search/卧推',
    'https://www.douyin.com/user/abc','https://www.douyin.com:1234/video/'+videoId,
    'https://www.iesdouyin.com/login','https://v.douyin.com/',
  ]) assert.throws(()=>P.allowed(bad));
  assert.throws(()=>P.source(short+' '+url));
  assert.throws(()=>P.allowed('https://fake.douyinpic.com.example.org/img',true));
  await assert.rejects(P.request(url,false,async()=>redirect(P.link(secondId))),/ID 改变/);
  await assert.rejects(P.request(short,false,async()=>redirect('https://example.invalid/')),/原作页/);
  await assert.rejects(P.request(short,false,async()=>redirect(short)),/循环/);
  await assert.rejects(P.request(url,false,async()=>response('missing','text/html',404)),/404/);
  await assert.rejects(P.original(url,async()=>response('请登录验证身份')),/公开元数据/);
  await assert.rejects(P.request(url,false,async()=>response('','image/jpeg')),/类型不符/);
  await assert.rejects(P.request(url,false,async()=>response('x'.repeat(6*1024*1024+1))),/大小限制/);
});

test('作品 ID 精确匹配，不采信推荐、浮点数 ID、伪造脚本或缺失字段', () => {
  const data=encodeURIComponent(JSON.stringify({ detail:item() }));
  assert.equal(P.metadata('<script id="RENDER_DATA">'+data+'</script>',videoId).secUid,secUid);
  assert.throws(()=>P.metadata(html(item({aweme_id:secondId})),videoId),/公开元数据/);
  assert.throws(()=>P.metadata(html(item({aweme_id:Number(videoId)})),videoId),/公开元数据/);
  assert.throws(()=>P.metadata(html(item(),item({desc:'其他作品'})),videoId),/冲突/);
  assert.throws(()=>P.metadata(html(item({author:{nickname:name}})),videoId),/作者/);
  assert.throws(()=>P.metadata(html(item({video:{}})),videoId),/封面/);
  assert.throws(()=>P.metadata('<script>window._ROUTER_DATA=alert(1)</script>',videoId),/公开元数据/);
});
test('分享短链去追踪参数，再核对手机页和封面。作者同名异号、标题或假图片均不放行', async () => {
  const calls=[];
  const {draft,cover:jpg}=await V.inspect('bench','复制打开抖音 '+short+'?track=foo 其他文字',author,transport({calls}));
  assert.deepEqual(calls,[short,'https://www.douyin.com/video/'+videoId,url,cover]);
  assert.equal(draft.title,'杠铃卧推教学');
  assert.equal(P.sha(jpg),draft.sha256);
  assert.equal(jpg.readUInt16BE(0),0xffd8);
  assert.equal(draft.review,undefined);
  await assert.rejects(V.inspect('bench',url,author,transport({patch:{author:{nickname:'其他作者',sec_uid:secUid}}})),/昵称/);
  await assert.rejects(V.inspect('bench',url,author,transport({patch:{author:{nickname:name,sec_uid:secUid+'_other'}}})),/账号/);
  await assert.rejects(V.inspect('bench',url,author,transport({patch:{desc:'上斜杠铃卧推'}})),/标题/);
  await assert.rejects(V.inspect('bench',url,author,transport({bytes:Buffer.from('hello')})));
});

test('批量匹配按部位归类，仅保留候选，不写入清单或采信跟踪参数和未检查的作品', async () => {
  const manifest = { author,entries:[] };
  const calls = [];
  const first = transport({calls});
  const other = '1000000000000000002';
  const fetcher = (address,opts) => {
    if (address===P.link(secondId)) return response(html(item({aweme_id:secondId,desc:'平板杠铃卧推'})));
    if (address===P.link(other)) return response(html(item({aweme_id:other,desc:'如何做高位下拉'})));
    return first(address,opts);
  };
  const input = [
    '复制打开抖音 ' + short + '?track=secret', '', short+'?token=other', url, 'https://example.org/',
    P.link(secondId),P.link(other),
  ].join('\r\n');
  const r = await V.batch(input,manifest,fetcher);
  assert.deepEqual(r.groups.map(g => [g.area,g.guide,g.candidates.length]),[['胸部','bench',2],['背部','pulldown',1]]);
  assert.deepEqual(r.skipped.map(x=>x.line),[3,4,5]);
  assert.equal(r.missing.length,G.selection(0).length-2);
  assert.deepEqual(manifest.entries,[]);
  assert.doesNotMatch(JSON.stringify(r)+JSON.stringify(calls),/track=|token=|secret|example\.org/);
  const row = r.groups[0].candidates[0];
  assert.equal(row.line,1);
  assert.equal(row.mobile,url);
  assert.equal(row.draft.review.matched,false);
  assert.throws(()=>V.validate({author,entries:[row.draft]}),/日期/);
  const reviewed = await fixture();
  const again = await V.batch(input,reviewed,fetcher);
  assert.deepEqual(again.groups.map(g => g.guide),['pulldown']);
  assert.ok(!again.missing.some(x=>x.guide==='bench'));
});
test('自动匹配遇到多个动作、同名异号、无法识别的作品或访问限制时不输出候选', async () => {
  const manifest = { author,entries:[] };
  for (const [patch,message] of [
    [{desc:'杠铃卧推与高位下拉对比'},/多个动作/],
    [{desc:'上斜杠铃卧推'},/未匹配/],
    [{author:{nickname:name,sec_uid:secUid+'_other'}},/作者账号/],
  ]) {
    const r = await V.batch(url,manifest,transport({patch}));
    assert.deepEqual(r.groups,[]);
    assert.match(r.skipped[0].reason,message);
  }
  const r = await V.batch(url,manifest,async()=>response('denied','text/html',403));
  assert.deepEqual(r.groups,[]);
  assert.match(r.skipped[0].reason,/403/);
});
test('未人工检查手机识别和画面、封面未批准或一条视频被重复使用时拒绝同步', async () => {
  const manifest=await fixture();
  const row=manifest.entries[0];
  for(const change of [{matched:false},{mobile:false},{coverApproved:false},{second:null},{observation:''},{date:'2024-02-31'}]) {
    assert.throws(()=>V.validate({author,entries:[{...row,review:{...review,...change}}]}));
  }
  assert.throws(()=>V.validate({author,entries:[row,{...row,guide:'press'}]}),/重复/);
  assert.throws(()=>V.validate({author:{...author,secUid:''},entries:[row]}),/secUid/);
  assert.throws(()=>V.validate({author,entries:[{...row,videoId:Number(row.videoId)}]}),/数字字符串/);
  assert.throws(()=>V.validate({author,entries:[{...row,secUid:'wrong'}]}),/账号/);
  assert.throws(()=>V.validate({author,entries:[{...row,sha256:'wrong'}]}),/指纹/);
  assert.throws(()=>V.validate({author,entries:[{...row,title:'哑铃推肩'}]}),/标题/);
  assert.equal(V.validate(manifest).length,1);
});

test('仅生成核对一致的本地静态封面及分享内容。复查失败不覆盖，换图、篡改、下架均可检测', async () => {
  const manifest=await fixture();
  const tmp=fs.mkdtempDisposableSync(path.join(os.tmpdir(),'guide-images-'));
  try {
    const dir=tmp.path;
    fs.mkdirSync(path.join(dir,'utils'));
    assert.equal(await V.sync(manifest,dir,transport()),1);
    const file=path.join(dir,'utils/guide-videos.js');
    const text=fs.readFileSync(file,'utf8');
    assert.match(text,/www\.iesdouyin\.com\/share\/video\//);
    assert.doesNotMatch(text,/secUid|expires|track|fixture_public|observation/);
    assert.equal(V.checkFiles(manifest,dir),1);
    await assert.rejects(V.sync(manifest,dir,async()=>response('expired','text/html',403)),/403/);
    await assert.rejects(V.sync(manifest,dir,transport({patch:{desc:'新版杠铃卧推教学'}})),/变更/);
    assert.equal(text,fs.readFileSync(file,'utf8'));
    const folder=path.join(dir,'images/guides');
    fs.writeFileSync(path.join(folder,fs.readdirSync(folder)[0]),'broken');
    assert.throws(()=>V.checkFiles(manifest,dir),/封面/);
    await V.sync(manifest,dir,transport());
    fs.appendFileSync(file,'unverified');
    assert.throws(()=>V.checkFiles(manifest,dir),/不一致/);
    await V.sync({author,entries:[]},dir);
    assert.deepEqual(fs.readdirSync(folder),[]);
    assert.equal(V.checkFiles({author,entries:[]},dir),0);
  } finally { tmp.remove(); }
});

test('未配置作品时没有视频组件或剪贴板写入。已核验时只显示封面，点击才复制，失败回退', () => {
  const calls=[];
  const previous=videos.bench;
  try {
    delete videos.bench;
    wx.setClipboardData=(o)=>calls.push(o);
    const blank=instance('guide',{id:'bench'});
    assert.equal(blank.data.cover,'');
    blank.copyVideo(event({id:'bench'}));
    assert.equal(calls.length,0);
    videos.bench={cover:'/images/guides/test-only.jpg',share:'测试分享 '+url};
    const page=instance('guide',{id:'bench',plan:'push'});
    assert.equal(page.data.cover,videos.bench.cover);
    assert.doesNotMatch(JSON.stringify(page.data),/https?:|测试分享/);
    assert.equal(calls.length,0);
    page.copyVideo(event({id:'bench'}));page.copyVideo(event({id:'bench'}));
    assert.equal(calls.length,1);
    assert.equal(calls[0].data,videos.bench.share);
    calls[0].success();calls[0].complete();
    assert.match(toasts.at(-1),/打开抖音/);
    page.copyVideo(event({id:'bench'}));
    calls[1].fail();calls[1].complete();
    assert.match(toasts.at(-1),/失败/);
    page.coverError(event({id:'other'}));
    assert.equal(page.data.cover,videos.bench.cover);
    page.coverError(event({id:'bench'}));
    assert.equal(page.data.cover,'');
    page.copyVideo(event({id:'bench'}));
    assert.equal(calls.length,2);
    page.step(event({step:1}));
    page.copyVideo(event({id:'bench'}));
    assert.equal(calls.length,2);
    const view=fs.readFileSync(path.join(__dirname,'../miniprogram/pages/guide/guide.wxml'),'utf8');
    assert.doesNotMatch(view,/https?:|<video|web-view|launchApp/);
    assert.match(view,/wx:if="{{cover}}"/);
  } finally {
    if(previous) videos.bench=previous;
    else delete videos.bench;
  }
});
