import crypto from 'crypto';
import dbConnect from '@/lib/db';
import User from '@/lib/models/User';
import Wallet from '@/lib/models/Wallet';
import OtpRequest from '@/lib/models/OtpRequest';
import { generateToken } from '@/lib/auth';
import { normalizeMobile, toE164 } from '@/lib/phone';
import { checkVerification } from '@/lib/twilio';
import { ensureUserIndexes } from '@/lib/userIndexes';
import { resolveSignupCode } from '@/lib/agents';

const MAX_OTP_ATTEMPTS = 5;

// Same cold-start budget as send-otp: connection + Twilio check can outrun the 10s default
export const maxDuration = 30;

const generateReferralCode = () => crypto.randomBytes(4).toString('hex').toUpperCase();

// True if userId is the referrer or anywhere above it in its referral chain.
// Linking in that case would create a loop that pays a user commission on their own transactions.
async function isInReferralChain(referrer, userId) {
  const target = userId.toString();
  const seen = new Set();
  let current = referrer;
  while (current && !seen.has(current._id.toString())) {
    if (current._id.toString() === target) return true;
    seen.add(current._id.toString());
    current = current.referredBy ? await User.findById(current.referredBy).select('referredBy').lean() : null;
  }
  return false;
}

// Finds the account for this number, creating it on first login
async function findOrCreateUser(mobile, fullName = null, agentId = null) {
  const existing = await User.findOne({ mobile });
  if (existing) {
    if (fullName && !existing.fullName) {
      existing.fullName = fullName;
      await existing.save();
    }
    return { user: existing, isNew: false };
  }

  let referralCode = generateReferralCode();
  while (await User.exists({ referralCode })) referralCode = generateReferralCode();

  try {
    const createData = { mobile, referralCode };
    if (fullName) createData.fullName = fullName;
    // Set as the account is created, so a user can't end up without their agent
    if (agentId) Object.assign(createData, { agentId, agentAssignedAt: new Date(), agentSource: 'CODE' });
    return { user: await User.create(createData), isNew: true };
  } catch (err) {
    // Two logins for the same new number at once: the other request created it
    if (err.code === 11000 && err.keyPattern?.mobile) {
      const user = await User.findOne({ mobile });
      if (fullName && user && !user.fullName) {
        user.fullName = fullName;
        await user.save();
      }
      return { user, isNew: false };
    }
    throw err;
  }
}

export async function POST(req) {
  try {
    const body = await req.json();
    const mobile = normalizeMobile(body.mobile);
    const otp = body.otp?.toString().trim();
    const referralCode = body.referralCode?.toString().trim() || null;
    const fullName = body.fullName?.toString().trim() || null;

    if (!mobile || !otp) {
      return new Response(JSON.stringify({ error: 'Mobile number and OTP are required' }), { status: 400 });
    }
    if (!/^\d{4,10}$/.test(otp)) {
      return new Response(JSON.stringify({ error: 'Invalid OTP' }), { status: 401 });
    }

    await dbConnect();

    // Count the attempt atomically before checking, so parallel guesses can't exceed the limit
    const request = await OtpRequest.findOneAndUpdate(
      { mobile, attempts: { $lt: MAX_OTP_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    );
    if (!request) {
      if (await OtpRequest.exists({ mobile })) {
        return new Response(JSON.stringify({ error: 'Too many incorrect attempts. Please request a new OTP.' }), { status: 429 });
      }
      return new Response(JSON.stringify({ error: 'OTP expired. Please request a new one.' }), { status: 401 });
    }

    if (!(await checkVerification(toE164(mobile), otp))) {
      return new Response(JSON.stringify({ error: 'Invalid or expired OTP' }), { status: 401 });
    }
    await OtpRequest.deleteOne({ mobile });

    await ensureUserIndexes();
    const invite = referralCode ? await resolveSignupCode(referralCode) : null;
    const { user, isNew } = await findOrCreateUser(mobile, fullName, invite?.agent?._id);
    if (user.status === 'SUSPENDED') {
      return new Response(JSON.stringify({ error: 'This account has been suspended. Please contact support.' }), { status: 403 });
    }

    const token = generateToken(user);

    // Ensure wallet exists
    const wallet = await Wallet.findOneAndUpdate(
      { userId: user._id },
      { $setOnInsert: { usdtAvailable: 0, usdtDeposited: 0, usdtWithdrawn: 0 } },
      { upsert: true, returnDocument: "after" }
    );

    // Codes only apply to brand-new accounts
    if (isNew && invite?.referrer) {
      const { referrer } = invite;
      if (!(await isInReferralChain(referrer, user._id))) {
        // Only set if still unset, so two concurrent logins can't both apply a code
        await User.updateOne({ _id: user._id, referredBy: null }, { $set: { referredBy: referrer._id } });
      }
    }

    // New accounts (and older ones without a name) finish their profile first
    const redirectTo = user.fullName ? '/home' : '/complete-profile';

    return new Response(
      JSON.stringify({
        token,
        redirectTo,
        message: 'OTP verified successfully',
        codeIgnored: !isNew && Boolean(referralCode),
        wallet,
      }),
      { status: 200 }
    );
  } catch (error) {
    console.error('Error verifying OTP:', JSON.stringify({
      name: error?.name,
      message: error?.message,
      stack: error?.stack,
      cause: error?.cause?.message || error?.cause,
    }));
    return new Response(JSON.stringify({ error: 'Server error' }), { status: 500 });
  }
}
