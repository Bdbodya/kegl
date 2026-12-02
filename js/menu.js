// Мобильное меню: без анимаций, только открыть/закрыть.
const toggle = document.querySelector('.menu-toggle');
const nav = document.getElementById('site-nav');

if (toggle && nav) {
  const label = toggle.querySelector('.visually-hidden');

  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
    if (label) label.textContent = open ? 'Закрыть меню' : 'Открыть меню';
  };

  toggle.addEventListener('click', () => {
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });

  nav.addEventListener('click', (event) => {
    if (event.target.closest('a')) setOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });

  // Тот же порог, что и у мобильного меню в css/layout.css.
  const mobile = window.matchMedia('(max-width: 760px)');
  mobile.addEventListener('change', (event) => {
    if (!event.matches) setOpen(false);
  });
}

const backToTop = document.querySelector('.back-to-top');

if (backToTop) {
  const updateBackToTop = () => {
    backToTop.hidden = window.scrollY < window.innerHeight * 0.6;
  };

  window.addEventListener('scroll', updateBackToTop, { passive: true });
  window.addEventListener('resize', updateBackToTop);
  updateBackToTop();
}
