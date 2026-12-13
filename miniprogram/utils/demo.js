// utils/demo.js 演示数据生成器（供“我的-加载演示数据”与 HTML 预览使用）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DemoData = factory();
})(this, function () {
  'use strict';

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  // 固定种子随机数，保证每次生成结果稳定可复现
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generate(daysBack) {
    const rnd = mulberry32(20260805);
    const N = daysBack || 75;

    const students = [
      { name: '李明轩', grade: '初中二年级', subject: '数学', classTime: '周六 14:00', durationHours: 2, feePerHour: 120, address: '朝阳区望京花园 3-2-1101', note: '基础较弱，主攻函数与几何' },
      { name: '王梓涵', grade: '高中一年级', subject: '物理', classTime: '周日 09:30', durationHours: 2, feePerHour: 160, address: '海淀区知春里小区 7-501', note: '力学部分待加强' },
      { name: '陈语桐', grade: '小学四年级', subject: '英语', classTime: '周三 19:00', durationHours: 1.5, feePerHour: 100, address: '西城区月坛北街 12 号', note: '自然拼读 + 绘本阅读' },
      { name: '赵子墨', grade: '初中一年级', subject: '数学', classTime: '周六 09:00', durationHours: 2, feePerHour: 110, address: '朝阳区常营中路 8 号院', note: '' },
      { name: '孙悦然', grade: '高中三年级', subject: '化学', classTime: '周日 14:30', durationHours: 2, feePerHour: 180, address: '海淀区学院路 30 号', note: '高考冲刺' },
      { name: '刘雨桐', grade: '小学六年级', subject: '语文', classTime: '周二 18:30', durationHours: 1.5, feePerHour: 90, address: '东城区东直门内北小街', note: '阅读与作文' },
    ];

    const sessions = [];
    let idCounter = 1;
    const now = new Date();
    // 每周固定课的星期与时段（0=周日），start 为开始时间（HH:MM）
    const plan = [
      { student: students[0], weekdays: [6], slot: '下午', start: '14:00', extra: 0.0 },
      { student: students[1], weekdays: [0], slot: '上午', start: '09:30', extra: 0.0 },
      { student: students[2], weekdays: [3], slot: '晚上', start: '19:00', extra: 0.0 },
      { student: students[3], weekdays: [6], slot: '上午', start: '09:00', extra: 0.0 },
      { student: students[4], weekdays: [0], slot: '下午', start: '14:30', extra: 0.0 },
      { student: students[5], weekdays: [2], slot: '晚上', start: '18:30', extra: 0.0 },
    ];

    // 偶发加课
    const EXTRA_STARTS = ['17:30', '18:00', '20:00', '10:00', '15:30'];
    function extraFor(stu) {
      const r = rnd();
      if (r < 0.12) return { slot: '晚上', start: EXTRA_STARTS[Math.floor(rnd() * EXTRA_STARTS.length)], hours: stu.durationHours, dateOffset: 2 };
      return null;
    }

    for (let i = 0; i < N; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const wd = d.getDay();
      const dateStr = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

      plan.forEach((p) => {
        // 按星期上课；偶有跳课
        if (p.weekdays.indexOf(wd) >= 0 && rnd() > 0.08) {
          const hours = p.student.durationHours + (rnd() < 0.2 ? 0.5 : 0);
          sessions.push({
            id: 'demo-' + (idCounter++),
            studentId: 'demo-stu-' + p.student.name,
            studentName: p.student.name,
            subject: p.student.subject,
            date: dateStr,
            timeSlot: p.slot,
            startTime: p.start,
            hours: hours,
            feePerHour: p.student.feePerHour,
            amount: Math.round(hours * p.student.feePerHour * 100) / 100,
            note: rnd() < 0.15 ? '本周练习讲解' : '',
            createdAt: d.getTime(),
          });
        }
      });

      // 偶发临时加课
      const extra = extraFor(students[Math.floor(rnd() * students.length)]);
      if (extra && rnd() > 0.6) {
        const stu = students[Math.floor(rnd() * students.length)];
        sessions.push({
          id: 'demo-' + (idCounter++),
          studentId: 'demo-stu-' + stu.name,
          studentName: stu.name,
          subject: stu.subject,
          date: dateStr,
          timeSlot: extra.slot,
          startTime: extra.start,
          hours: extra.hours,
          feePerHour: stu.feePerHour,
          amount: Math.round(extra.hours * stu.feePerHour * 100) / 100,
          note: '临时加课',
          createdAt: d.getTime(),
        });
      }
    }

    // 学生 id 改为稳定标识
    students.forEach((s, i) => {
      s.id = 'demo-stu-' + s.name;
      s.createdAt = Date.now();
      delete s.weekdays;
    });

    sessions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
    return { students, sessions };
  }

  return { generate };
});
