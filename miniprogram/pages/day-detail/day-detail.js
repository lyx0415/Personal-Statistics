// pages/day-detail/day-detail.js 某日明细：查看当日课时 + 添加/编辑/删除收入记录
const format = require('../../utils/format');
const store = require('../../utils/store');
const { failure, guard, tip, openPage } = require('../../utils/local');
const { dateOK } = require('../../utils/diary');

Page({
  ...require('../../utils/swipe').daily,
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    date: '',
    dayTitle: '',
    dayTotal: '¥0',
    dayHours: '0',
    dayCount: 0,
    sessions: [],
    students: [],
    studentNames: [],
    timeslots: format.TIMESLOTS,
    form: {
      studentId: '', studentName: '', subject: '',
      date: '', timeSlot: '', startTime: '', hours: '', feePerHour: '', note: '',
    },
    amountPreview: '¥0',
    isEdit: false,
    editingId: '',
    canSave: false,
  },

  onLoad(options) {
    const date = dateOK(options.date) ? options.date : format.todayStr();
    this.pendingStudent = options.student || '';
    this.setData({ date, 'form.date': date });
    this.updateCanSave();
  },

  updateCanSave() {
    const f = this.data.form;
    const ok = !!f.studentId && format.validLesson(f.hours, f.feePerHour);
    if (ok !== this.data.canSave) this.setData({ canSave: ok });
  },

  onShow() {
    this.refresh().catch(failure);
  },
  onHide() { this.swipeCancel(); },

  async refresh() {
    const date = this.data.date;
    const [students, sessions] = await Promise.all([
      store.getStudents(),
      store.getSessionsByDate(date),
    ]);
    if (date !== this.data.date) return;
    const agg = sessions.reduce(
      (a, r) => {
        a.income += Number(r.amount || 0);
        a.hours += Number(r.hours || 0);
        a.count += 1;
        return a;
      },
      { income: 0, hours: 0, count: 0 }
    );
    const d = format.parseDateStr(this.data.date);
    const list = sessions.map((r) => {
      const range = format.fmtTimeRange(r.startTime, r.hours);
      return Object.assign({}, r, {
        amountText: format.money(r.amount),
        hoursText: format.fmtHours(r.hours),
        feeText: format.fmtFee(r.feePerHour),
        timeText: range ? `${range} · ${format.fmtHours(r.hours)}` : `${r.timeSlot || '—'} · ${format.fmtHours(r.hours)}`,
      });
    });
    this.setData({
      students,
      studentNames: students.map((s) => s.name),
      sessions: list,
      dayTitle: this.data.date + ' · ' + format.fmtWeekday(d) +
        (['今天', '昨天', '明天'].includes(format.fmtDay(d)) ? ' · ' + format.fmtDay(d) : ''),
      dayTotal: format.money(agg.income),
      dayHours: format.fmtHours(agg.hours),
      dayCount: agg.count,
    });
    if (this.pendingStudent) {
      const index = students.findIndex((s) => s.id === this.pendingStudent);
      this.pendingStudent = '';
      if (index >= 0) this.onStudentPick({ detail: { value: index } });
    }
  },

  onStudentPick(e) {
    const idx = Number(e.detail.value);
    const s = this.data.students[idx];
    if (!s) return;
    this.setData({
      'form.studentId': s.id,
      'form.studentName': s.name,
      'form.subject': s.subject,
      'form.feePerHour': s.feePerHour,
      'form.hours': s.durationHours || '',
      'form.startTime': format.extractTime(s.classTime),
    });
    this.recompute();
    this.updateCanSave();
  },

  onStartTimePick(e) {
    this.setData({ 'form.startTime': e.detail.value });
  },

  onTimeSlotPick(e) {
    this.setData({ 'form.timeSlot': this.data.timeslots[Number(e.detail.value)] });
  },

  onDatePick(e) {
    this.changeDay(e.detail.value);
  },

  changeDay(date, motion = '') {
    if (!dateOK(date) || this._busy) return;
    const f = this.data.form;
    if (motion && (this.data.isEdit || f.studentId || f.hours || f.feePerHour || f.note || f.timeSlot || f.startTime)) {
      return tip('正在填写课时，请从表单选择日期');
    }
    this.setData({ 'form.date': date, date, motion });
    this.refresh().catch(failure);
  },

  onFieldInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: e.detail.value });
    if (field === 'hours' || field === 'feePerHour') {
      this.recompute();
      this.updateCanSave();
    }
  },

  recompute() {
    const h = Number(this.data.form.hours || 0);
    const f = Number(this.data.form.feePerHour || 0);
    this.setData({ amountPreview: format.validLesson(h, f) ? format.money(format.lessonAmount(h, f)) : '¥0' });
  },

  save() { return guard(this, () => this.saveRecord()); },

  async saveRecord() {
    const f = this.data.form;
    if (!this.data.canSave) {
      wx.showToast({ title: '请选学生，课时与费率须为正数，最多两位小数', icon: 'none' });
      return;
    }
    const payload = {
      studentId: f.studentId,
      studentName: f.studentName,
      subject: f.subject,
      date: f.date || this.data.date,
      timeSlot: f.timeSlot,
      startTime: f.startTime,
      hours: Number(f.hours),
      feePerHour: Number(f.feePerHour),
      note: f.note,
    };
    if (this.data.isEdit) {
      if (!await store.updateSession(this.data.editingId, payload)) return tip('原课时已不存在');
      wx.showToast({ title: '已更新', icon: 'success' });
    } else {
      await store.addSession(payload);
      wx.showToast({ title: '已记录', icon: 'success' });
    }
    this.resetForm();
    this.refresh().catch(failure);
  },

  editSession(e) {
    const id = e.currentTarget.dataset.id;
    const s = this.data.sessions.find((r) => r.id === id);
    if (!s) return;
    this.setData({
      isEdit: true,
      editingId: id,
      form: {
        studentId: s.studentId,
        studentName: s.studentName,
        subject: s.subject,
        date: s.date,
        timeSlot: s.timeSlot,
        startTime: s.startTime || '',
        hours: String(s.hours),
        feePerHour: String(s.feePerHour),
        note: s.note || '',
      },
    });
    this.recompute();
    this.updateCanSave();
    wx.pageScrollTo({ scrollTop: 99999, duration: 300 });
  },

  cancelEdit() {
    this.resetForm();
  },

  resetForm() {
    this.setData({
      isEdit: false,
      editingId: '',
      form: { studentId: '', studentName: '', subject: '', date: this.data.date, timeSlot: '', startTime: '', hours: '', feePerHour: '', note: '' },
      amountPreview: '¥0',
      canSave: false,
    });
  },

  deleteSession(e) {
    const id = e.currentTarget.dataset.id;
    const s = this.data.sessions.find((r) => r.id === id);
    if (!s) return;
    wx.showModal({
      title: '删除记录',
      content: `确定删除 ${s.studentName} ${format.fmtDay(format.parseDateStr(s.date))} 的收入记录吗？`,
      confirmText: '删除',
      confirmColor: '#d03b3b',
      success: async (res) => {
        if (res.confirm) await guard(this, async () => {
          await store.removeSession(id);
          wx.showToast({ title: '已删除', icon: 'success' });
          if (this.data.editingId === id) this.resetForm();
          this.refresh().catch(failure);
        });
      },
    });
  },

  goStudents() {
    openPage(this, { url: '/pages/student-edit/student-edit?fromDay=1', events: { added: (id) => { this.pendingStudent = id; } } });
  },
});
