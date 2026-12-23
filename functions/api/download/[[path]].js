import {
  GITHUB_PAGES_ORIGIN,
  githubReleaseUrl,
  manifestAsset,
  packageIdentity,
  selectTarget,
} from '../../../lib/download-routing.js';

const UPSERT = `
  INSERT INTO download_counts (day, source, target, tag, platform, package_kind, asset_name, count)
  VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  ON CONFLICT (day, source, target, tag, platform, package_kind, asset_name)
  DO UPDATE SET count = count + 1
`;

async function readManifest(load, origin) {
  try {
    const url = new URL('/downloads/routing.json', origin);
    const response = await load(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.warn('Download routing manifest unavailable', origin, String(error));
    return null;
  }
}

function redirect(url) {
  return new Response(null, {
    status: 302,
    headers: { Location: url, 'Cache-Control': 'no-store, max-age=0' },
  });
}

function shouldCount(request) {
  // HEAD、明确的浏览器预取和续传分段请求并非新的下载发起。
  return request.method === 'GET'
    && !request.headers.has('Range')
    && !/prefetch|prerender/i.test(request.headers.get('Sec-Purpose') || request.headers.get('Purpose') || '')
    && request.cf?.botManagement?.verifiedBot !== true;
}

async function recordDownload(db, source, target, tag, asset, now = new Date()) {
  // 按北京时间记录日期，同时避免依赖浏览器或 Worker 默认时区。
  const day = new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  try {
    await db.prepare(UPSERT)
      .bind(day, source, target, tag, asset.platform, asset.kind, asset.name)
      .run();
  } catch (error) {
    // 下载服务不依赖统计可用性。日志保留失败原因，便于补查。
    console.error('Download count write failed', { day, source, target, tag, package: asset.name, error: String(error) });
  }
}

export async function onRequest(context) {
  const { request, env, params } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const parts = params.path;
  if (!Array.isArray(parts) || parts.length !== 3) return new Response('Not found', { status: 404 });
  const [source, tag, name] = parts;
  if (!['cloudflare', 'github-pages'].includes(source) || !packageIdentity(tag, name)) {
    return new Response('Not found', { status: 404 });
  }

  const localManifest = await readManifest((url) => env.ASSETS.fetch(new Request(url)), new URL(request.url).origin);
  const localAsset = manifestAsset(localManifest, tag, name);

  // 两个网站的部署不会同时完成。GitHub Pages 已有新版但 Cloudflare 仍在构建时，
  // 从该站自己的发布清单读取已确认的版本。任何旧版本链接仍可访问 GitHub 对应版本。
  const remoteManifest = !localAsset && source === 'github-pages'
    ? await readManifest(
      (url) => fetch(url, { signal: AbortSignal.timeout(4000), redirect: 'error' }),
      GITHUB_PAGES_ORIGIN,
    )
    : null;
  const asset = localAsset || manifestAsset(remoteManifest, tag, name);
  if (!asset) {
    // 只有发布清单中的实际安装包计数，未验证的标签只允许跳转至固定官方地址。
    return redirect(githubReleaseUrl(tag, name));
  }

  const { target, url } = selectTarget(source, request.cf?.country, tag, asset, Boolean(localAsset));
  if (shouldCount(request)) {
    await recordDownload(env.DOWNLOAD_STATS, source, target, tag, asset);
  }
  return redirect(url);
}
