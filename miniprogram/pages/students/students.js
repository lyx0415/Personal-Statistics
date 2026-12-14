// pages/students/students.js 家教学生记录管理（列表 / 添加 / 编辑 / 删除）
const format = require('../../utils/format');
const store = require('../../utils/store');
const { failure, guard, openPage } = require('../../utils/local');

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    items: [],
  },

  onShow() {
    this.refresh().catch(failure);
  },

  async refresh() {
    const [students, sessions] = await Promise.all([store.getStudents(), store.getSessions()]);
    const map = {};
    sessions.forEach((r) => {
      const g = (map[r.studentId] = map[r.studentId] || { count: 0, income: 0 });
      g.count += 1;
      g.income += Number(r.amount || 0);
    });
    const counts = Object.keys(map).map((k) => map[k].count);
    const maxCount = counts.length ? Math.max.apply(null, counts) : 0;
    const items = students.map((s) => {
      const g = map[s.id] || { count: 0, income: 0 };
      return Object.assign({}, s, {
        avatar: s.name ? s.name.slice(0, 1) : '?',
        count: g.count,
        barPct: maxCount ? Math.max(6, Math.round((g.count / maxCount) * 100)) : 0,
        incomeText: format.money(g.income),
        feeText: format.fmtFee(s.feePerHour),
        hoursText: format.fmtHours(s.durationHours),
      });
    });
    this.setData({ items });
  },

  goAdd() {
    openPage(this, { url: '/pages/student-edit/student-edit' });
  },

  onTap(e) {
    const id = e.currentTarget.dataset.id;
    openPage(this, { url: `/pages/student-edit/student-edit?id=${id}` });
  },

  onLongPress(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.data.items.find((s) => s.id === id);
    if (!item) return;
    wx.showModal({
      title: '删除学生',
      content: `删除「${item.name}」将同时删除其 ${item.count} 条课时记录，确定吗？`,
      confirmText: '删除',
      confirmColor: '#d03b3b',
      success: async (res) => {
        if (res.confirm) await guard(this, async () => {
          await store.removeStudent(id);
          wx.showToast({ title: '已删除', icon: 'success' });
          this.refresh().catch(failure);
        });
      },
    });
  },
});
