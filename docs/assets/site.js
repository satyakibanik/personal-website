const menu = document.querySelector('.menu-button');
const navigation = document.querySelector('#site-nav');

if (menu && navigation) {
  const closeMenu = () => menu.setAttribute('aria-expanded', 'false');
  menu.hidden = false;

  menu.addEventListener('click', () => {
    menu.setAttribute('aria-expanded', String(menu.getAttribute('aria-expanded') === 'false'));
  });
  navigation.addEventListener('click', closeMenu);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      menu.focus();
    }
  });
}

let openAbstract = null;
for (const toggle of document.querySelectorAll('.abstract-toggle')) {
  const panel = document.getElementById(toggle.getAttribute('aria-controls'));
  const setExpanded = (expanded) => {
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.textContent = expanded ? 'Hide abstract' : 'Show abstract';
    panel.hidden = !expanded;
  };
  const close = () => {
    setExpanded(false);
    openAbstract = null;
  };

  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    const visibleTop = toggle.getBoundingClientRect().top;
    if (!panel.hidden) {
      close();
    } else {
      openAbstract?.();
      setExpanded(true);
      openAbstract = close;
    }
    const shift = toggle.getBoundingClientRect().top - visibleTop;
    if (shift) window.scrollBy({ top: shift, behavior: 'instant' });
  });
  panel.querySelector('.abstract-close').addEventListener('click', () => {
    close();
    toggle.focus({ preventScroll: true });
  });
}

const emailReveal = document.querySelector('.email-reveal');
if (emailReveal) {
  emailReveal.hidden = false;
  emailReveal.addEventListener('click', () => {
    const address = atob(emailReveal.dataset.emailBase64);
    const link = document.createElement('a');
    link.className = 'text-link';
    link.href = `mailto:${address}`;
    link.target = '_self';
    link.textContent = address;
    emailReveal.replaceWith(link);
    link.focus({ preventScroll: true });
  }, { once: true });
}

const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const measurementId = document.documentElement.dataset.gaMeasurementId;
if (measurementId && !local) {
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  gtag('js', new Date());
  gtag('config', measurementId);

  const tag = document.createElement('script');
  tag.async = true;
  tag.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.append(tag);
}

const hitCount = document.querySelector('#site-hit-count');
if (hitCount) {
  const action = local ? 'get' : 'hit';
  fetch(`https://countapi.mileshilliard.com/api/v1/${action}/satyakibanik_professional_portfolio_pageviews`, {
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  }).then((response) => {
    if (local && response.status === 404) return { value: 0 };
    if (!response.ok) throw new Error('Site counter unavailable');
    return response.json();
  }).then(({ value }) => {
    const count = Number(value);
    if (Number.isSafeInteger(count) && count >= 0) hitCount.textContent = count.toLocaleString('en-US');
  }).catch(() => {
    hitCount.title = 'Site counter unavailable';
  });
}
