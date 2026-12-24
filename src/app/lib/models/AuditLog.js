import mongoose from 'mongoose';
import { defineModel } from '../db';

// Append-only record of every admin and moderator action (approvals, payouts, wallet
// adjustments, settings changes, team changes, logins). Written through lib/audit.js.
const AuditLogSchema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  actorEmail: { type: String, default: '' },
  actorRole: { type: String, default: '' }, // admin | moderator ('' when unknown, e.g. a failed login)
  action: { type: String, required: true },
  targetType: { type: String, default: null }, // transaction | user | settings | admin
  targetId: { type: String, default: null },
  summary: { type: String, default: '' },
  // { field: { from, to } } for edits such as settings changes
  changes: { type: mongoose.Schema.Types.Mixed, default: undefined },
  ip: { type: String, default: null },
}, { timestamps: { createdAt: true, updatedAt: false } });

AuditLogSchema.index({ createdAt: -1 });
AuditLogSchema.index({ actorId: 1, createdAt: -1 });
AuditLogSchema.index({ action: 1, createdAt: -1 });
AuditLogSchema.index({ targetId: 1 });

export default defineModel('AuditLog', AuditLogSchema);
