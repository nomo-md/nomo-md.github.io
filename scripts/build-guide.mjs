import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import MarkdownIt from 'markdown-it';
import { communityLinks } from './community.mjs';

const markdown = new MarkdownIt({ html: false });
const escape = markdown.utils.escapeHtml;

const shortcutSections = [
  ['format', '文字、标题与列表', 'Text, headings and lists', '将光标放在要处理的段落内，或先选中一段文字，再应用对应格式。', 'Place the cursor in a paragraph or select a range of text, then apply a format.'],
  ['insert', '插入内容', 'Insert content', '在文档中定位插入位置，再执行命令。未绑定的命令也可以在快捷键设置中分配键位。', 'Place the cursor where the new content should appear. You can assign keys to unassigned commands in Settings.'],
  ['editing', '编辑与剪贴板', 'Editing and clipboard', '选中内容后即可剪切或复制。「复制为 Markdown」会带上语法标记，适合贴到另一篇 Markdown 文档。', 'Select text to cut or copy it. Copy as Markdown includes the markup for pasting into another Markdown document.'],
  ['navigation', '光标、选区与缩进', 'Cursor, selection and indentation', '以下是编辑区的固定按键。方向键移动光标，加上 Shift 可以扩展选区。Tab 在列表中改变层级，在表格中移动到相邻单元格。', 'These keys apply inside the editor. Arrow keys move the cursor and Shift extends a selection. Tab changes the nesting of a list item or moves between table cells.'],
  ['search', '查找与替换', 'Find and replace', '在当前文档内查找或替换文字。全局搜索可查找工作区里的其他文件。', 'Find or replace text in the active document. Use global search to look in other files in the workspace.'],
  ['files', '文件、标签与导出', 'Files, tabs and export', '新建或打开文件后，可以在标签页之间切换，也可以把当前文档导出为其他格式。', 'Create or open a file, move between tabs or export the active document in another format.'],
  ['view', '视图与窗口', 'Views and windows', '切换编辑模式，调整缩放或显示大纲。快捷键表列出 Nomo 各平台的默认设置。', 'Switch editing modes, adjust zoom or open the outline. The table lists the default shortcuts for each platform.'],
];

function guidePath(lang, slug) {
  return (lang === 'en' ? '/en/guide/' : '/guide/') + (slug ? slug + '/' : '');
}

function directoryBranch(id, label, items, open) {
  return `<li><details data-branch="${id}"${open ? ' open' : ''}>
    <summary>${escape(label)}</summary><ul>${items.join('\n')}</ul>
  </details></li>`;
}

function chapter(id, zh, en, children) {
  return { id, title: { zh, en }, children };
}

function renderDirectory(tree, page, lang) {
  function item(node) {
    if (node.children) {
      const open = page.chapters.includes(node);
      return directoryBranch(node.id, node.title[lang], node.children.map(item), open);
    }
    const active = node === page ? ' aria-current="page"' : '';
    return `<li><a href="${guidePath(lang, node.slug)}"${active}>${escape(node.navTitle?.[lang] ?? node.title[lang])}</a></li>`;
  }
  return `<ul class="guide-tree">${tree.map(item).join('\n')}</ul>`;
}

function formatKeys(keys, lang, mac, fixed) {
  if (!keys.length) {
    const label = fixed ? ['—', '—'] : ['未绑定', 'Unassigned'];
    return '<span class="guide-unbound">' + label[lang === 'en' ? 1 : 0] + '</span>';
  }
  return keys.map(key => {
    let display = key.replace('Plus', '+');
    if (mac) {
      display = display.replace('Command+', '⌘').replace('Ctrl+', '⌃').replace('Alt+', '⌥').replace('Shift+', '⇧');
    }
    return '<kbd>' + escape(display) + '</kbd>';
  }).join(' / ');
}

function shortcutTable(rows, lang) {
  const action = lang === 'zh' ? '操作' : 'Action';
  return `<div class="guide-keywrap"><table class="guide-keys"><thead><tr>
    <th scope="col">${action}</th><th scope="col">Windows / Linux</th><th scope="col">macOS</th>
    </tr></thead><tbody>${rows.map(row => `<tr><th scope="row">${escape(row[lang])}</th>
    <td>${formatKeys(row.win, lang, false, row.group === 'navigation')}</td>
    <td>${formatKeys(row.mac, lang, true, row.group === 'navigation')}</td></tr>`).join('')}
    </tbody></table></div>`;
}

function compareHeading(words, lang) {
  const zh = lang === 'zh';
  const choices = [
    { id: 'plain', label: zh ? '普通文字' : 'Plain text', source: words },
    { id: 'heading', label: zh ? '加上井号和空格' : 'Add a hash and a space', source: '# ' + words },
  ];
  const controls = choices.map(({ id, label }) => `<input type="radio" id="sample-${id}" name="sample-format" value="${id}"${id === 'heading' ? ' checked' : ''}>
    <label for="sample-${id}">${label}</label>`).join('\n');
  const examples = choices.map(({ id, source }) => `<div class="guide-example compare-${id}">
    <figure class="guide-source"><figcaption>${zh ? '你输入的文字' : 'What you type'}</figcaption><pre><code>${escape(source)}</code></pre></figure>
    <figure class="guide-result"><figcaption>${zh ? '读起来的样子' : 'What you see'}</figcaption><div class="guide-preview">${markdown.render(source)}</div></figure>
  </div>`).join('\n');
  return `<fieldset class="guide-comparison"><legend>${zh ? '让「' + escape(words) + '」变个样子' : 'Try two ways to write “' + escape(words) + '”'}</legend>
    ${controls}${examples}</fieldset>`;
}

function articleShortcuts(page, lang, byId, heading) {
  if (!page.commands?.length) return '';
  const zh = lang === 'zh';
  const rows = page.commands.map(id => {
    const row = byId.get(id);
    if (!row) throw new Error('Unknown handbook shortcut: ' + id);
    return row;
  });
  if (page.chapters[0]?.id === 'shortcuts') {
    const legend = zh ? '在 Mac 键盘上，⌘ 是 Command，⌥ 是 Option，⇧ 是 Shift，⌃ 是 Control。' : 'On a Mac keyboard, ⌘ means Command, ⌥ means Option, ⇧ means Shift and ⌃ means Control.';
    const settings = page.slug === 'shortcuts/customize' || rows.every(row => row.group === 'navigation') ? ''
      : `<p class="guide-related"><a href="${guidePath(lang, 'shortcuts/customize')}">${zh ? '更改快捷键' : 'Change shortcuts'}</a></p>`;
    return heading('shortcuts', zh ? '默认按键' : 'Default keys') + shortcutTable(rows, lang) + `<p class="guide-legend">${legend}</p>${settings}`;
  }
  const bound = rows.filter(row => row.win.length || row.mac.length);
  if (!bound.length) return '';
  const primary = bound.slice(0, 3).map(row => {
    return `<li><strong>${escape(row[lang])}</strong><span>Windows / Linux ${formatKeys(row.win, lang, false, false)}</span><span>macOS ${formatKeys(row.mac, lang, true, false)}</span></li>`;
  }).join('');
  const more = bound.length > 3
    ? `<details class="guide-key-details"><summary>${zh ? '其他相关按键' : 'More related keys'}</summary>${shortcutTable(bound.slice(3), lang)}</details>` : '';
  return heading('shortcuts', zh ? 'Nomo 快捷键' : 'Nomo shortcuts') + `<div class="guide-bindings"><ul>${primary}</ul>${more}</div>`;
}

function topicLinks(pages, lang) {
  return '<ul class="guide-topic-links">' + pages.map(page =>
    `<li><a href="${guidePath(lang, page.slug)}">${escape(page.navTitle?.[lang] ?? page.title[lang])}</a></li>`
  ).join('') + '</ul>';
}

function steps(items) {
  return '<ol class="guide-steps">' + items.map(step => '<li>' + markdown.renderInline(step) + '</li>').join('') + '</ol>';
}

function workedExample(source, lang, preview = markdown.render(source)) {
  const zh = lang === 'zh';
  return `<div class="guide-example">
    <figure class="guide-source"><figcaption>${zh ? 'Markdown 源码' : 'Markdown source'}
      <button type="button" class="guide-copy" aria-live="polite" data-copy-text="${escape(source)}">${zh ? '复制示例' : 'Copy example'}</button>
    </figcaption><pre><code>${escape(source)}</code></pre></figure>
    <figure class="guide-result"><figcaption>${zh ? '预览' : 'Preview'}</figcaption>
      <div class="guide-preview">${preview}</div></figure></div>`;
}

function article(page, lang, byId, bySlug) {
  const zh = lang === 'zh';
  const sections = [];
  function heading(id, label) {
    sections.push({ id, label });
    return `<h2 id="${id}" class="guide-heading" tabindex="-1">${escape(label)}</h2>`;
  }
  let html = '';
  for (const group of page.indexGroups ?? []) {
    html += heading('section-' + group.id, group.title[lang]) + topicLinks(group.children, lang);
  }
  if (page.comparison) {
    html += heading('example', zh ? '对比两种写法' : 'Compare two ways of writing');
    html += `<p>${markdown.renderInline(page.explanation[lang])}</p>` + compareHeading(page.comparison[lang], lang);
    for (const [index, note] of page.notes.entries()) {
      html += heading('note-' + (index + 1), note.title[lang]) + `<p>${markdown.renderInline(note.body[lang])}</p>`;
    }
  }
  if (page.writingSteps || page.steps) html += heading('steps', zh ? '操作步骤' : 'Steps');
  if (page.writingSteps) {
    html += '<ol class="guide-writing-steps">' + page.writingSteps[lang].map(step => '<li>' + markdown.renderInline(step) + '</li>').join('') + '</ol>';
  }
  if (page.steps) html += steps(page.steps[lang]);
  for (const [index, part] of (page.procedures ?? []).entries()) {
    html += heading('procedure-' + (index + 1), part.title[lang]) + steps(part.steps[lang]);
  }
  if (page.source) {
    html += heading('example', zh ? '写法与效果' : 'Syntax and result') + workedExample(page.source[lang], lang, page.preview?.[lang]);
  }
  for (const example of page.examples ?? []) {
    html += heading(example.id, example.title[lang]) + `<p>${markdown.renderInline(example.body[lang])}</p>`
      + workedExample(example.source[lang], lang);
  }
  if (page.tip) html += `<aside class="guide-tip"><strong>${zh ? '提示' : 'Tip'}</strong><p>${escape(page.tip[lang])}</p></aside>`;
  if (page.exercise) {
    html += heading('practice', zh ? '在 Nomo 里试试' : 'Try it in Nomo') + `<p>${markdown.renderInline(page.exercise[lang])}</p>`;
  }
  if (page.sources) {
    const sources = page.sources.map(({ title, author, url }) =>
      `<li>${escape(author)} · <a href="${escape(url)}">${escape(title)}</a></li>`);
    const license = '<a rel="license" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>';
    html += heading('sources', zh ? '教材来源' : 'Lesson sources') + '<ul>' + sources.join('') + '</ul>'
      + `<p class="guide-legend">${zh ? '本课依据上述原作选编，加入双语讲解和 Nomo 练习。原作及本课改编内容均采用 ' : 'Adapted from the works above, with bilingual explanations and exercises for Nomo. The original material and this adaptation are licensed under '}${license}${zh ? '。' : '.'}</p>`;
  }
  html += articleShortcuts(page, lang, byId, heading);
  if (page.related) {
    const related = page.related.map(slug => {
      const target = bySlug.get(slug);
      if (!target) throw new Error('Unknown related guide page: ' + slug);
      return target;
    });
    html += heading('related', zh ? '相关操作' : 'See also') + topicLinks(related, lang);
  }
  return { html, sections };
}

function articleOutline(sections, lang) {
  if (sections.length < 2) return '';
  const label = lang === 'zh' ? '本文内容' : 'In this article';
  const links = sections.map(({ id, label }) => `<li><a href="#${id}">${escape(label)}</a></li>`).join('');
  return `<aside class="guide-outline"><details open><summary>${label}</summary>
    <nav aria-label="${label}"><ul>${links}</ul></nav></details></aside>`;
}

function breadcrumbs(page, home, chapterUrls, lang) {
  if (page === home) return '';
  const root = guidePath(lang, '');
  const items = [[root, home.navTitle[lang]], ...page.chapters.map(ch => [root + chapterUrls.get(ch.id), ch.title[lang]])];
  const current = page.navTitle?.[lang] ?? page.title[lang];
  const parents = items.filter(([url]) => url !== guidePath(lang, page.slug));
  return `<nav class="guide-breadcrumbs" aria-label="${lang === 'zh' ? '当前位置' : 'Breadcrumb'}"><ol>${
    parents.map(([url, label]) => `<li><a href="${url}">${escape(label)}</a></li>`).join('')
  }<li aria-current="page">${escape(current)}</li></ol></nav>`;
}

async function writeVersionedAsset(projectRoot, outputRoot, relativePath) {
  const contents = await readFile(path.join(projectRoot, relativePath));
  const version = createHash('sha256').update(contents).digest('hex').slice(0, 16);
  const ext = path.extname(relativePath);
  const asset = relativePath.slice(0, -ext.length) + '.' + version + ext;
  const destination = path.join(outputRoot, asset);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, contents);
  return '/' + asset;
}

export async function buildGuide(projectRoot, outputRoot) {
  const readData = async name => JSON.parse(await readFile(path.join(projectRoot, 'content', 'guide', name + '.json'), 'utf8'));
  const [start, basics, extensions, commands, editorKeys, workflows, lessons, [shortcutIntro, customize], template] = await Promise.all([
    readData('start'), readData('basics'), readData('extensions'), readData('shortcuts'), readData('editor-keys'), readData('workflows'),
    readData('lessons'), readData('keyboard-help'),
    readFile(path.join(projectRoot, 'guide', 'template.html'), 'utf8'),
  ]);
  const [siteCss, guideCss, guideJs, themeJs] = await Promise.all([
    writeVersionedAsset(projectRoot, outputRoot, 'styles.css'),
    writeVersionedAsset(projectRoot, outputRoot, 'guide/guide.css'),
    writeVersionedAsset(projectRoot, outputRoot, 'guide/guide.js'),
    writeVersionedAsset(projectRoot, outputRoot, 'theme.js'),
  ]);
  const keys = [...commands, ...editorKeys];
  const byId = new Map(keys.map(row => [row.id, row]));
  const shortcutPages = shortcutSections.map(([group, zh, en, descZh, descEn]) => ({
    slug: 'shortcuts/' + group, title: { zh, en }, instructions: { zh: descZh, en: descEn },
    commands: keys.filter(row => row.group === group).map(row => row.id),
  }));
  const topicsBySlug = new Map([...start, ...basics, ...extensions, ...workflows].map(topic => [topic.slug, topic]));
  function topics(...slugs) {
    return slugs.map(slug => {
      const topic = topicsBySlug.get(slug);
      if (!topic) throw new Error('Unknown or repeated guide topic: ' + slug);
      topicsBySlug.delete(slug);
      return topic;
    });
  }
  const writing = chapter('writing', '写作与编辑', 'Write and edit', topics('first-note', 'nomo/workspace', 'nomo/editing-modes', 'nomo/insert-images', 'nomo/find-and-replace'));
  const files = chapter('files', '保存与分享', 'Save and share', topics('nomo/files', 'nomo/recovery', 'nomo/cloud', 'nomo/export'));
  const syntaxGroups = [
    chapter('paragraphs', '标题与段落', 'Headings and paragraphs', topics('headings', 'paragraphs')),
    chapter('text', '文字格式', 'Text formatting', topics('bold', 'italic', 'strikethrough', 'underline', 'highlight', 'subscript-superscript', 'escaping')),
    chapter('lists', '列表与表格', 'Lists and tables', topics('bullet-lists', 'ordered-lists', 'task-lists', 'tables')),
    chapter('references', '链接、图片与脚注', 'Links, images and footnotes', topics('links', 'images', 'footnotes')),
    chapter('blocks', '引用与段落排版', 'Quotes and block formatting', topics('quotes', 'rules', 'callouts', 'details')),
    chapter('code', '代码、公式与图表', 'Code, maths and diagrams', topics('inline-code', 'code-blocks', 'math', 'mermaid')),
  ];
  const syntax = {
    slug: 'syntax', title: { zh: 'Markdown 语法速查', en: 'Markdown syntax reference' },
    instructions: { zh: '选择一种格式，查看 Markdown 写法和排版效果。', en: 'Choose a format to see its Markdown source and the rendered result.' },
    indexGroups: syntaxGroups,
  };
  const [intro] = topics('markdown');
  const practice = chapter('lessons', 'Markdown 写作练习', 'Markdown writing lessons', lessons);
  shortcutIntro.indexGroups = [chapter('shortcut-groups', '按操作查找', 'Browse by action', [...shortcutPages, customize])];
  const home = {
    slug: '', title: { zh: 'Nomo 使用手册', en: 'Nomo handbook' },
    navTitle: { zh: '手册首页', en: 'Handbook home' },
    description: { zh: '从第一篇笔记开始练习 Markdown 写作，查找语法和快捷键，了解 Nomo 的保存、找回、同步和导出操作。', en: 'Practise Markdown writing in Nomo, look up syntax and shortcuts, and learn to save, recover, sync and export your notes.' },
    indexGroups: [writing, practice, files, chapter('reference', '入门与速查', 'Learn and look up', [intro, syntax, shortcutIntro])],
  };
  const tree = [
    home, writing, practice, files,
    chapter('markdown-guides', 'Markdown 入门与语法', 'Learn Markdown', [intro, syntax, ...syntaxGroups]),
    chapter('shortcuts', '快捷键速查', 'Keyboard shortcuts', [shortcutIntro, ...shortcutPages, customize]),
  ];
  const chapterUrls = new Map([
    [writing.id, '#section-' + writing.id], [practice.id, '#section-' + practice.id], [files.id, '#section-' + files.id],
    ['markdown-guides', '#section-reference'], ['shortcuts', 'shortcuts/'],
    ...syntaxGroups.map(group => [group.id, 'syntax/#section-' + group.id]),
  ]);
  if (topicsBySlug.size) throw new Error('Guide topics missing from the directory: ' + [...topicsBySlug.keys()].join(', '));
  const pages = [];
  function indexPages(nodes, chapters) {
    for (const node of nodes) {
      if (node.children) indexPages(node.children, [...chapters, node]);
      else {
        node.chapters = chapters;
        pages.push(node);
      }
    }
  }
  indexPages(tree, []);
  const bySlug = new Map(pages.map(page => [page.slug, page]));
  const paths = [];
  for (const lang of ['zh', 'en']) {
    const zh = lang === 'zh';
    const t = (cn, en) => zh ? cn : en;
    for (const [index, page] of pages.entries()) {
      const url = guidePath(lang, page.slug);
      const { html, sections } = article(page, lang, byId, bySlug);
      const neighbor = (topic, rel, label) => topic
        ? `<a rel="${rel}" href="${guidePath(lang, topic.slug)}"><small>${label}</small>${escape(topic.navTitle?.[lang] ?? topic.title[lang])}</a>`
        : '';
      const values = {
        ...communityLinks(!zh),
        SITE_CSS: siteCss, GUIDE_CSS: guideCss, GUIDE_JS: guideJs, THEME_JS: themeJs,
        ARTICLE_CLASS: page === home ? 'guide-article guide-home' : 'guide-article',
        LANG: t('zh-CN', 'en'), TITLE: escape(page.title[lang]),
        DOCUMENT_TITLE: escape(page === home ? page.title[lang] : page.title[lang] + ' · ' + home.title[lang]),
        DESCRIPTION: escape(page.description?.[lang] ?? page.instructions?.[lang] ?? page.steps[lang][0]),
        PATH: url, ZH_PATH: guidePath('zh', page.slug), EN_PATH: guidePath('en', page.slug),
        HOME: t('/', '/en/'), HOME_LABEL: t('Nomo 首页', 'Nomo home'), GUIDE_ROOT: guidePath(lang, ''),
        SKIP: t('跳到正文', 'Skip to article'), SITE_NAV: t('主导航', 'Main navigation'),
        PRODUCT: t('产品', 'Product'), FEATURES: t('功能', 'Features'), GUIDE_LABEL: t('使用手册', 'Handbook'), RELEASES: t('版本说明', 'Release notes'),
        OTHER_PATH: guidePath(t('en', 'zh'), page.slug), OTHER_LANG: t('en', 'zh-CN'), LANGUAGE_LABEL: t('Read in English', '切换为中文'), LANGUAGE: t('EN', '中文'),
        DOWNLOAD: t('下载', 'Download'), DOWNLOAD_LONG: t('下载 Nomo', 'Download Nomo'),
        OPEN_NAV: t('打开导航', 'Open navigation'), CLOSE_NAV: t('收起导航', 'Close navigation'),
        CONTENTS: t('手册目录', 'Handbook contents'), DIRECTORY: renderDirectory(tree, page, lang),
        EXPAND_DIRECTORY: t('展开手册侧栏', 'Expand handbook sidebar'), COLLAPSE_DIRECTORY: t('收起手册侧栏', 'Collapse handbook sidebar'),
        BREADCRUMBS: breadcrumbs(page, home, chapterUrls, lang),
        LEAD: page.instructions ? `<p class="guide-lead">${escape(page.instructions[lang])}</p>` : '',
        OUTLINE: articleOutline(sections, lang), ARTICLE: html,
        BROWSE: t('相邻条目', 'Adjacent articles'),
        PAGINATION: neighbor(pages[index - 1], 'prev', t('← 上一篇', '← Previous')) + neighbor(pages[index + 1], 'next', t('下一篇 →', 'Next →')),
      };
      const file = path.join(outputRoot, url.slice(1), 'index.html');
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, template.replace(/{{([A-Z_]+)}}/g, (_, key) => {
        if (!Object.hasOwn(values, key)) throw new Error('Unknown guide template key: ' + key);
        return values[key];
      }), 'utf8');
      paths.push(url);
    }
  }
  for (const file of ['guide.css', 'guide.js']) {
    await cp(path.join(projectRoot, 'guide', file), path.join(outputRoot, 'guide', file));
  }
  return paths;
}
