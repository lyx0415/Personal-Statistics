// pages/student-edit/student-edit.js 新增 / 编辑家教学生
const format = require('../../utils/format');
const store = require('../../utils/store');
const { failure, guard, tip } = require('../../utils/local');

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    isEdit: false,
    studentId: '',
    grades: format.GRADES,
    subjects: format.SUBJECTS,
    form: {
      name: '', grade: '', subject: '', classTime: '',
      durationHours: '2', feePerHour: '100', address: '', note: '',
    },
    canSave: false,
  },

  updateCanSave() {
    const f = this.data.form;
    const ok = f.name.trim() !== '' && format.validLesson(f.durationHours, f.feePerHour);
    if (ok !== this.data.canSave) this.setData({ canSave: ok });
  },

  onLoad(options) {
    this.fromDay = options.fromDay;
    if (options.id) {
      store.getStudentById(options.id).then((s) => {
        if (!s) return;
        this.setData({
          isEdit: true,
          studentId: s.id,
          form: {
            name: s.name || '',
            grade: s.grade || '',
            subject: s.subject || '',
            classTime: s.classTime || '',
            durationHours: s.durationHours != null ? String(s.durationHours) : '2',
            feePerHour: s.feePerHour != null ? String(s.feePerHour) : '100',
            address: s.address || '',
            note: s.note || '',
          },
        });
        this.updateCanSave();
      }).catch(failure);
    }
    this.updateCanSave();
  },

  onFieldInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: e.detail.value });
    this.updateCanSave();
  },

  onGradePick(e) {
    this.setData({ 'form.grade': this.data.grades[Number(e.detail.value)] });
    this.updateCanSave();
  },

  onSubjectPick(e) {
    this.setData({ 'form.subject': this.data.subjects[Number(e.detail.value)] });
    this.updateCanSave();
  },

  save() {
    if (!this.saved) return guard(this, () => this.saveStudent());
  },

  async saveStudent() {
    if (!this.data.canSave) {
      wx.showToast({ title: '请填姓名，课时与费率须为正数，最多两位小数', icon: 'none' });
      return;
    }
    const f = this.data.form;
    const payload = {
      name: f.name.trim(),
      grade: f.grade,
      subject: f.subject,
      classTime: f.classTime.trim(),
      durationHours: Number(f.durationHours),
      feePerHour: Number(f.feePerHour),
      address: f.address.trim(),
      note: f.note.trim(),
    };
    if (this.data.isEdit) {
      if (!await store.updateStudent(this.data.studentId, payload)) return tip('学生已不存在');
      this.saved = true;
      wx.showToast({ title: '已保存', icon: 'success' });
    } else {
      const stu = await store.addStudent(payload);
      this.saved = true;
      if (this.fromDay) {
        this.getOpenerEventChannel().emit('added', stu.id);
        return wx.navigateBack();
      }
      // 引导去记录第一节课
      wx.showModal({
        title: '添加成功',
        content: `「${stu.name}」已加入。现在去记录课时收入？`,
        confirmText: '去记录',
        cancelText: '返回',
        success: (res) => {
          if (res.confirm) {
            wx.redirectTo({ url: `/pages/day-detail/day-detail?date=${format.todayStr()}&student=${stu.id}` });
          } else {
            wx.navigateBack();
          }
        },
      });
      return;
    }
    wx.navigateBack();
  },

  remove() {
    wx.showModal({
      title: '删除学生',
      content: '将同时删除该学生的所有课时记录，且不可恢复。确定删除？',
      confirmText: '删除',
      confirmColor: '#d03b3b',
      success: async (res) => {
        if (res.confirm) await guard(this, async () => {
          await store.removeStudent(this.data.studentId);
          wx.showToast({ title: '已删除', icon: 'success' });
          wx.navigateBack();
        });
      },
    });
  },
});
