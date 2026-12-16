// 不拦截原生滚动。滑动时只判定方向，松手后随新日期一次更新视图。
const F = require('./format');

function position(page) { return page.data.date || page.data.year + '-' + page.data.month; }

function gestures(onStep) {
  return {
    swipeStart(e) {
      this.touchOrigin = null;
      if (this.opening || this.data.inactive || this.data.sharePreview || !e.touches || e.touches.length !== 1) return;
      if (e.target && e.target.dataset && e.target.dataset.field) return; // 输入框内可选字、移动光标
      const { clientX, clientY, identifier } = e.touches[0];
      if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
      this.touchOrigin = { clientX, clientY, identifier, time: e.timeStamp, date: position(this) };
    },
    swipeMove(e) {
      const start = this.touchOrigin;
      if (!start) return;
      const point = e.touches[0];
      if (e.touches.length !== 1 || point.identifier !== start.identifier) return this.swipeCancel();
      const dy = Math.abs(point.clientY - start.clientY);
      if (dy > 12 && dy > Math.abs(point.clientX - start.clientX)) this.swipeCancel();
    },
    swipeCancel() { this.touchOrigin = null; },
    swipeEnd(e) {
      const start = this.touchOrigin;
      this.swipeCancel();
      if (!start || this.opening || this.data.inactive || start.date !== position(this) ||
          e.timeStamp - start.time > 850 || !e.changedTouches || e.changedTouches.length !== 1 ||
          (e.touches && e.touches.length)) return;
      const end = e.changedTouches[0];
      const dx = end.clientX - start.clientX;
      const dy = end.clientY - start.clientY;
      if (end.identifier !== start.identifier || !Number.isFinite(dx) || !Number.isFinite(dy) ||
          Math.abs(dx) < 46 || Math.abs(dx) < 1.65 * Math.abs(dy)) return;
      const direction = dx < 0 ? -1 : 1;
      // 交替动画名，连续向同一方向滑动也能立即重新播放。
      this.nextMotion = !this.nextMotion;
      const motion = (direction < 0 ? 'slide-left ' : 'slide-right ') + (this.nextMotion ? 'slide-a' : 'slide-b');
      onStep.call(this, direction, motion);
    },
  };
}

const daily = gestures(function (direction, motion) {
  if (!this.data.date) return;
  const next = F.toDateStr(F.addDays(F.parseDateStr(this.data.date), direction));
  this.changeDay(next, motion);
});

const monthly = gestures(function (direction, motion) {
  this.stepMonth(direction, motion);
});

module.exports = { daily, monthly };
