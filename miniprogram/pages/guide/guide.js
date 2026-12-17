const Guides = require('../../utils/guide-index');
const Plans = require('../../utils/guide-plans');
const { dateOK } = require('../../utils/diary');
const { todayStr } = require('../../utils/format');
const { tip } = require('../../utils/local');
const videos = require('../../utils/guide-videos');
const lessons = require('../../utils/lessons/index');

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    id: '', date: '', action: '', cover: '', pos: -1, total: 0,
    name: '', target: '', equipment: '', cue: '', steps: [], correction: '',
  },

  onLoad(o) {
    const date = dateOK(o.date) ? o.date : '';
    const plan = Plans.get(o.plan);
    this.sequence = plan ? plan.warmup.map((id) => ({ id })).concat(plan.work) : [];
    this.pick = !date && o.pick === '1';
    this.dateLabel = date === todayStr() ? '今天' : date;
    this.setData({ date });
    this.loadGuide(o.id);
  },

  loadGuide(id) {
    const row = Guides.get(id);
    if (!row || !lessons[id]) return;
    const [cue, start, move, end, correction] = lessons[id];
    const pos = this.sequence.findIndex((x) => x.id === id);
    const entry = pos >= 0 && this.sequence[pos];
    const label = entry ? Plans.row(entry).label : '';
    const action = this.pick ? '选中并返回动作库' : !this.data.date ? '' :
      entry && entry.count ? '按清单加入 ' + this.dateLabel + ' · ' + label : '＋ 加入 ' + this.dateLabel + ' 的训练';
    const names = row.stage === 3 ? ['摆好姿势', id === 'roller' ? '缓慢滚动' : '找到牵拉感', '放松还原'] : ['准备', '动作', '还原'];
    const steps = [start, move, end].map((text, i) => ({ label: names[i], text }));
    this.setData({
      id, pos, total: this.sequence.length, label, action, name: row.name, target: row.target,
      equipment: row.equipment, area: row.parts[0], stage: Guides.stages[row.stage], tone: row.stage,
      cue, steps, correction, cover: videos[id] ? videos[id].cover : '',
    });
  },

  step(e) {
    const delta = Number(e.currentTarget.dataset.step);
    if (this.data.pos < 0 || Math.abs(delta) !== 1) return;
    const next = this.sequence[this.data.pos + delta];
    if (!next) return;
    this.loadGuide(next.id);
    if (wx.pageScrollTo) wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },
  select() {
    if (!this.data.id || !this.data.action) return;
    this.getOpenerEventChannel().emit(this.pick ? 'pick' : 'add', this.data.id);
  },

  // URL 不进入视图数据。只在主动点按已核验的本地封面时写入剪贴板。
  copyVideo(e) {
    const { id, cover } = this.data;
    const video = videos[id];
    if (!cover || e.currentTarget.dataset.id !== id || !video || this.copying) return;
    this.copying = true;
    const fail = () => tip('复制失败，请检查剪贴板权限后重试');
    try {
      wx.setClipboardData({
        data: video.share,
        success: () => tip('已复制，请打开抖音识别'),
        fail, complete: () => { this.copying = false; },
      });
    } catch (err) { this.copying = false; fail(); }
  },
  coverError(e) {
    if (e.currentTarget.dataset.id === this.data.id) this.setData({ cover: '' });
  },
});
