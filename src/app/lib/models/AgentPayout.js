import mongoose from 'mongoose';
import { defineModel } from '../db';
import { ActorSchema } from './Actor';

// Money an admin sent to an agent. The bank reference is unique, so one transfer can't be
// recorded twice.
const AgentPayoutSchema = new mongoose.Schema({
  agentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
  withdrawalId: { type: mongoose.Schema.Types.ObjectId, ref: 'AgentWithdrawal', default: null },
  channel: { type: String, enum: ['CRYPTO', 'BANK'], default: null },
  destination: { type: String, default: null },
  amount: { type: Number, required: true },
  reference: { type: String, required: true, unique: true },
  note: { type: String, default: null },
  paidBy: { type: ActorSchema, required: true },
  // VOIDED: recorded by mistake, so it no longer counts. The reference gets a suffix to free it
  // for the correct record, and originalReference keeps what was entered.
  status: { type: String, enum: ['PAID', 'VOIDED'], default: 'PAID' },
  originalReference: { type: String, default: null },
  void: {
    type: new mongoose.Schema({ reason: String, at: Date, by: ActorSchema }, { _id: false }),
    default: null,
  },
}, { timestamps: { createdAt: true, updatedAt: false } });

AgentPayoutSchema.index({ agentId: 1, createdAt: -1 });

export default defineModel('AgentPayout', AgentPayoutSchema);
