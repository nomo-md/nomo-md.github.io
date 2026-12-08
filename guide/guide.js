const directory = document.querySelector('.guide-directory');
const sidebar = document.querySelector('.guide-sidebar');
const shell = document.querySelector('.guide-shell');
const sidebarToggle = sidebar.querySelector('.guide-sidebar-toggle');
const navigation = directory.querySelector('nav');
const tree = navigation.querySelector('.guide-tree');
const current = tree.querySelector('[aria-current="page"]');
const branches = tree.querySelectorAll('details[data-branch]');
const compactGuide = window.matchMedia('(max-width: 800px)');
const treeStateKey = 'nomo-handbook-tree';

function setSidebar(collapsed) {
  shell.dataset.sidebar = collapsed ? 'collapsed' : 'expanded';
  sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
  const label = collapsed ? sidebarToggle.dataset.expandLabel : sidebarToggle.dataset.collapseLabel;
  sidebarToggle.setAttribute('aria-label', label);
  sidebarToggle.title = label;
}

function revealCurrent() {
  const scroller = compactGuide.matches ? navigation : sidebar;
  const bounds = scroller.getBoundingClientRect();
  const row = current.getBoundingClientRect();
  if (!row.height) return;
  if (row.top < bounds.top) scroller.scrollTop += row.top - bounds.top - 6;
  else if (row.bottom > bounds.bottom) scroller.scrollTop += row.bottom - bounds.bottom + 6;
}

function restoreTree() {
  let state;
  try { state = JSON.parse(sessionStorage.getItem(treeStateKey)); } catch { /* Storage is optional. */ }
  setSidebar(state?.collapsed === true);
  for (const branch of branches) {
    const saved = state?.branches?.[branch.dataset.branch];
    if (branch.contains(current)) branch.open = true;
    else if (typeof saved === 'boolean') branch.open = saved;
  }
  directory.open = !compactGuide.matches;
  if (directory.open) {
    if (Number.isFinite(state?.scrollTop)) sidebar.scrollTop = state.scrollTop;
    revealCurrent();
  }
}

window.addEventListener('pagehide', () => {
  const expanded = Object.fromEntries(Array.from(branches, branch => [branch.dataset.branch, branch.open]));
  try {
    const collapsed = shell.dataset.sidebar === 'collapsed';
    sessionStorage.setItem(treeStateKey, JSON.stringify({ branches: expanded, scrollTop: sidebar.scrollTop, collapsed }));
  } catch { /* Native disclosure and article links work without storage. */ }
});
window.addEventListener('pageshow', event => { if (event.persisted) restoreTree(); });
compactGuide.addEventListener('change', () => { directory.open = !compactGuide.matches; });
directory.addEventListener('toggle', () => { if (directory.open) revealCurrent(); });
sidebarToggle.addEventListener('click', () => {
  const wasCollapsed = shell.dataset.sidebar === 'collapsed';
  setSidebar(!wasCollapsed);
  if (wasCollapsed) revealCurrent();
});
sidebarToggle.hidden = false;

tree.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const row = event.target.closest('summary, a');
  if (!row) return;
  const branch = row.tagName === 'SUMMARY' ? row.parentElement : null;
  const item = row.closest('li');
  switch (event.key) {
    case 'ArrowRight':
      if (!branch) return;
      if (branch.open) branch.querySelector(':scope > ul').querySelector('summary, a').focus();
      else branch.open = true;
      break;
    case 'ArrowLeft':
      if (branch?.open) branch.open = false;
      else item.parentElement.closest('details[data-branch]')?.querySelector('summary').focus();
      break;
    case 'ArrowUp':
    case 'ArrowDown':
    case 'Home':
    case 'End': {
      const visible = Array.from(tree.querySelectorAll('summary, a')).filter(node =>
        !node.closest('li').parentElement.closest('details:not([open])')
      );
      let index = visible.indexOf(row);
      if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = visible.length - 1;
      else index += event.key === 'ArrowUp' ? -1 : 1;
      visible[index]?.focus();
      break;
    }
    default: return;
  }
  event.preventDefault();
});

restoreTree();

const outline = document.querySelector('.guide-outline details');
if (outline) {
  const wide = window.matchMedia('(min-width: 1200px)');
  const links = Array.from(outline.querySelectorAll('a'));
  const headings = links.map(link => document.getElementById(link.hash.slice(1)));
  const siteHeader = document.querySelector('.site-header');
  let active;
  let pending = false;

  function updateSection() {
    pending = false;
    const top = siteHeader.getBoundingClientRect().bottom + 18;
    const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    const requested = links.findIndex(link => link.hash === location.hash);
    let index = headings.findLastIndex(heading => heading.getBoundingClientRect().top <= top);
    if (atEnd && requested >= 0 && headings[requested].getBoundingClientRect().top >= top - 3) index = requested;
    else if (atEnd && window.scrollY > 1) index = links.length - 1;
    const next = links[Math.max(0, index)];
    if (next === active) return;
    active?.removeAttribute('aria-current');
    next.setAttribute('aria-current', 'location');
    active = next;
  }

  function scheduleUpdate() {
    if (!pending) {
      pending = true;
      requestAnimationFrame(updateSection);
    }
  }

  function setOutlineLayout() {
    outline.open = wide.matches;
    scheduleUpdate();
  }
  outline.addEventListener('click', event => {
    if (!wide.matches && event.target.closest('a')) outline.open = false;
  });
  wide.addEventListener('change', setOutlineLayout);
  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate);
  window.addEventListener('hashchange', scheduleUpdate);
  window.addEventListener('pageshow', scheduleUpdate);
  setOutlineLayout();
}
