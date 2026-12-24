import mongoose from 'mongoose';
import { defineModel } from '../db';
import { ActorSchema } from './Actor';

const ReferralSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  fromUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  transactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', required: true },
  level: { type: Number, required: true, min: 1, max: 5 },
  commissionPercent: { type: Number, required: true },
  amount: { type: Number, required: true },
  // Older records have no status and count as paid
  status: { type: String, enum: ['PAID', 'REVERSED'], default: 'PAID' },
  reversal: {
    // recovered: what could be taken from the earner's balance, which may be less than amount
    type: new mongoose.Schema({ reason: String, at: Date, by: ActorSchema, recovered: Number }, { _id: false }),
    default: null,
  },
}, { timestamps: true });

// One commission per earner per transaction. AgentCommission has the same guarantee through
// a unique transactionId; this is the referral equivalent, and it is what makes
// distributeReferralCommission safe to run twice for the same transaction.
//
// If older data already holds duplicates the build fails, which dbConnect logs and carries on
// from: the insert-first order in referralCommission.js still holds without it, there is just
// no database-level guarantee until the duplicates are cleared
// (scripts/check-referral-duplicates.mjs).
ReferralSchema.index({ transactionId: 1, userId: 1 }, { unique: true });

export default defineModel('Referral', ReferralSchema);
