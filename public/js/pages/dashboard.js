const PageDashboard = (() => {
  let renderVersion = 0;

  function ratingDisplayLabel(rating) {
    return rating === 'Room to Adjust' ? 'Growing' : rating;
  }

  async function render(el) {
    if (!el.querySelector('.dashboard-page')) {
      el.innerHTML = `
        <div class="dashboard-page">
          <div class="dashboard-date-controls"></div>
          <div class="dashboard-date-content"></div>
        </div>
      `;
    }
    const date = AppState.date || DateUtil.today();
    const version = ++renderVersion;
    const [data, strip, profile, upcomingEvents, totals, reflection] = await Promise.all([
      Api.get(`/dashboard?date=${date}`),
      Api.get(`/dashboard/strip?date=${date}`).catch(() => null),
      Api.get('/auth/me').catch(() => Api.getUser() || {}),
      Api.get(`/schedule/upcoming?from=${DateUtil.today()}`),
      Api.get('/dashboard/totals').catch(() => null),
      Api.get(`/reflections?date=${date}`).catch(() => null),
    ]);
    if (version !== renderVersion) return;
    data.reflection = reflection;
    data.shareExtras = {
      past: (strip && Array.isArray(strip.past)) ? strip.past : [],
      link: buildShareLink(profile && profile.username),
      avatar: profile && profile.avatar,
      totals,
    };
    data.upcomingEvents = upcomingEvents;
    const controls = el.querySelector('.dashboard-date-controls');
    const content = el.querySelector('.dashboard-date-content');
    renderDateControls(controls, strip, date, el);
    content.innerHTML = template(data, date, strip, profile);
    content.classList.remove('date-content-enter');
    requestAnimationFrame(() => content.classList.add('date-content-enter'));
    const shareName = displayName((profile && profile.name) || (Api.getUser() || {}).name);
    wire(content, el, data, date, shareName);
    refreshXp();
  }

  function renderDateControls(controls, strip, date, el) {
    if (!controls.querySelector('.week-host')) {
      controls.innerHTML = '<section class="greeting"></section><div class="week-host"></div>';
    }
    const hour = new Date().getHours();
    const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const first = ((Api.getUser() || {}).name || '').split(' ')[0];
    controls.querySelector('.greeting').innerHTML = `<span class="eyebrow">SMALL WINS · DAILY CHECK-IN</span>
        <h2>${hello}${first ? ', ' + escapeHtml(first) : ''}</h2>
        <p>Small steps add up over time. Today’s win counts at any size.</p>`;
    showWeek(controls, strip, date, el);
  }

  function showWeek(controls, strip, date, el) {
    const activity = strip && strip.days
      ? Object.fromEntries(strip.days.map((day) => [day.date, day.activity])) : null;
    WeekStrip.mount(controls.querySelector('.week-host'), 'home', date, activity, (next) => {
      AppState.date = next;
      // Move the highlight at once; the day's details follow when they load.
      showWeek(controls, DateUtil.weekStart(next) === DateUtil.weekStart(date) ? strip : null, next, el);
      render(el);
    });
  }

  function reflectionPrompt(data, date) {
    if (data.reflection || date > DateUtil.today()) return '';
    const completed = (data.schedule || []).filter((item) => ['done', 'overtime'].includes(item.status));
    if (!completed.length) {
      if (date !== DateUtil.today()) return '';
      const hasPlan = (data.tasks || []).length || (data.workouts || []).length || (data.diet || []).length || (data.schedule || []).length;
      return hasPlan ? '' : `
        <section class="panel reflection-prompt" aria-label="A gentle next step">
          <span class="eyebrow">A LITTLE ROOM</span>
          <h3>No plan yet for today</h3>
          <p class="meta">Continue something you started, or add one small task that feels possible.</p>
          <div class="row">
            <a class="btn btn-primary btn-sm" href="#/tasks">Add a small task</a>
            <a class="btn btn-ghost btn-sm" href="#/schedule">Plan one moment</a>
          </div>
        </section>`;
    }
    const title = completed[0].title;
    return `
      <section class="panel reflection-prompt" aria-label="How did it feel">
        <span class="eyebrow">A MOMENT TO NOTICE</span>
        <h3>How did <strong>${escapeHtml(title)}</strong> feel?</h3>
        <p class="meta">Choose one answer if you want; the record stays private.</p>
        <div class="row" data-reflection-choices="${escapeHtml(date)}">
          <button type="button" class="btn btn-sm" data-mood="great">Enjoyed it</button>
          <button type="button" class="btn btn-sm" data-mood="steady">Was okay</button>
          <button type="button" class="btn btn-sm" data-mood="gentle">Not for me</button>
          <button type="button" class="btn btn-ghost btn-sm" data-reflection-plan>Plan another</button>
        </div>
      </section>`;
  }

  function template(data, date, strip, profile) {
    const s = data.summary;
    const pct = s.percentage;
    const color = ratingColorVar(s.rating);
    const ringStyle = pct == null
      ? `background: conic-gradient(var(--nodata) 0 100%);`
      : `--c:${color}; --p:0;`;

    const workoutsDone = data.workouts.filter((w) => w.done).length;
    const dietEaten = data.diet.filter((d) => d.eaten).length;
    const agendaDone = data.schedule.filter((s2) => s2.status === 'done' || s2.status === 'overtime').length;
    const pendingTasks = data.tasks.filter((task) => !task.done);
    const pendingAgenda = data.schedule.filter((item) => item.status === 'pending');
    const shareStats = buildShareStats(data);
    const shareName = displayName(profile.name || (Api.getUser() || {}).name);

    const onboarding = onboardingHtml(data, date);
    return `
      ${onboarding}
      ${reflectionPrompt(data, date)}
      ${focusCard(data, date)}
      ${homeNextStepHtml(data, date, onboarding)}

      ${date === DateUtil.today() && (pendingTasks.length || pendingAgenda.length) ? `
        <button class="daily-brief-trigger" id="open-daily-brief" type="button">
          <span class="daily-brief-icon" aria-hidden="true">✓</span>
          <span><strong>Today’s plan · ${pendingTasks.length + pendingAgenda.length} still open</strong><small>Choose any one item; you can do the rest later.</small></span>
          <span class="daily-brief-arrow" aria-hidden="true">›</span>
        </button>
        ${dailyBriefModal(pendingTasks, pendingAgenda)}
      ` : ''}

      <div class="panel score-hero">
        <div class="score-ring ${pct == null ? '' : 'animated'}" data-pct="${pct ?? ''}" style="${ringStyle}">
          <div class="ring-num">
            <span class="pct">${pct == null ? '—' : pct}</span>
            <span class="pct-sym">${pct == null ? '' : '%'}</span>
          </div>
        </div>
        <div>
          <p class="rating-label" style="color:${color}">${pct == null ? 'A fresh start' : ratingDisplayLabel(s.rating)}</p>
          <p class="rating-sub">${pct == null ? `Nothing planned yet for ${DateUtil.label(date).replace(/^(Today|Yesterday|Tomorrow)$/, (word) => word.toLowerCase())}.` : `${s.earned} of ${s.possible} points earned`}</p>
          ${pct == null ? '' : `<p class="score-left">${s.earned < s.possible ? `${s.possible - s.earned} points still open` : 'Everything planned is done'}</p>`}
        </div>
      </div>
      <div class="dashboard-cards-host"></div>
      <p class="score-context">A score is information, not a judgment. Rest days with nothing planned stay unscored. Small steps can grow into meaningful change—at your pace.</p>
      ${scoreBreakdown(s, date)}

      <div class="section-label">${DateUtil.label(date)} at a glance</div>
      <div class="stat-grid">
        <a class="stat-card" href="#/tasks" style="--accent:var(--tasks)">
          <span class="sc-icon">${Icons.get('circle-check')}</span>
          <div class="sc-label">Tasks</div>
          <div class="sc-value">${data.tasks.filter((task) => task.done).length}/${data.tasks.length} complete</div>
          <div class="sc-note">${pendingTasks.length ? `${pendingTasks.length} left to do` : data.tasks.length ? 'All caught up' : 'Add a small win'}</div>
          <div class="sc-bar"><i style="width:${data.tasks.length ? Math.round(100 * data.tasks.filter((task) => task.done).length / data.tasks.length) : 0}%"></i></div>
        </a>
        <a class="stat-card" href="#/money" style="--accent:var(--money)">
          <span class="sc-icon">${Icons.get('wallet')}</span>
          <div class="sc-label">Money spent</div>
          <div class="sc-value">₱${data.totalSpent.toFixed(0)}${data.budget ? ` / ₱${Number(data.budget.daily_limit).toFixed(0)}` : ''}</div>
          <div class="sc-note">${data.budget ? 'of your daily budget' : 'Track today’s spending'}</div>
          ${data.budget ? `<div class="sc-bar"><i style="width:${Math.min(100, Math.round(100 * data.totalSpent / (Number(data.budget.daily_limit) || 1)))}%"></i></div>` : ''}
        </a>
        <a class="stat-card" href="#/body" style="--accent:var(--body)">
          <span class="sc-icon">${Icons.get('dumbbell')}</span>
          <div class="sc-label">Body &amp; meals</div>
          <div class="sc-value">${workoutsDone}/${data.workouts.length} workouts</div>
          <div class="sc-note">${dietEaten}/${data.diet.length} meals logged</div>
          <div class="sc-bar"><i style="width:${(data.workouts.length + data.diet.length) ? Math.round(100 * (workoutsDone + dietEaten) / (data.workouts.length + data.diet.length)) : 0}%"></i></div>
        </a>
        <a class="stat-card" href="#/schedule" style="--accent:var(--agenda)">
          <span class="sc-icon">${Icons.get('calendar-days')}</span>
          <div class="sc-label">Agenda</div>
          <div class="sc-value">${agendaDone}/${data.schedule.length} complete</div>
          <div class="sc-note">${pendingAgenda.length ? `${pendingAgenda.length} still ahead` : data.schedule.length ? 'You’re all set' : 'Plan what matters'}</div>
          <div class="sc-bar"><i style="width:${data.schedule.length ? Math.round(100 * agendaDone / data.schedule.length) : 0}%"></i></div>
        </a>
      </div>

      ${pendingTasks.length ? `<div class="panel up-next"><div class="panel-title"><h3>Up next</h3><a href="#/tasks" class="count">All tasks ›</a></div>
        ${pendingTasks.slice(0, 3).map((t) => `<div class="list-item"><button class="checkbox" data-quick="${t.id}" aria-label="Complete ${escapeHtml(t.title)}"></button><div class="grow"><div class="title">${escapeHtml(t.title)}</div></div><span class="pts-chip">+${t.points}</span></div>`).join('')}</div>` : ''}

      ${upcomingEventsHtml(data.upcomingEvents, DateUtil.today())}

      ${recapHtml(strip)}
      ${localStorage.getItem('selfup_sharing_enabled') !== 'false' ? `<div class="panel share-panel">
        <div class="panel-title"><h3>Your progress, beautifully told</h3><span class="share-private-note">You choose what to share</span></div>
        <p class="rating-sub share-intro">Create a clean progress image for Stories or your feed.</p>
        <div class="share-format" role="group" aria-label="Card size">
          <button type="button" class="btn btn-sm ${getCardFormat() === 'story' ? 'btn-primary' : 'btn-ghost'}" data-card-format="story">Story 9:16</button>
          <button type="button" class="btn btn-sm ${getCardFormat() === 'feed' ? 'btn-primary' : 'btn-ghost'}" data-card-format="feed">Post 4:5</button>
        </div>
        <div class="share-format" role="group" aria-label="Card colour">
          ${Object.entries(CARD_STYLES).map(([key, style]) => `<button type="button" class="btn btn-sm ${getCardStyle() === key ? 'btn-primary' : 'btn-ghost'}" data-card-style="${key}">${style.label}</button>`).join('')}
        </div>
        <div class="share-preview" id="share-preview" aria-label="Preview of your progress card"></div>
        <p class="share-caption-label">CAPTION PREVIEW</p>
        <p class="share-caption" id="share-caption">${escapeHtml(buildShareMessage(data, date, shareName, data.shareExtras))}</p>
        <label class="share-link-label" for="share-public-url">Link shown on your card</label>
        <input class="share-link-input" id="share-public-url" type="url" inputmode="url" placeholder="https://your-app.example.com" value="${escapeHtml(shareLinkBase())}" />
        <p class="share-referral" id="share-referral" hidden></p>
        <div class="share-actions">
          <button class="btn btn-primary btn-sm" id="share-achievement" type="button">Share card…</button>
          <button class="btn btn-ghost btn-sm" id="copy-share-caption" type="button">Copy caption</button>
          <button class="btn btn-ghost btn-sm" data-share="facebook" type="button">Facebook</button>
          <button class="btn btn-ghost btn-sm" data-share="instagram" type="button">Instagram</button>
          <button class="btn btn-ghost btn-sm" id="download-achievement" type="button">Save image</button>
          <button class="btn btn-ghost btn-sm" id="download-achievement-pdf" type="button">Save as PDF</button>
        </div>
        <p class="share-platform-note">Only your chosen username, profile picture, score, counts, streak, and 7-day bars are included.</p>
      </div>` : ''}

      <details class="dashboard-secondary">
        <summary>Morning and evening</summary>
      <div class="halfday-row">
        ${halfCard('AM', s.am)}
        ${halfCard('PM', s.pm)}
      </div>

      </details>
      ${pushNudgeHtml()}
    `;
  }

  function focusCard(data, date) {
    if (!data.weeklyFocus) return '';
    const future = date > DateUtil.today();
    return `<div class="panel dashboard-focus-card">
      <div class="panel-title"><h3>This week’s focus</h3><a href="#/goals" class="count">Review week ›</a></div>
      <p class="dashboard-focus-text">${escapeHtml(data.weeklyFocus)}</p>
      <button class="btn ${data.weeklyFocusChecked ? 'btn-ghost' : 'btn-primary'} btn-sm" id="focus-checkin" type="button" aria-pressed="${data.weeklyFocusChecked}" ${future ? 'disabled' : ''}>
        ${future ? 'Check in when this day arrives' : data.weeklyFocusChecked ? `Progress noted${date === DateUtil.today() ? ' today' : ''} ✓` : `I made some progress${date === DateUtil.today() ? ' today' : ' that day'}`}
      </button>
    </div>`;
  }

  const STARTERS = {
    'Tiny start': [['AM','Choose one priority',10],['PM','Prepare one thing for tomorrow',10]],
    Balanced: [['AM','Make the bed',5],['AM','Drink water',5],['AM','Plan the day',10],['PM','Exercise',15],['PM','Review the day',10]],
    Student: [['AM','Review notes',15],['AM','Deep study block',20],['PM','Finish homework',20],['PM','Prep for tomorrow',10]],
    Fitness: [['AM','Stretch',10],['AM','Workout',25],['PM','Prep a healthy meal',15],['PM','Evening walk',10]],
  };

  function onboardingHtml(data, date) {
    const empty = !data.tasks.length && !data.workouts.length && !data.diet.length && !data.schedule.length;
    const userId = (Api.getUser() || {}).id;
    if (!empty || date !== DateUtil.today() || localStorage.getItem(`selfup_onboarded_${userId}`)) return '';
    return `<div class="panel onboarding"><div class="panel-title"><h3>Welcome — start small</h3></div>
      <p class="rating-sub" style="margin:0 0 12px">Choose a ready-to-edit task plan, or skip and add things as you go. You can explore Money, Body, Agenda, and Goals whenever you like; nothing is required. Starter plans add tasks only.</p>
      <div class="starter-row">${Object.keys(STARTERS).map((k) => `<button class="btn btn-ghost" data-starter="${k}" type="button" aria-pressed="false">${k}</button>`).join('')}</div>
      <div id="starter-preview" class="starter-preview" aria-live="polite" hidden></div>
      <label class="onboarding-focus">Optional weekly focus — a reminder, not a requirement
        <input type="text" maxlength="140" id="onboarding-focus" list="suggestions-onboarding-focus" placeholder="For example: make time for movement">
      </label>
      ${UI.suggestions('onboarding-focus', 'Weekly focus', ['Make time for movement', 'Get enough rest', 'Finish one important task'])}
      <div class="onboarding-sample">
        <button class="btn btn-ghost btn-sm" data-sample-onboarding type="button" ${navigator.onLine ? '' : 'disabled'}>Or explore with sample entries</button>
        <p class="meta">Sample entries affect your totals and can be removed in Settings.</p>
        <p class="form-error" id="onboarding-sample-error" aria-live="polite"></p>
      </div>
      <button class="link-btn" data-skip-onboarding type="button">I’ll set up my own</button></div>`;
  }

  function homeNextStepHtml(data, date, onboarding) {
    const today = DateUtil.today();
    if (date !== today || onboarding) return '';
    const pendingTasks = data.tasks.filter((task) => !task.done).length;
    const pendingAgenda = data.schedule.filter((item) => item.status === 'pending').length;
    if (pendingTasks + pendingAgenda > 0) return '';
    const pendingWorkouts = data.workouts.filter((workout) => !workout.done).length;
    const pendingMeals = data.diet.filter((meal) => !meal.eaten).length;
    const openCount = pendingTasks + pendingAgenda + pendingWorkouts + pendingMeals;
    const hasOpenItems = openCount > 0;
    const title = hasOpenItems
      ? 'Choose one thing to do next'
      : data.tasks.length || data.schedule.length
        ? 'You’re caught up for now'
        : 'Start with one small win';
    const description = hasOpenItems
      ? `There ${openCount === 1 ? 'is' : 'are'} ${openCount} planned ${openCount === 1 ? 'item' : 'items'} still open. Pick any one; you can do the rest later.`
      : 'Add a task or plan an event only if it would make today easier. Rest and open space count, too.';
    const bodyAction = pendingWorkouts || pendingMeals
      ? '<a class="btn btn-ghost btn-sm" href="#/body">See movement &amp; meals</a>'
      : '';
    return `<section class="panel home-next-step" aria-labelledby="home-next-step-title">
      <span class="eyebrow">START HERE</span>
      <h3 id="home-next-step-title">${title}</h3>
      <p>${description}</p>
      <div class="home-next-actions">
        <a class="btn btn-primary btn-sm" href="#/tasks">${pendingTasks ? 'See your tasks' : 'Add a small task'}</a>
        <a class="btn btn-ghost btn-sm" href="#/schedule">${pendingAgenda ? 'See your agenda' : 'Plan ahead'}</a>
        ${bodyAction}
      </div>
    </section>`;
  }

  function renderStarterPreview(el, key) {
    const items = STARTERS[key];
    const preview = el.querySelector('#starter-preview');
    if (!items || !preview) return;
    preview.hidden = false;
    preview.innerHTML = `
      <p class="meta">Adjust the names or untick anything you don’t want.</p>
      <div class="starter-preview-items">${items.map(([period, title], index) => `
        <label class="starter-preview-item">
          <input type="checkbox" data-starter-include="${index}" checked>
          <span>${period === 'AM' ? 'Morning' : 'Evening'}</span>
          <input type="text" data-starter-title="${index}" value="${escapeHtml(title)}" maxlength="140" aria-label="Edit ${escapeHtml(title)}">
        </label>`).join('')}</div>
      <button class="btn btn-primary btn-sm" data-starter-use type="button">Add selected tasks</button>
    `;
    el.querySelectorAll('[data-starter]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.starter === key));
    });
  }

  function recapHtml(strip) {
    const r = strip && strip.recap;
    if (!r || !r.activeDays) return '';
    const best = r.bestDay ? new Date(r.bestDay + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long' }) : '—';
    const tip = r.average >= 85
      ? 'You built a strong rhythm this week. Keep what feels sustainable.'
      : r.average >= 65
        ? 'You kept showing up. One small adjustment may make next week feel easier.'
        : 'A score is information, not a judgment. Choose one manageable step when you’re ready.';
    return `<div class="panel recap"><div class="panel-title"><h3>Your last 7 days</h3><span class="count">${r.activeDays}/7 days with scores</span></div>
      <div class="recap-grid"><div><strong>${r.average}%</strong><span>Average</span></div><div><strong>${best}</strong><span>Best day (${r.bestScore}%)</span></div></div>
      <p class="rating-sub" style="margin:10px 0 0">${tip}</p></div>`;
  }

  function upcomingEventsHtml(events, today) {
    const items = Array.isArray(events) ? events : [];
    if (!items.length) return '';
    return `
      <section class="panel upcoming-agenda" aria-labelledby="upcoming-agenda-title">
        <div class="panel-title">
          <div>
            <h3 id="upcoming-agenda-title">Upcoming agenda</h3>
            <p class="meta">${items.length ? 'Closest events first. Select an event to open its date.' : 'Add an agenda item for a future day so it shows up here.'}</p>
          </div>
          <a class="btn btn-ghost btn-sm" href="#/schedule" aria-label="Plan an event">Plan</a>
        </div>
        ${items.length ? `
          <div class="upcoming-agenda-list" aria-label="${items.length} upcoming ${items.length === 1 ? 'event' : 'events'}">
            ${items.map((item, index) => {
              const date = String(item.item_date).slice(0, 10);
              const dayLabel = date === today ? 'Today' : date === DateUtil.addDays(today, 1) ? 'Tomorrow' : DateUtil.label(date);
              const timeLabel = item.start_time ? formatBriefTime(item.start_time) : 'Any time';
              return `<a class="upcoming-event ${index === 0 ? 'upcoming-event-next' : ''}" href="#/schedule" data-upcoming-date="${escapeHtml(date)}">
                <span class="upcoming-event-date">${index === 0 ? '<strong>NEXT</strong>' : ''}<span>${escapeHtml(dayLabel)}</span><small>${escapeHtml(timeLabel)}</small></span>
                <span class="upcoming-event-detail"><strong>${escapeHtml(item.title)}</strong>${item.location ? `<small>${escapeHtml(item.location)}</small>` : ''}</span>
                <span class="upcoming-event-arrow" aria-hidden="true">›</span>
              </a>`;
            }).join('')}
          </div>
          <p class="upcoming-agenda-count">${items.length} upcoming ${items.length === 1 ? 'event' : 'events'}</p>
        ` : `<a class="upcoming-agenda-empty" href="#/schedule">Nothing scheduled yet <span aria-hidden="true">›</span></a>`}
      </section>
    `;
  }

  function pushNudgeHtml() {
    if (AppState.date !== DateUtil.today()) return '';
    if (sessionStorage.getItem('selfup_push_nudge_dismissed')) return '';
    if (typeof Push === 'undefined' || !Push.supported() || Push.permission() !== 'default') return '';
    return `
      <div class="panel push-nudge">
        <p>Optional reminders can offer a gentle nudge to start or reflect on your day. Your progress matters whether or not you keep a streak.</p>
        <div class="row">
          <button class="btn btn-primary btn-sm" id="nudge-enable" type="button">Enable notifications</button>
          <button class="btn btn-ghost btn-sm" id="nudge-dismiss" type="button">Not now</button>
        </div>
      </div>
    `;
  }

  function halfCard(label, part) {
    const pct = part.percentage;
    return `
      <div class="halfday-card">
        <div class="hd-label">${label} tasks</div>
        <div class="hd-value">${pct == null ? '—' : pct + '%'}</div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct || 0}%; background:${label === 'AM' ? 'var(--tasks)' : 'var(--agenda)'}"></div></div>
      </div>
    `;
  }

  function scoreBreakdown(summary, date) {
    const parts = [
      ['Morning tasks', summary.am],
      ['Afternoon tasks', summary.pm],
      ['Workouts', summary.workout],
      ['Meals', summary.diet],
      ['Agenda', summary.schedule],
      ['Budget', summary.money],
    ].filter(([, part]) => part && part.possible > 0);
    if (!parts.length) return '';
    return `<details class="score-breakdown">
      <summary>What shaped ${DateUtil.label(date).replace(/^(Today|Yesterday|Tomorrow)$/, (word) => word.toLowerCase())}’s score?</summary>
      <p class="meta">A neutral breakdown of planned and completed points before your personal area weights.</p>
      <ul>${parts.map(([label, part]) => `<li><span>${label}</span><strong>${Number(part.earned)} / ${Number(part.possible)}</strong></li>`).join('')}</ul>
    </details>`;
  }

  function wire(el, root, data, date, shareName) {
    el.querySelectorAll('[data-mood]').forEach((button) => {
      button.addEventListener('click', async () => {
        const host = button.closest('[data-reflection-choices]');
        const mood = button.dataset.mood;
        try {
          await Api.post('/reflections', { entry_date: host.dataset.reflectionChoices, mood, wins: button.textContent.trim(), note: '' });
          UI.toast(mood === 'great' ? 'Good to notice what felt enjoyable.' : 'Saved gently. Adjusting is allowed.', { kind: 'win' });
          host.closest('.reflection-prompt')?.remove();
        } catch (error) {
          UI.alert(error.message);
        }
      });
    });
    el.querySelector('[data-reflection-plan]')?.addEventListener('click', () => {
      Cards.goAndPress('/tasks', '[data-open-task]');
    });
    const userId = (Api.getUser() || {}).id;
    const onboardingKey = `selfup_onboarded_${userId}`;
    el.querySelectorAll('[data-upcoming-date]').forEach((eventLink) => {
      eventLink.addEventListener('click', () => {
        AppState.date = eventLink.dataset.upcomingDate;
      });
    });
    el.querySelectorAll('[data-starter]').forEach((button) => button.addEventListener('click', () => {
      renderStarterPreview(el, button.dataset.starter);
    }));
    el.querySelector('#starter-preview')?.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-starter-use]');
      if (!button) return;
      const starterKey = el.querySelector('[data-starter][aria-pressed="true"]')?.dataset.starter;
      const items = STARTERS[starterKey] || [];
      const selected = items.flatMap(([period, , points], index) => {
        const include = el.querySelector(`[data-starter-include="${index}"]`);
        const title = el.querySelector(`[data-starter-title="${index}"]`)?.value.trim();
        return include?.checked && title ? [{ period, title, points }] : [];
      });
      if (!selected.length) {
        UI.alert('Keep or add at least one task to get started.');
        return;
      }
      button.disabled = true;
      button.textContent = 'Adding tasks…';
      let added = 0;
      try {
        for (const item of selected) {
          await Api.post('/tasks', { task_date: DateUtil.today(), ...item });
          added += 1;
        }
        await saveOnboardingFocus(el);
        localStorage.setItem(onboardingKey, '1');
        UI.toast('Your starting plan is ready. Adjust it any time.', { kind: 'win' });
        render(root);
      } catch (error) {
        if (added) {
          UI.toast(added === selected.length
            ? 'Tasks were added, but the optional weekly focus could not be saved.'
            : `Added ${added} task${added === 1 ? '' : 's'}; the rest could not be saved. Review today’s tasks.`);
          render(root);
        } else {
          UI.alert(error.message);
          button.disabled = false;
          button.textContent = 'Add selected tasks';
        }
      }
    });
    el.querySelector('[data-sample-onboarding]')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      const error = el.querySelector('#onboarding-sample-error');
      button.disabled = true;
      error.textContent = '';
      try {
        await Api.post('/sample-data', {});
        localStorage.setItem(onboardingKey, '1');
        UI.toast('Sample entries added. Remove them any time in Settings.', { kind: 'win' });
        render(root);
      } catch (err) {
        error.textContent = err.message || 'Could not add sample entries.';
        button.disabled = !navigator.onLine;
      }
    });
    el.querySelector('[data-skip-onboarding]')?.addEventListener('click', async () => {
      const button = el.querySelector('[data-skip-onboarding]');
      button.disabled = true;
      try {
        await saveOnboardingFocus(el);
        localStorage.setItem(onboardingKey, '1');
        render(root);
      } catch (error) {
        UI.alert(error.message);
        button.disabled = false;
      }
    });
    const ring = el.querySelector('.score-ring.animated');
    if (ring) {
      const target = Number(ring.dataset.pct);
      requestAnimationFrame(() => requestAnimationFrame(() => ring.style.setProperty('--p', target)));
      UI.countUp(ring.querySelector('.pct'), target, 700, Number(ring.dataset.from || 0));
      if (target === 100 && !sessionStorage.getItem('perfect_' + AppState.date)) { sessionStorage.setItem('perfect_' + AppState.date, '1'); setTimeout(() => UI.celebrate('Perfect day! 100%'), 500); }
    }

    async function saveOnboardingFocus(el) {
      const focus = el.querySelector('#onboarding-focus')?.value.trim();
      if (!focus) return;
      await Api.put('/dashboard/week/focus', {
        week_start: DateUtil.weekStart(DateUtil.today()),
        focus,
      });
    }
    el.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', async () => {
      b.classList.add('checked'); await Api.patch(`/tasks/${b.dataset.quick}`, { done: true }); render(root);
    }));
    const enableBtn = el.querySelector('#nudge-enable');
    if (enableBtn) {
      enableBtn.addEventListener('click', async () => {
        enableBtn.disabled = true;
        enableBtn.textContent = 'Enabling…';
        try {
          await Push.enable();
          sessionStorage.setItem('selfup_push_nudge_dismissed', '1');
          render(root);
        } catch (e) {
          enableBtn.disabled = false;
          enableBtn.textContent = 'Enable notifications';
          UI.alert(e.message);
        }
      });
    }
    const dismissBtn = el.querySelector('#nudge-dismiss');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        sessionStorage.setItem('selfup_push_nudge_dismissed', '1');
        render(root);
      });
    }

    const dailyBrief = el.querySelector('#daily-brief-modal');
    const openBrief = el.querySelector('#open-daily-brief');
    const briefKeyHandler = (event) => {
      if (!dailyBrief?.classList.contains('is-open')) return;
      if (event.key === 'Escape') {
        closeBrief();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = [...dailyBrief.querySelectorAll('button:not(:disabled), a[href]')];
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    const closeBrief = () => {
      if (!dailyBrief) return;
      dailyBrief.classList.remove('is-open');
      dailyBrief.setAttribute('aria-hidden', 'true');
      document.removeEventListener('keydown', briefKeyHandler);
      if (openBrief && openBrief.isConnected) openBrief.focus();
    };
    const showBrief = () => {
      if (!dailyBrief) return;
      dailyBrief.classList.add('is-open');
      dailyBrief.setAttribute('aria-hidden', 'false');
      document.addEventListener('keydown', briefKeyHandler);
      dailyBrief.querySelector('[data-close-brief]')?.focus();
    };
    if (openBrief) openBrief.addEventListener('click', showBrief);
    if (dailyBrief) {
      dailyBrief.querySelectorAll('[data-close-brief]').forEach((button) => button.addEventListener('click', closeBrief));
      dailyBrief.addEventListener('click', (event) => { if (event.target === dailyBrief) closeBrief(); });
    }
    const preview = el.querySelector('#share-preview');
    let previewRender = 0;
    const renderPreview = async () => {
      if (!preview) return;
      const currentRender = ++previewRender;
      try {
        const canvas = await drawAchievementCard(data, date, shareName, data.shareExtras);
        if (currentRender !== previewRender || !preview.isConnected) return;
        canvas.className = 'share-preview-canvas';
        preview.replaceChildren(canvas);
      } catch (error) {
        console.error('Could not render share card preview:', error);
        if (currentRender === previewRender) preview.textContent = 'Preview unavailable on this device. You can still save the image.';
      }
    };
    renderPreview();
    el.querySelectorAll('[data-card-format]').forEach((btn) => {
      btn.addEventListener('click', () => {
        try { localStorage.setItem('selfup_card_format', btn.dataset.cardFormat); } catch (error) { /* ignore */ }
        el.querySelectorAll('[data-card-format]').forEach((other) => {
          other.classList.toggle('btn-primary', other === btn);
          other.classList.toggle('btn-ghost', other !== btn);
        });
        renderPreview();
      });
    });
    el.querySelectorAll('[data-card-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        try { localStorage.setItem('selfup_card_style', btn.dataset.cardStyle); } catch (error) { /* ignore */ }
        el.querySelectorAll('[data-card-style]').forEach((other) => {
          other.classList.toggle('btn-primary', other === btn);
          other.classList.toggle('btn-ghost', other !== btn);
        });
        renderPreview();
      });
    });
    const urlInput = el.querySelector('#share-public-url');
    if (urlInput) {
      urlInput.addEventListener('change', () => {
        const value = urlInput.value.trim();
        try {
          if (/^https?:\/\/[^\s]+$/i.test(value)) localStorage.setItem('selfup_public_url', value.replace(/\/+$/, ''));
          else localStorage.removeItem('selfup_public_url');
        } catch (error) { /* ignore */ }
        data.shareExtras.link = buildShareLink(shareName);
        const caption = el.querySelector('#share-caption');
        if (caption) caption.textContent = buildShareMessage(data, date, shareName, data.shareExtras);
        renderPreview();
      });
    }
    const referralNote = el.querySelector('#share-referral');
    if (referralNote) {
      Api.get('/auth/referrals').then((result) => {
        if (!result || !result.count) return;
        referralNote.textContent = `${result.count} ${result.count === 1 ? 'person has' : 'people have'} joined from your link.`;
        referralNote.hidden = false;
      }).catch(() => {});
    }
    const shareBtn = el.querySelector('#share-achievement');
    if (shareBtn) {
      shareBtn.addEventListener('click', async () => {
        await shareAchievement(buildShareMessage(data, date, shareName, data.shareExtras), 'native', data, date, shareName);
      });
    }

    el.querySelectorAll('[data-share]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await shareAchievement(buildShareMessage(data, date, shareName, data.shareExtras), btn.dataset.share, data, date, shareName);
      });
    });

    const downloadBtn = el.querySelector('#download-achievement');
    if (downloadBtn) {
      downloadBtn.addEventListener('click', () => downloadAchievementCard(data, date, shareName)
        .catch((error) => UI.alert(error.message || 'Could not save the image.')));
    }

    const pdfBtn = el.querySelector('#download-achievement-pdf');
    if (pdfBtn) {
      pdfBtn.addEventListener('click', () => printAchievementCard(data, date, shareName)
        .catch((error) => UI.alert(error.message || 'Could not prepare the PDF.')));
    }

    const copyCaptionBtn = el.querySelector('#copy-share-caption');
    if (copyCaptionBtn) {
      copyCaptionBtn.addEventListener('click', async () => {
        await copyShareCaption(buildShareMessage(data, date, shareName, data.shareExtras));
      });
    }

    const focusCheckin = el.querySelector('#focus-checkin');
    if (focusCheckin) {
      focusCheckin.addEventListener('click', async () => {
        focusCheckin.disabled = true;
        try {
          await Api.put('/dashboard/week/checkin', {
            date: AppState.date,
            checked: focusCheckin.getAttribute('aria-pressed') !== 'true',
          });
          render(root);
        } catch (error) {
          UI.alert(error.message);
          focusCheckin.disabled = false;
        }
      });
    }
  }

  function dailyBriefModal(tasks, agenda) {
    return `
      <div class="daily-brief-backdrop" id="daily-brief-modal" role="dialog" aria-modal="true" aria-labelledby="daily-brief-title" aria-hidden="true">
        <div class="daily-brief-modal">
          <button class="daily-brief-close" type="button" data-close-brief aria-label="Close daily brief">×</button>
          <span class="eyebrow">DAILY BRIEF</span>
          <h2 id="daily-brief-title">Here’s your plan for today.</h2>
          <p class="rating-sub">Your remaining tasks and agenda items.</p>
          <div class="brief-list">
            ${tasks.slice(0, 5).map((task) => `<a href="#/tasks" class="brief-item" data-close-brief><span class="brief-dot task-dot"></span><span><strong>${escapeHtml(task.title)}</strong><small>${task.period} task</small></span><span aria-hidden="true">›</span></a>`).join('')}
            ${agenda.slice(0, 5).map((item) => `<a href="#/schedule" class="brief-item" data-close-brief><span class="brief-dot agenda-dot"></span><span><strong>${escapeHtml(item.title)}</strong><small>${item.start_time ? formatBriefTime(item.start_time) : 'Agenda item'}${item.location ? ` · ${escapeHtml(item.location)}` : ''}</small></span><span aria-hidden="true">›</span></a>`).join('')}
          </div>
          <button class="btn btn-primary btn-block" type="button" data-close-brief>Got it</button>
        </div>
      </div>
    `;
  }

  function formatBriefTime(time) {
    const [hours, minutes] = String(time).split(':').map(Number);
    const suffix = hours >= 12 ? 'PM' : 'AM';
    return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${suffix}`;
  }

  function buildShareStats(data) {
    const metrics = [
      { label: 'Tasks', done: data.tasks.filter((task) => task.done).length, total: data.tasks.length },
      { label: 'Workouts', done: data.workouts.filter((workout) => workout.done).length, total: data.workouts.length },
      { label: 'Meals', done: data.diet.filter((meal) => meal.eaten).length, total: data.diet.length },
      { label: 'Agenda', done: data.schedule.filter((item) => item.status === 'done' || item.status === 'overtime').length, total: data.schedule.length },
    ];
    return metrics.filter((metric) => metric.done > 0);
  }

  const HOOKS = {
    strong: ['Another day, another win.', 'Quietly stacking wins.', 'This is what consistency looks like.', 'Small steps. Big days.'],
    steady: ['Showed up. That counts.', 'Progress, one small win at a time.', 'Not perfect. Still moving.', 'Built a better day, bit by bit.'],
    gentle: ['Some days are slow. I still showed up.', 'A small win is still a win.', 'Counting the little things today.'],
    fresh: ['A fresh start is still progress.', 'Make a plan. Show up. Repeat.'],
  };

  function dateSeed(date) {
    return String(date).split('').reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) % 100003, 7);
  }

  function pickHook(score, date) {
    const group = score == null ? HOOKS.fresh : score >= 85 ? HOOKS.strong : score >= 60 ? HOOKS.steady : HOOKS.gentle;
    return group[dateSeed(date) % group.length];
  }

  function shareLinkBase() {
    let custom = '';
    try { custom = (localStorage.getItem('selfup_public_url') || '').trim(); } catch (error) { custom = ''; }
    const base = custom || (typeof window !== 'undefined' ? window.location.origin : '');
    return base.replace(/\/+$/, '');
  }

  function buildShareLink(username) {
    const base = shareLinkBase();
    const handle = String(username || '').replace(/^@/, '').trim();
    return /^[a-z0-9_]{3,24}$/.test(handle) ? `${base}/?ref=${handle}` : base;
  }

  function displayLink(link) {
    return String(link).replace(/^https?:\/\//, '').replace(/\/+$/, '');
  }

  function buildAchievementCardContent(data, date, username = 'Small Wins member', extras = {}) {
    const hasScore = data.summary.percentage != null;
    const stats = buildShareStats(data);
    const winsCount = stats.reduce((sum, metric) => sum + metric.done, 0);
    const streak = date === DateUtil.today() && data.streak >= 2 ? data.streak : null;
    const past = Array.isArray(extras.past) ? extras.past.slice(-7) : [];
    const scoredPast = past.filter((day) => day.percentage != null).map((day) => Number(day.percentage));
    const sevenDayAverage = scoredPast.length
      ? Math.round(scoredPast.reduce((sum, score) => sum + score, 0) / scoredPast.length)
      : null;
    const strongest = stats.length
      ? [...stats].sort((a, b) => ((b.done / b.total) - (a.done / a.total)) || (b.done - a.done))[0]
      : null;
    const totals = extras.totals || {};
    const level = Number.isFinite(Number(totals.level)) ? Number(totals.level) : null;
    const xpIntoLevel = Number.isFinite(Number(totals.xpIntoLevel)) ? Number(totals.xpIntoLevel) : null;
    const xpPerLevel = Number.isFinite(Number(totals.xpPerLevel)) && Number(totals.xpPerLevel) > 0
      ? Number(totals.xpPerLevel)
      : 500;
    const levelProgress = level && xpIntoLevel !== null
      ? Math.max(0, Math.min(100, Math.round((xpIntoLevel / xpPerLevel) * 100)))
      : null;
    const xpToNextLevel = levelProgress !== null
      ? Math.max(0, xpPerLevel - xpIntoLevel)
      : null;
    const latestMilestone = Array.isArray(totals.milestones) && totals.milestones.length
      ? totals.milestones[0].label
      : null;
    const link = extras.link || '';
    return {
      brand: 'SMALL WINS',
      mark: 'SW',
      kicker: hasScore ? 'DAILY PROGRESS' : 'YOUR NEXT WIN STARTS HERE',
      hook: pickHook(hasScore ? data.summary.percentage : null, date),
      score: hasScore ? String(data.summary.percentage) : null,
      rating: hasScore ? ratingDisplayLabel(data.summary.rating) : 'A fresh start is still progress.',
      date: DateUtil.label(date),
      username: displayName(username),
      avatar: typeof extras.avatar === 'string' ? extras.avatar : '',
      stats,
      winsCount,
      streak,
      level,
      levelProgress,
      xpToNextLevel,
      latestMilestone,
      sevenDayAverage,
      strongest: strongest ? strongest.label : null,
      achievement: [
        winsCount ? `${winsCount} wins logged` : 'One small win can start here',
        level ? `Level ${level}` : '',
        levelProgress !== null ? `${Math.max(0, Math.min(100, levelProgress))}% to next level` : '',
        streak ? `${streak}-day streak` : '',
      ].filter(Boolean).join(' · '),
      past: past.map((day) => ({ date: day.date, percentage: day.percentage == null ? null : Number(day.percentage) })),
      footer: hasScore ? 'Progress, not perfection.' : 'Your journey starts with one small win.',
      invitation: 'Challenge a friend to build a Small Wins streak.',
      cta: 'Join the challenge',
      link,
      linkLabel: link ? displayLink(link) : '',
      hashtag: '#SmallWins',
      developer: 'Developed by Your Trusted Guy',
    };
  }

  // The account name, never an email address.
  function displayName(name) {
    const value = String(name || '').trim();
    if (!value || /\S+@\S+\.\S+/.test(value)) return 'Small Wins member';
    if (value === 'Small Wins member') return value;
    return value.replace(/^@/, '').split(/\s+/)[0].slice(0, 32) || 'Small Wins member';
  }

  function isLocalLink(link) {
    return /\/\/(localhost|127\.|192\.168\.|10\.)/.test(link);
  }

  function buildShareMessage(data, date, username = 'Small Wins member', extras = {}) {
    const today = date === DateUtil.today();
    const score = data.summary.percentage;
    const day = today ? 'Today' : DateUtil.label(date);
    const stats = buildShareStats(data)
      .map((metric) => `${metric.done}/${metric.total} ${metric.label.toLowerCase()}`)
      .join(' · ');
    const totals = extras.totals || {};
    const level = Number.isFinite(Number(totals.level)) ? Number(totals.level) : null;
    const latestMilestone = Array.isArray(totals.milestones) && totals.milestones.length
      ? totals.milestones[0].label
      : null;
    const achievements = [
      today && data.streak >= 2 ? `${data.streak}-day streak` : '',
      level ? `Level ${level}` : '',
      today && latestMilestone ? latestMilestone : '',
    ].filter(Boolean);
    return [
      score == null ? `${day}: a fresh start` : `${day}: ${score}% done`,
      stats,
      achievements.join(' · '),
      `— ${displayName(username)}`,
      extras.link && !isLocalLink(extras.link) ? extras.link : '',
      '#SmallWins',
    ].filter(Boolean).join('\n');
  }

  const CARD_FORMATS = {
    story: { width: 1080, height: 1920, label: 'Story (9:16)' },
    feed: { width: 1080, height: 1350, label: 'Post (4:5)' },
  };

  function getCardFormat() {
    try { return localStorage.getItem('selfup_card_format') === 'feed' ? 'feed' : 'story'; } catch (error) { return 'story'; }
  }

  const CARD_STYLES = {
    light: { label: 'Light', bg: '#fbfaf7', ink: '#16213a', soft: '#5d6779', line: '#d9d6cd', accent: '#1f3a68' },
    navy: { label: 'Navy', bg: '#14213d', ink: '#f7f5ef', soft: '#aab5cc', line: '#33415f', accent: '#d9b566' },
    forest: { label: 'Forest', bg: '#163a30', ink: '#f4f1e8', soft: '#a9c0b6', line: '#345a4e', accent: '#e3c27a' },
  };

  function getCardStyle() {
    try { return CARD_STYLES[localStorage.getItem('selfup_card_style')] ? localStorage.getItem('selfup_card_style') : 'light'; } catch (error) { return 'light'; }
  }

  async function drawAchievementCard(data, date, username, extras = {}, format = getCardFormat()) {
    const { width: W, height: H } = CARD_FORMATS[format] || CARD_FORMATS.story;
    const story = format !== 'feed';
    const card = buildAchievementCardContent(data, date, username, extras);
    const color = CARD_STYLES[getCardStyle()];
    const serif = "'Source Serif 4', Georgia, serif";
    const sans = "'Source Sans 3', Arial, sans-serif";
    if (document.fonts) await Promise.all([`700 40px ${serif}`, `600 30px ${sans}`, `400 30px ${sans}`].map((font) => document.fonts.load(font).catch(() => {})));
    const avatar = await loadCardAvatar(card.avatar);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const L = 96;
    const R = W - 96;
    const box = (x, y, width, height, fill) => { ctx.fillStyle = fill; ctx.fillRect(x, y, width, height); };
    const text = (value, x, y, font, fill, align = 'left', max = R - L) => {
      ctx.font = font;
      ctx.fillStyle = fill;
      ctx.textAlign = align;
      ctx.fillText(value, x, y, max);
    };
    const day = new Date(`${date}T00:00:00`);
    const format2 = (options) => day.toLocaleDateString('en-US', options);

    box(0, 0, W, H, color.bg);
    // Stories keep clear of the Instagram and Facebook overlays.
    const top = story ? 230 : 100;
    text('Small Wins', L, top, `700 40px ${serif}`, color.ink);
    text('Daily record', R, top, `400 32px ${sans}`, color.soft, 'right');
    box(L, top + 30, R - L, 3, color.ink);

    text(format2({ weekday: 'long' }), L, top + 118, `700 62px ${serif}`, color.ink);
    text(format2({ month: 'long', day: 'numeric', year: 'numeric' }), L, top + 164, `400 34px ${sans}`, color.soft);
    text(card.hook, L, top + (story ? 214 : 210), `600 30px ${sans}`, color.soft, 'left', 600);
    text(card.achievement, R, top + (story ? 214 : 210), `600 30px ${sans}`, color.accent, 'right', 500);

    const scoreY = top + (story ? 500 : 388);
    const size = story ? 300 : 220;
    const score = card.score === null ? '—' : String(Math.round(Number(card.score)));
    text(score, L - 6, scoreY, `700 ${size}px ${serif}`, color.ink);
    const scoreWidth = ctx.measureText(score).width;
    if (card.score !== null) text('%', L + scoreWidth + 6, scoreY, `600 ${size / 3}px ${serif}`, color.accent);
    text(card.score === null ? 'No score yet' : card.rating, R, scoreY - 52, `600 44px ${sans}`, color.ink, 'right', 320);
    text(card.streak ? `${card.streak}-day streak` : 'of the day’s plan', R, scoreY - 4, `400 32px ${sans}`, color.soft, 'right', 320);
    box(L, scoreY + 40, R - L, 14, color.line);
    box(L, scoreY + 40, (R - L) * Math.min(100, Number(card.score) || 0) / 100, 14, color.accent);

    if (card.level != null) {
      const levelY = scoreY + (story ? 86 : 68);
      text(`LEVEL ${card.level}`, L, levelY, `700 34px ${sans}`, color.ink);
      if (card.levelProgress != null) {
        text(`${card.levelProgress}%`, R, levelY, `700 34px ${sans}`, color.accent, 'right');
        box(L, levelY + 20, R - L, 10, color.line);
        box(L, levelY + 20, (R - L) * card.levelProgress / 100, 10, color.accent);
        if (card.xpToNextLevel != null) {
          text(`${card.xpToNextLevel} XP to Level ${card.level + 1}`, R, levelY + 58, `400 28px ${sans}`, color.soft, 'right');
        }
      }
    }

    let y = scoreY + (story ? 130 : 92);
    const row = story ? 110 : 82;
    const names = { Tasks: 'Tasks completed', Workouts: 'Workouts done', Meals: 'Meals logged', Agenda: 'Plans kept' };
    const rows = card.stats.length ? card.stats : [{ label: 'A new day to begin' }];
    rows.forEach((metric) => {
      text(names[metric.label] || metric.label, L, y + row * 0.3, `400 38px ${sans}`, color.ink);
      if (metric.total) text(`${metric.done} of ${metric.total}`, R, y + row * 0.3, `700 42px ${serif}`, color.ink, 'right');
      box(L, y + row * 0.62, R - L, 1, color.line);
      y += row;
    });

    const footer = H - (story ? 230 : 70);
    const barHeight = Math.min(story ? 420 : 280, footer - y - 210);
    if (barHeight > 30 && card.past.filter((item) => item.percentage != null).length >= 2) {
      y += story ? 40 : 16;
      const trendLabel = card.sevenDayAverage != null
        ? `Last 7 days · ${card.sevenDayAverage}% average`
        : 'Last 7 days';
      text(trendLabel, L, y, `600 30px ${sans}`, color.soft);
      const base = y + 24 + barHeight;
      const slot = (R - L + 18) / 7;
      card.past.forEach((item, i) => {
        const x = L + i * slot;
        box(x, base - barHeight, slot - 18, barHeight, color.line);
        const height = barHeight * (Number(item.percentage) || 0) / 100;
        box(x, base - height, slot - 18, height, color.accent);
        const weekday = new Date(`${item.date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' });
        text(weekday, x + (slot - 18) / 2, base + 36, `400 26px ${sans}`, color.soft, 'center');
      });
    }

    box(L, footer - 82, R - L, 1, color.line);
    ctx.save();
    ctx.beginPath();
    ctx.arc(L + 34, footer - 20, 34, 0, Math.PI * 2);
    ctx.clip();
    if (avatar) ctx.drawImage(avatar, L, footer - 54, 68, 68);
    else {
      box(L, footer - 54, 68, 68, color.accent);
      text(Array.from(card.username)[0].toUpperCase(), L + 34, footer - 8, `700 34px ${serif}`, color.bg, 'center');
    }
    ctx.restore();
    text(card.username, L + 88, footer - 8, `700 36px ${serif}`, color.ink, 'left', 480);
    const site = card.link && !isLocalLink(card.link) ? displayLink(card.link).split('/?')[0] : '';
    text(site || card.hashtag, R, footer - 8, `400 30px ${sans}`, color.soft, 'right', 320);
    text(card.developer, W / 2, footer + 46, `400 20px ${sans}`, color.soft, 'center');
    return canvas;
  }

  function loadCardAvatar(source) {
    if (!source) return Promise.resolve(null);
    return new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = source;
    });
  }

  function fillRoundedRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
    ctx.fill();
  }

  async function downloadAchievementCard(data, date, username) {
    const canvas = await drawAchievementCard(data, date, username, data.shareExtras);
    const link = document.createElement('a');
    link.download = `small-wins-${date}-progress.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  async function printAchievementCard(data, date, username) {
    const printWindow = window.open('', '_blank');
    if (!printWindow) throw new Error('Allow pop-ups to print or save your progress card as a PDF.');
    try {
      const format = getCardFormat();
      const canvas = await drawAchievementCard(data, date, username, data.shareExtras, format);
      const image = canvas.toDataURL('image/png');
      const pageHeight = format === 'feed' ? 135 : 192;
      printWindow.document.open();
      printWindow.document.write(`<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Small Wins progress — ${escapeHtml(date)}</title><style>
          @page { margin: 0; size: 108mm ${pageHeight}mm; }
          * { box-sizing: border-box; }
          body { margin: 0; background: #10131b; color: #fff; font: 16px/1.5 Arial, sans-serif; }
          main { width: 100vw; height: 100vh; display: grid; place-items: center; }
          img { display: block; width: 100%; height: 100%; object-fit: contain; }
        </style></head><body><main><img src="${image}" alt="Small Wins progress card for ${escapeHtml(username)}"></main>
        <script>window.addEventListener('load', () => setTimeout(() => window.print(), 150));</script></body></html>`);
      printWindow.document.close();
    } catch (error) {
      printWindow.close();
      throw error;
    }
  }

  async function shareAchievement(message, platform, data, date, username) {
    let imageFile;
    try {
      imageFile = dataUrlToFile(
        (await drawAchievementCard(data, date, username, data.shareExtras)).toDataURL('image/png'),
        `small-wins-${date}-progress.png`
      );
    } catch (error) {
      UI.alert('Could not prepare the share image. Please use Save image and try again.');
      return;
    }

    if (navigator.share && navigator.canShare && navigator.canShare({ files: [imageFile] })) {
      try {
        await navigator.share({ title: 'My Small Wins progress', text: message, files: [imageFile] });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    } else if (platform === 'native' && navigator.share) {
      try {
        await navigator.share({ title: 'My Small Wins progress', text: message });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }

    if (platform === 'facebook') {
      await downloadAchievementCard(data, date, username);
      copyShareCaption(message);
      const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);
      const shareUrl = `${window.location.origin}${window.location.pathname}`;
      if (!isLocal) {
        window.open(
          `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}&quote=${encodeURIComponent(message)}`,
          '_blank',
          'noopener,noreferrer,width=600,height=600'
        );
      } else {
        window.open('https://www.facebook.com/', '_blank', 'noopener,noreferrer');
      }
      UI.alert('Caption copied. Save the progress image, then add it to your Facebook post.');
      return;
    }
    if (platform === 'instagram') {
      await downloadAchievementCard(data, date, username);
      copyShareCaption(message);
      window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
      UI.alert('Image saved. Add it to your Instagram post, then paste the copied caption.');
      return;
    }
    copyShareCaption(message);
    await downloadAchievementCard(data, date, username);
    UI.alert('Image saved. Choose Messenger or another app from your device share menu.');
  }

  function dataUrlToFile(dataUrl, filename) {
    const [header, encoded] = dataUrl.split(',');
    const mimeType = header.match(/data:([^;]+)/)[1];
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new File([bytes], filename, { type: mimeType });
  }

  async function copyShareCaption(message) {
    try {
      await navigator.clipboard.writeText(message);
      UI.toast('Caption copied.');
    } catch (error) {
      UI.alert('Could not access the clipboard. Select and copy the caption shown above.');
    }
  }

  return { render, buildShareMessage, buildShareStats, buildAchievementCardContent, buildShareLink };
})();

if (typeof module !== 'undefined') module.exports = PageDashboard;
