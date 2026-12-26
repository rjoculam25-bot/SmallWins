// One polished opening focus per browser-session, with a reduced-motion fallback.
const LaunchSplash = (() => {
  const SESSION_KEY = 'smallwins-launch-seen';
  const splash = document.querySelector('.launch-splash');
  const app = document.getElementById('app');

  function finish() {
    if (!splash) {
      document.body.classList.remove('launch-splash-active');
      return;
    }
    splash.remove();
    document.body.classList.remove('launch-splash-active');
    if (app) {
      app.classList.add('launch-revealing');
      app.addEventListener('animationend', () => app.classList.remove('launch-revealing'), { once: true });
    }
  }

  function init() {
    if (!splash || !app) return;
    let seen = false;
    try { seen = sessionStorage.getItem(SESSION_KEY) === '1'; } catch {}
    if (seen) {
      finish();
      return;
    }
    try { sessionStorage.setItem(SESSION_KEY, '1'); } catch {}

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const delay = reduced ? 180 : 3000;
    setTimeout(finish, delay);
  }

  return { init };
})();

LaunchSplash.init();
