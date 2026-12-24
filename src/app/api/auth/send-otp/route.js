import dbConnect from '@/lib/db';
import OtpRequest from '@/lib/models/OtpRequest';
import { normalizeMobile, toE164 } from '@/lib/phone';
import { sendVerification } from '@/lib/twilio';
import { resolveSignupCode } from '@/lib/agents';

// Matches the resend cooldown shown on the login page
const RESEND_COOLDOWN_MS = 30 * 1000;

// A cold start has to open the Mongo connection and then call Twilio, which together can run
// past the platform's 10s default. The request is then killed and the client gets an HTML
// error page instead of JSON, which it can only report as "Something went wrong".
export const maxDuration = 30;

export async function POST(req) {
  try {
    const body = await req.json();
    const mobile = normalizeMobile(body.mobile);
    if (!mobile) {
      return new Response(JSON.stringify({ error: 'Please enter a valid 10-digit mobile number' }), { status: 400 });
    }

    // Also builds the unique index on mobile, which makes the cooldown below atomic
    await dbConnect();

    // Catch a mistyped agent or invite code before spending an SMS on it
    if (body.code && !(await resolveSignupCode(body.code))) {
      return new Response(JSON.stringify({ error: "That agent or invite code isn't valid. Check it, or leave the box empty." }), { status: 400 });
    }

    // Record the send only if the last one was over the cooldown ago. If a recent record
    // exists the filter misses, the upsert tries to insert a duplicate, and we know to refuse.
    let previous;
    try {
      previous = await OtpRequest.findOneAndUpdate(
        { mobile, sentAt: { $lte: new Date(Date.now() - RESEND_COOLDOWN_MS) } },
        { $set: { sentAt: new Date(), attempts: 0 } },
        { upsert: true, returnDocument: 'before' }
      );
    } catch (err) {
      if (err.code === 11000) {
        return new Response(JSON.stringify({ error: 'Please wait before requesting another OTP' }), { status: 429 });
      }
      throw err;
    }

    const result = await sendVerification(toE164(mobile));
    if (!result.ok) {
      // No SMS went out, so release the cooldown instead of making the user wait 30s to retry
      if (previous) {
        await OtpRequest.updateOne({ mobile }, { $set: { sentAt: previous.sentAt, attempts: previous.attempts ?? 0 } });
      } else {
        await OtpRequest.deleteOne({ mobile });
      }
      return new Response(
        JSON.stringify({ error: result.rateLimited ? 'Too many OTP requests. Please try again later.' : 'Failed to send OTP. Please try again.' }),
        { status: result.rateLimited ? 429 : 502 }
      );
    }

    return new Response(JSON.stringify({ message: 'OTP sent to your mobile' }), { status: 200 });
  } catch (error) {
    console.error('Error sending OTP:', JSON.stringify({
      name: error?.name,
      message: error?.message,
      stack: error?.stack,
      cause: error?.cause?.message || error?.cause,
    }));
    return new Response(JSON.stringify({ error: 'Server error' }), { status: 500 });
  }
}
