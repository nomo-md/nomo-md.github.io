// Use the compact layout before the first paint, even while the page is still loading.
document.documentElement.classList.add('has-site-menu');

document.addEventListener('DOMContentLoaded', () => {
  const header = document.querySelector('.site-header');
  const toggle = header?.querySelector('.nav-toggle');
  const navigation = header?.querySelector('.nav-links');
  if (!toggle || !navigation) return;

  const community = navigation.querySelector('.community-menu');
  const compact = window.matchMedia('(max-width: 1040px)');
  const setOpen = (open, restoreFocus = false) => {
    if (!open && community) community.open = false;
    navigation.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? toggle.dataset.closeLabel : toggle.dataset.openLabel);
    if (restoreFocus) toggle.focus();
  };

  toggle.hidden = false;
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  navigation.addEventListener('click', (event) => {
    if (event.target.closest('a')) setOpen(false);
  });
  document.addEventListener('click', (event) => {
    if (community && !community.contains(event.target)) community.open = false;
    if (!header.contains(event.target)) setOpen(false);
  });
  community?.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !community.contains(event.relatedTarget)) community.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (community?.open) {
      community.open = false;
      community.querySelector('summary').focus();
    } else if (toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false, true);
    }
  });
  compact.addEventListener('change', () => setOpen(false));
}, { once: true });
