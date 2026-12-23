import { createWriteStream } from 'node:fs';
import { access, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import MarkdownIt from 'markdown-it';
import { communityLinks } from './community.mjs';
import { buildGuide } from './build-guide.mjs';
import { buildRoutingManifest, loadAtomGitRelease } from './download-routing.mjs';
import { REPOSITORY, PAGES_FILE_LIMIT, websiteDownloadUrl } from '../lib/download-routing.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputRoot = path.join(projectRoot, 'dist');
const repository = REPOSITORY;
const githubApi = `https://api.github.com/repos/${repository}`;
const githubToken = process.env.GITHUB_TOKEN?.trim() || process.env.GH_TOKEN?.trim();
const pagesFileLimit = PAGES_FILE_LIMIT;
const downloadSource = process.env.CF_PAGES === '1' ? 'cloudflare' : 'github-pages';
const releaseNotesPattern = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\.md$/;
const markdown = new MarkdownIt({ html: false, linkify: true, typographer: true });

const assetKinds = [
  {
    key: 'windows-installer',
    platform: 'windows',
    label: 'Windows 安装版',
    labelEn: 'Windows installer',
    action: '下载 EXE',
    actionEn: 'Download EXE',
    detail: '安装后接入系统卸载入口。',
    detailEn: 'Installs Nomo and adds it to the system uninstall menu.',
    pattern: /^Nomo_\d+\.\d+\.\d+_x64-setup\.exe$/i,
  },
  {
    key: 'windows-portable',
    platform: 'windows',
    label: 'Windows 免安装版',
    labelEn: 'Windows portable',
    action: '下载 ZIP',
    actionEn: 'Download ZIP',
    detail: '解压即用，不会注册 .md 文件关联。',
    detailEn: 'Extract and run. This version does not register .md file associations.',
    pattern: /^Nomo_\d+\.\d+\.\d+_x64\.zip$/i,
  },
  {
    key: 'macos-dmg',
    platform: 'macos',
    label: 'macOS 磁盘映像',
    labelEn: 'macOS disk image',
    action: '下载 DMG',
    actionEn: 'Download DMG',
    detail: '用于 Apple Silicon（arm64）设备。',
    detailEn: 'For Apple Silicon (arm64) Macs.',
    pattern: /^Nomo_\d+\.\d+\.\d+_aarch64\.dmg$/i,
  },
  {
    key: 'macos-archive',
    platform: 'macos',
    label: 'macOS 应用压缩包',
    labelEn: 'macOS app archive',
    action: '下载 TAR.GZ',
    actionEn: 'Download TAR.GZ',
    detail: '解压后获得 Nomo.app。',
    detailEn: 'Extract the archive to get Nomo.app.',
    pattern: /^Nomo_(?:\d+\.\d+\.\d+_)?aarch64\.app\.tar\.gz$/i,
  },
  {
    key: 'linux-deb',
    platform: 'linux',
    label: 'Linux DEB 安装包',
    labelEn: 'Linux DEB package',
    action: '下载 DEB',
    actionEn: 'Download DEB',
    detail: '适用于使用 DEB 软件包的 x64 发行版。',
    detailEn: 'For x64 distributions that use DEB packages.',
    pattern: /^Nomo_\d+\.\d+\.\d+_amd64\.deb$/i,
  },
  {
    key: 'linux-rpm',
    platform: 'linux',
    label: 'Linux RPM 安装包',
    labelEn: 'Linux RPM package',
    action: '下载 RPM',
    actionEn: 'Download RPM',
    detail: '适用于使用 RPM 软件包的 x64 发行版。',
    detailEn: 'For x64 distributions that use RPM packages.',
    pattern: /^Nomo-\d+\.\d+\.\d+-\d+\.x86_64\.rpm$/i,
  },
];

async function exists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function fetchJson(url) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'nomo-pages-build',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (githubToken) headers.Authorization = `Bearer ${githubToken}`;

  const response = await fetch(url, {
    headers,
  });

  if (!response.ok) {
    const remaining = response.headers.get('x-ratelimit-remaining');
    const reset = response.headers.get('x-ratelimit-reset');
    const retryAfter = response.headers.get('retry-after');
    const rateLimitDetails = [
      remaining === null ? null : `remaining=${remaining}`,
      reset === null ? null : `reset=${new Date(Number(reset) * 1000).toISOString()}`,
      retryAfter === null ? null : `retry-after=${retryAfter}s`,
    ]
      .filter(Boolean)
      .join(', ');
    const responseBody = (await response.text()).replace(/\s+/g, ' ').trim().slice(0, 300);
    const details = [rateLimitDetails, responseBody].filter(Boolean).join('; ');
    throw new Error(`GitHub 请求失败：${response.status} ${url}${details ? ` (${details})` : ''}`);
  }

  return response.json();
}

async function loadReleaseNotes() {
  const localDirectory = process.env.NOMO_RELEASE_NOTES_DIR
    ? path.resolve(process.env.NOMO_RELEASE_NOTES_DIR)
    : path.resolve(projectRoot, '..', 'nomo', '.github', 'release-notes');

  if (await exists(localDirectory)) {
    const names = (await readdir(localDirectory)).filter((name) => releaseNotesPattern.test(name));
    return Promise.all(
      names.map(async (name) => ({
        name,
        content: await readFile(path.join(localDirectory, name), 'utf8'),
      })),
    );
  }

  const files = await fetchJson(`${githubApi}/contents/.github/release-notes?ref=master`);
  const noteFiles = files.filter((file) => file.type === 'file' && releaseNotesPattern.test(file.name));

  return Promise.all(
    noteFiles.map(async (file) => {
      const response = await fetch(file.download_url, { headers: { 'User-Agent': 'nomo-pages-build' } });
      if (!response.ok) throw new Error(`下载发布说明失败：${file.name}`);
      return { name: file.name, content: await response.text() };
    }),
  );
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatBytes(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(dateText, locale = 'zh-CN') {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Shanghai',
  }).format(new Date(dateText));
}

function prepareReleaseNote(content) {
  return content
    .replace(/^<!-- nomo-update-summary:(?:start|end) -->\r?$/gm, '')
    .replace(/^##\s+安装包\s*$[\s\S]*$/im, '')
    .replace(
      /<img\b[^>]*\balt=["']([^"']*)["'][^>]*\bsrc=["']([^"']+)["'][^>]*\/?\s*>/gi,
      '![$1]($2)',
    )
    .trim();
}

function compareVersions(leftTag, rightTag) {
  const parse = (tag) => {
    const [version, suffix = ''] = tag.replace(/^v/, '').split('-', 2);
    return { numbers: version.split('.').map(Number), suffix };
  };
  const left = parse(leftTag);
  const right = parse(rightTag);

  for (let index = 0; index < 3; index += 1) {
    if (left.numbers[index] !== right.numbers[index]) {
      return right.numbers[index] - left.numbers[index];
    }
  }
  if (!left.suffix && right.suffix) return -1;
  if (left.suffix && !right.suffix) return 1;
  return right.suffix.localeCompare(left.suffix, 'zh-CN', { numeric: true });
}

function resolveAssets(release) {
  const assets = assetKinds.flatMap((kind) => {
    const matches = release.assets.filter((asset) => kind.pattern.test(asset.name));
    // 已发布的旧版本没有 Linux 包；新版本一旦提供，DEB/RPM 必须齐备。
    if (kind.platform === 'linux' && matches.length === 0) return [];
    if (matches.length !== 1) {
      throw new Error(`${release.tag_name} 的 ${kind.label} 应有且仅有一个，实际为 ${matches.length} 个`);
    }

    const asset = matches[0];
    return [{ ...asset, ...kind }];
  });
  const linuxAssets = assets.filter((asset) => asset.platform === 'linux');
  if (linuxAssets.length === 1) {
    throw new Error(`${release.tag_name} 的 Linux 安装包必须同时提供 DEB 和 RPM`);
  }
  return assets;
}

async function downloadAsset(asset, destination) {
  const response = await fetch(asset.browser_download_url, {
    headers: { Accept: 'application/octet-stream', 'User-Agent': 'nomo-pages-build' },
    redirect: 'follow',
  });
  if (!response.ok || !response.body) {
    throw new Error(`下载安装包失败：${asset.name} (${response.status})`);
  }

  await mkdir(path.dirname(destination), { recursive: true });
  await pipeline(response.body, createWriteStream(destination));
}

function renderDownloadRows(assets, tag, platform, locale = 'zh-CN') {
  const english = locale === 'en-US';
  return assets
    .filter((asset) => asset.platform === platform)
    .map((asset) => {
      const href = websiteDownloadUrl(downloadSource, tag, asset.name);
      return `
        <article class="package-row" data-kind="${asset.key}">
          <div class="package-description">
            <h3>${escapeHtml(english ? asset.labelEn : asset.label)}</h3>
            <p>${escapeHtml(english ? asset.detailEn : asset.detail)}</p>
          </div>
          <div class="package-meta">
            <span>${escapeHtml(formatBytes(asset.size))}</span>
            <code>${escapeHtml(asset.name)}</code>
          </div>
          <a class="package-action" href="${href}" download>
            <span>${escapeHtml(english ? asset.actionEn : asset.action)}</span>
            <span aria-hidden="true">↓</span>
          </a>
        </article>`;
    })
    .join('\n');
}

function renderLinuxDownloads(assets, tag, locale = 'zh-CN') {
  const rows = renderDownloadRows(assets, tag, 'linux', locale);
  if (!rows) return '';
  const english = locale === 'en-US';
  return `
          <section class="platform-download reveal" aria-labelledby="linux-title" id="linux">
            <header class="platform-heading">
              <div>
                <h2 id="linux-title">Linux</h2>
                <p>Linux · x64</p>
              </div>
            </header>
            <div class="package-list">${rows}
            </div>
            <p class="platform-warning"><strong>${english ? 'Installation note' : '安装说明'}</strong> ${english ? 'Install the matching package with your system package manager to resolve runtime dependencies.' : '请使用系统包管理器安装对应格式，以便处理运行依赖。'}</p>
          </section>`;
}

function renderLinuxDownloadCard(assets, tag, locale = 'zh-CN') {
  const deb = assets.find((asset) => asset.key === 'linux-deb');
  const rpm = assets.find((asset) => asset.key === 'linux-rpm');
  if (!deb || !rpm) return '';
  const english = locale === 'en-US';
  const downloadUrl = (asset) => websiteDownloadUrl(downloadSource, tag, asset.name);
  return `
            <article class="nv-download-card" data-platform="linux" data-spotlight="">
              <div class="nv-platform-title">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                  stroke-linejoin="round" aria-hidden="true" class="nv-icon" focusable="false">
                  <rect x="3" y="3" width="18" height="18" rx="2"></rect>
                  <path d="m7 8 4 4-4 4"></path><path d="M13 16h4"></path>
                </svg>
                <h3>Linux</h3>
              </div>
              <div class="nv-platform-info">Linux · x64</div>
              <div class="nv-package-info">DEB · ${escapeHtml(formatBytes(deb.size))}</div>
              <a class="nv-button" href="${downloadUrl(deb)}" download>
                ${english ? 'Download DEB' : '下载 Linux DEB'}
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                  stroke-linejoin="round" aria-hidden="true" class="nv-icon" focusable="false">
                  <path d="M12 5v14"></path><path d="m19 12-7 7-7-7"></path>
                </svg>
              </a>
              <a class="nv-package-secondary" href="${downloadUrl(rpm)}" download>
                ${english ? 'RPM package' : 'RPM 安装包'} · ${escapeHtml(formatBytes(rpm.size))}
              </a>
            </article>`;
}

function renderReleaseHistory(notes, releases) {
  const releaseByTag = new Map(releases.map((release) => [release.tag_name, release]));
  const items = notes
    .map((note) => ({ tag: note.name.slice(0, -3), content: prepareReleaseNote(note.content) }))
    .filter((note) => releaseByTag.has(note.tag))
    .sort((left, right) => compareVersions(left.tag, right.tag));

  return items
    .map((note, index) => {
      const release = releaseByTag.get(note.tag);
      const badge = release.prerelease ? '<span class="release-badge">测试版</span>' : '';
      const body = note.content ? markdown.render(note.content) : '';
      return `
        <details class="release-entry" id="${escapeHtml(note.tag)}"${index === 0 ? ' open' : ''}>
          <summary>
            <span class="release-version">${escapeHtml(note.tag)} ${badge}</span>
            <span class="release-date">${escapeHtml(formatDate(release.published_at))}</span>
          </summary>
          <div class="release-body prose">
            ${body}
            <a class="release-source" href="${escapeHtml(release.html_url)}" target="_blank" rel="noreferrer">在 GitHub 查看此版本</a>
          </div>
        </details>`;
    })
    .join('\n');
}

function renderHomepageHighlights(release, notes, highlights, locale = 'zh-CN') {
  const english = locale === 'en-US';
  const curated = highlights[release.tag_name]?.[locale];
  const note = notes.find((item) => item.name === `${release.tag_name}.md`);
  const publishedItems = prepareReleaseNote(note?.content || release.body || '')
    .split(/\r?\n/)
    .filter((line) => /^[-*]\s+/.test(line))
    .slice(0, 3)
    .map((line) => ({
      title: '本次更新',
      description: line.replace(/^[-*]\s+/, ''),
    }));

  // 摘要只用于对应版本；发布新版本后回退到当次说明，避免沿用旧功能。
  const fallback = english
    ? [{ title: 'New release', description: `${release.tag_name} is available. Read the full release notes for the changes in this version.` }]
    : [{ title: '新版本已发布', description: `${release.tag_name} 已发布，完整变更请查看版本说明。` }];
  const items = curated || (!english && publishedItems.length ? publishedItems : fallback);
  return items.map((item) => `
    <article class="nv-update">
      <h3>${escapeHtml(item.title)}</h3>
      <p>${markdown.renderInline(item.description)}</p>
    </article>`).join('\n');
}

async function renderTemplate(sourcePath, destinationPath, replacements) {
  let html = await readFile(sourcePath, 'utf8');
  const english = path.relative(outputRoot, destinationPath).split(path.sep)[0] === 'en';
  const community = communityLinks(english, path.basename(path.dirname(sourcePath)) === 'community');
  for (const [token, value] of Object.entries({ ...community, ...replacements })) {
    html = html.replaceAll(`{{${token}}}`, value);
  }
  if (/{{[A-Z0-9_]+}}/.test(html)) throw new Error(`${sourcePath} 仍有未替换的模板变量`);
  await mkdir(path.dirname(destinationPath), { recursive: true });
  await writeFile(destinationPath, html, 'utf8');
}

async function buildPolicies() {
  const directory = path.join(projectRoot, 'content', 'policies');
  const paths = [];
  for (const [slug, date] of [['privacy', '2026-12-23'], ['code-signing', '2026-12-14']]) {
    for (const lang of ['zh', 'en']) {
      const t = (zh, en) => lang === 'zh' ? zh : en;
      const home = t('/', '/en/');
      const url = `${home}${slug}/`;
      const source = await readFile(path.join(directory, `${slug}.${lang}.md`), 'utf8');
      const [heading, summary, ...body] = source.trim().split(/\r?\n\r?\n/);
      if (!heading.startsWith('# ') || !summary || !body[0]?.startsWith('## ')) {
        throw new Error(`${url} 需要标题、简介和分节正文`);
      }

      const outline = [];
      const tokens = markdown.parse(body.join('\n\n'), {});
      for (const [i, token] of tokens.entries()) {
        if (token.type !== 'heading_open' || token.tag !== 'h2') continue;
        const id = `section-${outline.length + 1}`;
        token.attrSet('id', id);
        outline.push(`<li><a href="#${id}">${escapeHtml(tokens[i + 1].content)}</a></li>`);
      }
      const privacy = t('隐私政策', 'Privacy policy');
      const signing = t('代码签名政策', 'Code signing policy');
      await renderTemplate(path.join(directory, 'template.html'), path.join(outputRoot, url, 'index.html'), {
        LANG: t('zh-CN', 'en'), HOME: home, PATH: url, ZH_PATH: `/${slug}/`, EN_PATH: `/en/${slug}/`,
        OTHER_PATH: t('/en/', '/') + slug + '/', OTHER_LANG: t('en', 'zh-CN'),
        LANGUAGE: t('EN', '中文'), LANGUAGE_LABEL: t('Read in English', '切换为中文'),
        SKIP: t('跳到正文', 'Skip to main content'), SITE_NAV: t('主导航', 'Main navigation'),
        PRODUCT: t('产品', 'Product'), FEATURES: t('功能', 'Features'), HANDBOOK: t('使用手册', 'Handbook'),
        RELEASES: t('版本说明', 'Release notes'), DOWNLOAD: t('下载', 'Download'),
        OPEN_NAV: t('打开导航', 'Open navigation'), CLOSE_NAV: t('收起导航', 'Close navigation'),
        TITLE: escapeHtml(heading.slice(2)), SUMMARY: escapeHtml(summary),
        UPDATED: t('更新于', 'Last updated'), DATE: date, DISPLAY_DATE: formatDate(date, t('zh-CN', 'en-US')),
        CONTENTS: t('本页目录', 'On this page'), OUTLINE: outline.join('\n'),
        BODY: markdown.renderer.render(tokens, markdown.options, {}),
        PRIVACY: privacy, SIGNING: signing, RELATED_TITLE: slug === 'privacy' ? signing : privacy,
        RELATED_PATH: home + (slug === 'privacy' ? 'code-signing/' : 'privacy/'),
        FOOTER: t('页脚导航', 'Footer navigation'), ISSUES: t('问题反馈', 'Report an issue'),
        CAPTION: t('让 Markdown 更接近写作本身。', 'A quieter place to write Markdown.'),
      });
      paths.push(url);
    }
  }
  return paths;
}

async function main() {
  const [latestRelease, releases, notes, highlightsSource] = await Promise.all([
    fetchJson(`${githubApi}/releases/latest?build=${Date.now()}`),
    fetchJson(`${githubApi}/releases?per_page=100&build=${Date.now()}`),
    loadReleaseNotes(),
    readFile(path.join(projectRoot, 'content', 'homepage-highlights.json'), 'utf8'),
  ]);

  if (latestRelease.draft || latestRelease.prerelease) {
    throw new Error(`GitHub latest 返回的 ${latestRelease.tag_name} 不是稳定版本`);
  }

  const highlights = JSON.parse(highlightsSource);
  const assets = resolveAssets(latestRelease);
  const atomGitRelease = await loadAtomGitRelease(latestRelease.tag_name, assets, fetchJson);
  const routingManifest = buildRoutingManifest(latestRelease.tag_name, assets, atomGitRelease);
  const atomGitCount = routingManifest.assets.filter((asset) => asset.atomgit).length;
  console.log(`AtomGit verified packages: ${atomGitCount}/${assets.length} for ${latestRelease.tag_name}.`);
  // Cloudflare 限制单文件 25 MiB；超限文件沿用下载路径并跳转官方资产，GitHub Pages 仍完整镜像。
  const redirectedAssets = process.env.CF_PAGES === '1'
    ? assets.filter((asset) => asset.size >= pagesFileLimit)
    : [];
  const mirroredAssets = assets.filter((asset) => !redirectedAssets.includes(asset));
  await rm(outputRoot, { recursive: true, force: true });
  await mkdir(outputRoot, { recursive: true });

  await Promise.all([
    cp(path.join(projectRoot, 'assets'), path.join(outputRoot, 'assets'), { recursive: true }),
    cp(path.join(projectRoot, 'styles.css'), path.join(outputRoot, 'styles.css')),
    cp(path.join(projectRoot, 'community.css'), path.join(outputRoot, 'community.css')),
    cp(path.join(projectRoot, 'home.css'), path.join(outputRoot, 'home.css')),
    cp(path.join(projectRoot, 'fonts.css'), path.join(outputRoot, 'fonts.css')),
    cp(path.join(projectRoot, 'product-demo.css'), path.join(outputRoot, 'product-demo.css')),
    cp(path.join(projectRoot, 'theme.js'), path.join(outputRoot, 'theme.js')),
    cp(path.join(projectRoot, 'navigation.js'), path.join(outputRoot, 'navigation.js')),
    cp(path.join(projectRoot, 'language.js'), path.join(outputRoot, 'language.js')),
    cp(path.join(projectRoot, 'script.js'), path.join(outputRoot, 'script.js')),
    cp(path.join(projectRoot, 'playground.js'), path.join(outputRoot, 'playground.js')),
    cp(path.join(projectRoot, 'playground.css'), path.join(outputRoot, 'playground.css')),
    cp(path.join(projectRoot, 'motion.js'), path.join(outputRoot, 'motion.js')),
    cp(path.join(projectRoot, 'motion.css'), path.join(outputRoot, 'motion.css')),
    cp(path.join(projectRoot, 'robots.txt'), path.join(outputRoot, 'robots.txt')),
    ...mirroredAssets.map((asset) =>
      downloadAsset(asset, path.join(outputRoot, 'downloads', latestRelease.tag_name, asset.name)),
    ),
  ]);

  const guidePaths = await buildGuide(projectRoot, outputRoot);
  const policyPaths = await buildPolicies();
  const sitemap = await readFile(path.join(projectRoot, 'sitemap.xml'), 'utf8');
  const entries = [...guidePaths, ...policyPaths].map(url => `  <url><loc>https://nomo-md.pages.dev${url}</loc></url>`);
  await writeFile(path.join(outputRoot, 'sitemap.xml'), sitemap.replace('</urlset>', entries.join('\n') + '\n</urlset>'), 'utf8');

  if (redirectedAssets.length) {
    const redirects = redirectedAssets.map((asset) => {
      const destination = new URL(asset.browser_download_url);
      if (destination.protocol !== 'https:' || destination.hostname !== 'github.com'
        || !destination.pathname.startsWith(`/${repository}/releases/download/`)) {
        throw new Error(`非官方安装包下载地址：${asset.name}`);
      }
      return `/downloads/${encodeURIComponent(latestRelease.tag_name)}/${encodeURIComponent(asset.name)} ${destination.href} 302`;
    });
    await writeFile(path.join(outputRoot, '_redirects'), `${redirects.join('\n')}\n`, 'utf8');
  }

  // Bundle pinned motion dependencies locally so the homepage never depends on a CDN.
  await mkdir(path.join(outputRoot, 'assets', 'vendor'), { recursive: true });
  for (const file of ['gsap.min.js', 'Flip.min.js']) {
    await cp(path.join(projectRoot, 'node_modules', 'gsap', 'dist', file), path.join(outputRoot, 'assets', 'vendor', file));
  }

  const homepageReplacements = {
    LATEST_TAG: escapeHtml(latestRelease.tag_name),
    LATEST_VERSION: escapeHtml(latestRelease.tag_name.replace(/^v/, '')),
    LATEST_RELEASE_URL: escapeHtml(latestRelease.html_url),
  };
  for (const [prefix, kind] of [
    ['WINDOWS_INSTALLER', 'windows-installer'],
    ['WINDOWS_PORTABLE', 'windows-portable'],
    ['MACOS_DMG', 'macos-dmg'],
  ]) {
    const asset = assets.find((item) => item.key === kind);
    homepageReplacements[`${prefix}_SIZE`] = escapeHtml(formatBytes(asset.size));
    homepageReplacements[`${prefix}_URL`] = websiteDownloadUrl(downloadSource, latestRelease.tag_name, asset.name);
  }
  for (const [relativePath, locale] of [['index.html', 'zh-CN'], ['en/index.html', 'en-US']]) {
    await renderTemplate(path.join(projectRoot, relativePath), path.join(outputRoot, relativePath), {
      ...homepageReplacements,
      RELEASE_DATE: escapeHtml(formatDate(latestRelease.published_at, locale)),
      LATEST_HIGHLIGHTS: renderHomepageHighlights(latestRelease, notes, highlights, locale),
      LINUX_DOWNLOAD_CARD: renderLinuxDownloadCard(assets, latestRelease.tag_name, locale),
    });
  }

  await renderTemplate(path.join(projectRoot, 'download', 'index.html'), path.join(outputRoot, 'download', 'index.html'), {
    LATEST_TAG: escapeHtml(latestRelease.tag_name),
    RELEASE_DATE: escapeHtml(formatDate(latestRelease.published_at)),
    WINDOWS_DOWNLOADS: renderDownloadRows(assets, latestRelease.tag_name, 'windows'),
    MACOS_DOWNLOADS: renderDownloadRows(assets, latestRelease.tag_name, 'macos'),
    LINUX_DOWNLOADS: renderLinuxDownloads(assets, latestRelease.tag_name),
  });

  await renderTemplate(
    path.join(projectRoot, 'en', 'download', 'index.html'),
    path.join(outputRoot, 'en', 'download', 'index.html'),
    {
      LATEST_TAG: escapeHtml(latestRelease.tag_name),
      RELEASE_DATE: escapeHtml(formatDate(latestRelease.published_at, 'en-US')),
      WINDOWS_DOWNLOADS: renderDownloadRows(assets, latestRelease.tag_name, 'windows', 'en-US'),
      MACOS_DOWNLOADS: renderDownloadRows(assets, latestRelease.tag_name, 'macos', 'en-US'),
      LINUX_DOWNLOADS: renderLinuxDownloads(assets, latestRelease.tag_name, 'en-US'),
    },
  );

  await renderTemplate(path.join(projectRoot, 'releases', 'index.html'), path.join(outputRoot, 'releases', 'index.html'), {
    LATEST_TAG: escapeHtml(latestRelease.tag_name),
    RELEASE_HISTORY: renderReleaseHistory(notes, releases.filter((release) => !release.draft)),
  });

  for (const page of ['community/index.html', 'en/community/index.html']) {
    await renderTemplate(path.join(projectRoot, page), path.join(outputRoot, page), {});
  }

  const latestManifest = {
    tag: latestRelease.tag_name,
    version: latestRelease.tag_name.slice(1),
    releasedAt: latestRelease.published_at,
    assets: assets.map((asset) => ({
      kind: asset.key,
      platform: asset.platform,
      name: asset.name,
      size: asset.size,
      url: `/downloads/${latestRelease.tag_name}/${asset.name}`,
    })),
  };
  await writeFile(
    path.join(outputRoot, 'downloads', 'latest.json'),
    `${JSON.stringify(latestManifest, null, 2)}\n`,
    'utf8',
  );

  await writeFile(
    path.join(outputRoot, 'downloads', 'routing.json'),
    `${JSON.stringify(routingManifest, null, 2)}\n`,
    'utf8',
  );
  if (downloadSource === 'cloudflare') {
    await writeFile(path.join(outputRoot, '_routes.json'), `${JSON.stringify({
      version: 1,
      include: ['/api/download/*', '/api/download-stats'],
      exclude: [],
    }, null, 2)}\n`, 'utf8');
  }

  console.log(`Built ${latestRelease.tag_name}: ${assets.length} installers, ${notes.length} release-note files.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
