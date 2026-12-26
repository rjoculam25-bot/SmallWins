const { test, expect } = require('@playwright/test');
const crypto = require('crypto');
const { pool } = require('../../db');

const testEmails = new Set();

async function setUniqueClientIp(context) {
  const clientIp = `198.51.100.${crypto.randomInt(1, 255)}`;
  await context.setExtraHTTPHeaders({ 'X-Forwarded-For': clientIp });
}

test.afterEach(async () => {
  if (testEmails.size) {
    await pool.query('DELETE FROM users WHERE email = ANY($1)', [[...testEmails]]);
    testEmails.clear();
  }
});

test.afterAll(async () => {
  await pool.end();
});

// Cards open each section; this answers the three task questions.
const openCard = (page, id) => page.locator(`[data-card="${id}"]`).click();
const nextStep = (page) => page.getByRole('button', { name: 'Next', exact: true }).click();
async function finishTask(page, form, title) {
  await form.locator('input[type="text"]').fill(title);
  await nextStep(page);
  await nextStep(page);
  await form.getByRole('button', { name: 'Add task' }).click();
}

test('password fields can be shown and hidden on authentication forms', async ({ page }) => {
  await page.goto('/');
  const loginPassword = page.locator('#login-password');
  await expect(loginPassword).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).first().click();
  await expect(loginPassword).toHaveAttribute('type', 'text');
  await expect(page.getByRole('button', { name: 'Hide password' }).first()).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Hide password' }).first().click();
  await expect(loginPassword).toHaveAttribute('type', 'password');

  await page.getByRole('link', { name: 'Create one' }).click();
  const signupPassword = page.locator('#signup-password');
  await page.getByRole('button', { name: 'Show password' }).last().click();
  await expect(signupPassword).toHaveAttribute('type', 'text');
});

test('profile picture is saved and visible across every app tab', async ({ page }) => {
  const suffix = crypto.randomUUID();
  const email = `avatar-${suffix}@example.test`;
  testEmails.add(email);
  await setUniqueClientIp(page.context());
  await page.goto('/');
  await page.getByRole('link', { name: 'Create one' }).click();
  await page.locator('#signup-name').fill('Avatar test');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('avatar-test-password-long-enough');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('#main-screen')).toBeVisible();
  await page.goto('/#/settings');
  await openCard(page, 'account');
  const imageBuffer = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    const context = canvas.getContext('2d');
    context.fillStyle = '#e8b54d';
    context.fillRect(0, 0, 2, 2);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');
  await page.locator('#profile-picture-file').setInputFiles({
    name: 'avatar.png',
    mimeType: 'image/png',
    buffer: imageBuffer,
  });
  await expect(page.getByRole('button', { name: 'Save picture' })).toBeEnabled();
  await page.getByRole('button', { name: 'Save picture' }).click();
  const profileImage = page.locator('#profile-avatar-image');
  await expect(profileImage).toBeVisible();
  await expect(profileImage).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
  const backup = await page.evaluate(() => Api.get('/export'));
  expect(backup.account.username).toMatch(/^avatar_test_[a-f0-9]+$/);
  expect(backup.account.avatar).toMatch(/^data:image\/jpeg;base64,/);
  const invalidAvatarError = await page.evaluate(async () => {
    try {
      await Api.patch('/auth/me', { avatar: 'data:image/svg+xml;base64,PHN2Zy8+' });
      return '';
    } catch (error) {
      return error.message;
    }
  });
  expect(invalidAvatarError).toBe('Profile picture must be a JPEG image no larger than 256 KB.');

  await page.reload();
  await expect(profileImage).toBeVisible();
  await page.locator('.desktop-sidebar a[data-route="/"]').click();
  await openCard(page, 'share');
  await expect(page.locator('#share-preview canvas')).toBeVisible();
  const pdfPopupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Save as PDF' }).click();
  const pdfPage = await pdfPopupPromise;
  await expect(pdfPage.locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect(pdfPage.locator('img')).toHaveAttribute('alt', /Avatar/);
  await pdfPage.close();
  await page.locator('.as-sheet .sheet-close').click();
  for (const route of ['#/', '#/tasks', '#/money', '#/body', '#/schedule', '#/stats', '#/goals']) {
    await page.locator(`.desktop-sidebar a[data-route="${route.slice(1)}"]`).click();
    await expect(profileImage).toBeVisible();
  }

  await page.goto('/#/settings');
  await openCard(page, 'account');
  await page.getByRole('button', { name: 'Remove picture' }).click();
  await expect(profileImage).toBeHidden();
  await expect(page.locator('#profile-avatar-initials')).toBeVisible();
});

test('advance agenda reminders can be configured from Settings', async ({ page }) => {
  const email = `agenda-reminder-${crypto.randomUUID()}@example.test`;
  testEmails.add(email);
  await setUniqueClientIp(page.context());
  await page.goto('/');
  await page.getByRole('link', { name: 'Create one' }).click();
  await page.locator('#signup-name').fill('Agenda reminder test');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('agenda-reminder-test-password-long-enough');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('#main-screen')).toBeVisible();

  await page.goto('/#/settings');
  await openCard(page, 'reminders');
  await page.locator('#agenda-advance-enabled').check();
  await page.locator('#agenda-advance-days-before').selectOption('3');
  await page.locator('#agenda-advance-time').fill('19:15');
  await page.getByRole('button', { name: 'Save reminder settings' }).click();
  await expect(page.locator('#settings-saved')).toHaveText('Saved.');

  const { settings } = await page.evaluate(() => Api.get('/notifications/settings'));
  expect(settings.agenda_advance_enabled).toBe(true);
  expect(settings.agenda_advance_days_before).toBe(3);
  expect(settings.agenda_advance_time).toBe('19:15');
});

test('dashboard shows daily priorities and prioritizes every upcoming event', async ({ page }) => {
  const suffix = crypto.randomUUID();
  const email = `upcoming-${suffix}@example.test`;
  testEmails.add(email);
  await setUniqueClientIp(page.context());
  await page.goto('/');
  await page.getByRole('link', { name: 'Create one' }).click();
  await page.locator('#signup-name').fill('Upcoming test');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('upcoming-test-password-long-enough');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('#main-screen')).toBeVisible();
  await expect(page.locator('.dashboard-date-controls .greeting h2')).toBeVisible();
  await expect(page.locator('.dashboard-date-controls .greeting p')).toContainText('Small steps add up over time');
  await expect(page.locator('.score-hero .rating-label')).toHaveText('A fresh start');
  const dailyStats = page.locator('.dashboard-date-content .stat-grid');
  await expect(dailyStats).toBeVisible();
  await expect(dailyStats.locator('.stat-card')).toHaveCount(4);
  await expect(dailyStats).toContainText('Tasks');
  await expect(dailyStats).toContainText('Money spent');
  await expect(dailyStats).toContainText('Body & meals');
  await expect(dailyStats).toContainText('Agenda');
  await openCard(page, 'start');
  await page.locator('[data-skip-onboarding]').click();
  await expect(page.locator('.home-next-step')).toContainText('Start with one small win');
  await expect(page.locator('.home-next-actions a')).toHaveCount(2);

  const { nearDate, farDate } = await page.evaluate(() => ({
    nearDate: DateUtil.addDays(DateUtil.today(), 1),
    farDate: DateUtil.addDays(DateUtil.today(), 12),
  }));
  await page.evaluate(async ({ nearDate, farDate }) => {
    await Api.post('/schedule', { item_date: farDate, title: 'Later appointment', start_time: '10:00' });
    await Api.post('/schedule', { item_date: nearDate, title: 'Sooner late appointment', start_time: '10:00' });
    await Api.post('/schedule', { item_date: nearDate, title: 'Sooner appointment', start_time: '08:00' });
  }, { nearDate, farDate });
  await page.reload();
  await page.locator('.desktop-sidebar a[data-route="/"]').click();
  const upcomingItems = page.locator('.upcoming-event');
  await expect(upcomingItems).toHaveCount(3);
  await expect(upcomingItems.nth(0)).toContainText('Sooner appointment');
  await expect(upcomingItems.nth(0)).toContainText('NEXT');
  await expect(upcomingItems.nth(1)).toContainText('Sooner late appointment');
  await expect(upcomingItems.nth(2)).toContainText('Later appointment');
  await upcomingItems.nth(0).click();
  await expect(page.locator('#schedule-date')).toHaveValue(nearDate);
});

test('quick add clearly labels task and expense fields and saves them', async ({ page }) => {
  const suffix = crypto.randomUUID();
  const email = `quick-add-${suffix}@example.test`;
  testEmails.add(email);
  await setUniqueClientIp(page.context());
  // Quick add picks Morning or Afternoon from the clock, so pin it to the morning.
  const morning = new Date();
  morning.setHours(9, 0, 0, 0);
  await page.clock.setFixedTime(morning);
  await page.goto('/');
  await page.getByRole('link', { name: 'Create one' }).click();
  await page.locator('#signup-name').fill('Quick add test');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('quick-add-test-password-long-enough');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('#main-screen')).toBeVisible();

  await page.getByRole('button', { name: 'Quick add' }).click();
  const picker = page.getByRole('dialog', { name: 'What would you like to add?' });
  await expect(picker).toContainText(`For ${await page.evaluate(() => DateUtil.label(AppState.date))}`);
  await expect(picker.locator('[data-add-kind]')).toHaveCount(6);
  await picker.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const taskName = `Quick task ${suffix}`;
  await page.getByRole('button', { name: 'Quick add' }).click();
  await picker.getByRole('button', { name: 'Task' }).click();
  const taskDialog = page.getByRole('dialog', { name: 'Morning task' });
  await taskDialog.getByRole('button', { name: 'Take a short walk' }).click();
  await expect(taskDialog).toContainText('Step 2 of 3');
  await taskDialog.getByRole('button', { name: 'Back' }).click();
  await finishTask(page, taskDialog, taskName);
  await expect(page.locator('.list-item .title').filter({ hasText: taskName })).toBeVisible();

  await page.getByRole('button', { name: 'Quick add' }).click();
  await picker.getByRole('button', { name: 'Goal' }).click();
  await expect(page.getByRole('dialog', { name: 'Add daily goal' })).toBeVisible();
});

test('refreshing the current page does not replay its route animation', async ({ page }) => {
  const email = `motion-${crypto.randomUUID()}@example.test`;
  testEmails.add(email);
  await setUniqueClientIp(page.context());
  await page.goto('/');
  await page.getByRole('link', { name: 'Create one' }).click();
  await page.locator('#signup-name').fill('Motion test');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('motion-test-password-long-enough');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('.dashboard-date-controls .greeting h2')).toBeVisible();
  await expect(page.locator('#content')).not.toHaveClass(/route-enter/);

  const replayedRouteAnimation = await page.evaluate(() => new Promise((resolve) => {
    const content = document.getElementById('content');
    let replayed = false;
    const observer = new MutationObserver((records) => {
      if (content.classList.contains('route-enter')) replayed = true;
      if (records.some((record) => record.type === 'childList')) {
        observer.disconnect();
        resolve(replayed);
      }
    });
    observer.observe(content, { attributes: true, attributeFilter: ['class'], childList: true });
    window.renderRoute();
    setTimeout(() => {
      observer.disconnect();
      resolve(replayed);
    }, 3000);
  }));
  expect(replayedRouteAnimation).toBe(false);
});

test('reduced-motion preference limits animations to one brief pass', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const motion = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.className = 'skeleton';
    document.body.appendChild(probe);
    const styles = getComputedStyle(probe);
    const result = { duration: styles.animationDuration, iterations: styles.animationIterationCount };
    probe.remove();
    return result;
  });
  expect(Number.parseFloat(motion.duration)).toBeLessThan(0.001);
  expect(motion.iterations).toBe('1');
});

test('new user can sign up, add a task, and keep it after reload', async ({ page }) => {
  const suffix = crypto.randomUUID();
  const email = `browser-${suffix}@example.test`;
  testEmails.add(email);
  await setUniqueClientIp(page.context());
  await page.goto('/');
  await page.getByRole('link', { name: 'Create one' }).click();
  await page.locator('#signup-name').fill('Browser test');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('browser-test-password-long-enough');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('#main-screen')).toBeVisible();
  await page.waitForLoadState('networkidle');

  await page.locator('.desktop-sidebar a[data-route="/tasks"]').click();
  await page.waitForLoadState('networkidle');
  const taskName = `Browser task ${suffix}`;
  await openCard(page, 'am');
  const form = page.locator('form[data-add="AM"]');
  await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, value: false }));
  await finishTask(page, form, taskName);
  await expect(page.locator('.list-item .title').filter({ hasText: taskName })).toBeVisible();
  expect(await page.evaluate(() => Api.queueCount())).toBe(0);

  await page.reload();
  await page.locator('.desktop-sidebar a[data-route="/tasks"]').click();
  await expect(page.locator('.list-item .title').filter({ hasText: taskName })).toBeVisible();

  await page.locator('.desktop-sidebar a[data-route="/schedule"]').click();
  const agendaTitle = `Browser agenda ${suffix}`;
  await openCard(page, 'add');
  const agendaForm = page.locator('#sched-form');
  await expect(agendaForm).toBeVisible();
  await agendaForm.locator('#s-title').fill(agendaTitle);
  await nextStep(page);
  await nextStep(page);
  await agendaForm.getByRole('button', { name: 'Save agenda item' }).click();
  await expect(page.locator('.agenda-item').filter({ hasText: agendaTitle })).toBeVisible();

  const overdueTask = `Carry-over ${suffix}`;
  const overdueDate = await page.evaluate(() => DateUtil.addDays(DateUtil.today(), -1));
  await page.evaluate(({ title, date }) => Api.post('/tasks', {
    task_date: date, period: 'AM', title, points: 10,
  }), { title: overdueTask, date: overdueDate });
  await page.evaluate((date) => { AppState.date = date; }, overdueDate);
  await page.getByRole('link', { name: /Goals/ }).click();
  await openCard(page, 'plan');
  const weekPlanForm = page.locator('#week-plan-form');
  await weekPlanForm.locator('#week-focus').fill('Make room for recovery');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await weekPlanForm.locator('.rest-day-planner summary').click();
  await weekPlanForm.locator('[data-rest-day][value="0"]').check();
  await weekPlanForm.getByRole('button', { name: 'Save weekly plan' }).click();
  await expect(page.locator('#toasts')).toContainText('Weekly plan saved');

  const goalTitle = `Small daily win ${suffix}`;
  await openCard(page, 'goal');
  const goalForm = page.locator('#goal-form');
  await goalForm.locator('#goal-title').fill(goalTitle);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await goalForm.getByRole('button', { name: 'Add goal' }).click();
  await expect(page.getByRole('button', { name: `Rename goal: ${goalTitle}` })).toBeVisible();

  await openCard(page, 'reflect');
  const reflectionForm = page.locator('#reflection-form');
  await reflectionForm.locator('#reflection-wins').fill('I made one useful plan');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await reflectionForm.getByRole('button', { name: 'Save reflection' }).click();
  await expect(page.locator('[data-open-reflection]')).toHaveText('Edit reflection');

  await openCard(page, 'revisit');
  await page.locator('[data-move-item][data-move-kind="task"]').click();
  await expect(page.getByText(overdueTask, { exact: true })).toHaveCount(0);
  await page.reload();
  await page.evaluate((date) => { AppState.date = date; window.renderRoute(); }, overdueDate);
  await openCard(page, 'plan');
  await expect(page.locator('#week-plan-form #week-focus')).toHaveValue('Make room for recovery');
  await expect(page.locator('#week-plan-form [data-rest-day][value="0"]')).toBeChecked();
});

test('password reset form reads a token from the URL fragment and reports invalid tokens', async ({ page, context }) => {
  await setUniqueClientIp(context);
  await page.goto(`/#reset_token=${'a'.repeat(64)}`);
  await expect(page.locator('#password-reset-form')).toBeVisible();
  await page.locator('#reset-new-password').fill('browser-reset-password-long');
  await page.locator('#reset-confirm-password').fill('browser-reset-password-long');
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(page.locator('#password-reset-error')).toContainText('invalid or has expired');
  await expect(page).toHaveURL(/\/$/);
});

test('safe offline creates and deletes queue and sync after reconnect; bill actions stay online-only', async ({ page, context }) => {
  const suffix = crypto.randomUUID();
  const email = `offline-${suffix}@example.test`;
  testEmails.add(email);
  await setUniqueClientIp(context);
  await page.goto('/');
  await page.getByRole('link', { name: 'Create one' }).click();
  await page.locator('#signup-name').fill('Offline browser test');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('offline-test-password-long-enough');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.locator('.desktop-sidebar a[data-route="/tasks"]').click();

  await openCard(page, 'am');
  const form = page.locator('form[data-add="AM"]');
  await expect(form).toBeVisible();
  const savedTaskName = `Saved online task ${suffix}`;
  await finishTask(page, form, savedTaskName);
  await expect(page.locator('.list-item .title').filter({ hasText: savedTaskName })).toBeVisible();

  await context.setOffline(true);
  const taskName = `Offline task ${suffix}`;
  await openCard(page, 'am');
  await finishTask(page, form, taskName);
  await expect(page.locator('#connectivity-status')).toContainText('1 queued change');
  const cachedTasks = await page.evaluate(() => Api.get(`/tasks?date=${DateUtil.today()}`));
  expect(cachedTasks.some((task) => task.title === savedTaskName)).toBe(true);
  await expect(page.locator('#connectivity-status')).toContainText('Showing saved data');
  await page.getByRole('button', { name: 'Review queued changes' }).click();
  await expect(page.getByRole('dialog')).toContainText('POST /tasks');
  await page.getByRole('button', { name: 'Close' }).click();

  await context.setOffline(false);
  await expect(page.locator('#connectivity-status')).toBeHidden({ timeout: 10000 });
  await page.reload();
  await page.locator('.desktop-sidebar a[data-route="/tasks"]').click();
  await expect(page.locator('.list-item .title').filter({ hasText: taskName })).toBeVisible();
  const taskId = await page.locator('[data-del]').first().getAttribute('data-del');
  await context.setOffline(true);
  // Simple deletes now queue too and sync later.
  const deleteWasQueued = await page.evaluate(async (id) => (await Api.del(`/tasks/${id}`)).queued === true, taskId);
  expect(deleteWasQueued).toBe(true);
  expect(await page.evaluate(() => Api.queueCount())).toBe(1);
  // Bill payments and other multi-step actions still need a live server.
  const billActionWasRejected = await page.evaluate(async () => {
    try {
      await Api.del('/money/bills/1/pay?month=2026-01-01');
      return false;
    } catch {
      return true;
    }
  });
  expect(billActionWasRejected).toBe(true);
  expect(await page.evaluate(() => Api.queueCount())).toBe(1);

  await context.setOffline(false);
  await expect(page.locator('#connectivity-status')).toBeHidden({ timeout: 20000 });
  expect(await page.evaluate(() => Api.queueCount())).toBe(0);
});

test('calendar import previews events, adds them once, and skips duplicates', async ({ page, context }) => {
  const suffix = crypto.randomUUID();
  const email = `calendar-${suffix}@example.test`;
  testEmails.add(email);
  await setUniqueClientIp(context);
  await page.goto('/');
  await page.getByRole('link', { name: 'Create one' }).click();
  await page.locator('#signup-name').fill('Calendar import test');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('calendar-test-password-long-enough');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.locator('.desktop-sidebar a[data-route="/schedule"]').click();

  await openCard(page, 'import');
  const importForm = page.locator('#calendar-import-form');
  const eventDate = await page.evaluate(() => DateUtil.today().replace(/-/g, ''));
  const eventDateKey = `${eventDate.slice(0, 4)}-${eventDate.slice(4, 6)}-${eventDate.slice(6, 8)}`;
  const calendar = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    `DTSTART;VALUE=DATE:${eventDate}`,
    `SUMMARY:Imported planning ${suffix}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  await importForm.locator('#calendar-file').setInputFiles({
    name: 'planning.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from(calendar),
  });
  await importForm.getByRole('button', { name: 'Preview import' }).click();
  await expect(importForm.locator('#calendar-preview')).toContainText('1 new event');
  await importForm.getByRole('button', { name: 'Add these events' }).click();
  await importForm.getByRole('button', { name: 'Confirm add' }).click();
  await page.locator(`.wk-day[data-date="${eventDateKey}"]`).click();
  await expect(page.locator('.agenda-item .title').filter({ hasText: `Imported planning ${suffix}` })).toBeVisible();

  await openCard(page, 'import');
  const duplicateImportForm = page.locator('#calendar-import-form');
  await duplicateImportForm.locator('#calendar-file').setInputFiles({
    name: 'planning.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from(calendar),
  });
  await duplicateImportForm.getByRole('button', { name: 'Preview import' }).click();
  await expect(duplicateImportForm.locator('#calendar-preview')).toContainText('0 new events; 1 already present');
});

test('bill payment and recovery check-in are saved and can be undone or cleared', async ({ page, context }) => {
  const suffix = crypto.randomUUID();
  const email = `money-recovery-${suffix}@example.test`;
  testEmails.add(email);
  await setUniqueClientIp(context);
  await page.goto('/');
  await page.getByRole('link', { name: 'Create one' }).click();
  await page.locator('#signup-name').fill('Money and recovery test');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('money-recovery-test-password');
  await page.getByRole('button', { name: 'Create account' }).click();

  await page.locator('.desktop-sidebar a[data-route="/money"]').click();
  await openCard(page, 'allowance');
  await page.getByRole('button', { name: 'Set monthly allowance' }).click();
  const allowanceForm = page.locator('#allowance-form');
  await allowanceForm.locator('#allowance-input').fill('2000');
  await allowanceForm.getByRole('button', { name: 'Set allowance' }).click();
  await expect(page.locator('.cashflow-panel .cashflow-stats')).toContainText('₱2,000.00');

  await page.locator('.as-sheet .sheet-close').click();
  await openCard(page, 'limit');
  const budgetForm = page.locator('#budget-form');
  await budgetForm.locator('#budget-input').fill('100');
  await budgetForm.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.panel-accent').filter({ hasText: 'Spending guard' })).toContainText('Budget: ₱100.00');

  const billTitle = `E2E bill ${suffix}`;
  await openCard(page, 'bills');
  await page.getByRole('button', { name: 'Add monthly bill' }).click();
  const billForm = page.locator('#bill-form');
  await billForm.locator('#bill-title').fill(billTitle);
  await nextStep(page);
  await billForm.locator('#bill-amount').fill('25');
  await nextStep(page);
  await billForm.locator('#bill-due-day').fill('31');
  await nextStep(page);
  await nextStep(page);
  await billForm.getByRole('button', { name: 'Save bill' }).click();
  await expect(page.locator('.bill-row .title')).toContainText(billTitle);
  await page.getByRole('button', { name: 'Mark paid' }).click();
  const statusChip = page.locator('.bill-occurrence-row .pts-chip');
  await expect(statusChip).toHaveText('Paid');
  await expect(page.locator('.bill-occurrence-row').getByRole('button', { name: 'Undo payment' })).toBeVisible();
  await page.locator('.bill-occurrence-row').getByRole('button', { name: 'Undo payment' }).click();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(statusChip).toHaveText('Unpaid');

  await page.locator('.as-sheet .sheet-close').click();
  await openCard(page, 'savings');
  await page.getByRole('button', { name: 'Create savings fund' }).click();
  const savingsFundForm = page.locator('#savings-fund-form');
  await savingsFundForm.locator('#savings-fund-title').fill(`E2E fund ${suffix}`);
  await nextStep(page);
  await savingsFundForm.locator('#savings-fund-target').fill('500');
  await savingsFundForm.getByRole('button', { name: 'Save savings fund' }).click();
  const fundRow = page.locator('.savings-fund-row').filter({ hasText: `E2E fund ${suffix}` });
  await fundRow.getByRole('button', { name: 'Set aside' }).click();
  await page.locator('.modal input').fill('50');
  await page.locator('.modal [data-ok]').click();
  await expect(page.locator('.savings-fund-row').filter({ hasText: `E2E fund ${suffix}` }))
    .toContainText('₱50.00 of ₱500.00');

  await page.locator('.as-sheet .sheet-close').click();
  await page.getByRole('link', { name: /Goals/ }).click();
  await openCard(page, 'sleep');
  const recoveryForm = page.locator('#recovery-form');
  await recoveryForm.locator('#recovery-sleep-hours').fill('7.5');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await recoveryForm.locator('#recovery-energy').selectOption('4');
  await recoveryForm.locator('#recovery-stress').selectOption('2');
  await recoveryForm.locator('#recovery-note').fill('E2E recovery note');
  await recoveryForm.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.locator('[data-open-recovery]')).toHaveText('Update recovery check-in');
  await openCard(page, 'sleep');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#recovery-form #recovery-note')).toHaveValue('E2E recovery note');
  await recoveryForm.getByRole('button', { name: 'Clear check-in' }).click();
  await expect(page.locator('[data-open-recovery]')).toHaveText('Add recovery check-in');
});

async function signUpFresh(page, context, label) {
  const suffix = crypto.randomUUID();
  const email = `${label}-${suffix}@example.test`;
  testEmails.add(email);
  await setUniqueClientIp(context);
  await page.goto('/');
  await page.getByRole('link', { name: 'Create one' }).click();
  await page.locator('#signup-name').fill(`${label} test`);
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill(`${label}-test-password-long-enough`);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('#main-screen')).toBeVisible();
  return { suffix, email };
}

test('task and money contexts save through cancelable entry dialogs', async ({ page, context }) => {
  const { suffix } = await signUpFresh(page, context, 'entry-dialog');
  await page.locator('.desktop-sidebar a[data-route="/tasks"]').click();
  await openCard(page, 'am');
  let dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Step 1 of 3');
  await dialog.locator('#task-title-AM').fill(`Business task ${suffix}`);
  await nextStep(page);
  await dialog.getByRole('button', { name: 'Business', exact: true }).click();
  await expect(dialog).toContainText('Step 3 of 3');
  await dialog.getByRole('button', { name: 'Add task' }).click();
  await expect(page.locator('.list-item .title').filter({ hasText: `Business task ${suffix}` })).toBeVisible();
  await expect(page.locator('.list-item .meta').filter({ hasText: 'Business' }).first()).toBeVisible();

  await openCard(page, 'pm');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.locator('.desktop-sidebar a[data-route="/money"]').click();
  await openCard(page, 'tx');
  dialog = page.getByRole('dialog', { name: 'Add transaction' });
  await dialog.locator('#exp-scope').selectOption('business');
  await nextStep(page);
  await nextStep(page);
  await dialog.locator('#exp-title').fill(`Business expense ${suffix}`);
  await nextStep(page);
  await dialog.locator('#exp-amount').fill('42.50');
  await dialog.getByRole('button', { name: 'Save transaction' }).click();
  await expect(page.locator('.list-item .title').filter({ hasText: `Business expense ${suffix}` })).toBeVisible();
  await expect(page.locator('.list-item .meta').filter({ hasText: 'Business' }).first()).toBeVisible();
  await expect(page.locator('.money-scope-summary')).toContainText('Personal');
  await expect(page.locator('.money-scope-summary')).toContainText('Business');
  const exported = await page.evaluate(() => Api.get('/export'));
  expect(exported.tasks.find((task) => task.title === `Business task ${suffix}`).area).toBe('business');
  expect(exported.expenses.find((expense) => expense.title === `Business expense ${suffix}`).scope).toBe('business');

  await page.locator('.desktop-sidebar a[data-route="/body"]').click();
  await page.setViewportSize({ width: 320, height: 720 });
  await openCard(page, 'workout');
  dialog = page.getByRole('dialog', { name: 'Add movement' });
  await dialog.locator('#w-type').selectOption('Swim');
  await nextStep(page);
  await nextStep(page);
  await expect(dialog.locator('#running-fields')).toBeVisible();
  await dialog.getByRole('button', { name: 'Back', exact: true }).click();
  await dialog.getByRole('button', { name: 'Back', exact: true }).click();
  await dialog.locator('#w-type').selectOption('Pickleball');
  await nextStep(page);
  await nextStep(page);
  await expect(dialog.locator('#running-fields')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.locator('.tab[data-tab="diet"]').click();
  await openCard(page, 'meal');
  dialog = page.getByRole('dialog', { name: 'Add a meal' });
  await nextStep(page);
  await dialog.locator('#d-food').fill('Oatmeal');
  await nextStep(page);
  await expect(dialog.locator('details summary')).toContainText('Add nutrition details');
  await expect(dialog.locator('details')).not.toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('mobile navigation keeps common sections visible and reveals the rest from More', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await signUpFresh(page, context, 'mobile-navigation');

  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  const more = nav.getByRole('button', { name: 'More' });
  const menu = page.getByRole('navigation', { name: 'More sections' });
  await expect(nav.getByRole('link')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await nav.getByRole('link').first().evaluate((link) => link.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await expect(menu).toBeHidden();

  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(menu.getByRole('link', { name: 'Body' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();

  await more.click();
  await menu.getByRole('link', { name: 'Body' }).click();
  await expect(page.locator('#content .body-hero')).toBeVisible();
  await expect(page.locator('#content')).toBeFocused();
  await expect(menu).toBeHidden();
  await expect(more).toHaveClass(/active/);
});

test('installed app reopens offline from its saved copy and says how old that copy is', async ({ page, context }) => {
  const { suffix } = await signUpFresh(page, context, 'reopen');
  await page.locator('.desktop-sidebar a[data-route="/tasks"]').click();
  await openCard(page, 'am');
  const form = page.locator('form[data-add="AM"]');
  const taskName = `Saved before going offline ${suffix}`;
  await finishTask(page, form, taskName);
  await expect(page.locator('.list-item .title').filter({ hasText: taskName })).toBeVisible();
  await expect.poll(() => page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('selfup-offline');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = open.result.transaction('account', 'readonly').objectStore('account').get(String(Api.getUser().id));
      request.onsuccess = () => {
        open.result.close();
        resolve((request.result && request.result.data.tasks || []).map((task) => task.title));
      };
      request.onerror = () => reject(request.error);
    };
  }))).toContain(taskName);
  const cachedSections = [
    { route: '/money', selector: '.money-hero' },
    { route: '/body', selector: '.body-hero' },
    { route: '/schedule', selector: '.schedule-week-controls' },
    { route: '/stats', selector: '.score-hero' },
    { route: '/goals', selector: '.goals-panel' },
    { route: '/', selector: '.dashboard-page' },
  ];
  for (const { route, selector } of cachedSections) {
    await page.locator(`.desktop-sidebar a[data-route="${route}"]`).click();
    await expect(page.locator(`#content ${selector}`)).toBeVisible();
  }
  await page.locator('.desktop-sidebar a[data-route="/tasks"]').click();
  await page.waitForLoadState('networkidle');

  // The service worker must be controlling the page, and the app shell must be cached.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await page.reload(); // reload once online so this tab's own requests are the cached ones

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#main-screen')).toBeVisible();
  const offlineDashboardData = await page.evaluate(async () => {
    const date = DateUtil.today();
    const month = date.slice(0, 7);
    const [dashboard, monthly, week, totals] = await Promise.all([
      Api.get(`/dashboard?date=${date}`),
      Api.get(`/dashboard/monthly?month=${month}`),
      Api.get(`/dashboard/week?date=${date}`),
      Api.get('/dashboard/totals'),
    ]);
    return { date, dashboard, monthly, week, totals };
  });
  expect(offlineDashboardData.dashboard.summary).toHaveProperty('percentage');
  expect(offlineDashboardData.dashboard.summary.percentage).toBe(0);
  expect(offlineDashboardData.monthly.days.find((day) => day.date === offlineDashboardData.date).percentage).toBe(0);
  expect(offlineDashboardData.week).toHaveProperty('previousWeekly');
  expect(offlineDashboardData.week).toHaveProperty('pendingAgenda');
  expect(offlineDashboardData.totals).toHaveProperty('xpPerLevel', 500);
  await page.locator('.desktop-sidebar a[data-route="/tasks"]').click();
  await expect(page.locator('.list-item .title').filter({ hasText: taskName })).toBeVisible();
  await expect(page.locator('#connectivity-status')).toContainText('Showing saved data');
  await expect(page.locator('#connectivity-status')).toContainText('was saved');
  const savedAccountTasks = await page.evaluate(async () => (await Api.get('/export')).tasks.map((task) => task.title));
  expect(savedAccountTasks).toContain(taskName);
  for (const { route, selector } of cachedSections.slice().reverse()) {
    await page.locator(`.desktop-sidebar a[data-route="${route}"]`).click();
    await expect(page.locator(`#content ${selector}`)).toBeVisible();
    await expect(page.locator('#content')).not.toContainText('This data is not saved on this device yet.');
  }

  await context.setOffline(false);
  await expect(page.locator('#connectivity-status')).toBeHidden({ timeout: 20000 });
  const userId = await page.evaluate(() => String(Api.getUser().id));
  await page.locator('.desktop-sidebar a[data-route="/settings"]').click();
  await openCard(page, 'logout');
  await expect(page.locator('#auth-screen')).toBeVisible();
  await expect.poll(() => page.evaluate((id) => new Promise((resolve, reject) => {
    const open = indexedDB.open('selfup-offline');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = open.result.transaction('account', 'readonly').objectStore('account').get(id);
      request.onsuccess = () => { open.result.close(); resolve(Boolean(request.result)); };
      request.onerror = () => reject(request.error);
    };
  }), userId)).toBe(false);
});

test('a change the server refuses is held for review while valid changes still sync', async ({ page, context }) => {
  const { suffix } = await signUpFresh(page, context, 'rejected');
  await page.locator('.desktop-sidebar a[data-route="/tasks"]').click();
  await page.waitForLoadState('networkidle');

  await context.setOffline(true);
  const validTitle = `Valid offline ${suffix}`;
  const queued = await page.evaluate(async (title) => {
    const day = DateUtil.today();
    const bad = await Api.post('/tasks', { task_date: day, period: 'AM' }); // no title: the server refuses it
    const good = await Api.post('/tasks', { task_date: day, period: 'PM', title, points: 10 });
    return [bad.queued, good.queued];
  }, validTitle);
  expect(queued).toEqual([true, true]);
  await expect(page.locator('#connectivity-status')).toContainText('2 queued changes');

  await context.setOffline(false);
  // The valid change syncs; the refused one stays behind and the banner says so.
  await expect(page.locator('#connectivity-status')).toContainText('1 offline change is waiting to sync', { timeout: 20000 });
  await page.getByRole('button', { name: 'Review queued changes' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('HTTP 400');
  await expect(dialog).toContainText('title are required');
  await dialog.getByRole('button', { name: 'Remove this change' }).click();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.locator('#connectivity-status')).toBeHidden({ timeout: 10000 });
  expect(await page.evaluate(() => Api.queueCount())).toBe(0);

  const titles = await page.evaluate(async () => (await Api.get(`/tasks?date=${DateUtil.today()}`)).map((task) => task.title));
  expect(titles).toContain(validTitle);
});

test('encrypted exports stay out of page cache while full account copy is stored separately', async ({ page, context }) => {
  const { suffix, email } = await signUpFresh(page, context, 'backup');
  await page.locator('.desktop-sidebar a[data-route="/tasks"]').click();
  const secretTask = `Private task ${suffix}`;
  await openCard(page, 'am');
  const form = page.locator('form[data-add="AM"]');
  await finishTask(page, form, secretTask);
  await expect(page.locator('.list-item .title').filter({ hasText: secretTask })).toBeVisible();

  await page.locator('.desktop-sidebar a[data-route="/settings"]').click();
  const downloadPromise = page.waitForEvent('download');
  await openCard(page, 'data');
  await page.locator('#export-data').click();
  const passphrase = 'correct horse battery staple';
  await page.locator('.modal input[type="password"]').last().fill(passphrase);
  await page.locator('.modal [data-ok]').last().click();
  await expect(page.getByText('Confirm backup passphrase')).toBeVisible();
  await page.locator('.modal input[type="password"]').last().fill(passphrase);
  await page.locator('.modal [data-ok]').last().click();
  const download = await downloadPromise;

  const fs = require('fs');
  const text = fs.readFileSync(await download.path(), 'utf8');
  const backup = JSON.parse(text);
  expect(backup.format).toBe('small-wins-encrypted-backup');
  expect(backup.cipher).toBe('AES-256-GCM');
  expect(text).not.toContain(secretTask);
  expect(text).not.toContain(email);

  const cachedPaths = await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('selfup-offline');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const all = open.result.transaction('responses', 'readonly').objectStore('responses').getAll();
      all.onsuccess = () => { open.result.close(); resolve(all.result.map((record) => record.path)); };
      all.onerror = () => reject(all.error);
    };
  }));
  expect(cachedPaths.length).toBeGreaterThan(0);
  expect(cachedPaths.some((path) => path.startsWith('/export'))).toBe(false);

  // The device copy is downloaded shortly after a save, so wait for it.
  await expect.poll(async () => {
    const localCopy = await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('selfup-offline');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = open.result.transaction('account', 'readonly').objectStore('account').get(String(Api.getUser().id));
      request.onsuccess = () => { open.result.close(); resolve(request.result); };
      request.onerror = () => reject(request.error);
    };
  }));
    return Boolean(localCopy && localCopy.data.tasks.some((task) => task.title === secretTask));
  }).toBe(true);
});

test('first-run screen explains where data lives and offers sample entries', async ({ page, context }) => {
  await setUniqueClientIp(context);
  await page.goto('/');
  await expect(page.locator('#auth-data-note')).toContainText('local app');

  await signUpFresh(page, context, 'sample');
  const onboarding = page.locator('.onboarding');
  await openCard(page, 'start');
  await expect(onboarding).toBeVisible();
  await onboarding.getByRole('button', { name: 'Explore with sample entries' }).click();
  await expect(page.locator('.onboarding')).toHaveCount(0);

  await page.locator('.desktop-sidebar a[data-route="/tasks"]').click();
  await expect(page.locator('.list-item .title').filter({ hasText: 'Sample: plan a calm start' })).toBeVisible();

  await page.locator('.desktop-sidebar a[data-route="/settings"]').click();
  await expect(page.locator('#data-location')).toContainText('Stored on this computer');
  await expect(page.locator('#sample-data-status')).toContainText('example entries are currently loaded');
});

test('quick add saves the category, picks the time of day, and shows save errors', async ({ page, context }) => {
  await signUpFresh(page, context, 'quickadd-extra');
  await page.clock.setFixedTime(new Date(2026, 11, 24, 15, 0));
  await page.getByRole('button', { name: 'Quick add' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Task' }).click();
  await expect(page.getByRole('dialog', { name: 'Afternoon / evening task' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.route('**/api/money', (route) => route.fulfill({ status: 400, json: { error: 'Test refusal' } }));
  await page.getByRole('button', { name: 'Quick add' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Money' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add transaction' });
  await nextStep(page);
  await dialog.getByRole('button', { name: 'Transport', exact: true }).click();
  await dialog.locator('#exp-title').fill('Fare');
  await nextStep(page);
  await dialog.locator('#exp-amount').fill('25');
  await dialog.getByRole('button', { name: 'Save transaction' }).click();
  await expect(page.locator('#toasts')).toContainText('Test refusal');
  await expect(dialog.locator('#exp-title')).toHaveValue('Fare');

  await page.unroute('**/api/money');
  const request = page.waitForRequest((r) => r.url().endsWith('/api/money') && r.method() === 'POST');
  await dialog.getByRole('button', { name: 'Save transaction' }).click();
  expect((await request).postDataJSON().category).toBe('Transport');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('recurring income can be created and listed without becoming a transaction', async ({ page, context }) => {
  await signUpFresh(page, context, 'recurring-income');
  await page.goto('/#/money');
  await expect(page.locator('.recurring-income-panel')).toBeVisible({ timeout: 15000 });
  await page.locator('#open-recurring-income').click();
  const dialog = page.getByRole('dialog', { name: 'Add recurring income' });
  await dialog.locator('#recurring-income-title').fill('Freelance retainer');
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await dialog.locator('#recurring-income-amount').fill('5000');
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await dialog.locator('#recurring-income-day').fill('15');
  await dialog.getByRole('button', { name: 'Save recurring income' }).click();
  await expect(page.locator('.recurring-income-panel')).toContainText('Freelance retainer');
  await expect(page.locator('.recurring-income-panel')).toContainText('₱5,000');
});

test('reminder settings fit a phone screen', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signUpFresh(page, context, 'narrow');
  await page.goto('/#/settings');
  await openCard(page, 'reminders');
  await expect(page.locator('#morning-time')).toBeVisible();
  const overflowing = await page.evaluate(() => [...document.querySelectorAll('.reminder-row input, .reminder-row select')]
    .filter((el) => el.getBoundingClientRect().right > el.closest('.reminder-row').getBoundingClientRect().right + 1)
    .map((el) => el.id));
  expect(overflowing).toEqual([]);
});

test('mobile shortcuts follow user choices and keep every section reachable', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpFresh(page, context, 'mobile-nav');
  await page.goto('/#/settings');

  await openCard(page, 'look');
  await expect(page.locator('#mobile-nav-tasks')).toBeChecked();
  await page.locator('#mobile-nav-tasks').uncheck();
  await page.locator('#mobile-nav-body').check();
  await page.locator('#mobile-nav-goals').click();
  await expect(page.locator('#mobile-nav-goals')).not.toBeChecked();
  await expect(page.locator('#mobile-nav-status')).toContainText('Choose up to three sections');
  await page.locator('#mobile-nav-body').uncheck();
  await page.locator('#mobile-nav-body').check();

  const bottomRoutes = await page.locator('.bottom-nav a.nav-item').evaluateAll((links) =>
    links.map((link) => link.dataset.route));
  expect(bottomRoutes).toEqual(['/', '/money', '/body', '/schedule']);
  await expect(page.locator('#mobile-nav-status')).toContainText('3 of 3 selected');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  await page.reload();
  await expect(page.locator('#mobile-nav-body')).toBeChecked();
  await expect(page.locator('#mobile-nav-goals')).not.toBeChecked();
  await page.locator('.bottom-nav a[data-route="/body"]').click();
  await expect(page).toHaveURL(/#\/body$/);

  await page.locator('.more-nav-toggle').click();
  await expect(page.locator('#mobile-more-menu a[data-route="/tasks"]')).toBeVisible();
  await page.locator('#mobile-more-menu a[data-route="/tasks"]').click();
  await expect(page).toHaveURL(/#\/tasks$/);
});
