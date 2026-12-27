// 六栏底部导航与页面接入。node --test tools/tabbar-tests.js
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { reset, toasts, instance, event } = require('./mini-mock');

const root = path.join(__dirname, '../miniprogram');
let definition;
global.Component = (options) => { definition = options; };
require('../miniprogram/components/app-tabbar/app-tabbar.js');

function make(selected) {
  const component = {
    data: { ...JSON.parse(JSON.stringify(definition.data)), selected },
    setData(patch) { Object.assign(this.data, patch); },
  };
  for (const [name, fn] of Object.entries(definition.methods)) component[name] = fn.bind(component);
  return component;
}

let relaunches;
beforeEach(() => {
  reset();
  relaunches = [];
  wx.reLaunch = (options) => { relaunches.push(options.url); if (options.complete) options.complete(); };
  wx.pageScrollTo = (options) => { wx.scrolled = options.scrollTop; };
});

test('六个一级栏目顺序固定、图标齐全，原生 tabBar 已移除', () => {
  assert.equal(definition.data.tabs.length, 6);
  assert.deepEqual(definition.data.tabs.map((x) => x.key), ['training', 'meals', 'recipes', 'insights', 'calendar', 'profile']);
  assert.deepEqual(definition.data.tabs.map((x) => x.text), ['训练', '饮食', '食谱', '月历', '家教', '我的']);
  for (const tab of definition.data.tabs) {
    assert.equal(tab.url, '/pages/' + tab.key + '/' + tab.key);
    assert.equal(tab.icon, '/images/tab-' + tab.key + '.png');
    assert.equal(tab.active, '/images/tab-' + tab.key + '-active.png');
    assert.ok(fs.existsSync(path.join(root, tab.icon)), tab.icon);
    assert.ok(fs.existsSync(path.join(root, tab.active)), tab.active);
  }
  const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  assert.equal(app.tabBar, undefined);
  for (const key of ['training', 'meals', 'recipes', 'insights', 'calendar', 'profile']) {
    const base = path.join(root, 'pages', key, key);
    const json = JSON.parse(fs.readFileSync(base + '.json', 'utf8'));
    assert.equal(json.usingComponents['app-tabbar'], '/components/app-tabbar/app-tabbar', key);
    const wxml = fs.readFileSync(base + '.wxml', 'utf8');
    assert.ok(wxml.includes('<app-tabbar'), key);
    assert.ok(wxml.includes('selected="' + key + '"'), key);
    assert.ok(wxml.includes('has-tabbar'), key);
  }
  // 旧入口已移除，食谱只在底部一级栏目出现
  assert.ok(!fs.readFileSync(path.join(root, 'pages/meals/meals.wxml'), 'utf8').includes('recipe-entry'));
  assert.ok(!fs.readFileSync(path.join(root, 'pages/profile/profile.wxml'), 'utf8').includes('食谱与食材库'));
  assert.ok(fs.readFileSync(path.join(root, 'pages/profile/profile.wxml'), 'utf8').includes('3.0.0'));
});

test('点击其他栏目用 reLaunch 平级切换；重复点当前栏目沿用回到今天并滚到顶', () => {
  const bar = make('training');
  bar.tap(event({ key: 'meals' }));
  assert.deepEqual(relaunches, ['/pages/meals/meals']);
  assert.equal(bar.navigating, false);
  bar.tap(event({ key: 'recipes' }));
  assert.deepEqual(relaunches, ['/pages/meals/meals', '/pages/recipes/recipes']);
  bar.tap(event({ key: 'unknown' }));
  assert.equal(relaunches.length, 2);

  let reselected = 0;
  const page = { onTabItemTap() { reselected++; } };
  global.getCurrentPages = () => [page];
  try {
    bar.tap(event({ key: 'training' }));
    assert.equal(relaunches.length, 2);
    assert.equal(reselected, 1);
    assert.equal(wx.scrolled, 0);
    const recipes = make('recipes');
    recipes.tap(event({ key: 'recipes' }));
    assert.equal(reselected, 1);
    assert.equal(relaunches.length, 2);
  } finally { delete global.getCurrentPages; }
});

test('切换中防连点，失败提示并恢复可点击', () => {
  const bar = make('profile');
  let complete;
  wx.reLaunch = (options) => { relaunches.push(options.url); complete = options.complete; };
  bar.tap(event({ key: 'insights' }));
  bar.tap(event({ key: 'calendar' }));
  assert.deepEqual(relaunches, ['/pages/insights/insights']);
  complete();
  assert.equal(bar.navigating, false);
  bar.tap(event({ key: 'calendar' }));
  assert.deepEqual(relaunches, ['/pages/insights/insights', '/pages/calendar/calendar']);

  const failBar = make('meals');
  wx.reLaunch = (options) => { if (options.fail) options.fail(); if (options.complete) options.complete(); };
  failBar.tap(event({ key: 'recipes' }));
  assert.ok(toasts.includes('页面切换失败，请重试'));
  assert.equal(failBar.navigating, false);
});

test('键盘弹起时隐藏底栏，收起或离开页面后恢复并解绑监听', () => {
  let listener = null, removed = 0;
  wx.onKeyboardHeightChange = (fn) => { listener = fn; };
  wx.offKeyboardHeightChange = (fn) => { if (fn === listener) { listener = null; removed++; } };
  const bar = make('recipes');
  definition.lifetimes.attached.call(bar);
  assert.equal(typeof listener, 'function');
  listener({ height: 320 });
  assert.equal(bar.data.keyboard, true);
  listener({ height: 0 });
  assert.equal(bar.data.keyboard, false);
  listener({ height: 280 });
  definition.pageLifetimes.hide.call(bar);
  assert.equal(bar.data.keyboard, false);
  assert.equal(listener, null);
  definition.pageLifetimes.show.call(bar);
  assert.equal(typeof listener, 'function');
  definition.lifetimes.detached.call(bar);
  assert.equal(listener, null);
  assert.equal(removed, 2);
});

test('日记的换栏目跳转改为 reLaunch，并只被目标页消费一次', () => {
  const D = require('../miniprogram/utils/diary');
  D.clearHistoryCache();
  let target;
  wx.reLaunch = (options) => { target = options.url; if (options.complete) options.complete(); };
  D.switchDay({}, 'meals', '2026-12-14', 'meals');
  assert.equal(target, '/pages/meals/meals');
  assert.deepEqual(D.takeTarget('meals'), { kind: 'meals', date: '2026-12-14', section: 'meals' });
  assert.equal(D.takeTarget('meals'), null);
  target = '';
  D.switchDay({}, 'insights', '2026-02-29');
  assert.equal(target, '');
});
