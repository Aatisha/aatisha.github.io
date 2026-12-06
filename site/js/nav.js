// On phones, the nav folds into a menu button: two lines that turn into a cross, opening a small
// card with the links. It's added here rather than in each page's HTML so every page gets the same
// one, and so without this script the links simply stay on show as they are on wider screens.
// The card closes on a link, a tap outside, Escape, or when the window widens past phone size.
(() => {
  const bar = document.querySelector('.site-bar');
  const nav = bar?.querySelector('nav');
  if (!nav) return;

  nav.id ||= 'site-menu';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'menu-button';
  button.setAttribute('aria-controls', nav.id);
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-label', 'Menu');
  button.innerHTML = '<span aria-hidden="true"></span><span aria-hidden="true"></span>';
  bar.append(button);
  bar.classList.add('has-menu');

  const phone = window.matchMedia('(max-width: 760px)');
  const set = (open) => {
    bar.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
  };

  button.addEventListener('click', () => set(!bar.classList.contains('is-open')));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  document.addEventListener('click', (e) => {
    if (bar.classList.contains('is-open') && !bar.contains(e.target)) set(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !bar.classList.contains('is-open')) return;
    set(false);
    button.focus();
  });
  phone.addEventListener('change', () => set(false));
  // Coming back to the page (the back button restores it from memory): start closed.
  window.addEventListener('pageshow', () => set(false));
})();
