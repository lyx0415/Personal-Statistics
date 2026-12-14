// 复用布局检查的 Chromium 生成两种比例的静态封面，无需联网或读取个人数据。
const { chromium } = require('playwright-core');
const path = require('node:path');
const mark = `
<rect x="18" y="36" width="204" height="182" rx="42" fill="#fff"/>
<path d="M71 22v33 M169 22v33" stroke="#7FF2D1" stroke-width="19" stroke-linecap="round"/>
<g fill="#2463E1">
  <rect x="48" y="142" width="26" height="48" rx="10"/>
  <rect x="91" y="112" width="26" height="78" rx="10"/>
  <rect x="134" y="82" width="26" height="108" rx="10"/>
</g>
<circle cx="192" cy="168" r="50" fill="#0ABF95" stroke="white" stroke-width="8"/>
<path d="M169 168l15 15 30-33" stroke="white" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try {
    for (const card of [true, false]) {
      const width = card ? 750 : 400, height = card ? 600 : 400;
      const page = await browser.newPage({ viewport: { width, height } });
      await page.setContent(`<style>body{margin:0}svg{display:block}</style>
      <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
        <defs><linearGradient id="blue" x2="0.85" y2="1">
          <stop stop-color="#153B9E"/><stop offset="1" stop-color="#2876FA"/>
        </linearGradient></defs>
        <rect width="100%" height="100%" fill="url(#blue)"/>
        ${card ? `
        <g stroke="white" fill="none" stroke-opacity=".08" stroke-width="2">
          <circle cx="735" cy="45" r="236"/><circle cx="735" cy="45" r="288"/>
          <circle cx="28" cy="600" r="185"/><circle cx="28" cy="600" r="237"/>
        </g>
        <g transform="translate(260 58) scale(.94)">${mark}</g>
        <g text-anchor="middle" font-family="Microsoft YaHei, sans-serif">
          <text x="375" y="394" fill="white" font-size="82" font-weight="700" letter-spacing="3">个人统计助手</text>
          <text x="375" y="484" fill="#E1EFFF" font-size="37" font-weight="500">训练日志 · 饮食记录 · 家教账本</text>
        </g>` : `<g transform="translate(42 47) scale(1.25)">${mark}</g>`}
      </svg>`);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ type: 'jpeg', quality: 92, path: path.join(__dirname, '../miniprogram/images/', card ? 'share-card.jpg' : 'share-icon.jpg') });
      await page.close();
    }
  } finally { await browser.close(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
