// Page identity: each section has its own colour and a heading that says what it is for.
(() => {
  const PAGES = {
    '/': ['home'],
    '/tasks': ['tasks', 'circle-check', 'Tasks', 'Choose what to get done, morning and evening.'],
    '/money': ['money', 'wallet', 'Money', 'Record spending, income, bills and savings.'],
    '/body': ['body', 'dumbbell', 'Body', 'Movement and meals for the day.'],
    '/schedule': ['agenda', 'calendar-days', 'Agenda', 'Plan your time and see what is free.'],
    '/goals': ['goals', 'target', 'Goals', 'Longer aims, reflection and rest.'],
    '/stats': ['stats', 'chart-column', 'Progress', 'How your days have added up.'],
    '/settings': ['settings', 'user', 'Settings', 'Your account and preferences.'],
  };
  const content = document.getElementById('content');
  const current = () => PAGES[(window.location.hash || '#/').slice(1) || '/'];

  function decorate() {
    const page = current();
    const signedIn = page && content.offsetParent !== null;
    document.body.dataset.page = signedIn ? page[0] : '';
    const head = content.querySelector(':scope > .page-head');
    if (!signedIn || !page[2]) { head?.remove(); return; }
    if (head?.dataset.page === page[0] || !content.firstElementChild) return;
    head?.remove();
    const header = document.createElement('header');
    header.className = 'page-head';
    header.dataset.page = page[0];
    header.innerHTML = `<span class="page-head-icon">${Icons.get(page[1])}</span><div><h1>${page[2]}</h1><p>${page[3]}</p></div>`;
    content.prepend(header);
  }

  new MutationObserver(decorate).observe(content, { childList: true });
  window.addEventListener('hashchange', decorate);
  decorate();
})();
