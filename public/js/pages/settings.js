const PageSettings = (() => {
  async function render(el) {
    const [{ settings, deviceCount, pushConfigured }, totals, scoring, profile, sampleData, audit] = await Promise.all([
      Api.get('/notifications/settings'),
      Api.get('/dashboard/totals'),
      Api.get('/preferences/scoring'),
      Api.get('/auth/me'),
      Api.get('/sample-data'),
      Api.get('/auth/audit-log').catch(() => ({ events: [] })),
    ]);
    const session = Api.getUser();
    Api.setSession(Api.getToken(), { ...session, ...profile });
    if (window.renderProfileAvatar) window.renderProfileAvatar(profile);
    el.innerHTML = template(settings, deviceCount, pushConfigured, totals, scoring, profile, sampleData, audit.events || []);
    wire(el, settings);
  }

  function formatMilestoneDate(value) {
    const d = new Date(value);
    return Number.isNaN(d.getTime())
      ? ''
      : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function timezoneOptions(current) {
    const zones = [
      'Asia/Manila', 'Asia/Singapore', 'Asia/Tokyo', 'Asia/Hong_Kong', 'Asia/Kolkata',
      'Asia/Dubai', 'Europe/London', 'Europe/Paris', 'Europe/Berlin',
      'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
      'Australia/Sydney', 'Pacific/Auckland', 'UTC',
    ];
    if (!zones.includes(current)) zones.unshift(current);
    return zones.map((z) => `<option value="${z}" ${z === current ? 'selected' : ''}>${z.replace('_', ' ')}</option>`).join('');
  }

  function template(s, deviceCount, pushConfigured, totals, scoring, profile, sampleData, auditEvents = []) {
    const isSubscribed = deviceCount > 0;
    const perm = typeof Push !== 'undefined' ? Push.permission() : 'unsupported';
    const scoringAreas = [
      ['tasks', 'Tasks'],
      ['workouts', 'Workouts'],
      ['diet', 'Diet'],
      ['schedule', 'Agenda'],
      ['money', 'Money'],
    ];
    const selectedMobileNav = new Set(window.MobileNav.getSelected());
    const weightOptions = (selected) => [
      [0, 'Exclude'],
      [1, 'Normal'],
      [2, 'Important'],
      [3, 'Top priority'],
    ].map(([value, label]) => `<option value="${value}" ${Number(selected) === value ? 'selected' : ''}>${label}</option>`).join('');

    return `
      <div class="settings-cards-host"></div>
      <div class="panel" data-settings="install">
        <p class="meta">Choose the version that matches where you want your data stored.</p>
        <p><strong>Hosted account:</strong> use the hosted HTTPS address on your devices. Previously opened data is saved on each device for offline viewing; supported changes sync to the hosted account when you reconnect. Devices do not share unsynced offline changes.</p>
        <p><strong>Local Windows app:</strong> uses a separate database on this computer and works without internet while the app and database are running. It does not automatically sync with your hosted account or phone.</p>
        <p><strong>Android:</strong> open this page in Chrome, tap <strong>⋮</strong>, then <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
        <p><strong>iPhone or iPad:</strong> open this page in Safari, tap <strong>Share</strong>, choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</p>
        <p class="meta">Prepare the complete account copy once while connected. Changes made offline will queue and sync automatically when the connection returns. Imports, bill payments, savings actions, and account actions need a connection.</p>
        <div class="row">
          <button type="button" class="btn btn-primary" id="prepare-offline-copy">Prepare offline copy</button>
          <button type="button" class="btn" id="install-small-wins">Install app</button>
        </div>
        <p class="rating-sub" id="offline-copy-status" aria-live="polite"></p>
        <p class="rating-sub" id="settings-last-sync">${Api.lastSyncTime()
          ? `Last successful account connection on this device: ${escapeHtml(new Date(Api.lastSyncTime()).toLocaleString())}.`
          : 'This device has not yet connected to your hosted account.'}</p>
      </div>

      <div class="panel" data-settings="connectivity">
        <div class="section-label">Calendar subscription</div>
        <p class="rating-sub">Subscribe to your upcoming 90 days of agenda items in Apple Calendar, Google Calendar, or Outlook.</p>
        <div class="row">
          <button type="button" class="btn btn-primary" id="create-calendar-subscription">Create subscription</button>
          <button type="button" class="btn btn-ghost" id="revoke-calendar-subscription">Revoke</button>
        </div>
        <input class="share-link-input" id="calendar-subscription-url" readonly aria-label="Calendar subscription URL" placeholder="No subscription created">
      </div>

      <div class="panel" data-settings="accountability">
        <div class="section-label">Private accountability group</div>
        <p class="rating-sub">Share only score, streak, wins count, and rating. Task names and money details stay private.</p>
        <div class="row">
          <input type="text" id="accountability-group-name" maxlength="60" placeholder="Group name">
          <button type="button" class="btn btn-primary" id="create-accountability-group">Create group</button>
        </div>
        <div class="row">
          <input type="text" id="accountability-join-code" maxlength="32" placeholder="Invite code">
          <button type="button" class="btn" id="join-accountability-group">Join</button>
        </div>
        <p class="form-success" id="accountability-status" aria-live="polite"></p>
      </div>

      <div class="panel" data-settings="recurring-income">
        <div class="section-label">Recurring income</div>
        <p class="rating-sub">Plan salary or side-income forecasts without reporting them until they are actually recorded.</p>
        <div class="row">
          <input type="text" id="recurring-income-title" maxlength="140" placeholder="Income title">
          <input type="number" id="recurring-income-amount" min="0.01" step="0.01" placeholder="Amount">
          <input type="number" id="recurring-income-day" min="1" max="31" placeholder="Day">
          <button type="button" class="btn btn-primary" id="add-recurring-income">Add</button>
        </div>
        <p class="form-success" id="recurring-income-status" aria-live="polite"></p>
      </div>

      <div class="panel" data-settings="badges">
        <div class="streak-row">
          <div class="streak-flame status-icon" style="color:var(--great)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5c2.3 2.8 3.8 4.8 3.8 7.1A4.1 4.1 0 0 1 7.7 14c0-2.4 1.5-4.4 4.3-7.1Z"/><path d="M10.8 14.8c.7 1.7 2.1 2.7 3.9 3.3"/></svg>
          </div>
          <div>
            <div class="streak-num">${totals.streak ? `${totals.streak}-day streak` : 'Ready when you are'}</div>
            <div class="rating-sub">Best: ${totals.bestStreak} days · ${totals.excellentDays} strong days logged</div>
          </div>
        </div>
        <p class="meta">A streak is one way to notice a habit, never a measure of your worth. A pause is part of life; it doesn’t erase the progress or badges you’ve earned.</p>
        ${(totals.milestones || []).length ? `
          <div class="badge-grid">
            ${totals.milestones.map((m) => `<div class="badge-chip" title="Earned ${escapeHtml(formatMilestoneDate(m.achieved_at))}"><span>${m.icon}</span>${escapeHtml(m.label)}</div>`).join('')}
          </div>
        ` : '<p class="rating-sub" style="margin-top:10px">Badges celebrate moments along the way. Take your time—your progress matters without them, too.</p>'}
      </div>

      ${(totals.milestones || []).length ? `
        <div class="panel" data-settings="history">
          ${totals.milestones.map((m) => `
            <div class="list-item">
              <span class="milestone-icon" aria-hidden="true">${m.icon}</span>
              <div class="grow">
                <div class="title">${escapeHtml(m.label)}</div>
                <div class="meta">Earned ${escapeHtml(formatMilestoneDate(m.achieved_at))}</div>
              </div>
            </div>`).join('')}
        </div>
      ` : ''}

      <div class="panel" data-settings="reminders">
        ${!pushConfigured ? `
          <p class="empty-state" style="text-align:left">Push notifications aren't configured on this server yet (needs VAPID keys). Everything else below still saves your preferences for when it's enabled.</p>
        ` : perm === 'unsupported' ? `
          <p class="empty-state" style="text-align:left">This browser doesn't support push notifications. Try Chrome/Edge on Android, or add Small Wins to your iPhone home screen (Safari → Share → Add to Home Screen) first.</p>
        ` : `
          <div class="row" style="align-items:center; justify-content:space-between; margin-bottom:14px">
            <div>
              <div class="title">Notifications on this device</div>
              <div class="meta">${isSubscribed ? `Enabled · ${deviceCount} device${deviceCount === 1 ? '' : 's'} registered` : 'Off — reminders won\u2019t reach your phone'}</div>
            </div>
            <button class="btn ${isSubscribed ? 'btn-ghost' : 'btn-primary'} btn-sm" id="push-toggle" type="button">
              ${isSubscribed ? 'Disable' : 'Enable'}
            </button>
          </div>
          <button class="btn btn-ghost btn-sm btn-block" id="push-test" type="button" ${isSubscribed ? '' : 'disabled'}>Send test notification</button>
          <p class="form-error" id="push-error" style="margin-top:10px"></p>
        `}

        <form id="settings-form" style="margin-top:18px">
          <label>Timezone (used for the reminder times below)
            <select id="tz-input">${timezoneOptions(s.timezone)}</select>
          </label>

          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="smart-enabled" ${s.smart_enabled !== false ? 'checked' : ''}>
              <span class="reminder-switch"><span class="status-icon" style="color:var(--money)"><svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="7"/></svg></span>Smart reminder timing</span>
            </label>
          </div>

          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="morning-enabled" ${s.morning_enabled ? 'checked' : ''}>
              <span class="reminder-switch"><span class="status-icon" style="color:var(--great)"><svg viewBox="0 0 24 24"><path d="M12 3.5v2.2M12 18.3v2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M3.5 12h2.2M18.3 12h2.2M5.4 18.6l1.6-1.6M17 7l1.6-1.6"/><circle cx="12" cy="12" r="4"/></svg></span>Morning check-in</span>
            </label>
            <input type="time" id="morning-time" value="${s.morning_time}">
          </div>

          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="evening-enabled" ${s.evening_enabled ? 'checked' : ''}>
              <span class="reminder-switch"><span class="status-icon" style="color:var(--agenda)"><svg viewBox="0 0 24 24"><path d="M18 15.8A6.8 6.8 0 0 1 8.2 6a7 7 0 1 0 9.8 9.8Z"/><path d="M12 2.5v2M12 19.5v2M4.5 12h2M17.5 12h2"/></svg></span>Evening check-in</span>
            </label>
            <input type="time" id="evening-time" value="${s.evening_time}">
          </div>

          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="streak-enabled" ${s.streak_enabled ? 'checked' : ''}>
              <span class="reminder-switch"><span class="status-icon" style="color:var(--agenda)"><svg viewBox="0 0 24 24"><path d="M12 3.5c2.3 2.8 3.8 4.8 3.8 7.1A4.1 4.1 0 0 1 7.7 14c0-2.4 1.5-4.4 4.3-7.1Z"/><path d="M10.8 14.8c.7 1.7 2.1 2.7 3.9 3.3"/></svg></span>Gentle evening check-in</span>
            </label>
            <input type="time" id="streak-time" value="${s.streak_time}">
          </div>
          <p class="meta">A quiet reminder to choose one small win—or leave space to rest. Your progress is more than a streak.</p>

          <div class="section-label">Agenda reminder (optional)</div>
          <p class="meta">Both reminders use your timezone and require browser notifications. The advance reminder lists pending events on the selected future date.</p>
          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="agenda-enabled" ${s.agenda_enabled ? 'checked' : ''}>
              <span class="reminder-switch">Today's agenda</span>
            </label>
            <input type="time" id="agenda-time" value="${s.agenda_time || '08:00'}" aria-label="Agenda reminder time">
          </div>
          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="agenda-advance-enabled" ${s.agenda_advance_enabled ? 'checked' : ''}>
              <span class="reminder-switch">Advance agenda reminder</span>
            </label>
            <select id="agenda-advance-days-before" aria-label="Days before agenda reminder">
              ${[1, 2, 3, 4, 5, 6, 7].map((days) => `<option value="${days}" ${Number(s.agenda_advance_days_before || 1) === days ? 'selected' : ''}>${days} day${days === 1 ? '' : 's'} before</option>`).join('')}
            </select>
            <input type="time" id="agenda-advance-time" value="${s.agenda_advance_time || '18:00'}" aria-label="Advance agenda reminder time">
          </div>

          <div class="section-label">Smart plan check-ins</div>
          <p class="meta">Gentle reminders about upcoming plans, a one-hour heads-up, how completed moments felt, and optional empty-day nudges.</p>
          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="schedule-two-day-enabled" ${s.schedule_two_day_enabled !== false ? 'checked' : ''}>
              <span class="reminder-switch">Two days before</span>
            </label>
            <input type="time" id="schedule-two-day-time" value="${s.schedule_two_day_time || '18:00'}" aria-label="Two-day agenda reminder time">
          </div>
          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="schedule-one-hour-enabled" ${s.schedule_one_hour_enabled !== false ? 'checked' : ''}>
              <span class="reminder-switch">One hour before</span>
            </label>
            <input type="time" id="schedule-one-hour-time" value="${s.schedule_one_hour_time || '07:00'}" aria-label="One-hour agenda reminder time">
          </div>
          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="schedule-reflection-enabled" ${s.schedule_reflection_enabled !== false ? 'checked' : ''}>
              <span class="reminder-switch">Ask how it felt after</span>
            </label>
            <input type="time" id="schedule-reflection-time" value="${s.schedule_reflection_time || '21:00'}" aria-label="Post-plan reflection reminder time">
          </div>
          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="empty-day-enabled" ${s.empty_day_enabled !== false ? 'checked' : ''}>
              <span class="reminder-switch">Gentle empty-day reminder</span>
            </label>
            <input type="time" id="empty-day-time" value="${s.empty_day_time || '17:30'}" aria-label="Empty-day reminder time">
          </div>

          <div class="section-label">Money alerts (optional)</div>
          <p class="meta">These alerts use your timezone and require a device with notifications enabled. Low-balance alerts also require a monthly allowance; they send at most once per month.</p>
          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="bill-due-enabled" ${s.bill_due_enabled ? 'checked' : ''}>
              <span class="reminder-switch">Bill due reminders</span>
            </label>
            <select id="bill-due-days-before" aria-label="Bill reminder lead time">
              ${[0, 1, 2, 3, 4, 5, 6, 7].map((days) => `<option value="${days}" ${Number(s.bill_due_days_before) === days ? 'selected' : ''}>${days === 0 ? 'On due date' : `${days} day${days === 1 ? '' : 's'} before`}</option>`).join('')}
            </select>
            <input type="time" id="bill-due-time" value="${s.bill_due_time || '08:00'}" aria-label="Bill reminder time">
          </div>
          <div class="reminder-row">
            <label class="toggle-row">
              <input type="checkbox" id="low-balance-enabled" ${s.low_balance_enabled ? 'checked' : ''}>
              <span class="reminder-switch">Low-balance alert</span>
            </label>
            <input type="number" id="low-balance-threshold" min="0" max="9999999999.99" step="0.01" value="${s.low_balance_threshold ?? 0}" aria-label="Low-balance threshold">
            <input type="time" id="low-balance-time" value="${s.low_balance_time || '20:00'}" aria-label="Low-balance alert time">
          </div>

          <button type="submit" class="btn btn-primary btn-block" style="margin-top:16px">Save reminder settings</button>
          <p class="form-success" id="settings-saved"></p>
        </form>
      </div>

      <div class="panel" data-settings="appearance">
        <label class="toggle-row">
          <input type="checkbox" id="theme-toggle" ${document.documentElement.dataset.theme === 'light' ? 'checked' : ''}>
          <span class="reminder-switch"><span class="status-icon" style="color:var(--great)"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"/></svg></span>Light mode</span>
        </label>
        <div class="mobile-nav-preferences">
          <h3>Phone quick-access tabs</h3>
          <p class="meta">Home stays in place. Choose up to three sections for your bottom bar; the rest stay available in More.</p>
          <div class="mobile-nav-options">
            ${window.MobileNav.options.map(({ route, label }) => `
              <label class="mobile-nav-option" for="mobile-nav-${route.slice(1)}">
                <input type="checkbox" id="mobile-nav-${route.slice(1)}" data-mobile-nav-route="${route}" ${selectedMobileNav.has(route) ? 'checked' : ''}>
                <span>${label}</span>
              </label>`).join('')}
          </div>
          <p class="meta" id="mobile-nav-status" aria-live="polite">${selectedMobileNav.size} of 3 selected. Saved on this device.</p>
        </div>
      </div>

      <div class="panel" data-settings="account">
        <div class="profile-picture-row">
          <div class="profile-picture-preview" id="profile-picture-preview" aria-label="Profile picture preview">
            <img id="profile-picture-preview-image" class="${profile.avatar ? '' : 'hidden'}" src="${profile.avatar ? escapeHtml(profile.avatar) : ''}" alt="Profile picture preview">
            <span id="profile-picture-preview-initials" class="${profile.avatar ? 'hidden' : ''}" aria-hidden="true">${escapeHtml((profile.name || profile.email || '?').trim().slice(0, 1).toUpperCase())}</span>
          </div>
          <div class="profile-picture-controls">
            <strong>Profile picture</strong>
            <p class="meta">Choose a JPG, PNG, or WebP image up to 5 MB. It is resized and stored in your private account.</p>
            <input type="file" id="profile-picture-file" class="hidden" accept="image/jpeg,image/png,image/webp">
            <div class="row">
              <button type="button" class="btn btn-ghost btn-sm" id="choose-profile-picture">Choose picture</button>
              <button type="button" class="btn btn-primary btn-sm" id="save-profile-picture" disabled>Save picture</button>
              <button type="button" class="btn btn-ghost btn-sm ${profile.avatar ? '' : 'hidden'}" id="remove-profile-picture">Remove picture</button>
            </div>
            <p class="form-error" id="profile-picture-error" aria-live="polite"></p>
            <p class="form-success" id="profile-picture-saved" aria-live="polite"></p>
          </div>
        </div>
        <form id="profile-form">
          <label>Name<input type="text" id="profile-name" value="${escapeHtml(profile.name || '')}" required maxlength="120"></label>
          <label>Username<input type="text" id="profile-username" value="${escapeHtml(profile.username || '')}" required minlength="3" maxlength="24" pattern="[A-Za-z0-9_]{3,24}" autocomplete="username" aria-describedby="profile-username-help"></label>
          <p class="meta" id="profile-username-help">Your public identity on shared progress cards. Use 3–24 letters, numbers, or underscores. Your email stays private.</p>
          <label>Email<input type="email" id="profile-email" value="${escapeHtml(profile.email || '')}" required></label>
          <p class="form-error" id="profile-error"></p>
          <p class="form-success" id="profile-saved"></p>
          <button type="submit" class="btn btn-primary btn-block" style="margin-top:6px">Save profile</button>
        </form>
      </div>

      <div class="panel" data-settings="scoring">
        <p class="rating-sub" style="margin:0 0 12px">Choose how much each area contributes to your daily score. Treat it as a guide, not a grade; you can leave areas out. Changes recalculate past scores and streaks, while earned milestones stay in your history. At least one area must be included.</p>
        <form id="scoring-form">
          ${scoringAreas.map(([key, label]) => `
            <label class="scoring-preference-row">${label}
              <select id="score-weight-${key}" aria-label="${label} score priority">${weightOptions(scoring[key])}</select>
            </label>`).join('')}
          <p class="form-error" id="scoring-error"></p>
          <p class="form-success" id="scoring-saved" aria-live="polite"></p>
          <button type="submit" class="btn btn-primary btn-block" style="margin-top:8px">Save scoring priorities</button>
        </form>
      </div>

      <div class="panel" data-settings="password">
        <form id="password-form">
          <label>Current password<div class="password-input-wrap"><input type="password" id="pw-current" required autocomplete="current-password"><button type="button" class="password-toggle" data-password-toggle aria-controls="pw-current" aria-label="Show password" aria-pressed="false">Show</button></div></label>
          <label>New password<div class="password-input-wrap"><input type="password" id="pw-new" required minlength="12" autocomplete="new-password"><button type="button" class="password-toggle" data-password-toggle aria-controls="pw-new" aria-label="Show password" aria-pressed="false">Show</button></div></label>
          <p class="form-error" id="password-error"></p>
          <p class="form-success" id="password-saved"></p>
          <button type="submit" class="btn btn-primary btn-block" style="margin-top:6px">Update password</button>
        </form>
      </div>

      <div class="panel" data-settings="data">
        <div class="data-location" id="data-location">
          <strong>${['localhost', '127.0.0.1', '::1', '[::1]'].includes(window.location.hostname) ? 'Stored on this computer' : 'Stored in your online account'}</strong>
          <p class="rating-sub" style="margin:4px 0 12px">${['localhost', '127.0.0.1', '::1', '[::1]'].includes(window.location.hostname)
            ? 'This is the local Windows app. Entries live in the database on this computer and work with no internet. They do not sync with a hosted account or your phone. To move data between them, export a backup from one and import it into the other.'
            : 'This is the hosted app. A complete copy of your account data is stored on this device and refreshed when you connect. Changes made offline wait on this device until the server accepts them. Logging out removes the downloaded copy, but keeps queued changes for your next sign-in. Uninstalling may not clear browser site data; clear it in browser settings if needed. It does not sync with a local Windows app; use export and import to move data between them.'}</p>
        </div>
        <p class="rating-sub" style="margin:0 0 12px">Your account records are stored in this app’s PostgreSQL database; your browser also stores your sign-in session and local display/sharing preferences. Export a JSON copy for backup or moving elsewhere. Account deletion removes your account and its associated records from the database; your hosting provider may retain backups according to its own retention policy.</p>
        <p class="rating-sub"><a href="/privacy.html" target="_blank" rel="noopener">Read the privacy notice</a></p>
        <div class="row">
          <button class="btn btn-ghost" id="export-data" type="button" style="flex:1">Export my data</button>
          <button class="btn btn-ghost" id="import-data" type="button" style="flex:1">Import backup</button>
        </div>
        <input type="file" id="import-file" accept="application/json,.json" class="hidden">
        <p class="form-success" id="import-status" aria-live="polite"></p>
        <div class="section-label">Try sample entries</div>
        <p class="rating-sub">Add example tasks, movement, a meal, an agenda item, a goal, and an expense to explore the app. They affect your dashboard and totals until removed. Removing them deletes only the entries created by this feature.</p>
        <div class="row">
          <button class="btn btn-ghost" id="add-sample-data" type="button" ${sampleData.active || !navigator.onLine ? 'disabled' : ''} style="flex:1">Add sample entries</button>
          <button class="btn btn-ghost" id="remove-sample-data" type="button" ${sampleData.active && navigator.onLine ? '' : 'disabled'} style="flex:1">Remove sample entries</button>
        </div>
        <p class="form-success" id="sample-data-status" aria-live="polite">${sampleData.active
          ? `${sampleData.record_count} example entries are currently loaded.`
          : navigator.onLine ? 'No sample entries are loaded.' : 'Connect to manage sample entries.'}</p>
        <button class="btn btn-danger-outline btn-block" id="clear-local-data" type="button" style="margin-top:8px">Clear local preferences</button>
        <div class="account-delete">
          <div class="section-label">Delete account</div>
          <p class="rating-sub">This permanently deletes your account and logged data. Export a backup first if you may want it later.</p>
          <label>Current password<div class="password-input-wrap"><input type="password" id="delete-password" autocomplete="current-password"><button type="button" class="password-toggle" data-password-toggle aria-controls="delete-password" aria-label="Show password" aria-pressed="false">Show</button></div></label>
          <label>Type DELETE to confirm<input type="text" id="delete-confirmation" autocomplete="off"></label>
          <p class="form-error" id="delete-error"></p>
          <button class="btn btn-danger-outline btn-block" id="delete-account" type="button">Permanently delete my account</button>
        </div>
      </div>

      <div class="panel" data-settings="sharing">
        <label class="toggle-row">
          <input type="checkbox" id="sharing-toggle" ${localStorage.getItem('selfup_sharing_enabled') !== 'false' ? 'checked' : ''}>
          <span class="reminder-switch"><span class="status-icon" style="color:var(--money)"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 11 7.6-4.7M8.2 13l7.6 4.7"/></svg></span>Allow achievement sharing</span>
        </label>
        <p class="rating-sub" style="margin:8px 0 0">When disabled, the dashboard keeps your progress private and hides sharing actions.</p>
      </div>

      <div class="panel" data-settings="security">
        <div class="section-label">Security activity</div>
        <p class="meta">Recent private account events.</p>
        ${auditEvents.length ? auditEvents.slice(0, 8).map((event) => `
          <div class="list-item">
            <div class="grow">
              <div class="title">${escapeHtml(event.action.replaceAll('_', ' '))}</div>
              <div class="meta">${escapeHtml(new Date(event.created_at).toLocaleString())}</div>
            </div>
          </div>`).join('') : '<p class="rating-sub">No recent account activity.</p>'}
        <button type="button" class="btn btn-ghost btn-block" id="logout-other-sessions">Log out other devices</button>
      </div>

      <div class="panel card-source">
        <button class="btn btn-ghost btn-block" id="settings-logout" type="button">Log out</button>
      </div>
    `;
  }

  function wire(el, settings) {
    const calendarUrl = el.querySelector('#calendar-subscription-url');
    const loadCalendarSubscription = async () => {
      try {
        const result = await Api.get('/calendar/subscription');
        if (calendarUrl) calendarUrl.value = result.subscription ? result.subscription.feedUrl : '';
      } catch {}
    };
    loadCalendarSubscription();
    el.querySelector('#create-calendar-subscription')?.addEventListener('click', async (event) => {
      event.currentTarget.disabled = true;
      try {
        const result = await Api.post('/calendar/subscription', {});
        calendarUrl.value = result.feedUrl;
        UI.toast('Calendar subscription created.', { kind: 'win' });
      } catch (error) {
        UI.alert(error.message);
      } finally { event.currentTarget.disabled = false; }
    });
    el.querySelector('#revoke-calendar-subscription')?.addEventListener('click', async (event) => {
      event.currentTarget.disabled = true;
      try {
        await Api.del('/calendar/subscription');
        calendarUrl.value = '';
        UI.toast('Calendar subscription revoked.');
      } catch (error) {
        UI.alert(error.message);
      } finally { event.currentTarget.disabled = false; }
    });

    el.querySelector('#create-accountability-group')?.addEventListener('click', async () => {
      const name = el.querySelector('#accountability-group-name').value.trim();
      const status = el.querySelector('#accountability-status');
      try {
        const group = await Api.post('/accountability', { name });
        status.textContent = `Group created. Invite code: ${group.invite_code}`;
      } catch (error) { UI.alert(error.message); }
    });
    el.querySelector('#join-accountability-group')?.addEventListener('click', async () => {
      const code = el.querySelector('#accountability-join-code').value.trim();
      const status = el.querySelector('#accountability-status');
      try {
        const group = await Api.post('/accountability/join', { invite_code: code });
        status.textContent = `Joined ${group.name}.`;
      } catch (error) { UI.alert(error.message); }
    });

    el.querySelector('#add-recurring-income')?.addEventListener('click', async () => {
      const title = el.querySelector('#recurring-income-title').value.trim();
      const amount = el.querySelector('#recurring-income-amount').value;
      const dueDay = el.querySelector('#recurring-income-day').value;
      const status = el.querySelector('#recurring-income-status');
      try {
        await Api.post('/recurring-income', { title, amount, due_day: Number(dueDay), status: 'active' });
        el.querySelector('#recurring-income-title').value = '';
        el.querySelector('#recurring-income-amount').value = '';
        el.querySelector('#recurring-income-day').value = '';
        status.textContent = 'Recurring income added.';
      } catch (error) { UI.alert(error.message); }
    });

    const offlineStatus = el.querySelector('#offline-copy-status');
    const prepareOfflineButton = el.querySelector('#prepare-offline-copy');
    if (prepareOfflineButton) {
      prepareOfflineButton.addEventListener('click', async () => {
        prepareOfflineButton.disabled = true;
        prepareOfflineButton.textContent = 'Preparing…';
        offlineStatus.textContent = 'Downloading and saving this account for offline use…';
        try {
          const result = await Api.refreshLocalCopy();
          if (result.synced) {
            offlineStatus.textContent = `Offline copy ready. Saved ${new Date(result.savedAt).toLocaleString()}.`;
            const lastSync = el.querySelector('#settings-last-sync');
            if (lastSync) lastSync.textContent = `Last successful account connection on this device: ${new Date(Api.lastSyncTime()).toLocaleString()}.`;
          } else if (result.offline) {
            offlineStatus.textContent = 'You are offline. Connect once, then prepare the copy.';
          } else {
            offlineStatus.textContent = 'The account copy could not be refreshed. Try again while connected.';
          }
        } catch (error) {
          offlineStatus.textContent = error.message || 'Could not prepare the offline copy.';
        } finally {
          prepareOfflineButton.disabled = false;
          prepareOfflineButton.textContent = 'Prepare offline copy';
        }
      });
    }

    const installButton = el.querySelector('#install-small-wins');
    if (installButton) {
      if (typeof Install !== 'undefined' && Install.isStandalone()) {
        installButton.disabled = true;
        installButton.textContent = 'App installed';
      }
      installButton.addEventListener('click', async () => {
        if (typeof Install !== 'undefined' && Install.canInstall()) {
          await Install.prompt();
          return;
        }
        if (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
          UI.alert('In Safari, tap Share, then Add to Home Screen.');
        } else {
          UI.alert('Open this site in Chrome or Edge, then choose Install app or Add to Home screen from the browser menu.');
        }
      });
    }

    const pushToggle = el.querySelector('#push-toggle');
    if (pushToggle) {
      pushToggle.addEventListener('click', async () => {
        const errEl = el.querySelector('#push-error');
        errEl.textContent = '';
        pushToggle.disabled = true;
        try {
          if (pushToggle.textContent.trim() === 'Enable') {
            await Push.enable();
          } else {
            await Push.disable();
          }
          render(el);
        } catch (e) {
          errEl.textContent = e.message;
          pushToggle.disabled = false;
        }
      });
    }

    const testBtn = el.querySelector('#push-test');
    if (testBtn) {
      testBtn.addEventListener('click', async () => {
        const errEl = el.querySelector('#push-error');
        errEl.textContent = '';
        testBtn.disabled = true;
        testBtn.textContent = 'Sending…';
        try {
          await Api.post('/notifications/test', {});
          testBtn.textContent = 'Sent — check your phone';
        } catch (e) {
          errEl.textContent = e.message;
          testBtn.textContent = 'Send test notification';
        } finally {
          testBtn.disabled = false;
        }
      });
    }

    el.querySelector('#settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const savedEl = el.querySelector('#settings-saved');
      try {
        const updated = await Api.put('/notifications/settings', {
          timezone: el.querySelector('#tz-input').value,
          smart_enabled: el.querySelector('#smart-enabled').checked,
          morning_enabled: el.querySelector('#morning-enabled').checked,
          morning_time: el.querySelector('#morning-time').value,
          evening_enabled: el.querySelector('#evening-enabled').checked,
          evening_time: el.querySelector('#evening-time').value,
          streak_enabled: el.querySelector('#streak-enabled').checked,
          streak_time: el.querySelector('#streak-time').value,
          agenda_enabled: el.querySelector('#agenda-enabled').checked,
          agenda_time: el.querySelector('#agenda-time').value,
          agenda_advance_enabled: el.querySelector('#agenda-advance-enabled').checked,
          agenda_advance_days_before: Number(el.querySelector('#agenda-advance-days-before').value),
          agenda_advance_time: el.querySelector('#agenda-advance-time').value,
          schedule_two_day_enabled: el.querySelector('#schedule-two-day-enabled').checked,
          schedule_two_day_time: el.querySelector('#schedule-two-day-time').value,
          schedule_one_hour_enabled: el.querySelector('#schedule-one-hour-enabled').checked,
          schedule_one_hour_time: el.querySelector('#schedule-one-hour-time').value,
          schedule_reflection_enabled: el.querySelector('#schedule-reflection-enabled').checked,
          schedule_reflection_time: el.querySelector('#schedule-reflection-time').value,
          empty_day_enabled: el.querySelector('#empty-day-enabled').checked,
          empty_day_time: el.querySelector('#empty-day-time').value,
          bill_due_enabled: el.querySelector('#bill-due-enabled').checked,
          bill_due_days_before: Number(el.querySelector('#bill-due-days-before').value),
          bill_due_time: el.querySelector('#bill-due-time').value,
          low_balance_enabled: el.querySelector('#low-balance-enabled').checked,
          low_balance_threshold: Number(el.querySelector('#low-balance-threshold').value),
          low_balance_time: el.querySelector('#low-balance-time').value,
        });
        savedEl.textContent = 'Saved.';
        setTimeout(() => { savedEl.textContent = ''; }, 2500);
      } catch (err) {
        savedEl.textContent = err.message;
      }
    });

    el.querySelector('#logout-other-sessions')?.addEventListener('click', async () => {
      if (!await UI.confirm('Log out every other device and browser? This device will stay signed in.')) return;
      try {
        const result = await Api.post('/auth/logout-other-sessions', {});
        Api.setSession(result.token, result.user);
        UI.toast('Other devices have been logged out.', { kind: 'win' });
        render(el);
      } catch (error) {
        UI.alert(error.message);
      }
    });

    el.querySelector('#settings-logout').addEventListener('click', () => {
      document.getElementById('logout-btn').click();
    });

    el.querySelector('#theme-toggle').addEventListener('change', (e) => {
      const theme = e.target.checked ? 'light' : 'dark';
      document.documentElement.dataset.theme = theme;
      localStorage.setItem('selfup_theme', theme);
    });

    const mobileNavInputs = [...el.querySelectorAll('[data-mobile-nav-route]')];
    const mobileNavStatus = el.querySelector('#mobile-nav-status');
    mobileNavInputs.forEach((input) => {
      input.addEventListener('change', () => {
        const selected = mobileNavInputs
          .filter((option) => option.checked)
          .map((option) => option.dataset.mobileNavRoute);
        if (selected.length > 3) {
          input.checked = false;
          mobileNavStatus.textContent = 'Choose up to three sections. Your tabs have not changed.';
          return;
        }
        try {
          window.MobileNav.setSelected(selected);
          mobileNavStatus.textContent = `${selected.length} of 3 selected. Saved on this device.`;
        } catch (error) {
          input.checked = !input.checked;
          mobileNavStatus.textContent = error.message;
        }
      });
    });

    el.querySelector('#sharing-toggle').addEventListener('change', (e) => {
      localStorage.setItem('selfup_sharing_enabled', String(e.target.checked));
    });

    el.querySelector('#clear-local-data').addEventListener('click', async () => {
      if (!await UI.confirm('Clear local theme, sharing, and planning preferences? Your server data will remain safe.')) return;
      ['selfup_theme', 'selfup_sharing_enabled', 'selfup_next_week_focus', 'selfup_mobile_shortcuts'].forEach((key) => localStorage.removeItem(key));
      window.MobileNav.reset();
      UI.alert('Local preferences cleared.');
      render(el);
    });

    el.querySelector('#scoring-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const error = el.querySelector('#scoring-error');
      const saved = el.querySelector('#scoring-saved');
      error.textContent = '';
      saved.textContent = '';
      const preferences = Object.fromEntries(['tasks', 'workouts', 'diet', 'schedule', 'money']
        .map((key) => [key, Number(el.querySelector(`#score-weight-${key}`).value)]));
      try {
        await Api.put('/preferences/scoring', preferences);
        saved.textContent = 'Scoring priorities saved.';
        refreshXp();
        setTimeout(() => { if (saved.isConnected) saved.textContent = ''; }, 2500);
      } catch (err) {
        error.textContent = err.message;
      }
    });

    el.querySelector('#delete-account').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      const password = el.querySelector('#delete-password').value;
      const confirmation = el.querySelector('#delete-confirmation').value.trim();
      const error = el.querySelector('#delete-error');
      error.textContent = '';
      if (!password || confirmation !== 'DELETE') {
        error.textContent = 'Enter your current password and type DELETE exactly.';
        return;
      }
      if (!await UI.confirm('This permanently deletes your account and all associated data. Continue?')) return;
      button.disabled = true;
      try {
        await Api.post('/auth/delete-account', { password, confirmation });
        ['selfup_sharing_enabled', 'selfup_onboarded', `selfup_onboarded_${(Api.getUser() || {}).id}`]
          .forEach((key) => localStorage.removeItem(key));
        const briefKeys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
          .filter((key) => key && key.startsWith('selfup_daily_brief_'));
        briefKeys.forEach((key) => localStorage.removeItem(key));
        Api.clearSession();
        document.getElementById('logout-btn').click();
      } catch (err) {
        error.textContent = err.message;
        button.disabled = false;
      }
    });

    const pictureInput = el.querySelector('#profile-picture-file');
    const pictureImage = el.querySelector('#profile-picture-preview-image');
    const pictureInitials = el.querySelector('#profile-picture-preview-initials');
    const savePictureButton = el.querySelector('#save-profile-picture');
    const removePictureButton = el.querySelector('#remove-profile-picture');
    const pictureError = el.querySelector('#profile-picture-error');
    const pictureSaved = el.querySelector('#profile-picture-saved');
    let pendingAvatar;

    el.querySelector('#choose-profile-picture').addEventListener('click', () => pictureInput.click());
    pictureInput.addEventListener('change', async () => {
      const file = pictureInput.files[0];
      if (!file) return;
      pictureError.textContent = '';
      pictureSaved.textContent = '';
      pendingAvatar = undefined;
      savePictureButton.disabled = true;
      try {
        pendingAvatar = await resizeProfilePicture(file);
        pictureImage.src = pendingAvatar;
        pictureImage.classList.remove('hidden');
        pictureInitials.classList.add('hidden');
        savePictureButton.disabled = false;
      } catch (error) {
        pictureError.textContent = error.message;
      } finally {
        pictureInput.value = '';
      }
    });

    savePictureButton.addEventListener('click', async () => {
      if (!pendingAvatar) return;
      savePictureButton.disabled = true;
      pictureError.textContent = '';
      pictureSaved.textContent = '';
      try {
        const updated = await Api.patch('/auth/me', { avatar: pendingAvatar });
        const user = Api.getUser();
        Api.setSession(Api.getToken(), { ...user, ...updated });
        if (window.renderProfileAvatar) window.renderProfileAvatar(updated);
        window.dispatchEvent(new CustomEvent('selfup:profile-updated', { detail: { profile: updated } }));
        pendingAvatar = undefined;
        removePictureButton.classList.remove('hidden');
        pictureSaved.textContent = 'Profile picture saved.';
      } catch (error) {
        pictureError.textContent = error.message;
        savePictureButton.disabled = false;
      }
    });

    removePictureButton.addEventListener('click', async () => {
      removePictureButton.disabled = true;
      pictureError.textContent = '';
      pictureSaved.textContent = '';
      try {
        const updated = await Api.patch('/auth/me', { avatar: null });
        const user = Api.getUser();
        Api.setSession(Api.getToken(), { ...user, ...updated });
        if (window.renderProfileAvatar) window.renderProfileAvatar(updated);
        window.dispatchEvent(new CustomEvent('selfup:profile-updated', { detail: { profile: updated } }));
        pendingAvatar = undefined;
        savePictureButton.disabled = true;
        pictureImage.removeAttribute('src');
        pictureImage.classList.add('hidden');
        pictureInitials.textContent = (updated.name || updated.email || '?').trim().slice(0, 1).toUpperCase();
        pictureInitials.classList.remove('hidden');
        removePictureButton.classList.add('hidden');
        pictureSaved.textContent = 'Profile picture removed.';
      } catch (error) {
        pictureError.textContent = error.message;
      } finally {
        removePictureButton.disabled = false;
      }
    });

    el.querySelector('#profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = el.querySelector('#profile-error');
      const savedEl = el.querySelector('#profile-saved');
      errEl.textContent = '';
      savedEl.textContent = '';
      try {
        const updated = await Api.patch('/auth/me', {
          name: el.querySelector('#profile-name').value.trim(),
          username: el.querySelector('#profile-username').value.trim().toLowerCase(),
          email: el.querySelector('#profile-email').value.trim(),
        });
        const user = Api.getUser();
        Api.setSession(Api.getToken(), { ...user, ...updated });
        if (window.renderProfileAvatar) window.renderProfileAvatar(updated);
        window.dispatchEvent(new CustomEvent('selfup:profile-updated', { detail: { profile: updated } }));
        savedEl.textContent = 'Saved.';
        setTimeout(() => { savedEl.textContent = ''; }, 2500);
      } catch (err) {
        errEl.textContent = err.message;
      }
    });

    el.querySelector('#password-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = el.querySelector('#password-error');
      const savedEl = el.querySelector('#password-saved');
      errEl.textContent = '';
      savedEl.textContent = '';
      try {
        const session = await Api.post('/auth/change-password', {
          currentPassword: el.querySelector('#pw-current').value,
          newPassword: el.querySelector('#pw-new').value,
        });
        Api.setSession(session.token, session.user);
        el.querySelector('#password-form').reset();
        savedEl.textContent = 'Password updated.';
        setTimeout(() => { savedEl.textContent = ''; }, 2500);
      } catch (err) {
        errEl.textContent = err.message;
      }

    });

    el.querySelector('#export-data').addEventListener('click', async () => {
      const btn = el.querySelector('#export-data');
      btn.disabled = true;
      btn.textContent = 'Preparing…';
      try {
        const data = await Api.get('/export');
        const passphrase = await UI.passwordPrompt(
          'Encrypt your backup',
          'Use at least 12 characters. Keep this passphrase safe; it cannot be recovered.'
        );
        if (passphrase === null) return;
        const confirmation = await UI.passwordPrompt('Confirm backup passphrase', 'Enter the same passphrase again.');
        if (confirmation === null) return;
        if (passphrase !== confirmation) throw new Error('The passphrases do not match.');
        const encrypted = await BackupCrypto.encrypt(data, passphrase);
        const blob = new Blob([JSON.stringify(encrypted, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `small-wins-encrypted-backup-${DateUtil.today()}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err) {
        UI.alert(err.message || 'Could not create an encrypted backup.');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Export my data';
      }
    });

    el.querySelector('#import-data').addEventListener('click', () => el.querySelector('#import-file').click());
    el.querySelector('#import-file').addEventListener('change', async (event) => {
      const file = event.target.files[0];
      if (!file) return;
      const status = el.querySelector('#import-status');
      status.className = 'form-success';
      status.textContent = '';
      try {
        let data;
        try { data = JSON.parse(await file.text()); } catch { throw new Error('That file isn\u2019t valid JSON.'); }
        if (BackupCrypto.isEncrypted(data)) {
          const passphrase = await UI.passwordPrompt('Decrypt backup', 'Enter the passphrase used when this backup was created.');
          if (passphrase === null) return;
          data = await BackupCrypto.decrypt(data, passphrase);
        }
        const preview = await Api.post('/export/import/preview', data);
        const categoryLines = Object.entries(preview.counts)
          .filter(([, count]) => count.toImport || count.toOverwrite || count.alreadyPresent || count.unreadable)
          .map(([key, count]) => `${key.replace(/_/g, ' ')}: ${count.toImport} new, ${count.toOverwrite} updated, ${count.alreadyPresent} already present, ${count.unreadable} unreadable`);
        const summary = [
          `New entries: ${preview.totals.toImport}`,
          `Existing budget values to replace: ${preview.totals.toOverwrite}`,
          `Already present: ${preview.totals.alreadyPresent}`,
          `Unreadable: ${preview.totals.unreadable}`,
          '',
          ...categoryLines,
          '',
          'Continue with this additive merge?',
        ].join('\n');
        if (!await UI.confirm(summary)) return;
        const result = await Api.post('/export/import', data);
        const overwritten = result.overwritten || 0;
        status.textContent = result.total || overwritten
          ? `Added ${result.total} new ${result.total === 1 ? 'entry' : 'entries'} and updated ${overwritten} budget${overwritten === 1 ? '' : 's'}${result.skipped ? ` (${result.skipped} already present or unreadable, skipped)` : ''}.`
          : 'Nothing new to import \u2014 everything in that file is already in your account.';
        if (result.total) { refreshXp(); setTimeout(() => render(el), 1200); }
      } catch (error) {
        status.className = 'form-error';
        status.textContent = error.message || 'Import failed.';
      } finally {
        event.target.value = '';
      }
    });

    el.querySelector('#add-sample-data').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      if (!await UI.confirm('Add sample entries to this account? They will affect your dashboard, statistics, and money totals until you remove them.')) return;
      button.disabled = true;
      const status = el.querySelector('#sample-data-status');
      status.className = 'form-success';
      status.textContent = 'Adding sample entries…';
      try {
        await Api.post('/sample-data', {});
        UI.toast('Sample entries added. You can remove them from Settings.', { kind: 'win' });
        refreshXp();
        await render(el);
      } catch (error) {
        status.className = 'form-error';
        status.textContent = error.message || 'Could not add sample entries.';
        button.disabled = false;
      }
    });

    el.querySelector('#remove-sample-data').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      if (!await UI.confirm('Remove the sample entries created by this feature? Your other entries will not be changed.')) return;
      button.disabled = true;
      const status = el.querySelector('#sample-data-status');
      status.className = 'form-success';
      status.textContent = 'Removing sample entries…';
      try {
        const result = await Api.del('/sample-data');
        UI.toast(`Removed ${result.removed} sample ${result.removed === 1 ? 'entry' : 'entries'}.`);
        refreshXp();
        await render(el);
      } catch (error) {
        status.className = 'form-error';
        status.textContent = error.message || 'Could not remove sample entries.';
        button.disabled = false;
      }
    });
  }

  async function resizeProfilePicture(file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('Choose a JPG, PNG, or WebP image.');
    }
    if (file.size > 5 * 1024 * 1024) throw new Error('Choose an image smaller than 5 MB.');

    let bitmap;
    let objectUrl;
    try {
      if (typeof createImageBitmap === 'function') {
        bitmap = await createImageBitmap(file);
      } else {
        objectUrl = URL.createObjectURL(file);
        bitmap = await new Promise((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = () => reject(new Error('Could not decode image.'));
          image.src = objectUrl;
        });
      }
      const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not process this image in your browser.');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.68, 0.55]) {
        const data = canvas.toDataURL('image/jpeg', quality);
        if ((data.length - 'data:image/jpeg;base64,'.length) * 0.75 <= 256 * 1024) return data;
      }
      throw new Error('This image could not be reduced enough. Try a simpler image.');
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Could not process')) throw error;
      if (error instanceof Error && error.message.startsWith('This image')) throw error;
      throw new Error('Could not read this image. Try a different JPG, PNG, or WebP file.');
    } finally {
      if (bitmap && typeof bitmap.close === 'function') bitmap.close();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  }

  return { render };
})();
