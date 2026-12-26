// Monday-to-Sunday strip shared by Home and Agenda. Selecting a day only moves the highlight.
const WeekStrip = (() => {
  const lastWeek = {};
  const at = (key) => new Date(`${key}T00:00:00`);

  // A week belongs to the month holding its Thursday, so the title never changes within one week.
  function title(date) {
    const thursday = at(DateUtil.addDays(DateUtil.weekStart(date), 3));
    const n = Math.ceil(thursday.getDate() / 7);
    const month = thursday.toLocaleDateString('en-US', { month: 'long' });
    const year = thursday.getFullYear() === at(DateUtil.today()).getFullYear() ? '' : ` ${thursday.getFullYear()}`;
    return `${['1st', '2nd', '3rd', '4th', '5th'][n - 1]} Week, ${month}${year}`;
  }

  // activity: { 'YYYY-MM-DD': { planned, open } }, or null while it is still loading.
  function mount(host, name, selected, activity, onSelect) {
    host.onSelect = onSelect;
    const week = DateUtil.weekStart(selected);
    if (host.dataset.week !== week) {
      const enter = lastWeek[name] && lastWeek[name] !== week ? ' week-strip-enter' : '';
      host.dataset.week = week;
      host.innerHTML = `<div class="panel week-strip${enter}">
        <div class="wk-head">
          <button type="button" class="wk-nav" data-step="-7" aria-label="Previous week">‹</button>
          <strong aria-live="polite">${title(selected)}</strong>
          <button type="button" class="wk-today" data-jump-today>Today</button>
          <button type="button" class="wk-nav" data-step="7" aria-label="Next week">›</button>
        </div>
        <div class="wk-days">${Array.from({ length: 7 }, (_, i) => {
          const date = DateUtil.addDays(week, i);
          return `<button type="button" class="wk-day" data-date="${date}"><span>${at(date).toLocaleDateString('en-US', { weekday: 'short' })}</span><strong>${at(date).getDate()}</strong><i></i></button>`;
        }).join('')}</div>
      </div>`;
      wire(host);
    }
    lastWeek[name] = week;
    host.selected = selected;
    host.querySelector('[data-jump-today]').style.visibility = selected === DateUtil.today() ? 'hidden' : 'visible';
    host.querySelectorAll('.wk-day').forEach((button) => {
      const date = button.dataset.date;
      const info = activity && activity[date];
      button.classList.toggle('sel', date === selected);
      button.classList.toggle('is-today', date === DateUtil.today());
      button.setAttribute('aria-pressed', String(date === selected));
      if (!activity) return;
      const mark = !info || !info.planned ? '' : info.open ? 'open' : 'done';
      button.querySelector('i').className = mark;
      const state = mark === 'open' ? `${info.open} to do` : mark === 'done' ? 'all done' : 'nothing planned';
      button.setAttribute('aria-label', `${at(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}: ${state}`);
    });
  }

  const weeks = {};
  // Used by the other pages. kind picks which marks to show ('tasks', 'body'), or null for none.
  function attach(host, name, date, kind, onSelect) {
    const week = DateUtil.weekStart(date);
    const marks = (days) => (kind && days
      ? Object.fromEntries(days.map((day) => [day.date, day.activity && day.activity[kind]])) : null);
    const choose = (next) => { mount(host, name, next, null, choose); onSelect(next); };
    mount(host, name, date, marks(weeks[week]), choose);
    if (!kind) return;
    Api.get(`/dashboard/strip?date=${date}`).then((strip) => {
      weeks[week] = strip.days;
      if (host.selected === date) mount(host, name, date, marks(strip.days), choose);
    }).catch(() => {});
  }

  function wire(host) {
    const go = (date) => host.onSelect(date);
    const strip = host.firstElementChild;
    let startX = null;
    strip.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.date) go(button.dataset.date);
      else if (button.dataset.step) go(DateUtil.addDays(host.selected, Number(button.dataset.step)));
      else go(DateUtil.today());
    });
    strip.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step || !event.target.dataset.date) return;
      event.preventDefault();
      go(DateUtil.addDays(host.selected, step));
      host.querySelector('.wk-day.sel')?.focus();
    });
    strip.addEventListener('touchstart', (event) => { startX = event.touches[0].clientX; }, { passive: true });
    strip.addEventListener('touchend', (event) => {
      const moved = startX === null ? 0 : event.changedTouches[0].clientX - startX;
      startX = null;
      if (Math.abs(moved) > 60) { event.preventDefault(); go(DateUtil.addDays(host.selected, moved < 0 ? 7 : -7)); }
    });
  }

  return { mount, attach, title };
})();

if (typeof module !== 'undefined') module.exports = WeekStrip;
