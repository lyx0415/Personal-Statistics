// 仅访问公开作品页及该作品元数据中的封面，不使用登录态、不执行网页脚本。
const crypto = require('node:crypto');
const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const link = (id) => 'https://www.iesdouyin.com/share/video/' + id + '/';
const videoId = /^\d{16,21}$/;

function source(text) {
  const urls = String(text).match(/https?:\/\/[^\s<>"'，。！？、）]+/gi);
  if (!urls || urls.length !== 1) throw new Error('请提供一条公开抖音作品分享链接');
  return urls[0];
}

function allowed(value, image = false) {
  let url;
  try { url = new URL(value); } catch (err) { throw new Error('链接格式错误'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      /[\\\s\x00-\x1f]/.test(value)) throw new Error('仅支持无身份信息的 HTTPS 链接');
  const { hostname, pathname } = url;
  if (image) {
    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(douyinpic\.com|douyincdn\.com|byteimg\.com)$/.test(hostname)) {
      throw new Error('未识别的封面来源');
    }
    return { url };
  }
  if (hostname === 'v.douyin.com' && /^\/[a-zA-Z0-9_-]{4,64}\/?$/.test(pathname)) return { url };
  const match = (hostname === 'www.douyin.com' && /^\/video\/(\d+)\/?$/.exec(pathname)) ||
    (hostname === 'www.iesdouyin.com' && /^\/share\/video\/(\d+)\/?$/.exec(pathname));
  if (!match || !videoId.test(match[1])) throw new Error('只接受抖音原作页，不能使用搜索、主页或登录页');
  return { url, id: match[1] };
}

async function request(value, image = false, fetcher = fetch) {
  let current = value;
  let id;
  const seen = new Set();
  const signal = AbortSignal.timeout(15000);
  for (let step = 0; step <= 4; step++) {
    const next = allowed(current, image);
    if (next.id && id && next.id !== id) throw new Error('跳转后的作品 ID 改变');
    if (next.id) id = next.id;
    const url = next.url;
    url.hash = '';
    if (!image) url.search = ''; // 舍弃分享追踪参数
    if (seen.has(url.href)) throw new Error('检测到循环跳转');
    seen.add(url.href);
    let response;
    try {
      response = await fetcher(url.href, { method:'GET', redirect:'manual', credentials:'omit', signal });
    } catch (err) { throw new Error('公开页面或封面连接失败，请检查网络权限和超时'); }
    if ([301,302,303,307,308].includes(response.status)) {
      const loc = response.headers.get('location');
      if (response.body) await response.body.cancel();
      if (!loc) throw new Error('重定向缺少目标地址');
      current = new URL(loc, url).href;
      continue;
    }
    if (response.status !== 200) throw new Error('公开资源不可用，HTTP ' + response.status);
    if (!image && !id) throw new Error('短链没有跳转到作品页');
    const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!(image ? ['image/jpeg','image/png','image/webp'].includes(mime) : mime === 'text/html')) {
      throw new Error('网页或图片类型不符');
    }
    const limit = (image ? 4 : 6) * 1024 * 1024;
    if (Number(response.headers.get('content-length')) > limit) throw new Error('资源超过大小限制');
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body || []) {
      size += chunk.length;
      if (size > limit) throw new Error('资源超过大小限制');
      chunks.push(chunk);
    }
    if (!size) throw new Error('公开资源为空');
    return { id, bytes:Buffer.concat(chunks) };
  }
  throw new Error('重定向次数过多');
}

function scripts(html) {
  const blocks = [];
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    try {
      let json;
      if (/\bid=["']RENDER_DATA["']/i.test(attrs)) json = decodeURIComponent(body.trim());
      else if (/\btype=["']application\/json["']/i.test(attrs)) json = body;
      else {
        const match = /^\s*(?:window\.)?(?:_ROUTER_DATA|__INITIAL_STATE__)\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(body);
        if (!match) continue;
        json = match[1];
      }
      blocks.push(JSON.parse(json));
    } catch (err) { /* 页面格式不受支持时保持未核验。 */ }
  }
  return blocks;
}

function metadata(html, id) {
  if (!videoId.test(id)) throw new Error('作品 ID 无效');
  const results = [];
  const queue = scripts(html);
  while (queue.length) {
    const obj = queue.pop();
    if (!obj || typeof obj !== 'object') continue;
    // 不把 JS 近似整数转换回 19 位 ID，也不采信网页中其他推荐作品。
    const current = obj.aweme_id || obj.awemeId;
    if (current && current !== id) continue;
    if (current === id && obj.author && obj.video) {
      const cover = obj.video.cover || obj.video.origin_cover || obj.video.originCover;
      const urls = cover && (cover.url_list || cover.urlList);
      if (!Array.isArray(urls) || !urls.length) throw new Error('作品无可核对的封面');
      const entry = {
        id, nickname:obj.author.nickname, secUid:obj.author.sec_uid || obj.author.secUid,
        title:obj.desc, cover:urls[0],
      };
      if (!entry.nickname || !entry.secUid || typeof entry.title !== 'string' || !entry.title.trim()) {
        throw new Error('缺少作者标识或作品标题');
      }
      allowed(entry.cover,true);
      results.push(entry);
      continue;
    }
    for (const value of Object.values(obj)) if (value && typeof value === 'object') queue.push(value);
  }
  if (!results.length) throw new Error('未找到与作品 ID 对应的公开元数据，可能需要登录或验证');
  const entry = results[0];
  if (results.some((other) => ['nickname','secUid','title','cover'].some((k) =>
    k === 'cover' ? new URL(other[k]).pathname !== new URL(entry[k]).pathname : other[k] !== entry[k]))) {
    throw new Error('页面出现相互冲突的作品信息');
  }
  return entry;
}

async function original(url, fetcher) {
  const { id, bytes } = await request(url, false, fetcher);
  return metadata(bytes.toString('utf8'), id);
}

async function cover(url, fetcher) {
  const { bytes } = await request(url, true, fetcher);
  const sharp = require('sharp');
  const image = sharp(bytes, { limitInputPixels: 12500000, failOn:'error' });
  const info = await image.metadata();
  if (!['jpeg','png','webp'].includes(info.format) || Math.min(info.width,info.height) < 160 || info.pages > 1) {
    throw new Error('封面须为清晰的静态原图');
  }
  for (const [limit,quality] of [[720,78],[600,74],[480,70],[380,64]]) {
    const result = await image.clone().rotate().resize({ width:limit, height:limit, fit:'inside', withoutEnlargement:true })
      .jpeg({quality}).toBuffer();
    if (result.length <= 30000) return { bytes:result, sha256:sha(result), originalSha256:sha(bytes) };
  }
  throw new Error('封面超出包体预算，请人工复核');
}
module.exports = { sha, source, allowed, request, original, cover, link, videoId, metadata };
