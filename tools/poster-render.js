// 直接运行小程序的 Canvas 2D 绘图代码，核对尺寸、表格、可见文本和本地导出图。
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build } = require('../miniprogram/utils/poster-data');
const { examples } = require('./poster-fixtures');
const { makePreview } = require('./preview-poster');
const { full, busy, incomplete, snacks } = examples();
const source = fs.readFileSync(require.resolve('../miniprogram/utils/poster-draw'), 'utf8');
const out = process.env.POSTER_OUT;
const fixtures = {
  'daily': [full, {}, 'night'],
  'training': [full, { meals:false }, 'blue'],
  'meals': [full, { training:false }, 'pine'],
  'private': [full, { foods:false, weights:false }, 'blue'],
  'partial': [incomplete, {}, 'night'],
  'long': [busy, {}, 'pine'],
  'snacks': [snacks, {}, 'blue'],
};
async function testOfflinePreview(page) {
  // 直接载入交付文件的内容，断网核对选项、画布和最终下载的 PNG 一致。
  await page.context().setOffline(true);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.setDefaultTimeout(5000);
  await page.setContent(makePreview());
  const image = page.locator('#preview');
  const bounds = () => image.evaluate(c => ({
    width: c.width, height: c.height, color: [...c.getContext('2d').getImageData(12,12,1,1).data],
    overflow: document.documentElement.scrollWidth > window.innerWidth,
  }));
  const initial = await bounds();
  assert.equal(initial.width, 1125);
  assert.equal(initial.overflow, false);
  assert.match(await image.getAttribute('aria-label'), /^每日总结/);
  await page.setViewportSize({width:320,height:650});
  await page.getByText('仅训练',{exact:true}).click();
  await page.getByText('晴蓝',{exact:true}).click();
  const weights = page.locator('[name=weights]');
  const foods = page.locator('[name=foods]');
  assert.ok(await foods.isHidden());
  const before = await image.evaluate(c => c.toDataURL());
  await weights.uncheck();
  assert.ok(await image.evaluate(c => c.toDataURL()) !== before);
  const training = await bounds();
  assert.ok(training.height < initial.height);
  assert.notDeepEqual(training.color,initial.color);
  assert.equal(training.overflow,false);
  assert.match(await image.getAttribute('aria-label'), /^训练日记/);
  await page.getByText('仅饮食',{exact:true}).click();
  assert.ok(await weights.isHidden());
  await foods.uncheck();
  await page.getByText('松绿',{exact:true}).click();
  assert.match(await image.getAttribute('aria-label'), /^饮食日记/);
  assert.notDeepEqual((await bounds()).color,training.color);
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.locator('#download').click(),
  ]);
  assert.equal(await download.failure(),null);
  assert.equal(download.suggestedFilename(),'日常记录-示例海报.png');
  const base64 = await image.evaluate(c => c.toDataURL().split(',')[1]);
  assert.ok(fs.readFileSync(await download.path()).equals(Buffer.from(base64,'base64')));
  assert.deepEqual(errors,[]);
  console.log('离线预览桌面与 320px 布局、三种配色与分享范围、隐私开关、下载文件一致性通过');
}
async function main() {
  if (out) fs.mkdirSync(out, { recursive:true });
  const executablePath = process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html lang="zh-CN"><body><canvas></canvas></body></html>');
    for (const [name, [input, opts, theme]] of Object.entries(fixtures)) {
      const data = build(input, opts);
      const result = await page.evaluate(({ source, data, theme, capture }) => {
        const canvas = document.querySelector('canvas');
        const ctx = canvas.getContext('2d');
        const boxes = [];
        const raw = CanvasRenderingContext2D.prototype.fillText;
        ctx.fillText = function (text,x,y) {
          const width = this.measureText(text).width;
          const left = x - (this.textAlign === 'right' ? width : this.textAlign === 'center' ? width / 2 : 0);
          const half = parseInt(this.font.match(/(\d+)px/)[1]) / 2;
          boxes.push({ text:String(text), left, right:left + width, top:y - half, bottom:y + half });
          return raw.call(this,text,x,y);
        };
        const { draw } = new Function('module',source+';return module.exports')({});
        const size = draw(canvas,data,theme);
        const problems = [];
        const hero = { left:494, right:710, top:75, bottom:235 };
        for (const [i,b] of boxes.entries()) {
          if (b.right > hero.left && b.left < hero.right && b.bottom > hero.top && b.top < hero.bottom) problems.push(['插图',b]);
          if (b.left < 0 || b.right > 750.1 || b.top < 0 || b.bottom > size.height * 750/size.width) problems.push(b);
          for (const c of boxes.slice(i+1)) {
            if (Math.min(b.right,c.right) - Math.max(b.left,c.left) > 1 && Math.min(b.bottom,c.bottom) - Math.max(b.top,c.top) > 1) problems.push([b,c]);
          }
        }
        const url = canvas.toDataURL('image/png');
        return { ...size, problems, labels:boxes.map((b)=>b.text), bytes:url.length, image:capture ? url.split(',')[1] : '' };
      }, { source, data, theme, capture:!!out });
      if (out) fs.writeFileSync(path.join(out,name+'.png'), Buffer.from(result.image,'base64'));
      assert.equal(result.width,1125);
      assert.ok(result.height > 500 && result.height <= 3800);
      assert.ok(result.bytes > 30000);
      assert.deepEqual(result.problems,[],name+' 文字重叠或越界');
      assert.ok(result.labels.includes(data.title));
      if (name === 'private') assert.doesNotMatch(result.labels.join(' '), /牛奶|容量|重量|kg/);
      if (name === 'daily') assert.ok(result.labels.includes('45–60'));
      if (name === 'snacks') {
        assert.ok(result.labels.some(x => x.endsWith('饼、梨')));
        assert.ok(result.labels.some(x => x.endsWith('… 共18项')));
        assert.ok(result.labels.some(x => x.endsWith('250g')));
        assert.ok(result.labels.every(x => !x.startsWith('、') && !x.endsWith('、')));
      }
      if (name === 'long') assert.equal(result.labels.filter(x => x.endsWith('… 共7项')).length,4);
      console.log(name, result.width, '×', result.height, result.labels.length, '处文字无重叠');
    }
    await testOfflinePreview(page);
  } finally { await browser.close(); }
}
main().catch((err) => { console.error(err); process.exitCode = 1; });
