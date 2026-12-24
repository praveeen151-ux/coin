import { NextResponse } from 'next/server';
import { getDbConnection } from '@/lib/db';
import Transaction from '@/lib/models/Transaction';
import User from '@/lib/models/User';
import { readAdminToken, verifyAdminCookie } from '@/lib/adminAuth';
import { checkVerifyService } from '@/lib/twilio';

// GET /api/admin/health — what the "Operational" pill and the sidebar status card show.
//   operational: database reachable and the SMS login service (Twilio Verify) reachable
//   degraded:    database fine but users can't receive login codes
//   down:        database unreachable (the panel itself mostly won't work)

// An unreachable database would otherwise hold the check for Mongoose's 30s server selection
const DB_TIMEOUT_MS = 8000;
function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Timed out')), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function GET(request) {
  if (!readAdminToken(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let database;
  try {
    // Checking the account needs the database too; if that fails the signed token is
    // enough to be told the database is down
    if (!await withTimeout(verifyAdminCookie(request), DB_TIMEOUT_MS)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const started = Date.now();
    await withTimeout(getDbConnection().db.admin().ping(), DB_TIMEOUT_MS);
    database = { ok: true, latencyMs: Date.now() - started };
  } catch {
    database = { ok: false };
  }

  const sms = await checkVerifyService();
  const [lastDeposit, lastSignup] = database.ok
    ? await Promise.all([
      Transaction.findOne({ type: 'DEPOSIT' }).sort({ createdAt: -1 }).select('createdAt').lean(),
      User.findOne().sort({ createdAt: -1 }).select('createdAt').lean(),
    ]).catch(() => [null, null])
    : [null, null];

  const status = !database.ok ? 'down' : !sms.ok ? 'degraded' : 'operational';
  return NextResponse.json({
    status,
    checks: { database, sms: { ok: sms.ok, configured: sms.configured } },
    lastDepositAt: lastDeposit?.createdAt || null,
    lastSignupAt: lastSignup?.createdAt || null,
    checkedAt: new Date(),
  }, { status: database.ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
