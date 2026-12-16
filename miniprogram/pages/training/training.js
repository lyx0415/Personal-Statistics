const share = require('../../utils/share');
const T = require('../../utils/training');
const D = require('../../utils/diary');
const editor = require('../../utils/training-editor');
const Rest = require('../../utils/rest-timer');
const { tip, failure, openPage } = require('../../utils/local');

Page(Object.assign({}, D.navigation, editor, Rest.actions, {
  onShareAppMessage: share.onShareAppMessage,
  onShareTimeline: share.onShareTimeline,
  kind: 'training',
  data: {
    editPlan: false, date: '', items: [], hints: [], days: [], summary: T.summary([]),
    trained: 0, last: null, quick: [], unsaved: false, effect: null, assist: null,
    restLeft: '', restSeconds: null,
  },

  onShow() {
    if (share.showPreview(this)) return;
    if (this.revision !== D.storageRevision()) {
      Rest.stop(this);
      this.setData({ restSeconds: null });
      this.revision = D.storageRevision();
    }
    if (this.data.inactive) this.setData({ inactive: false });
    this.changeDay(D.showDay(this).date);
    Rest.resume(this);
  },

  onHide() {
    this.swipeCancel();
    if (!this.flush()) D.rememberFailure(this);
    Rest.pause(this);
    this.setData({ inactive: true });
  },
  onUnload() { this.flush(); Rest.pause(this); },

  afterCommit(effect) {
    if (effect && effect.set) return Rest.start(this, effect.set);
    if (!this.restEnd) return;
    const { summary, items } = this.data;
    if (summary.done === summary.total ||
        !items.some((x) => x.sets.some((s) => s.id === this.restSet && s.done))) Rest.stop(this);
  },

  changeDay(date, motion = '') {
    if (!this.flush()) return;
    try {
      const { week, data, items } = D.viewDay(this.kind, date, (list) => T.summary(list).done);
      let history;
      try { history = T.history(date, data); }
      catch (err) {
        history = { byExercise: new Map(), last: null };
        tip('历史记录读取失败，仍可手动记录');
      }
      this.memory = history.byExercise;
      this.inputs = history.inputs;
      this.previous = history.last;
      const last = this.previous && {
        date: this.previous.date, body: T.summary(this.previous.items).body,
      };
      const templates = D.templates(this.kind);
      if (date !== this.data.date) Rest.stop(this);
      this.setData({
        ...week, motion, items, summary: T.summary(items), ...T.weekStats(week.days),
        hints: this.getHints(items), effect: null, assist: null, last, quick: templates.slice(0, 3).map(T.planCard),
        planCount: templates.length,
      }, () => this.revealAdded());
    } catch (err) { failure(err); }
  },

  choosePlan() {
    if (!this.data.planCount && !this.data.items.length) return this.newPlan();
    if (!this.flush() || !this.data.date) return;
    openPage(this, {
      url: '/pages/plans/plans?date=' + this.data.date + '&append=' + (this.data.items.length ? 1 : 0),
      events: { apply: (items) => {
        if (this.apply(items, true)) {
          this.selectedDate = this.data.date;
          wx.navigateBack();
        }
      } },
    });
  },

  startPlan(e) {
    try {
      const plan = D.templates(this.kind).find((x) => x.id === e.currentTarget.dataset.id);
      if (!plan) return tip('模板已删除，请重新选择');
      this.apply(plan.items);
    } catch (err) { failure(err); }
  },

  apply(items, confirmed = false, repeat = false) {
    if (!items || !items.length || !this.data.date || !this.flush()) return false;
    const date = this.data.date;
    const append = () => {
      if (this.data.date !== date) return tip('日期已变更，请重新选择模板');
      const copies = T.copyPlan(items).map((x) => {
        const entry = this.memory.get(T.keyOf(x));
        return !repeat && entry ? T.remember(x, entry.item) : x;
      });
      return this.commit(this.data.items.concat(copies));
    };
    if (!this.data.items.length || confirmed) return append();
    wx.showModal({
      title: '追加到当天？', content: '保留已有记录，再加入 ' + items.length + ' 个动作。',
      confirmText: '追加', success: (r) => { if (r.confirm) append(); },
    });
    return false;
  },

  repeatLast() { if (this.previous) this.apply(this.previous.items, false, true); },
  saveAsPlan() {
    if (!this.flush()) return;
    openPage(this, { url: '/pages/routine/routine?date=' + this.data.date });
  },
  newPlan() {
    if (!this.data.date || !this.flush()) return;
    openPage(this, { url: '/pages/routine/routine?reference=' + this.data.date });
  },
}));
