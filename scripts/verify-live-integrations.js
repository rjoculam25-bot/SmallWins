require('dotenv').config();

const baseUrl = process.env.APP_URL;
const liveEmail = process.env.LIVE_TEST_EMAIL;
const livePassword = process.env.LIVE_TEST_PASSWORD;

if (!baseUrl) throw new Error('Set APP_URL to the deployed HTTPS URL.');

async function request(path, options = {}) {
  const response = await fetch(new URL(path, baseUrl), {
    ...options,
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

async function verify() {
  const health = await request('/api/health/ready');
  if (!health.response.ok) throw new Error(`Readiness check failed: HTTP ${health.response.status}`);

  const vapid = await request('/api/notifications/vapid-public-key');
  if (!vapid.response.ok) throw new Error(`Push configuration endpoint failed: HTTP ${vapid.response.status}`);
  console.log(`Push server configuration: ${vapid.body.configured ? 'configured' : 'not configured'}`);

  if (liveEmail) {
    const forgot = await request('/api/auth/password/forgot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: liveEmail }),
    });
    if (forgot.response.status !== 202) {
      throw new Error(`Password-reset request failed: HTTP ${forgot.response.status}: ${forgot.body.error || 'unknown error'}`);
    }
    console.log('Password-reset request accepted; confirm the email arrived in the test inbox.');
  } else {
    console.log('Password-reset email: skipped (set LIVE_TEST_EMAIL).');
  }

  if (liveEmail && livePassword) {
    const login = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: liveEmail, password: livePassword }),
    });
    if (!login.response.ok) throw new Error(`Live test account login failed: HTTP ${login.response.status}`);
    const token = login.body.token;
    const pushTest = await request('/api/notifications/test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!pushTest.response.ok) {
      throw new Error(`Push test failed: HTTP ${pushTest.response.status}: ${pushTest.body.error || 'unknown error'}`);
    }
    console.log(`Push test sent to ${pushTest.body.sent} device subscription(s); confirm the notification on the device.`);
  } else {
    console.log('Push delivery: skipped (set LIVE_TEST_EMAIL and LIVE_TEST_PASSWORD).');
  }

  console.log(JSON.stringify({ ok: true, event: 'live_integration_verification_complete' }));
}

verify().catch((error) => {
  console.error(`Live integration verification failed: ${error.message}`);
  process.exitCode = 1;
});
