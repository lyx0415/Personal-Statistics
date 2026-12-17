// 只上传开发版本。AppID 和上传密钥由运行环境提供，正式工程和仓库保持公开配置。
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const source = path.resolve(__dirname, '../miniprogram');
const version = '2.5.0';
const desc = '新增每日训练与饮食总结海报，可保存和分享图片。新增动作、热身与拉伸详解。取消滑动换日，保留原有记录。';

function credentials(env) {
  const appid = (env.WECHAT_APPID || '').trim();
  const file = env.WECHAT_PRIVATE_KEY_PATH || '';
  const missing = [];
  if (!/^wx[0-9a-f]{16}$/i.test(appid)) missing.push('有效的 WECHAT_APPID');
  if (!file || !path.isAbsolute(file) || !fs.existsSync(file)) missing.push('指向上传密钥文件的 WECHAT_PRIVATE_KEY_PATH 绝对路径');
  if (missing.length) throw new Error('未配置' + missing.join('、'));
  let privateKeyPath;
  try {
    privateKeyPath = fs.realpathSync(file);
    const key = crypto.createPrivateKey({ key:fs.readFileSync(privateKeyPath), format:'pem', passphrase:'' });
    if (key.asymmetricKeyType !== 'rsa') throw Error();
  } catch (error) { throw new Error('微信上传密钥不可读或格式无效，请检查环境绑定'); }
  return { appid, privateKeyPath };
}

function prepare(dir, appid) {
  const profile = fs.readFileSync(path.join(source,'pages/profile/profile.wxml'),'utf8');
  const main = fs.readFileSync(path.join(source,'app.js'),'utf8');
  if (!profile.includes('日常记录 · ' + version) || main.includes('qaPrefix')) {
    throw new Error('版本或工程不匹配，停止上传');
  }
  // 独立的临时副本只包含运行资源，不复制仓库、文档、密钥和开发者个人设置。
  fs.cpSync(source, dir, {
    recursive:true,
    filter(file) {
      if (fs.lstatSync(file).isSymbolicLink()) return false;
      if (path.basename(file).startsWith('.') || path.basename(file) === 'project.private.config.json') return false;
      return fs.statSync(file).isDirectory() || /\.(js|json|wxss|wxml|svg|png|jpg)$/.test(file);
    },
  });
  const configPath = path.join(dir, 'project.config.json');
  const config = JSON.parse(fs.readFileSync(configPath,'utf8'));
  config.appid = appid;
  fs.writeFileSync(configPath, JSON.stringify(config,null,2));
}

async function upload(ci, options) {
  const videos = require('./verify-videos');
  if (videos.checkFiles()) await videos.live();
  const temp = fs.mkdtempDisposableSync(path.join(os.tmpdir(),'diary-upload-'));
  try {
    prepare(temp.path,options.appid);
    const project = new ci.Project({ ...options, type:'miniProgram', projectPath:temp.path });
    return await ci.upload({ project, version, desc, setting:{ useProjectConfig:true }, threads:2 });
  } finally { temp.remove(); }
}

async function main() {
  const action = process.argv[2];
  if (!['--check','--upload'].includes(action)) throw new Error('请选择 --check 检查配置或 --upload 上传开发版');
  const options = credentials(process.env);
  let ci;
  try { ci = require('miniprogram-ci'); }
  catch (err) { throw new Error('需要安装微信官方工具 miniprogram-ci，详见发布说明'); }
  if (action === '--check') {
    console.log('本地 AppID、密钥格式和微信 CI 依赖检查通过，未上传');
    return;
  }
  try {
    const result = await upload(ci, options);
    const packages = (result.subPackageInfo || []).map((pkg) => pkg.size);
    console.log('微信开发版上传成功', version, '包体字节', packages.join(',') || '未返回', '未提审、未发布');
  } catch (err) {
    const code = String(err.code || err.errCode || '').match(/^-?\d+$/);
    throw new Error('开发版上传失败' + (code ? '，错误码 ' + code[0] : '') + '，请检查服务连接、上传密钥、AppID 和 IP 白名单');
  }
}

if (require.main === module) main().then(() => process.exit(0), (e) => {
  console.error(e.message);
  process.exit(1);
});
module.exports = { credentials, prepare, upload };
