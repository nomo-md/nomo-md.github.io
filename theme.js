(() => {
  const key = 'nomo-site-theme';
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const english = root.lang.startsWith('en');
  let preference = null;
  let button;

  function readPreference() {
    try {
      const saved = window.localStorage.getItem(key);
      preference = saved === 'light' || saved === 'dark' ? saved : null;
    } catch {
      // Keep the choice made on this page when browser storage is unavailable.
    }
  }

  function applyTheme() {
    const theme = preference ?? (systemTheme.matches ? 'dark' : 'light');
    root.dataset.theme = theme;
    const dark = theme === 'dark';
    themeColor.content = dark ? (themeColor.dataset.dark ?? '#202c3a') : (themeColor.dataset.light ?? '#f6f9f8');
    if (button) {
      button.setAttribute('aria-pressed', String(dark));
      button.title = dark
        ? (english ? 'Switch to light mode' : '切换到浅色模式')
        : (english ? 'Switch to dark mode' : '切换到深色模式');
    }
  }

  readPreference();
  applyTheme();
  systemTheme.addEventListener('change', applyTheme);
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) {
      readPreference();
      applyTheme();
    }
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      readPreference();
      applyTheme();
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    button = document.querySelector('.site-theme-toggle');
    button.setAttribute('aria-label', english ? 'Website dark mode' : '网站深色模式');
    button.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <g class="theme-sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g>
      <path class="theme-moon" d="M20.9 13a9 9 0 0 1-9.9-9.9A9 9 0 1 0 20.9 13Z"/>
    </svg>`;
    applyTheme();
    button.hidden = false;
    button.addEventListener('click', () => {
      preference = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(key, preference);
      } catch {
        // The toggle still works for this page.
      }
      applyTheme();
    });
  }, { once: true });
})();
