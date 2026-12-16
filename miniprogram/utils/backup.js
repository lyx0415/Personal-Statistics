// 一个 UTF-8 CSV 存放全部 2.x 数据。按项分段，避免表格软件把长单元格截断、把 ID 变成数字。
const CSV = require('./csv-import');
const Export = require('./export');
const Data = require('./backup-data');
const D = require('./diary');
const { writeChanges } = require('./storage-change');
const Safety = require('./restore-safety');

const maxBytes = 24 * 1024 * 1024;
const header = ['日常记录完整备份', '数据项', '分段', '原始数据（请勿修改）'];
const version = 'v1';
const segment = 4096;

function matches(text) {
  return typeof text === 'string' && text.replace(/^\uFEFF/, '').trimStart().startsWith(header[0]);
}

// 对序列化后的逻辑键和内容按 UTF-16LE 计算 CRC32。只防截断、错序或误改，不作为身份认证。
const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let j = 0; j < 8; j++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
function checksum(snapshot) {
  let crc = -1;
  for (const [name, raw] of snapshot) {
    for (const s of [name, '\0', raw, '\0']) {
      for (let i = 0; i < s.length; i++) {
        const code = s.charCodeAt(i);
        crc = (crc >>> 8) ^ crcTable[(crc ^ code) & 255];
        crc = (crc >>> 8) ^ crcTable[(crc ^ (code >>> 8)) & 255];
      }
    }
  }
  return 'crc32_' + ((crc ^ -1) >>> 0).toString(16);
}

function encode(snapshot) {
  const rows = [header];
  for (const [name, raw] of snapshot) {
    const { title } = Data.describe(name);
    const json = raw.replace(/\uFFFD/g, '\\ufffd');
    for (let start = 0, n = 1; start < json.length; n++) {
      let end = Math.min(json.length, start + segment);
      // 一个表情的两个 UTF-16 码元不能被分隔到两行。
      if (end < json.length && /[\uD800-\uDBFF]/.test(json[end - 1])) end--;
      rows.push([title, name, 'p' + n, 'json:' + json.slice(start, end)]);
      start = end;
    }
  }
  rows.push(['完整性校验', version, String(snapshot.size), checksum(snapshot)]);
  return Export.csv(rows);
}

function exportAll() {
  D.requireSaved();
  const current = Data.current();
  if (!current.size) throw new Error('暂无数据可备份');
  Data.totals(current);
  return encode(current);
}

function decode(text) {
  const result = new Map();
  let seenHeader = false, footer, key = '', chunks = [];
  const invalid = () => { throw new Error('完整备份校验失败，请选择未经修改的原始 CSV'); };
  function finish() {
    if (!key) return;
    let value;
    try { value = JSON.parse(chunks.join('')); } catch (err) { invalid(); }
    result.set(key, JSON.stringify(value));
    chunks = [];
  }
  CSV.scan(text, (row) => {
    if (footer || row.length !== header.length) invalid();
    if (!seenHeader) {
      if (!header.every((col, i) => col === row[i])) invalid();
      seenHeader = true;
      return;
    }
    const [title, name, index, data] = row;
    if (title === '完整性校验') {
      finish();
      footer = row;
      if (name !== version) throw new Error('暂不支持此备份版本，请更新小程序');
      return;
    }
    if (name !== key) {
      finish();
      if (!name || result.has(name)) invalid();
      key = name;
    }
    if (title !== Data.describe(name).title || index !== 'p' + (chunks.length + 1) ||
        !data.startsWith('json:') || data.length <= 5 || data.length > segment + 5) invalid();
    chunks.push(data.slice(5));
  }, maxBytes);
  if (!footer || !result.size || footer[2] !== String(result.size) || footer[3] !== checksum(result)) invalid();
  return result;
}

function same(a, b) {
  if (a.size !== b.size) return false;
  for (const [name, raw] of a) if (b.get(name) !== raw) return false;
  return true;
}

function preview(text) {
  D.requireSaved();
  const after = decode(text);
  const counts = Data.totals(after);
  const before = Data.current();
  const local = Data.totals(before);
  return { full:true, before, after, counts, local, changed:!same(before, after), replacing:!!before.size };
}

function apply(plan) {
  D.requireSaved();
  if (!same(plan.before, Data.current())) throw new Error('本机数据已变化，请重新预览');
  const changes = [];
  for (const name of new Set([...plan.before.keys(), ...plan.after.keys()])) {
    const before = plan.before.get(name) || null;
    const after = plan.after.get(name) || null;
    if (before !== after) changes.push({ key:Data.describe(name).key, before, after });
  }
  // 先释放变小的键，避免两份数据同时占用本机配额。
  const delta = (entry) => (entry.after || '').length - (entry.before || '').length;
  changes.sort((a,b) => delta(a) - delta(b));
  if (!changes.length) return;
  const protectedCopy = !plan.recovering && plan.before.size && Safety.protect(() => encode(plan.before));
  try {
    writeChanges(changes);
  } catch (error) {
    if (protectedCopy) {
      let restored = false;
      try { restored = same(plan.before, Data.current()); } catch (ignored) { /* 保留副本 */ }
      if (restored) Safety.remove();
    }
    throw error;
  }
  if (protectedCopy || plan.recovering) Safety.remove();
}

module.exports = { exportAll, matches, decode, preview, apply, maxBytes };
