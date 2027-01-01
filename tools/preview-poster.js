// 可离线打开的单文件样例。直接复用正式画布和经过隐私筛选的合成数据。
const fs = require('node:fs');
const { build } = require('../miniprogram/utils/poster-data');
const { examples } = require('./poster-fixtures');

function makePreview() {
  const art = fs.readFileSync(require.resolve('../miniprogram/utils/poster-draw'), 'utf8');
  const { full } = examples();
  const variants = {};
  for (const scope of ['all', 'training', 'meals']) {
    for (const weights of [true, false]) {
      variants[[scope, weights]] = build(full, { training: scope !== 'meals', meals: scope !== 'training', weights });
    }
  }
  variants.nogoal = build({ ...full, goals: {} }, {});
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:">
<title>每日总结海报 · 日常记录</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#edf2f8;color:#172844;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
main{width:min(910px,100%);margin:0 auto;display:grid;grid-template-columns:minmax(300px,384px) minmax(300px,420px);align-items:start;gap:54px;padding:42px 26px}
aside{position:sticky;top:42px}header{font-size:14px;display:flex;align-items:center;gap:9px;color:#31547c;font-weight:600}
mark{background:#0a2a66;color:#dbe9ff;font-size:17px;letter-spacing:2px;padding:5px 8px 5px 10px;border-radius:9px;font-weight:900}
h1{font-size:34px;letter-spacing:-.8px;margin:24px 0 10px}p{margin:0;color:#53647f;font-size:14px;line-height:1.8}
form{background:white;padding:24px;margin:24px 0 14px;border-radius:22px;box-shadow:0 7px 28px #15355f0c}
fieldset{border:0;padding:0;margin:0 0 24px;min-width:0}legend{font-size:14px;color:#53647f;margin-bottom:12px;padding:0;font-weight:600}
.tabs,.checks{display:flex;gap:8px}.tabs{padding:4px;border-radius:14px;background:#edf2f8}.tabs label{flex:1;cursor:pointer;position:relative}
input[type=radio]{position:absolute;opacity:0;width:1px;height:1px}.tabs span{display:flex;justify-content:center;align-items:center;gap:6px;border-radius:11px;height:40px;text-align:center;font-size:14px}
.tabs input:checked+span{background:white;color:#185aca;box-shadow:0 2px 6px #31588017;font-weight:700}
input[type=radio]:focus-visible+span{outline:3px solid #6ba0ff}
.checks{font-size:14px;gap:16px;flex-wrap:wrap;margin-bottom:18px}.checks label{display:flex;align-items:center;gap:6px;cursor:pointer}.checks label[hidden]{display:none}
input[type=checkbox]{width:18px;height:18px;margin:0;accent-color:#215add}
button{background:#1b4fc2;color:#fff;border:0;cursor:pointer;font:inherit;font-weight:600;width:100%;border-radius:26px;padding:15px;margin-top:12px}
button:hover{background:#123c99}canvas{width:100%;height:auto;display:block;box-shadow:0 16px 34px #182f5320;border-radius:18px}
.note{font-size:13px}figure{margin:0;min-width:0}
@media(max-width:740px){main{display:flex;flex-direction:column;padding:18px 16px 30px;gap:18px;max-width:474px}aside,figure{width:100%;position:static}form{padding:16px;margin:16px 0 8px}fieldset{margin-bottom:16px}h1{font-size:26px;margin:12px 0 6px}legend{display:none}button{margin-top:12px}.tabs{gap:5px}}
</style>
</head>
<body>
<main><aside>
<header><mark>///</mark> 日常记录 · 3.1</header>
<h1>每日总结海报</h1>
<p>蓝白主题海报，展示训练进度、各餐营养汇总与计划摄入对比。图片会跟随选择即时更新。</p>
<form id="controls">
<fieldset><legend>内容</legend><div class="tabs">
<label><input type="radio" name="scope" value="all" checked><span>全部</span></label>
<label><input type="radio" name="scope" value="training"><span>仅训练</span></label>
<label><input type="radio" name="scope" value="meals"><span>仅饮食</span></label>
</div></fieldset>
<div class="checks">
<label><input type="checkbox" name="weights" checked>显示重量</label>
</div>
<button type="button" id="download">保存示例图片</button>
</form>
<p class="note">此预览仅使用合成数据，无需联网。实际分享请在微信小程序中选好日期，点「海报」后选择「分享图片」。</p>
</aside>
<figure><canvas id="preview" aria-label="模拟训练与饮食数据的每日海报"></canvas></figure>
</main>
<script>
const art=(function(module){
${art}
return module.exports;
})({});
const variants=${JSON.stringify(variants).replace(/</g, '\\u003c')};
const form=document.querySelector('form');
const canvas=document.querySelector('canvas');
function paint(){
 const {scope,weights}=form.elements;
 weights.parentElement.hidden=scope.value==='meals';
 const data=variants[[scope.value,weights.checked]];
 art.draw(canvas,data);
 canvas.setAttribute('aria-label',data.title+' · '+data.date+' · 合成记录');
}
form.addEventListener('change',paint);
document.querySelector('#download').addEventListener('click',()=>{
 const link=document.createElement('a');
 link.download='日常记录-示例海报.png';
 link.href=canvas.toDataURL('image/png');link.click();
});
paint();
</script>
</body></html>`;
}
if (require.main === module) {
  if (!process.argv[2]) throw new Error('请提供预览 HTML 的输出路径');
  fs.writeFileSync(process.argv[2], makePreview());
}
module.exports = { makePreview };
