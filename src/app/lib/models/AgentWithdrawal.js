import mongoose from 'mongoose';
import { defineModel } from '../db';
import { ActorSchema } from './Actor';

const HistorySchema = new mongoose.Schema({
  status: String,
  at: Date,
  by: ActorSchema,
  note: String,
}, { _id: false });

// Self-service withdrawal request submitted by an agent against their payable commission balance.
// PENDING / PROCESSING reserve the requested USDT so it cannot be withdrawn or paid twice.
// When PAID, a linked AgentPayout document is created as the canonical payout ledger record.
const AgentWithdrawalSchema = new mongoose.Schema({
  agentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
  requestId: { type: String, required: true, unique: true },
  amount: { type: Number, required: true },
  // Locked platform rate and INR quote when channel === 'BANK'
  rate: { type: Number, default: null },
  inrAmount: { type: Number, default: null },
  channel: { type: String, enum: ['CRYPTO', 'BANK'], required: true },
  network: { type: String, default: null },
  address: { type: String, default: null },
  bankDetails: {
    type: new mongoose.Schema({
      payeeName: String,
      accountNo: String,
      bankName: String,
      ifsc: String,
    }, { _id: false }),
    default: null,
  },
  status: {
    type: String,
    enum: ['PENDING', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED', 'VOIDED'],
    default: 'PENDING',
  },
  note: { type: String, default: null },
  claimedBy: { type: ActorSchema, default: null },
  claimedAt: { type: Date, default: null },
  processedBy: { type: ActorSchema, default: null },
  processedAt: { type: Date, default: null },
  // Transaction hash or bank UTR settled by admin; omitted until PAID so sparse unique index skips open rows.
  payoutRef: { type: String, unique: true, sparse: true },
  payoutId: { type: mongoose.Schema.Types.ObjectId, ref: 'AgentPayout', default: null },
  rejectionReason: { type: String, default: null },
  history: { type: [HistorySchema], default: [] },
}, { timestamps: true });

AgentWithdrawalSchema.index({ agentId: 1, createdAt: -1 });
AgentWithdrawalSchema.index({ status: 1, createdAt: -1 });

export default defineModel('AgentWithdrawal', AgentWithdrawalSchema, { reloadInDev: true });
