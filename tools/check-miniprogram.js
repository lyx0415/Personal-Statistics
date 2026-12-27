// 对正式工程检查所有页面、引用、事件与微信模板样式编译结果。
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../miniprogram');
process.chdir(root);
const read = (f) => fs.readFileSync(f, 'utf8');
const files = fs.readdirSync('.', { recursive: true }).filter((file) =>
  !file.startsWith('.') && fs.statSync(file).isFile()
).map((file) => './' + file.replaceAll('\\', '/'));
const app = JSON.parse(read('app.json'));
const parse = (suffix) => files.filter((p) => p.endsWith(suffix));
parse('.json').forEach((p) => JSON.parse(read(p)));
parse('.js').forEach((p) => {
  execFileSync(process.execPath, ['--check', p]);
  assert.doesNotMatch(read(p), /qaPrefix|qa-diary-/);
  for (const [, target] of read(p).matchAll(/['"`]\/(pages\/[\w-]+\/[\w-]+)/g)) {
    assert.ok(app.pages.includes(target), p + ' 路由 ' + target);
  }
});
assert.equal(new Set(app.pages).size, app.pages.length);
// 原生 tabBar 最多 5 个，3.0 起六个一级栏目共用 components/app-tabbar（reLaunch 平级切换）。
assert.equal(app.tabBar, undefined);
const tabs = ['training', 'meals', 'recipes', 'insights', 'calendar', 'profile'];
assert.equal(app.pages[0], 'pages/training/training');
assert.equal(fs.existsSync('utils/demo.js'), false);
assert.ok(fs.existsSync('components/app-tabbar/app-tabbar.js'));
for (const p of parse('.js')) {
  assert.doesNotMatch(read(p), /wx\.(cloud|request|uploadFile|login|connectSocket)\b|loadDemo/);
}
for (const key of tabs) {
  const page = 'pages/' + key + '/' + key;
  assert.ok(app.pages.includes(page), page);
  const config = JSON.parse(read(page + '.json'));
  assert.equal(config.usingComponents && config.usingComponents['app-tabbar'], '/components/app-tabbar/app-tabbar', page);
  assert.ok(read(page + '.wxml').includes('<app-tabbar'), page);
  for (const icon of ['/images/tab-' + key + '.png', '/images/tab-' + key + '-active.png']) {
    assert.ok(fs.existsSync('.' + icon), icon);
    assert.ok(fs.statSync('.' + icon).size < 40000, icon);
  }
}
let definition;
global.Page = (p) => { definition = p; };
let bindings = 0;
for (const page of app.pages) {
  for (const ext of ['.json', '.js', '.wxml', '.wxss']) assert.ok(fs.existsSync(page + ext), page + ext);
  definition = null;
  require(path.join(root, page + '.js'));
  assert.ok(definition);
  let view = read(page + '.wxml');
  for (const [, src] of view.matchAll(/<import src="([^"]+)"/g)) view += read(path.join(path.dirname(page), src));
  for (const [, method] of view.matchAll(/(?:bind|catch):?[\w]+="(\w+)"/g)) {
    assert.equal(typeof definition[method], 'function', page + ' -> ' + method);
    bindings++;
  }
}
const ide = process.env.WECHAT_IDE || 'D:/Program Files (x86)/Tencent/微信web开发者工具';
const compiler = path.join(ide, 'code/package.nw/node_modules/wcc-exec');
function compile(name, args) {
  let executable = path.join(compiler, name + '.exe');
  if (!fs.existsSync(executable) && !process.env.WECHAT_IDE) {
    const os = { win32: 'windows', darwin: 'mac', linux: 'linux' }[process.platform];
    executable = path.join(path.dirname(require.resolve('miniprogram-compiler')), 'bin', os,
      name + (os === 'windows' ? '.exe' : ''));
    if (os !== 'windows') fs.chmodSync(executable, 0o700);
  }
  const result = execFileSync(executable, args, { maxBuffer: 64 * 1024 * 1024 });
  assert.ok(result.length > 1000);
  console.log(name, 'OK', result.length, 'bytes');
}
compile('wcc', parse('.wxml'));
const css = parse('.wxss').sort((a, b) => Number(a.includes('/styles/')) - Number(b.includes('/styles/')));
compile('wcsc', ['-js', '-pc', String(app.pages.length + 1), ...css]);
console.log('pages', app.pages.length, 'tabs', tabs.length, 'events', bindings, 'JS', parse('.js').length, 'JSON', parse('.json').length, 'WXSS', css.length);
