const baseUrl = process.env.APP_URL;
const attempts = Number(process.env.SMOKE_ATTEMPTS || 12);
const delayMs = Number(process.env.SMOKE_DELAY_MS || 5000);

if (!baseUrl) {
  console.error('Set APP_URL to the deployed Small Wins URL before running the smoke check.');
  process.exit(1);
}

async function check(path) {
  const response = await fetch(new URL(path, baseUrl), { signal: AbortSignal.timeout(10000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.ok !== true) {
    throw new Error(`${path} returned HTTP ${response.status}: ${body.error || 'unexpected response'}`);
  }
  console.log(`${path}: OK`);
}

async function smokeWithRetries() {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await Promise.all([check('/api/health/live'), check('/api/health/ready')]);
      return;
    } catch (err) {
      if (attempt === attempts) throw err;
      console.log(`Smoke check attempt ${attempt}/${attempts} failed; retrying in ${delayMs}ms.`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

smokeWithRetries().catch((err) => {
  console.error(`Smoke check failed: ${err.message}`);
  process.exitCode = 1;
});
