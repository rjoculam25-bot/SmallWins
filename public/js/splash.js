// A polished opening focus on every page refresh/navigation, with a reduced-motion fallback.
const LaunchSplash = (() => {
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
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const delay = reduced ? 180 : 3000;
    setTimeout(finish, delay);
  }

  return { init };
})();

LaunchSplash.init();
