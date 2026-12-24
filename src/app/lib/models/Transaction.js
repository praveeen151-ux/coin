import mongoose from 'mongoose';
import { defineModel } from '../db';
import { ActorSchema } from './Actor';

const HistorySchema = new mongoose.Schema({
  status: String,
  at: Date,
  by: ActorSchema,
  note: String,
}, { _id: false });

const TransactionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  depositId: { type: String, required: true, unique: true },
  txnId: { type: String, unique: true, sparse: true },
  type: { type: String, required: true },
  amount: { type: Number, required: true },
  fee: { type: Number, default: 0 },
  netAmount: { type: Number, default: null },
  // For SELL: platform rate (INR per USDT) and payout locked in when the request was made
  rate: { type: Number, default: null },
  inrAmount: { type: Number, default: null },
  currency: { type: String, default: 'USDT' },
  network: { type: String, default: null },
  paymentMethod: { type: String, enum: ['NEFT', 'IMPS', null], default: null },
  address: { type: String, default: null },
  // DEPOSIT: PENDING -> SUCCESS | FAILED; SUCCESS -> REVERSED (an admin took the money back)
  // SELL:    PENDING -> PROCESSING (claimed, USDT locked) -> SUCCESS (paid) | FAILED (rejected)
  status: { type: String, default: 'PENDING' },
  description: { type: String, default: null },
  bankDetails: { type: mongoose.Schema.Types.Mixed },
  claimedBy: { type: ActorSchema, default: null },
  claimedAt: { type: Date, default: null },
  processedBy: { type: ActorSchema, default: null },
  processedAt: { type: Date, default: null },
  // Bank reference (UTR) of the INR payout; unique so one transfer can't settle two requests.
  // No default: the sparse index must skip requests that don't have one.
  payoutRef: { type: String, unique: true, sparse: true },
  rejectionReason: { type: String, default: null },
  reversal: {
    type: new mongoose.Schema({ reason: String, at: Date, by: ActorSchema }, { _id: false }),
    default: null,
  },
  history: { type: [HistorySchema], default: [] },
}, { timestamps: true });

TransactionSchema.index({ type: 1, status: 1, createdAt: -1 });
TransactionSchema.index({ userId: 1, createdAt: -1 });
// Dashboard analytics narrow completed requests by updatedAt (always >= the completion time)
TransactionSchema.index({ status: 1, updatedAt: -1 });

export default defineModel('Transaction', TransactionSchema, { reloadInDev: true });
