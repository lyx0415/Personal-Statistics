// 复制到独立测试目录并隔离本机存储键。正式上传只使用 miniprogram/。
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const src = path.resolve(__dirname, '../miniprogram');
const qa = path.join(os.tmpdir(), 'personal-statistics-qa-v25');
const prefix = 'qa-diary-v25:';
if (require.main === module) {
  fs.mkdirSync(qa, { recursive: true });
  for (const entry of fs.readdirSync(src)) {
    if (entry.startsWith('.')) continue;
    fs.cpSync(path.join(src, entry), path.join(qa, entry), { recursive: true });
  }
  for (const entry of ['utils/store.js', 'utils/diary.js']) {
    const file = path.join(qa, entry);
    const content = fs.readFileSync(file, 'utf8').replace(/'(jiajiao|daily):/g, "'" + prefix + "$1:");
    if (!content.includes(prefix)) throw new Error(entry + ' 未隔离');
    fs.writeFileSync(file, content);
  }
  const appFile = path.join(qa, 'app.js');
  fs.writeFileSync(appFile, fs.readFileSync(appFile, 'utf8').replace('globalData: {',
    "globalData: { qaPrefix: '" + prefix + "', qaExport: require('./utils/backup').exportAll,"));
  for (const file of ['project.config.json', 'project.private.config.json']) {
    const p = path.join(qa, file);
    if (!fs.existsSync(p)) continue;
    const cfg = JSON.parse(fs.readFileSync(p, 'utf8'));
    cfg.projectname = '日常记录 QA 2.5';
    cfg.setting.compileHotReLoad = false;
    fs.writeFileSync(p, JSON.stringify(cfg, null, 2));
  }
  console.log(qa);
}
module.exports = { qa, prefix };
