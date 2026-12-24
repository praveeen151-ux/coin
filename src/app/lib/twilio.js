// Minimal Twilio Verify client (SMS one-time codes) using the REST API directly.
// Twilio generates, delivers, expires and checks the codes; we never store them.
//
// Env: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID
// TWILIO_VERIFY_URL is only for pointing at a local stub in tests.

const getBaseUrl = () => process.env.TWILIO_VERIFY_URL || 'https://verify.twilio.com/v2';

function config() {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_VERIFY_SERVICE_SID) {
    throw new Error('Twilio is not configured (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID)');
  }
  return {
    auth: 'Basic ' + Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64'),
    serviceUrl: `${getBaseUrl()}/Services/${TWILIO_VERIFY_SERVICE_SID}`,
  };
}

async function post(path, params) {
  const { auth, serviceUrl } = config();
  const res = await fetch(`${serviceUrl}/${path}`, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

// Health check for the admin panel: can we reach the Verify service with these credentials?
// A read-only GET (no SMS, no cost). Cached so the panel's polling doesn't hit Twilio each time.
let serviceCheck = { at: 0, ttl: 0, result: null };
export async function checkVerifyService() {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_VERIFY_SERVICE_SID) return { configured: false, ok: false };
  if (serviceCheck.result && Date.now() - serviceCheck.at < serviceCheck.ttl) return serviceCheck.result;

  let result;
  try {
    const { auth, serviceUrl } = config();
    const res = await fetch(serviceUrl, { headers: { Authorization: auth }, signal: AbortSignal.timeout(5000) });
    result = { configured: true, ok: res.ok, status: res.status };
  } catch {
    result = { configured: true, ok: false };
  }
  // Re-check failures sooner so recovery shows up quickly
  serviceCheck = { at: Date.now(), ttl: result.ok ? 10 * 60 * 1000 : 60 * 1000, result };
  return result;
}

// Sends a code by SMS. Returns { ok: true } or { ok: false, rateLimited, error }.
export async function sendVerification(phone) {
  const { status, data } = await post('Verifications', { To: phone, Channel: 'sms' });
  if (status === 201 || status === 200) return { ok: true };
  console.error('Twilio send failed:', status, data?.code, data?.message);
  // 60203: too many sends to this number; 429: account-level rate limit
  return { ok: false, rateLimited: status === 429 || data?.code === 60203, error: data?.message };
}

// True only when Twilio approves the code. Twilio returns 404 once a verification has
// expired, been approved already, or hit its attempt limit; all of those mean "not valid".
export async function checkVerification(phone, code) {
  const { status, data } = await post('VerificationCheck', { To: phone, Code: code });
  if (status === 404) return false;
  if (status !== 200) {
    console.error('Twilio check failed:', status, data?.code, data?.message);
    throw new Error('Could not verify OTP');
  }
  return data.status === 'approved';
}
