import {
  REPOSITORY,
  atomGitReleaseUrl,
  githubReleaseUrl,
  packageIdentity,
} from '../lib/download-routing.js';

function sha256(digest) {
  const hash = typeof digest === 'string' ? digest.replace(/^sha256:/i, '').toLowerCase() : '';
  return /^[0-9a-f]{64}$/.test(hash) ? hash : null;
}

export async function loadAtomGitRelease(tag, assets, fetchGitHubJson) {
  // Release 同步任务在逐文件校验并完成 AtomGit 发布后，将结果保存到 GitHub。
  // 直接读取此凭据可避免两个网站的构建受到 AtomGit 网络和匿名接口限流影响。
  try {
    const url = `https://api.github.com/repos/${REPOSITORY}/contents/releases/${encodeURIComponent(tag)}.json?ref=atomgit-release-index`;
    const entry = await fetchGitHubJson(url);
    if (entry.type !== 'file' || entry.encoding !== 'base64' || typeof entry.content !== 'string') {
      throw new Error('Invalid receipt response');
    }
    const receipt = JSON.parse(Buffer.from(entry.content, 'base64').toString('utf8'));
    if (receipt.release_status === 'latest' && assets.every((asset) => verifiedAtomGitUrl(tag, asset, receipt))) {
      console.log(`AtomGit ${tag} verified release receipt loaded from GitHub.`);
      return receipt;
    }
    console.warn(`AtomGit ${tag} release receipt does not match the official assets; checking AtomGit directly.`);
  } catch {
    console.warn(`AtomGit ${tag} release receipt unavailable; checking AtomGit directly.`);
  }

  try {
    const url = `https://api.atomgit.com/api/v5/repos/${REPOSITORY}/releases/${encodeURIComponent(tag)}`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'nomo-pages-build' },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });
    if (!response.ok) {
      console.warn(`AtomGit ${tag} release unavailable: HTTP ${response.status}; retaining current download paths.`);
      return null;
    }
    return await response.json();
  } catch (error) {
    console.warn(`AtomGit ${tag} release lookup failed; retaining current download paths.`, String(error));
    return null;
  }
}

function verifiedAtomGitUrl(tag, asset, atomgit) {
  if (atomgit?.tag_name !== tag || atomgit.prerelease !== false
      || atomgit.release_status === 'pre' || !Array.isArray(atomgit.assets)) {
    return null;
  }
  const matching = atomgit.assets.filter((item) =>
    ['attach', 'attach_file'].includes(String(item.type).toLowerCase()) && item.name === asset.name,
  );
  const digest = sha256(asset.digest);
  if (matching.length !== 1 || !digest) return null;
  const attachment = matching[0];
  const url = atomGitReleaseUrl(tag, asset.name);
  const officialDownloads = [
    url,
    url.replace('https://atomgit.com/', 'https://api.atomgit.com/'),
    url.replace('https://atomgit.com/', 'https://gitcode.com/'),
    url.replace('https://atomgit.com/', 'https://api.gitcode.com/'),
  ];
  if (attachment.size !== asset.size || sha256(attachment.digest) !== digest
      || !officialDownloads.includes(attachment.browser_download_url)) {
    return null;
  }
  return url;
}

export function buildRoutingManifest(tag, assets, atomgit) {
  return {
    tag,
    assets: assets.map((asset) => {
      const identity = packageIdentity(tag, asset.name);
      if (!identity || identity.kind !== asset.key || identity.platform !== asset.platform
          || asset.browser_download_url !== githubReleaseUrl(tag, asset.name)) {
        throw new Error(`Unexpected official release package: ${tag}/${asset.name}`);
      }
      return {
        ...identity,
        name: asset.name,
        size: asset.size,
        atomgit: verifiedAtomGitUrl(tag, asset, atomgit),
      };
    }),
  };
}
