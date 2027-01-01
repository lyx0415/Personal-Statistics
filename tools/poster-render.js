// 直接运行小程序的 Canvas 2D 绘图代码，核对尺寸、排版、可见文本和本地导出图。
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
const noGoal = { ...full, goals: {} };
const fixtures = {
  'daily': [full, {}],
  'training': [full, { meals: false }],
  'meals': [full, { training: false }],
  'private': [full, { weights: false }],
  'partial': [incomplete, {}],
  'no-goal': [noGoal, {}],
  'long': [busy, {}],
  'snacks': [snacks, {}],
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
  await page.getByText('仅训练', {exact:true}).click();
  const weights = page.locator('[name=weights]');
  const foods = page.locator('[name=foods]');
  assert.equal(await foods.count(), 0);
  assert.ok(await weights.isVisible());
  const before = await image.evaluate(c => c.toDataURL());
  await weights.uncheck();
  assert.ok(await image.evaluate(c => c.toDataURL()) !== before);
  const training = await bounds();
  assert.ok(training.height < initial.height);
  assert.equal(training.overflow, false);
  assert.match(await image.getAttribute('aria-label'), /^训练日记/);
  await page.getByText('仅饮食', {exact:true}).click();
  assert.ok(await weights.isHidden());
  assert.match(await image.getAttribute('aria-label'), /^饮食日记/);
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.locator('#download').click(),
  ]);
  assert.equal(await download.failure(), null);
  assert.equal(download.suggestedFilename(), '日常记录-示例海报.png');
  const base64 = await image.evaluate(c => c.toDataURL().split(',')[1]);
  assert.ok(fs.readFileSync(await download.path()).equals(Buffer.from(base64, 'base64')));
  assert.deepEqual(errors, []);
  console.log('离线预览桌面与 320px 布局、分享范围、隐私开关、下载文件一致性通过');
}
async function main() {
  if (out) fs.mkdirSync(out, { recursive: true });
  const executablePath = process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html lang="zh-CN"><body><canvas></canvas></body></html>');
    for (const [name, [input, opts]] of Object.entries(fixtures)) {
      const data = build(input, opts);
      const result = await page.evaluate(({ source, data, capture }) => {
        const canvas = document.querySelector('canvas');
        const ctx = canvas.getContext('2d');
        const boxes = [];
        const raw = CanvasRenderingContext2D.prototype.fillText;
        ctx.fillText = function (text, x, y) {
          const width = this.measureText(text).width;
          const left = x - (this.textAlign === 'right' ? width : this.textAlign === 'center' ? width / 2 : 0);
          const half = parseInt(this.font.match(/(\d+)px/)[1]) / 2;
          boxes.push({ text: String(text), left, right: left + width, top: y - half, bottom: y + half });
          return raw.call(this, text, x, y);
        };
        const { draw } = new Function('module', source + ';return module.exports')({});
        const size = draw(canvas, data);
        const problems = [];
        const hero = { left: 584, right: 706, top: 88, bottom: 204 };
        for (const [i, b] of boxes.entries()) {
          if (b.right > hero.left && b.left < hero.right && b.bottom > hero.top && b.top < hero.bottom) problems.push(['插图', b]);
          if (b.left < 0 || b.right > 750.1 || b.top < 0 || b.bottom > size.height * 750 / size.width) problems.push(b);
          for (const c of boxes.slice(i + 1)) {
            if (Math.min(b.right, c.right) - Math.max(b.left, c.left) > 1 && Math.min(b.bottom, c.bottom) - Math.max(b.top, c.top) > 1) problems.push([b, c]);
          }
        }
        const url = canvas.toDataURL('image/png');
        return { ...size, problems, labels: boxes.map((b) => b.text), bytes: url.length, image: capture ? url.split(',')[1] : '' };
      }, { source, data, capture: !!out });
      if (out) fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(result.image, 'base64'));
      assert.equal(result.width, 1125);
      assert.ok(result.height > 500 && result.height <= 3800, name + ' 高度 ' + result.height);
      assert.ok(result.bytes > 30000);
      assert.deepEqual(result.problems, [], name + ' 文字重叠或越界 ' + JSON.stringify(result.problems.slice(0, 3)));
      const labels = result.labels.join(' ');
      assert.ok(result.labels.includes(data.title));
      if (name === 'private') assert.doesNotMatch(labels, /牛奶|燕麦|三文鱼|容量|重量|kg/);
      if (name === 'daily') {
        assert.ok(result.labels.includes('45–60'));
        for (const slot of ['早餐', '午餐', '晚餐', '加餐', '当日总计']) assert.ok(result.labels.includes(slot), slot);
        assert.ok(result.labels.includes('计划 2140 千卡'));
        assert.doesNotMatch(labels, /牛奶|燕麦|三文鱼|鸡胸/);
      }
      if (name === 'meals') {
        assert.ok(result.labels.includes('饮食日记'));
        assert.ok(result.labels.includes('当日总计'));
        assert.ok(result.labels.includes('计划 2140 千卡'));
        assert.ok(!result.labels.includes('训练记录'));
        assert.doesNotMatch(labels, /牛奶|燕麦|三文鱼|鸡胸/);
      }
      if (name === 'training') {
        assert.ok(result.labels.includes('训练日记'));
        assert.ok(!result.labels.includes('饮食记录'));
        assert.ok(!result.labels.includes('当日总计'));
        assert.ok(!result.labels.includes('计划与实际摄入'));
      }
      if (name === 'no-goal') {
        assert.ok(result.labels.includes('未设每日目标'));
        assert.ok(labels.includes('在「我的 · 每日营养目标」设置后，可对比计划与实际摄入。'));
        assert.ok(!labels.includes('计划 2140 千卡'));
      }
      if (name === 'long') assert.equal(result.labels.filter((x) => x === '当日总计').length, 1);
      console.log(name, result.width, '×', result.height, result.labels.length, '处文字无重叠');
    }
    await testOfflinePreview(page);
  } finally { await browser.close(); }
}
main().catch((err) => { console.error(err); process.exitCode = 1; });
