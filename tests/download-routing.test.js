import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { buildRoutingManifest, loadAtomGitRelease } from '../scripts/download-routing.mjs';
import {
  CLOUDFLARE_ORIGIN,
  GITHUB_PAGES_ORIGIN,
  atomGitReleaseUrl,
  downloadPath,
  githubReleaseUrl,
  websiteDownloadUrl,
} from '../lib/download-routing.js';
import { onRequest as download } from '../functions/api/download/[[path]].js';
import { onRequestGet as stats } from '../functions/api/download-stats.js';

const tag = 'v0.8.1';
const exe = 'Nomo_0.8.1_x64-setup.exe';
const zip = 'Nomo_0.8.1_x64.zip';
const digest = `sha256:${'a'.repeat(64)}`;
const assets = [
  { key: 'windows-installer', platform: 'windows', name: exe, size: 24 * 1024 * 1024 },
  { key: 'windows-portable', platform: 'windows', name: zip, size: 35 * 1024 * 1024 },
].map((asset) => ({ ...asset, digest, browser_download_url: githubReleaseUrl(tag, asset.name) }));
const atomgit = {
  tag_name: tag,
  prerelease: false,
  release_status: 'latest',
  assets: assets.map((asset) => ({
    name: asset.name,
    size: asset.size,
    digest: asset.digest,
    type: 'attach',
    browser_download_url: atomGitReleaseUrl(tag, asset.name),
  })),
};

function memoryDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../db/download-stats.sql', import.meta.url), 'utf8'));
  return {
    sqlite,
    prepare(query) {
      const statement = sqlite.prepare(query);
      return {
        bind(...parameters) {
          return { run: async () => statement.run(...parameters) };
        },
        all: () => statement.all(),
      };
    },
    async batch(statements) {
      return statements.map((statement) => ({ results: statement.all() }));
    },
  };
}

function fixture({ manifest = buildRoutingManifest(tag, assets, atomgit), db = memoryDatabase() } = {}) {
  return {
    db,
    env: {
      ASSETS: { fetch: async () => Response.json(manifest) },
      DOWNLOAD_STATS: db,
    },
  };
}

function requestContext(f, { source = 'cloudflare', country = 'CN', packageName = exe, requestTag = tag,
  method = 'GET', headers = {}, verifiedBot = false } = {}) {
  const url = new URL(websiteDownloadUrl(source, requestTag, packageName), CLOUDFLARE_ORIGIN);
  const request = new Request(url, { method, headers });
  Object.defineProperty(request, 'cf', { value: { country, botManagement: { verifiedBot } } });
  return { request, env: f.env, params: { path: [source, requestTag, packageName] } };
}

async function getStats(f) {
  const response = await stats({ env: f.env });
  assert.equal(response.status, 200);
  return response.json();
}

test('download links preserve the source and raw files remain available', () => {
  assert.equal(websiteDownloadUrl('cloudflare', tag, exe), `/api/download/cloudflare/${tag}/${exe}`);
  assert.equal(websiteDownloadUrl('github-pages', tag, exe), `${CLOUDFLARE_ORIGIN}/api/download/github-pages/${tag}/${exe}`);
  assert.equal(downloadPath(tag, exe), `/downloads/${tag}/${exe}`);
});

test('AtomGit must be stable and match tag, asset name, size, hash and official URL', () => {
  assert.equal(buildRoutingManifest(tag, assets, atomgit).assets[0].atomgit, atomGitReleaseUrl(tag, exe));
  for (const release of [
    null,
    { ...atomgit, tag_name: 'v0.8.0' },
    { ...atomgit, prerelease: true },
    { ...atomgit, release_status: 'pre' },
    { ...atomgit, assets: [{ ...atomgit.assets[0], name: 'wrong.exe' }] },
    { ...atomgit, assets: [{ ...atomgit.assets[0], size: 1 }] },
    { ...atomgit, assets: [{ ...atomgit.assets[0], type: 'source' }] },
    { ...atomgit, assets: [{ ...atomgit.assets[0], digest: undefined }] },
    { ...atomgit, assets: [{ ...atomgit.assets[0], digest: `sha256:${'b'.repeat(64)}` }] },
    { ...atomgit, assets: [{ ...atomgit.assets[0], browser_download_url: 'https://example.org/file' }] },
  ]) {
    assert.equal(buildRoutingManifest(tag, assets, release).assets[0].atomgit, null);
  }
  assert.throws(() => buildRoutingManifest(tag, [{ ...assets[0], name: 'Nomo_0.8.0_x64-setup.exe' }], atomgit));
});

function receiptEntry(release) {
  return { type: 'file', encoding: 'base64', content: Buffer.from(JSON.stringify(release)).toString('base64') };
}

test('verified GitHub release receipt is preferred over the AtomGit public API', async (t) => {
  const direct = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('AtomGit is blocked for site builds');
  });
  const release = await loadAtomGitRelease(tag, assets, async (url) => {
    assert.equal(url, `https://api.github.com/repos/nomo-md/nomo/contents/releases/${tag}.json?ref=atomgit-release-index`);
    return receiptEntry(atomgit);
  });
  assert.equal(direct.mock.callCount(), 0);
  assert.deepEqual(buildRoutingManifest(tag, assets, release).assets.map((asset) => asset.atomgit),
    assets.map((asset) => atomGitReleaseUrl(tag, asset.name)));
});

test('missing, incomplete or mismatched receipt falls back to AtomGit without credentials', async (t) => {
  const direct = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, `https://api.atomgit.com/api/v5/repos/nomo-md/nomo/releases/${tag}`);
    assert.equal(options.headers.Authorization, undefined);
    return Response.json(atomgit);
  });
  const loaders = [
    async () => { throw new Error('GitHub 404'); },
    async () => ({ type: 'dir', content: '' }),
    async () => receiptEntry({ ...atomgit, assets: [atomgit.assets[0]] }),
    async () => receiptEntry({ ...atomgit, release_status: 'pre' }),
    async () => receiptEntry({ ...atomgit, tag_name: 'v0.8.0' }),
    async () => receiptEntry({ ...atomgit, assets: atomgit.assets.map((asset) => ({ ...asset, digest: 'wrong' })) }),
  ];
  for (const loadReceipt of loaders) {
    const release = await loadAtomGitRelease(tag, assets, loadReceipt);
    assert.deepEqual(release, atomgit);
  }
  assert.equal(direct.mock.callCount(), loaders.length);
});

test('both receipt and AtomGit API unavailable preserve the fallback download paths', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('Unavailable', { status: 418 }));
  const release = await loadAtomGitRelease(tag, assets, async () => { throw new Error('GitHub 404'); });
  assert.equal(release, null);
  assert.ok(buildRoutingManifest(tag, assets, release).assets.every((asset) => asset.atomgit === null));
});

test('CN selects the verified AtomGit package from both websites and totals stay non-overlapping', async () => {
  const f = fixture();
  const downloads = await Promise.all([
    download(requestContext(f)),
    download(requestContext(f, { source: 'github-pages', packageName: zip })),
    download(requestContext(f, { source: 'github-pages' })),
  ]);
  assert.deepEqual(downloads.map((response) => response.headers.get('Location')), [
    atomGitReleaseUrl(tag, exe), atomGitReleaseUrl(tag, zip), atomGitReleaseUrl(tag, exe),
  ]);
  assert.ok(downloads.every((response) => response.status === 302 && response.headers.get('Cache-Control').includes('no-store')));

  const result = await getStats(f);
  assert.equal(result.total, 3);
  assert.deepEqual(result.bySource, { cloudflare: 1, 'github-pages': 2 });
  assert.deepEqual(result.byTarget, { atomgit: 3 });
  assert.deepEqual(result.bySourceTarget, { 'cloudflare/atomgit': 1, 'github-pages/atomgit': 2 });
  assert.deepEqual(result.byVersion, { [tag]: 3 });
  assert.deepEqual(result.byPlatform, { windows: 3 });
  assert.deepEqual(result.byPackage, { 'windows-installer': 2, 'windows-portable': 1 });
  assert.equal(Object.values(result.byDay).reduce((sum, count) => sum + count, 0), 3);
  assert.equal(Object.values(result.byMonth).reduce((sum, count) => sum + count, 0), 3);
  f.db.sqlite.close();
});

test('non-CN preserves original mirror/redirect behavior, including Hong Kong and Taiwan', async () => {
  const f = fixture();
  const cases = [
    [{ country: 'HK' }, CLOUDFLARE_ORIGIN + downloadPath(tag, exe)],
    [{ country: 'US', packageName: zip }, githubReleaseUrl(tag, zip)],
    [{ source: 'github-pages', country: 'TW', packageName: zip }, GITHUB_PAGES_ORIGIN + downloadPath(tag, zip)],
    [{ source: 'github-pages', country: null }, GITHUB_PAGES_ORIGIN + downloadPath(tag, exe)],
  ];
  for (const [options, expected] of cases) {
    const response = await download(requestContext(f, options));
    assert.equal(response.headers.get('Location'), expected);
  }
  const result = await getStats(f);
  assert.deepEqual(result.byTarget, { cloudflare: 1, 'github-pages': 2, 'github-releases': 1 });
  assert.equal(result.total, 4);
  f.db.sqlite.close();
});

test('missing AtomGit falls back to the original distribution URL', async () => {
  const f = fixture({ manifest: buildRoutingManifest(tag, assets, null) });
  for (const [options, expected] of [
    [{}, CLOUDFLARE_ORIGIN + downloadPath(tag, exe)],
    [{ packageName: zip }, githubReleaseUrl(tag, zip)],
    [{ source: 'github-pages' }, GITHUB_PAGES_ORIGIN + downloadPath(tag, exe)],
  ]) {
    const response = await download(requestContext(f, options));
    assert.equal(response.headers.get('Location'), expected);
  }
  assert.equal((await getStats(f)).total, 3);
  f.db.sqlite.close();
});

test('newer GitHub Pages deployment can read its own verified routing manifest', async (t) => {
  const f = fixture({ manifest: { tag: 'v0.8.0', assets: [] } });
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(String(url), GITHUB_PAGES_ORIGIN + '/downloads/routing.json');
    return Response.json(buildRoutingManifest(tag, assets, atomgit));
  });
  assert.equal((await download(requestContext(f, { source: 'github-pages' }))).headers.get('Location'),
    atomGitReleaseUrl(tag, exe));
  assert.equal((await download(requestContext(f, { source: 'github-pages', country: 'US' }))).headers.get('Location'),
    GITHUB_PAGES_ORIGIN + downloadPath(tag, exe));
  assert.equal((await getStats(f)).total, 2);
  f.db.sqlite.close();
});

test('invalid requests cannot redirect to arbitrary hosts or increment the database', async () => {
  const f = fixture();
  for (const options of [
    { source: 'unknown' },
    { packageName: 'https://example.org/evil.exe' },
    { packageName: 'Nomo_0.8.0_x64-setup.exe' },
    { requestTag: '../../bad' },
  ]) {
    const response = await download(requestContext(f, options));
    assert.equal(response.status, 404);
  }
  const unknown = await download(requestContext(f, { requestTag: 'v0.9.9', packageName: 'Nomo_0.9.9_x64.zip' }));
  assert.equal(unknown.headers.get('Location'), githubReleaseUrl('v0.9.9', 'Nomo_0.9.9_x64.zip'));
  assert.equal((await getStats(f)).total, 0);
  f.db.sqlite.close();
});

test('HEAD, prefetch, verified bot and Range requests do not inflate counts', async () => {
  const f = fixture();
  for (const options of [
    { method: 'HEAD' }, { headers: { 'Sec-Purpose': 'prefetch;prerender' } },
    { verifiedBot: true }, { headers: { Range: 'bytes=0-100' } },
  ]) {
    assert.equal((await download(requestContext(f, options))).status, 302);
  }
  assert.equal((await download(requestContext(f, { method: 'POST' }))).status, 405);
  assert.equal((await getStats(f)).total, 0);
  f.db.sqlite.close();
});

test('D1 failure is logged but does not break download, unavailable stats return 503', async (t) => {
  const fail = new Error('D1 unavailable');
  const f = fixture({ db: { prepare() { throw fail; } } });
  const log = t.mock.method(console, 'error', () => {});
  const response = await download(requestContext(f));
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), atomGitReleaseUrl(tag, exe));
  assert.equal(log.mock.callCount(), 1);
  const report = await stats({ env: f.env });
  assert.equal(report.status, 503);
});
