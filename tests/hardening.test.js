process.env.SIGNUP_INVITE_CODE = '';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { inviteCodeMatches, requiredInviteCode } = require('../utils/invite');
const { databaseSslConfig } = require('../utils/database-ssl');
const { createApp, resolveTrustProxy, resolveCorsOptions } = require('../server');

async function withServer(env, fn) {
  const saved = {};
  for (const [key, value] of Object.entries(env)) {
    saved[key] = process.env[key];
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  const server = createApp({ database: { query: async () => ({ rows: [{ hit_count: 1, window_started_at: new Date() }] }) } }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
}

const postJson = (url, body) => fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

// ---- invite code -------------------------------------------------------------

test('invite code is optional: with none configured any sign-up passes the gate', () => {
  assert.equal(requiredInviteCode({}), '');
  assert.equal(inviteCodeMatches(undefined, ''), true);
  assert.equal(inviteCodeMatches('anything', ''), true);
});

test('invite code must match exactly once configured', () => {
  assert.equal(inviteCodeMatches('s3cret-code', 's3cret-code'), true);
  assert.equal(inviteCodeMatches('  s3cret-code  ', 's3cret-code'), true);
  assert.equal(inviteCodeMatches('S3CRET-CODE', 's3cret-code'), false);
  assert.equal(inviteCodeMatches('', 's3cret-code'), false);
  assert.equal(inviteCodeMatches(undefined, 's3cret-code'), false);
  assert.equal(inviteCodeMatches(12345, '12345'), false);
});

test('sign-up is rejected without the right invite code and reports the requirement', async () => {
  await withServer({ SIGNUP_INVITE_CODE: 'let-me-in-42' }, async (url) => {
    const config = await (await fetch(`${url}/api/auth/signup-config`)).json();
    assert.deepEqual(config, { inviteRequired: true });

    const body = { name: 'Eve', email: 'eve@example.test', password: 'a-long-enough-password' };
    for (const inviteCode of [undefined, '', 'wrong']) {
      const res = await postJson(`${url}/api/auth/signup`, { ...body, inviteCode });
      assert.equal(res.status, 403);
      assert.match((await res.json()).error, /invite code/i);
    }
    // The right code gets past the gate (and then fails normal validation, never touching the DB).
    const ok = await postJson(`${url}/api/auth/signup`, { ...body, password: 'short', inviteCode: 'let-me-in-42' });
    assert.equal(ok.status, 400);
    assert.match((await ok.json()).error, /12 characters/);
  });
  await withServer({ SIGNUP_INVITE_CODE: '' }, async (url) => {
    assert.deepEqual(await (await fetch(`${url}/api/auth/signup-config`)).json(), { inviteRequired: false });
  });
});

// ---- headers -----------------------------------------------------------------

test('responses carry a strict CSP, no X-Powered-By, and HSTS only over HTTPS', async () => {
  await withServer({ TRUST_PROXY: '1' }, async (url) => {
    const plain = await fetch(`${url}/api/health/live`);
    const csp = plain.headers.get('content-security-policy');
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
    assert.equal(plain.headers.get('x-powered-by'), null);
    assert.equal(plain.headers.get('strict-transport-security'), null);

    const proxied = await fetch(`${url}/api/health/live`, { headers: { 'X-Forwarded-Proto': 'https' } });
    assert.match(proxied.headers.get('strict-transport-security'), /max-age=\d+/);
  });
});

test('the web app has no inline scripts or inline event handlers (required by the CSP)', () => {
  const publicDir = path.join(__dirname, '..', 'public');
  const files = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(html|js)$/.test(entry.name)) files.push(full);
    }
  })(publicDir);
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /\son(click|change|input|submit|load|error|focus|blur)\s*=/i, `${file} has an inline handler`);
    assert.doesNotMatch(text, /javascript:/i, `${file} has a javascript: URL`);
    if (file.endsWith('.html')) {
      assert.deepEqual(text.match(/<script(?![^>]*\bsrc=)[^>]*>/gi) || [], [], `${file} has an inline script`);
    }
  }
});

test('the service worker precaches every script the page loads', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf8');
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
    assert.ok(sw.includes(`'${src}'`), `${src} is missing from the service worker shell`);
  }
});

test('frontend dialogs use the shared UI layer instead of native browser dialogs', () => {
  const publicDir = path.join(__dirname, '..', 'public');
  const files = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.js$/.test(entry.name)) files.push(full);
    }
  })(publicDir);
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const nativeCalls = code.split(/\r?\n/).filter((line) =>
      !/^\s*(?:async\s+)?function\s+(?:alert|confirm|prompt)\s*\(/.test(line)
      && /(^|[^.])\b(?:alert|confirm|prompt)\s*\(/.test(line)
    );
    assert.deepEqual(nativeCalls, [], `${file} uses a native browser dialog`);
  }
});

test('the opening splash dissolves into the app and respects reduced motion', () => {
  const publicDir = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(publicDir, 'css', 'style.css'), 'utf8');
  const splash = fs.readFileSync(path.join(publicDir, 'js', 'splash.js'), 'utf8');

  assert.match(html, /class="launch-splash"/);
  assert.match(html, /Small Wins/);
  assert.match(html, /Developed by Your Trusted Guy/);
  assert.match(html, /src="\/js\/splash\.js"/);
  assert.match(css, /launch-focus-out/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(splash, /sessionStorage|SESSION_KEY/);
  assert.match(splash, /launch-revealing/);
});

test('the install banner uses theme-aware text and surface colors', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'style.css'), 'utf8');
  assert.match(css, /\.install-banner\s*\{[^}]*background:\s*var\(--surface\)[^}]*color:\s*var\(--text\)/s);
  assert.match(css, /\.install-banner \.install-text\s*\{[^}]*color:\s*var\(--text\)/s);
});

test('Settings offers explicit offline-copy preparation and app installation controls', () => {
  const settings = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'pages', 'settings.js'), 'utf8');
  assert.match(settings, /id="prepare-offline-copy"/);
  assert.match(settings, /id="install-small-wins"/);
  assert.match(settings, /Api\.refreshLocalCopy/);
  assert.match(settings, /Install\.canInstall|Install\.isStandalone/);
});

test('tasks support convenient optional exact times', () => {
  const tasksPage = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'pages', 'tasks.js'), 'utf8');
  const tasksRoute = fs.readFileSync(path.join(__dirname, '..', 'routes', 'tasks.js'), 'utf8');
  const migration = fs.readFileSync(path.join(__dirname, '..', 'migrations', '019_task_times.sql'), 'utf8');
  assert.match(tasksPage, /task-scheduled-time/);
  assert.match(tasksPage, /Any time/);
  assert.match(tasksPage, /data-task-time/);
  assert.match(tasksPage, /data-edit-time/);
  assert.match(tasksRoute, /scheduled_time/);
  assert.match(migration, /ALTER TABLE tasks/);
  assert.match(migration, /scheduled_time TIME/);
});

test('tasks are blocked on past dates and morning tasks close after noon', () => {
  const tasksRoute = fs.readFileSync(path.join(__dirname, '..', 'routes', 'tasks.js'), 'utf8');
  const tasksPage = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'pages', 'tasks.js'), 'utf8');
  assert.match(tasksRoute, /previous day/i);
  assert.match(tasksRoute, /Morning tasks are no longer available/);
  assert.match(tasksPage, /currentTaskPeriods/);
  assert.match(tasksPage, /date < DateUtil\.today/);
});

test('profile picture changes propagate to the app header', () => {
  const settings = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'pages', 'settings.js'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');
  assert.match(settings, /selfup:profile-updated/);
  assert.match(app, /selfup:profile-updated/);
  assert.match(app, /renderProfileAvatar/);
});

test('session revocation and PWA update prompts are present', () => {
  const auth = fs.readFileSync(path.join(__dirname, '..', 'routes', 'auth.js'), 'utf8');
  const settings = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'pages', 'settings.js'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');
  assert.match(auth, /logout-other-sessions/);
  assert.match(auth, /token_version = token_version \+ 1/);
  assert.match(settings, /logout-other-sessions/);
  assert.match(app, /A new Small Wins update is ready/);
  assert.match(app, /updatefound/);
});

test('task timeline and drag rescheduling are available', () => {
  const tasks = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'pages', 'tasks.js'), 'utf8');
  assert.match(tasks, /timelinePanel/);
  assert.match(tasks, /Today's timeline/);
  assert.match(tasks, /dragstart/);
  assert.match(tasks, /text\/selfup-task-id/);
  assert.match(tasks, /task_date/);
});

test('recurring income has a visible Money-page form and API wiring', () => {
  const money = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'pages', 'money.js'), 'utf8');
  const route = fs.readFileSync(path.join(__dirname, '..', 'routes', 'recurring-income.js'), 'utf8');
  assert.match(money, /recurring-income-panel/);
  assert.match(money, /open-recurring-income/);
  assert.match(money, /Api\.post\('\/recurring-income'/);
  assert.match(route, /router\.post/);
  assert.match(route, /router\.delete/);
});

test('the app manifest supports installed standalone and fallback display modes', () => {
  const publicDir = path.join(__dirname, '..', 'public');
  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, 'manifest.json'), 'utf8'));
  const webManifest = JSON.parse(fs.readFileSync(path.join(publicDir, 'manifest.webmanifest'), 'utf8'));
  assert.deepEqual(manifest.display_override, ['standalone', 'minimal-ui', 'browser']);
  assert.deepEqual(webManifest.display_override, manifest.display_override);
});

test('smart plan reminders include before, after, and empty-day nudges', () => {
  const scheduler = fs.readFileSync(path.join(__dirname, '..', 'utils', 'scheduler.js'), 'utf8');
  const motivation = fs.readFileSync(path.join(__dirname, '..', 'utils', 'motivation.js'), 'utf8');
  assert.match(scheduler, /schedule_two_day/);
  assert.match(scheduler, /schedule_one_hour/);
  assert.match(scheduler, /schedule_reflection/);
  assert.match(scheduler, /empty_day/);
  assert.match(motivation, /How did it feel/);
  assert.match(motivation, /A little room for a small win/);

  const dashboard = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'pages', 'dashboard.js'), 'utf8');
  assert.match(dashboard, /reflectionPrompt/);
  assert.match(dashboard, /Enjoyed it/);
  assert.match(dashboard, /Plan another/);
});

test('product expansion adds recurring income, accountability, calendar, and audit foundations', () => {
  const migration = fs.readFileSync(path.join(__dirname, '..', 'migrations', '017_product_expansion.sql'), 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS recurring_income/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS accountability_groups/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS calendar_subscriptions/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS account_audit/);

  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(server, /recurring-income/);
  assert.match(server, /accountability/);
  assert.match(server, /calendar-subscriptions/);
});

test('the app exposes a consistent installable PWA manifest', () => {
  const publicDir = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, 'manifest.json'), 'utf8'));
  const webManifest = JSON.parse(fs.readFileSync(path.join(publicDir, 'manifest.webmanifest'), 'utf8'));

  assert.match(html, /<link rel="manifest" href="\/manifest\.json">/);
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(webManifest.name, manifest.name);
  assert.equal(webManifest.short_name, manifest.short_name);
  assert.equal(webManifest.start_url, manifest.start_url);
  assert.equal(webManifest.display, manifest.display);
  assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192'));
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'any'));
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'));
});

// ---- deployment defaults -----------------------------------------------------

test('trust proxy: explicit value wins; Railway defaults to one hop; local defaults to none', () => {
  assert.equal(resolveTrustProxy({}), false);
  assert.equal(resolveTrustProxy({ RAILWAY_ENVIRONMENT: 'production' }), 1);
  assert.equal(resolveTrustProxy({ RAILWAY_PROJECT_ID: 'abc' }), 1);
  assert.equal(resolveTrustProxy({ TRUST_PROXY: '0', RAILWAY_ENVIRONMENT: 'production' }), 0);
  assert.equal(resolveTrustProxy({ TRUST_PROXY: '2' }), 2);
  assert.equal(resolveTrustProxy({ TRUST_PROXY: 'false', RAILWAY_ENVIRONMENT: 'production' }), false);
});

test('CORS: closed in production unless CORS_ORIGIN is set; unchanged in development', () => {
  assert.deepEqual(resolveCorsOptions({ NODE_ENV: 'production' }), { origin: false });
  assert.deepEqual(
    resolveCorsOptions({ NODE_ENV: 'production', CORS_ORIGIN: 'https://a.example, https://b.example' }),
    { origin: ['https://a.example', 'https://b.example'] }
  );
  assert.equal(resolveCorsOptions({ NODE_ENV: 'development' }), undefined);
});

test('database TLS: private hosts skip verification, public hosts stay verified in production', () => {
  const production = { nodeEnv: 'production' };
  assert.equal(databaseSslConfig({ ...production, connectionString: 'postgresql://u:p@postgres.railway.internal:5432/db' }), false);
  assert.equal(databaseSslConfig({ ...production, connectionString: 'postgresql://u:p@localhost:5432/db' }), false);
  assert.equal(databaseSslConfig({ ...production, connectionString: 'postgresql://u:p@127.0.0.1:5432/db' }), false);
  assert.deepEqual(
    databaseSslConfig({ ...production, connectionString: 'postgresql://u:p@db.example.com:5432/db' }),
    { rejectUnauthorized: true }
  );
  assert.deepEqual(databaseSslConfig({ ...production, connectionString: 'not a url' }), { rejectUnauthorized: true });
  // An explicit setting always wins over host detection.
  assert.equal(databaseSslConfig({ ...production, mode: 'disable', connectionString: 'postgresql://u:p@db.example.com/db' }), false);
  assert.deepEqual(
    databaseSslConfig({ ...production, mode: 'verify-full', connectionString: 'postgresql://u:p@postgres.railway.internal/db' }),
    { rejectUnauthorized: true }
  );
});
