export const CLOUDFLARE_ORIGIN = 'https://nomo-md.pages.dev';
export const GITHUB_PAGES_ORIGIN = 'https://nomo-md.github.io';
const GITHUB_RELEASE_ORIGIN = 'https://github.com';
const ATOMGIT_ORIGIN = 'https://atomgit.com';
export const REPOSITORY = 'nomo-md/nomo';
export const PAGES_FILE_LIMIT = 25 * 1024 * 1024;

export function packageIdentity(tag, name) {
  const version = /^v(\d+\.\d+\.\d+)$/.exec(tag)?.[1];
  if (!version || typeof name !== 'string') return null;

  const filename = name.toLowerCase();
  const packages = {
    [`nomo_${version}_x64-setup.exe`]: { kind: 'windows-installer', platform: 'windows' },
    [`nomo_${version}_x64.zip`]: { kind: 'windows-portable', platform: 'windows' },
    [`nomo_${version}_aarch64.dmg`]: { kind: 'macos-dmg', platform: 'macos' },
    [`nomo_${version}_aarch64.app.tar.gz`]: { kind: 'macos-archive', platform: 'macos' },
    'nomo_aarch64.app.tar.gz': { kind: 'macos-archive', platform: 'macos' },
    [`nomo_${version}_amd64.deb`]: { kind: 'linux-deb', platform: 'linux' },
  };
  if (Object.hasOwn(packages, filename)) return packages[filename];

  const rpmPrefix = `nomo-${version}-`;
  if (filename.startsWith(rpmPrefix) && /^\d+\.x86_64\.rpm$/.test(filename.slice(rpmPrefix.length))) {
    return { kind: 'linux-rpm', platform: 'linux' };
  }

  return null;
}

export function downloadPath(tag, name) {
  return `/downloads/${encodeURIComponent(tag)}/${encodeURIComponent(name)}`;
}

function releaseDownloadUrl(origin, tag, name) {
  return `${origin}/${REPOSITORY}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(name)}`;
}

export function githubReleaseUrl(tag, name) {
  return releaseDownloadUrl(GITHUB_RELEASE_ORIGIN, tag, name);
}

export function atomGitReleaseUrl(tag, name) {
  return releaseDownloadUrl(ATOMGIT_ORIGIN, tag, name);
}

export function websiteDownloadUrl(source, tag, name) {
  const origin = source === 'github-pages' ? CLOUDFLARE_ORIGIN : '';
  return `${origin}/api/download/${source}/${encodeURIComponent(tag)}/${encodeURIComponent(name)}`;
}

export function manifestAsset(manifest, tag, name) {
  if (manifest?.tag !== tag || !Array.isArray(manifest.assets)) return null;

  const identity = packageIdentity(tag, name);
  const asset = manifest.assets.find((item) => item.name === name);
  if (!identity || !asset || asset.kind !== identity.kind || asset.platform !== identity.platform
      || !Number.isSafeInteger(asset.size) || asset.size <= 0) {
    return null;
  }

  // 文件下载地址仅由固定官方域名、已验证的标签和安装包名生成。
  return {
    ...identity,
    name,
    size: asset.size,
    atomgit: asset.atomgit === atomGitReleaseUrl(tag, name),
  };
}

export function selectTarget(source, country, tag, asset, cloudflareHasAsset) {
  if (country === 'CN' && asset.atomgit) {
    return { target: 'atomgit', url: atomGitReleaseUrl(tag, asset.name) };
  }
  if (source === 'github-pages') {
    return { target: 'github-pages', url: GITHUB_PAGES_ORIGIN + downloadPath(tag, asset.name) };
  }
  if (cloudflareHasAsset && asset.size < PAGES_FILE_LIMIT) {
    return { target: 'cloudflare', url: CLOUDFLARE_ORIGIN + downloadPath(tag, asset.name) };
  }
  return { target: 'github-releases', url: githubReleaseUrl(tag, asset.name) };
}
