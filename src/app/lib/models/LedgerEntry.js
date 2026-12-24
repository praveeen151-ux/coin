import mongoose from 'mongoose';
import { defineModel } from '../db';
import { ActorSchema } from './Actor';

// One line per change to a user's available USDT balance, written by lib/ledger.js wherever
// the wallet is updated. balanceAfter comes from the same atomic update, so it is exact even
// when changes race; a missing line shows up as a break in the running balance.
//
//   DEPOSIT              + deposit approved
//   WITHDRAWAL           - USDT locked when a withdrawal is claimed for payout
//   WITHDRAWAL_RETURNED  + locked USDT given back (withdrawal rejected or released)
//   ADJUSTMENT           +/- admin credit or debit (category + internal note)
//   REFERRAL             + referral commission earned from fromUserId's transaction
//   DEPOSIT_REVERSED     - an approved deposit taken back
//   REFERRAL_REVERSED    - a referral commission taken back
const LedgerEntrySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, required: true },
  amount: { type: Number, required: true }, // signed change
  balanceAfter: { type: Number, required: true },
  transactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', default: null },
  fromUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  category: { type: String, default: null },
  note: { type: String, default: null }, // admins only; never shown to the user
  actor: { type: ActorSchema, default: null },
}, { timestamps: { createdAt: true, updatedAt: false } });

LedgerEntrySchema.index({ userId: 1, createdAt: -1, _id: -1 });

export default defineModel('LedgerEntry', LedgerEntrySchema);
