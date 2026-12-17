// node verify-videos.js --list | --inspect bench "公开分享内容" | --batch filename | --check | --live | --sync
const path = require('node:path');
const fs = require('node:fs');
const Guides = require('../miniprogram/utils/guide-index');
const Public = require('./douyin-public');
const { matches } = require('./guide-topics');

const target = '谭成义';
const source = path.join(__dirname, 'guide-videos.json');
const destination = path.resolve(__dirname, '../miniprogram');
const featured = new Set(Guides.selection(0).map((g) => g.id));
const read = () => JSON.parse(fs.readFileSync(source, 'utf8'));
const asset = (entry) => entry.videoId + '-' + entry.sha256.slice(0, 16) + '.jpg';
const generated = 'utils/guide-videos.js';
const imageDir = 'images/guides';
const check = (ok, message) => { if (!ok) throw new Error(message); };

function authorOK(author, allowEmpty) {
  check(author && author.nickname === target, '只收录谭成义的原作');
  check((allowEmpty && author.secUid === '') || (typeof author.secUid === 'string' &&
    /^[A-Za-z0-9_-]{16,160}$/.test(author.secUid)), '请先从已核对的作者主页固定公开 secUid');
}

function validate(manifest) {
  check(manifest && Array.isArray(manifest.entries), '清单格式错误');
  authorOK(manifest.author, !manifest.entries.length);
  const ids = new Set(), works = new Set();
  for (const entry of manifest.entries) {
    const { guide, videoId, title, secUid, originalSha256, sha256, review } = entry;
    check(featured.has(guide), '动作不在本版精选范围');
    check(typeof videoId === 'string' && Public.videoId.test(videoId), '作品 ID 必须为数字字符串');
    check(!ids.has(guide) && !works.has(videoId), '一个动作只能对应一个原作，且不能重复使用其他动作的作品');
    check(secUid === manifest.author.secUid, '作品作者账号与固定账号不符');
    check(matches(guide, title), '标题和动作不符或变式不明确');
    check([sha256, originalSha256].every((hash) => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash)), '缺少封面指纹');
    const date = review && review.date;
    check(typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().startsWith(date) && Date.parse(date) <= Date.now(), '核验日期无效');
    check(review.matched === true && review.mobile === true && review.coverApproved === true &&
      Number.isInteger(review.second) && review.second >= 0 && typeof review.observation === 'string' &&
      review.observation.trim().length >= 4, '需要人工核对教学画面、关键秒数、手机识别结果和封面使用条件');
    ids.add(guide);
    works.add(videoId);
  }
  return manifest.entries;
}

async function inspect(guide, input, author, fetcher) {
  check(guide === 'auto' || featured.has(guide), '请使用 auto 或从 --list 中选择一个动作 ID');
  authorOK(author, true);
  const url = Public.source(input);
  const page = await Public.original(url, fetcher);
  const canonical = Public.link(page.id);
  const original = url === canonical ? page : await Public.original(canonical, fetcher);
  for (const info of [page,original]) {
    check(info.nickname === target, '作者昵称不符');
    authorOK({ nickname:info.nickname, secUid:info.secUid }, false);
    check(!author.secUid || author.secUid === info.secUid, '作者账号不符，同名作品不可用');
  }
  check(page.id === original.id && page.secUid === original.secUid && page.title === original.title,
    '公开页面与移动分享页不一致');
  if (guide === 'auto') {
    const options = [...featured].filter(id => matches(id,original.title));
    check(options.length, '标题未匹配精选动作，需人工查看作品');
    check(options.length === 1, '标题同时匹配多个动作，请人工核对 ' +
      options.map(id => Guides.get(id).name + ' (' + id + ')').join('、'));
    guide = options[0];
  }
  check(matches(guide,original.title), '作品标题未匹配目标动作或变式不同');
  const cover = await Public.cover(original.cover,fetcher);
  return {
    draft: {
      guide, videoId:original.id, title:original.title, secUid:original.secUid,
      originalSha256:cover.originalSha256, sha256:cover.sha256,
    },
    cover:cover.bytes,
  };
}

function candidate(draft) {
  return { ...draft, review:{ date:'', second:null, observation:'', matched:false, mobile:false, coverApproved:false } };
}

// 每行一条公开分享内容。仅输出待人工检查的候选，不保存原始分享参数，不修改发布清单。
async function batch(text, manifest = read(), fetcher) {
  const existing = validate(manifest);
  const works = new Set(existing.map(e => e.videoId));
  const covered = new Set(existing.map(e => e.guide));
  const grouped = new Map();
  const skipped = [];
  const seenLinks = new Set();
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const number = index + 1;
    try {
      const url = Public.allowed(Public.source(line)).url;
      const clean = url.origin + url.pathname;
      check(!seenLinks.has(clean), '分享链接重复');
      seenLinks.add(clean);
      const { draft } = await inspect('auto', clean, manifest.author, fetcher);
      check(!works.has(draft.videoId), '作品已收录或与其他候选重复');
      works.add(draft.videoId);
      check(!covered.has(draft.guide), '该动作已有收录作品');
      if (!grouped.has(draft.guide)) grouped.set(draft.guide,[]);
      grouped.get(draft.guide).push({
        line:number, mobile:Public.link(draft.videoId), draft:candidate(draft),
      });
    } catch (err) {
      skipped.push({ line:number, reason:err.message });
    }
  }
  const groups = [];
  const missing = [];
  for (const [area, ids] of Object.entries(Guides.featured)) for (const id of ids) {
    if (covered.has(id)) continue;
    const movement = { area, guide:id, name:Guides.get(id).name };
    if (grouped.has(id)) groups.push({ ...movement, candidates:grouped.get(id) });
    else missing.push(movement);
  }
  return { status:'候选未收录，需核对作者账号、教学画面、手机识别与封面', groups, skipped, missing };
}

function generatedCode(entries) {
  const videos = {};
  for (const entry of entries) {
    videos[entry.guide] = {
      cover:'/' + imageDir + '/' + asset(entry),
      share:'复制打开抖音，看看【谭成义的作品】 ' + Public.link(entry.videoId),
    };
  }
  return '// 由 tools/verify-videos.js 生成。仅收录已核验的谭成义原作。\nmodule.exports = ' +
    JSON.stringify(videos,null,2) + ';\n';
}

function checkFiles(manifest = read(), root = destination) {
  const entries = validate(manifest);
  const code = fs.readFileSync(path.join(root,generated),'utf8');
  check(code === generatedCode(entries), '小程序视频清单与核验结果不一致');
  const directory = path.join(root,imageDir);
  const files = new Set(fs.existsSync(directory) ? fs.readdirSync(directory) : []);
  for (const entry of entries) {
    const name = asset(entry);
    check(files.delete(name), '缺少已核验封面');
    const file = path.join(directory,name);
    check(fs.lstatSync(file).isFile(), '封面必须是本地文件');
    const bytes = fs.readFileSync(file);
    check(bytes.length <= 30000 && bytes[0] === 255 && bytes[1] === 216 &&
      Public.sha(bytes) === entry.sha256, '封面与核验结果不符');
  }
  check(!files.size, '存在未核验或遗留封面');
  return entries.length;
}

async function live(manifest = read(), fetcher) {
  const found = new Map();
  for (const entry of validate(manifest)) {
    const { draft, cover } = await inspect(entry.guide, Public.link(entry.videoId), manifest.author, fetcher);
    for (const field of Object.keys(draft)) {
      check(draft[field] === entry[field], entry.guide + ' 的作者、标题或封面已变更，需重新核验');
    }
    found.set(asset(entry), cover);
  }
  return found;
}

async function sync(manifest = read(), root = destination, fetcher) {
  // 先全部联网复核。任一请求失败时不改写已生效的索引及封面。
  const assets = await live(manifest,fetcher);
  const directory = path.join(root,imageDir);
  const code = path.join(root,generated);
  const old = fs.existsSync(directory) ? fs.readdirSync(directory) : [];
  check(old.every((f)=>/^\d{16,21}-[a-f0-9]{16}\.jpg$/.test(f)), '封面目录含其他文件，请先检查');
  if (assets.size) fs.mkdirSync(directory,{recursive:true});
  for (const [name,buffer] of assets) {
    const file = path.join(directory,name);
    if (fs.existsSync(file) && Public.sha(fs.readFileSync(file)) === Public.sha(buffer)) continue;
    fs.writeFileSync(file + '.next',buffer,{flag:'wx'});
    fs.renameSync(file + '.next',file);
  }
  fs.writeFileSync(code + '.next',generatedCode(manifest.entries),{flag:'wx'});
  fs.renameSync(code + '.next',code);
  for (const f of old) if (!assets.has(f)) fs.unlinkSync(path.join(directory,f));
  return checkFiles(manifest,root);
}

async function main([mode, guide, ...args]) {
  const manifest = read();
  if (mode === '--list') {
    for (const [area, group] of Object.entries(Guides.featured)) {
      console.log(area,group.map((id) => Guides.get(id).name + ' (' + id + ')').join('、'));
    }
    return;
  }
  if (mode === '--inspect') {
    const { draft } = await inspect(guide,args.join(' '),manifest.author);
    console.log('候选作品，尚未收录。请核对作者主页、画面和手机识别结果。');
    console.log(Public.link(draft.videoId));
    console.log(JSON.stringify(candidate(draft),null,2));
    return;
  }
  if (mode === '--batch') {
    check(guide && !args.length, '请指定一个每行一条公开分享内容的 UTF-8 文本文件');
    const report = await batch(fs.readFileSync(guide, 'utf8'), manifest);
    console.log(JSON.stringify(report,null,2));
    return;
  }
  if (!['--check','--sync','--live'].includes(mode)) throw new Error('使用 --list、--inspect、--batch、--check、--live 或 --sync');
  if (mode === '--sync') await sync(manifest);
  const count = checkFiles(manifest);
  if (mode === '--live') await live(manifest);
  if (!count) console.log('已核验 0 项。无候选原作可复查，未联网，所有视频入口保持隐藏。');
  else console.log(mode === '--check' ? '本地核对' : '在线复核',count,'项。');
}
if (require.main === module) main(process.argv.slice(2)).catch((err) => {
  console.error('核验未完成', err.message);
  process.exitCode = 1;
});
module.exports = { validate, inspect, batch, generatedCode, checkFiles, live, sync };
