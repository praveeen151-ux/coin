import mongoose from 'mongoose';
import { defineModel } from '../db';
import { ActorSchema } from './Actor';

// What an agent earned from one approved deposit of a user they brought. The percentage is
// kept as it was at the time, so changing an agent's rate only affects later deposits.
// transactionId is unique: one deposit can never pay commission twice.
//   EARNED    counts towards the agent's balance; can be paid once payableAt has passed
//   REVERSED  cancelled by an admin. If it was already paid, the balance goes down, which
//             comes off the next payout.
const AgentCommissionSchema = new mongoose.Schema({
  agentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  transactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', required: true, unique: true },
  depositAmount: { type: Number, required: true },
  commissionPercent: { type: Number, required: true },
  amount: { type: Number, required: true },
  status: { type: String, enum: ['EARNED', 'REVERSED'], default: 'EARNED' },
  payableAt: { type: Date, required: true },
  reversal: {
    type: new mongoose.Schema({ reason: String, at: Date, by: ActorSchema }, { _id: false }),
    default: null,
  },
}, { timestamps: true });

AgentCommissionSchema.index({ agentId: 1, createdAt: -1 });
AgentCommissionSchema.index({ userId: 1, createdAt: -1 });
AgentCommissionSchema.index({ status: 1, createdAt: -1 });

export default defineModel('AgentCommission', AgentCommissionSchema);
