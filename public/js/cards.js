// Card-first screens: each page shows a few choices; details open in a pop-up.
// A card either presses a button the page already has, or shows one of the page's
// own panels as a pop-up. Panels are restyled where they are (never moved), so the
// page's existing event handlers keep working.
const Cards = (() => {
  const SPECS = {
    '/': [{
      host: '.dashboard-cards-host',
      cards: [
        { id: 'start', icon: 'flag', title: 'Get started', hint: 'Pick a plan', panel: '.onboarding' },
        { id: 'add', icon: 'plus', title: 'Add something', hint: 'Task, money, meal…', run: () => UI.quickAdd() },
        { id: 'focus', icon: 'target', title: 'Weekly focus', hint: 'Your check-in', panel: '.dashboard-focus-card' },
        { id: 'recap', icon: 'chart-column', title: 'Last 7 days', hint: 'How it went', panel: '.recap' },
        { id: 'share', icon: 'share-2', title: 'Share progress', hint: 'Make a picture', panel: '.share-panel' },
      ],
    }],
    '/tasks': [{
      host: '.tasks-date-content',
      cards: [
        { id: 'am', icon: 'sunrise', title: 'Morning task', hint: 'Add one', click: '[data-open-task="AM"]' },
        { id: 'pm', icon: 'moon', title: 'Evening task', hint: 'Add one', click: '[data-open-task="PM"]' },
        { id: 'copy', icon: 'copy', title: 'Copy yesterday', hint: 'Same list again', click: '#copy-yesterday' },
        { id: 'routines', icon: 'repeat', title: 'Routines', hint: 'Save or reuse', panel: '.routines-panel' },
        { id: 'repeating', icon: 'refresh-cw', title: 'Repeating', hint: 'Stop or review', panel: '.repeat-panel' },
        { id: 'progress', icon: 'chart-column', title: 'Progress', hint: 'Points today', panel: '.task-summary-panel' },
      ],
    }],
    '/money': [{
      host: '.money-cards-host',
      cards: [
        { id: 'tx', icon: 'wallet', title: 'Spent or received', hint: 'Add an entry', click: '[data-open-transaction]' },
        { id: 'income', icon: 'briefcase', title: 'Side income', hint: 'Extra earnings', click: '[data-open-side-income]' },
        { id: 'limit', icon: 'shield', title: 'Daily limit', hint: 'Set or change', click: '[data-open-budget]' },
        { id: 'allowance', icon: 'banknote', title: 'Allowance', hint: 'This month', panel: '.cashflow-panel' },
        { id: 'bills', icon: 'receipt', title: 'Bills', hint: 'Add or pay', panel: '.bills-panel' },
        { id: 'savings', icon: 'piggy-bank', title: 'Savings', hint: 'Your funds', panel: '.savings-panel' },
        { id: 'reports', icon: 'chart-column', title: 'Reports', hint: 'Totals and trends', panel: '.money-reports' },
      ],
    }],
    '/body': [{
      host: '#body-tab-content',
      cards: [
        { id: 'workout', icon: 'activity', title: 'Add activity', hint: 'Gym, run, sport', click: '[data-open-workout]' },
        { id: 'meal', icon: 'utensils', title: 'Add meal', hint: 'Food and protein', click: '[data-open-meal]' },
        { id: 'copy', icon: 'copy', title: 'Copy yesterday', hint: 'Same again', click: '#copy-workouts, #copy-diet' },
        { id: 'templates', icon: 'repeat', title: 'Templates', hint: 'Save or reuse', panel: '.routine-panel' },
        { id: 'summary', icon: 'chart-column', title: 'Summary', hint: 'Today’s totals', panel: '.body-summary-panel' },
        { id: 'guide', icon: 'egg', title: 'Protein guide', hint: 'Common foods', panel: '.protein-guide' },
      ],
    }],
    '/schedule': [{
      host: '.schedule-cards-host',
      cards: [
        { id: 'add', icon: 'calendar-days', title: 'Add a plan', hint: 'What, where, when', click: '[data-open-agenda]' },
        { id: 'copy', icon: 'copy', title: 'Copy yesterday', hint: 'Same plans', click: '#copy-schedule' },
        { id: 'free', icon: 'clock', title: 'Free time', hint: 'See open hours', panel: '.planner-summary-panel' },
        { id: 'templates', icon: 'repeat', title: 'Templates', hint: 'Save or reuse', panel: '.routine-panel' },
        { id: 'import', icon: 'download', title: 'Import', hint: 'Calendar file', click: '[data-open-calendar-import]' },
        { id: 'export', icon: 'upload', title: 'Export week', hint: 'Calendar file', click: '#export-agenda' },
      ],
    }],
    '/goals': [{
      host: '.goals-cards-host',
      cards: [
        { id: 'goal', icon: 'target', title: 'Add a goal', hint: 'Something to reach', click: '[data-open-goal]' },
        { id: 'reflect', icon: 'notebook-pen', title: 'Reflection', hint: 'How was today?', click: '[data-open-reflection]' },
        { id: 'sleep', icon: 'bed', title: 'Sleep check-in', hint: 'Rest and energy', click: '[data-open-recovery]' },
        { id: 'plan', icon: 'compass', title: 'Weekly plan', hint: 'Focus and rest', click: '[data-open-week-plan]' },
        { id: 'review', icon: 'chart-column', title: 'Week review', hint: 'How it went', panel: '.week-review' },
        { id: 'revisit', icon: 'arrow-right-left', title: 'Move plans', hint: 'Unfinished items', panel: '.revisit-panel' },
      ],
    }],
    '/settings': [{
      host: '.settings-cards-host',
      cards: [
        { id: 'badges', icon: 'flame', title: 'Streak', hint: 'Badges earned', panel: '[data-settings="badges"]' },
        { id: 'history', icon: 'medal', title: 'Milestones', hint: 'Your history', panel: '[data-settings="history"]' },
        { id: 'install', icon: 'smartphone', title: 'Install', hint: 'Put on phone', panel: '[data-settings="install"]' },
        { id: 'reminders', icon: 'bell', title: 'Reminders', hint: 'When to nudge you', panel: '[data-settings="reminders"]' },
        { id: 'look', icon: 'palette', title: 'Appearance', hint: 'Theme and tabs', panel: '[data-settings="appearance"]' },
        { id: 'account', icon: 'user', title: 'Profile', hint: 'Name and picture', panel: '[data-settings="account"]' },
        { id: 'scoring', icon: 'scale', title: 'Scoring', hint: 'What counts most', panel: '[data-settings="scoring"]' },
        { id: 'password', icon: 'key-round', title: 'Password', hint: 'Change it', panel: '[data-settings="password"]' },
        { id: 'data', icon: 'database', title: 'Your data', hint: 'Backup or delete', panel: '[data-settings="data"]' },
        { id: 'sharing', icon: 'lock', title: 'Sharing', hint: 'Privacy', panel: '[data-settings="sharing"]' },
        { id: 'logout', icon: 'log-out', title: 'Log out', hint: 'See you soon', click: '#settings-logout' },
      ],
    }],
  };

  const route = () => (window.location.hash || '#/').slice(1) || '/';
  let open = null; // { route, id }

  const content = () => document.getElementById('content');
  const specCard = (id) => (SPECS[route()] || []).flatMap((group) => group.cards).find((card) => card.id === id);

  function build() {
    const root = content();
    if (!root) return;
    for (const group of SPECS[route()] || []) {
      const host = root.querySelector(group.host);
      if (!host) continue;
      // Only offer cards whose target is on the page right now.
      const available = group.cards.filter((card) => card.run || root.querySelector(card.panel || card.click));
      const key = available.map((card) => card.id).join(' ');
      let grid = host.querySelector(':scope > .card-grid');
      available.forEach((card) => {
        if (card.panel) root.querySelectorAll(card.panel).forEach((panel) => panel.classList.add('card-panel'));
        if (card.click) root.querySelectorAll(card.click).forEach((button) => button.classList.add('card-proxied'));
      });
      if (grid && grid.dataset.cards === key) continue;
      if (!grid) {
        grid = document.createElement('div');
        grid.className = 'card-grid';
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', 'What would you like to do?');
        host.prepend(grid);
      }
      grid.dataset.cards = key;
      grid.innerHTML = available.map((card) => `
        <button type="button" class="choice-card" data-card="${card.id}">
          <span class="choice-icon">${Icons.get(card.icon)}</span>
          <strong>${card.title}</strong>
          <small>${card.hint}</small>
        </button>`).join('');
    }
    restore();
  }

  // After the page redraws itself, show the pop-up that was open again.
  function restore() {
    if (!open) return;
    if (open.route !== route()) { close(); return; }
    const card = specCard(open.id);
    const panel = card && content().querySelector(card.panel);
    if (panel && !panel.classList.contains('as-sheet')) show(panel, card);
    else if (!panel && !content().querySelector('.skeleton')) close();
  }

  function show(panel, card) {
    panel.classList.add('as-sheet', 'card-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', card.title);
    if (panel.tagName === 'DETAILS') panel.open = true;
    if (!panel.querySelector(':scope > .sheet-bar')) {
      const bar = document.createElement('div');
      bar.className = 'sheet-bar';
      bar.innerHTML = `<strong>${card.title}</strong><button type="button" class="sheet-close" aria-label="Close">×</button>`;
      panel.prepend(bar);
    }
    document.body.classList.add('sheet-open');
  }

  function close() {
    const id = open && open.id;
    open = null;
    document.querySelectorAll('.as-sheet').forEach((panel) => {
      panel.classList.remove('as-sheet');
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
      panel.removeAttribute('aria-label');
    });
    document.body.classList.remove('sheet-open');
    if (id) content()?.querySelector(`[data-card="${id}"]`)?.focus({ preventScroll: true });
  }

  document.addEventListener('click', (event) => {
    const cardButton = event.target.closest('[data-card]');
    if (cardButton) {
      const card = specCard(cardButton.dataset.card);
      if (!card) return;
      if (card.run) card.run();
      else if (card.click) content().querySelector(card.click)?.click();
      else {
        const panel = content().querySelector(card.panel);
        if (!panel) return;
        open = { route: route(), id: card.id };
        show(panel, card);
        panel.querySelector('.sheet-close').focus({ preventScroll: true });
      }
      return;
    }
    if (!open) return;
    // Tapping the dimmed background (or ×) closes the pop-up without pressing what is under it.
    const inside = event.target.closest('.as-sheet, .modal-backdrop, #toasts');
    if (event.target.closest('.sheet-close') || (!inside && event.isTrusted)) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }, true);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && open && !document.querySelector('.modal-backdrop')) close();
  });
  window.addEventListener('hashchange', close);
  new MutationObserver(build).observe(document.getElementById('content'), { childList: true, subtree: true });

  // Used by the + button: go to a page, then press its "add" button.
  function goAndPress(path, selector, before) {
    close();
    if (before) before();
    const press = () => {
      const button = content().querySelector(selector);
      if (!button || route() !== path) return false;
      button.click();
      return true;
    };
    if (route() === path) {
      window.renderRoute();
    } else {
      window.location.hash = `#${path}`;
    }
    const started = Date.now();
    let stale = content().querySelector(selector);
    const timer = setInterval(() => {
      const current = content().querySelector(selector);
      // Wait for the freshly drawn button when we were already on this page.
      if (current && current !== stale && press()) clearInterval(timer);
      else if (Date.now() - started > 1500 && press()) clearInterval(timer);
      else if (Date.now() - started > 8000) clearInterval(timer);
    }, 80);
  }

  return { build, close, goAndPress };
})();
