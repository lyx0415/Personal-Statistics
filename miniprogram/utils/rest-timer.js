// 只保留休息偏好。用结束时间重算剩余秒数，页面隐藏时不轮询或后台提醒。
const D = require('./diary');
const F = require('./format');
const { failure, tip } = require('./local');
const durations = [0, 30, 60, 90, 120, 180];

function pause(page) {
  clearTimeout(page.restTick);
}

function stop(page) {
  pause(page);
  page.restEnd = 0;
  if (page.data.restLeft) page.setData({ restLeft: '' });
}

function update(page) {
  pause(page);
  if (!page.restEnd) return;
  const left = Math.ceil((page.restEnd - Date.now()) / 1000);
  if (left <= 0) {
    stop(page);
    tip('休息结束');
    return;
  }
  page.setData({ restLeft: Math.floor(left / 60) + ':' + F.pad2(left % 60) });
  page.restTick = setTimeout(() => update(page), 1000);
}

function resume(page) {
  if (page.data.restSeconds == null) {
    try {
      const { seconds } = D.preferences('training', 'rest', {});
      page.setData({ restSeconds: durations.includes(seconds) ? seconds : 0 });
    } catch (err) { tip('休息偏好读取失败'); }
  }
  update(page);
}

function start(page, setId) {
  if (!page.data.restSeconds || page.data.date !== F.todayStr()) return;
  if (page.data.summary.total === page.data.summary.done) return stop(page);
  page.restSet = setId;
  page.restEnd = Date.now() + page.data.restSeconds * 1000;
  update(page);
}

const actions = {
  configureRest() {
    wx.showActionSheet({
      itemList: durations.map((s) => s ? '每组后休息 ' + s + ' 秒' : '关闭组间计时'),
      success: (r) => {
        const seconds = durations[r.tapIndex];
        if (seconds == null) return;
        try {
          D.savePreferences('training', 'rest', { seconds });
          stop(this);
          this.setData({ restSeconds: seconds });
          tip(seconds ? '完成下一组后开始计时' : '组间计时已关闭');
        } catch (err) { failure(err); }
      },
    });
  },
  addRest() {
    if (!this.restEnd) return;
    this.restEnd += 15000;
    update(this);
  },
  skipRest() { stop(this); },
};

module.exports = { resume, pause, stop, start, actions };
