const T = require('./training');
const D = require('./diary');
const F = require('./format');
const { tip, failure } = require('./local');

function updateSummary(page, items) {
  const summary = T.summary(items);
  if (page.data.editPlan) return { summary };
  const days = page.data.days.map((d) => d.date === page.data.date ?
    Object.assign({}, d, { marked: !!items.length, value: summary.done }) : d
  );
  return { summary, days, trained: days.filter((d) => d.value > 0).length };
}

// 正式训练逐次保存，自定义模板只在点保存后写入。
module.exports = {
  commit(items) {
    try {
      if (!this.data.editPlan) D.saveDay('training', this.data.date, items);
      this.setData(Object.assign({ items }, updateSummary(this, items)));
      return true;
    } catch (err) { failure(err); return false; }
  },

  addExercise() {
    wx.navigateTo({
      url: '/pages/exercise/exercise?date=' + (this.data.date || F.todayStr()),
      events: { add: (items) => this.commit(this.data.items.concat(items)) },
    });
  },

  onSetInput(e) {
    const { i, j, field } = e.currentTarget.dataset;
    const item = this.data.items[i];
    const old = item.sets[j][field];
    const v = e.detail.value;
    const decimal = field === 'weight' || item.unit === '分钟';
    if (decimal && (/^\d{0,5}\.$/.test(v) || (field === 'reps' && /^0(\.0)?$/.test(v)))) return v;
    if (!T.validNumber(v, field, item.unit)) {
      tip(field === 'weight' ? '重量最多两位小数' : '请填写有效的正数');
      return old;
    }
    if (v === old) return;
    const items = this.data.items.slice();
    const sets = item.sets.slice();
    sets[j] = Object.assign({}, sets[j], { [field]: v });
    items[i] = Object.assign({}, item, { sets });
    try {
      if (!this.data.editPlan) D.saveDay('training', this.data.date, items);
      this.setData({
        ['items[' + i + '].sets[' + j + '].' + field]: v,
        summary: T.summary(items),
      });
    } catch (err) { failure(err); return old; }
  },

  onSetBlur(e) {
    const { i, j, field } = e.currentTarget.dataset;
    const item = this.data.items[i];
    if (!item || !item.sets[j]) return;
    const v = e.detail.value;
    if (v !== '' && v !== '.' && T.validNumber(String(Number(v)), field, item.unit)) {
      this.onSetInput({ currentTarget: e.currentTarget, detail: { value: String(Number(v)) } });
    }
    this.setData({ ['items[' + i + '].sets[' + j + '].' + field]: this.data.items[i].sets[j][field] });
  },

  modify(i, fn) {
    const items = this.data.items.slice();
    const item = Object.assign({}, items[i], { sets: items[i].sets.slice() });
    items[i] = item;
    fn(item, items);
    this.commit(items);
  },

  toggleSet(e) {
    const { i, j } = e.currentTarget.dataset;
    this.modify(i, (item) => {
      item.sets[j] = Object.assign({}, item.sets[j], { done: !item.sets[j].done });
    });
  },

  fillSets(e) {
    const i = e.currentTarget.dataset.i;
    let count = 0;
    this.modify(i, (item) => {
      for (let j = 1; j < item.sets.length; j++) {
        const prev = item.sets[j - 1];
        const s = item.sets[j];
        if (s.done || s.weight || s.reps || (!prev.weight && !prev.reps)) continue;
        item.sets[j] = Object.assign({}, s, { weight: prev.weight, reps: prev.reps });
        count++;
      }
    });
    if (!count) tip('先填上一组，仅填充未完成的空组');
  },

  addSet(e) {
    const i = e.currentTarget.dataset.i;
    this.modify(i, (item) => item.sets.push(T.makeSet(item.sets[item.sets.length - 1])));
  },

  removeSet(e) {
    const { i, j } = e.currentTarget.dataset;
    const item = this.data.items[i];
    if (item.sets.length === 1) return this.removeExercise(i);
    const remove = () => this.modify(i, (x) => x.sets.splice(j, 1));
    if (!item.sets[j].done && !item.sets[j].weight && !item.sets[j].reps) return remove();
    wx.showModal({
      title: '删除第 ' + (Number(j) + 1) + ' 组？', content: item.name, confirmText: '删除', confirmColor: '#c43b43',
      success: (res) => { if (res.confirm) remove(); },
    });
  },

  removeExercise(i) {
    const x = this.data.items[i];
    wx.showModal({
      title: '移除动作？', content: '将移除「' + x.name + '」及其 ' + x.sets.length + ' 组数据。',
      confirmText: '移除', confirmColor: '#c43b43',
      success: (res) => { if (res.confirm) this.modify(i, (_, items) => items.splice(i, 1)); },
    });
  },

  exerciseMenu(e) {
    const i = Number(e.currentTarget.dataset.i);
    const x = this.data.items[i];
    const options = [];
    if (!this.data.editPlan) {
      const done = !x.sets.every((s) => s.done);
      options.push([done ? '完成全部组' : '取消全部完成', () => this.modify(i, (item) => {
        item.sets = item.sets.map((s) => Object.assign({}, s, { done }));
      })]);
    }
    options.push(['修改名称和部位', () => wx.navigateTo({
      url: '/pages/exercise/exercise?edit=1&name=' + encodeURIComponent(x.name) + '&part=' +
        encodeURIComponent(x.part) + '&unit=' + encodeURIComponent(x.unit),
      events: { rename: (patch) => this.modify(i, (item) => Object.assign(item, patch)) },
    })]);
    const move = (delta) => this.modify(i, (_, items) => items.splice(i + delta, 0, items.splice(i, 1)[0]));
    if (i > 0) options.push(['向上移', () => move(-1)]);
    if (i < this.data.items.length - 1) options.push(['向下移', () => move(1)]);
    options.push(['移除动作', () => this.removeExercise(i)]);
    wx.showActionSheet({ itemList: options.map((a) => a[0]), success: (r) => options[r.tapIndex][1]() });
  },
};
