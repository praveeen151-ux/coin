import mongoose from 'mongoose';
import { defineModel } from '../db.js';
// Explicit extension: scripts/migrate-mobile-login.mjs imports this model under plain Node
import { ActorSchema } from './Actor.js';

const UserSchema = new mongoose.Schema({
  // Login identity: verified 10-digit Indian mobile number (see lib/phone.js)
  mobile: { type: String },
  // Optional profile field; older accounts were created with an email
  email: { type: String },
  fullName: { type: String, default: null },
  referralCode: { type: String, unique: true, sparse: true, default: null },
  referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  // The agent who brought this user (a moderator with agent mode on)
  agentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  agentAssignedAt: { type: Date, default: null },
  agentSource: { type: String, enum: ['CODE', 'ADMIN', null], default: null },
  // SUSPENDED accounts can't log in and their existing sessions stop working (lib/auth.js).
  // Accounts created before this field existed have no status and count as active.
  status: { type: String, enum: ['ACTIVE', 'SUSPENDED'], default: 'ACTIVE' },
  // Login tokens issued before this stop working; set when an admin changes the mobile number
  tokensValidFrom: { type: Date, default: null },
  suspension: {
    type: new mongoose.Schema({ reason: String, at: Date, by: ActorSchema }, { _id: false }),
    default: null,
  },
}, { timestamps: true });

// Partial (not sparse) so accounts without the field, or with null, never collide
UserSchema.index({ mobile: 1 }, { unique: true, partialFilterExpression: { mobile: { $type: 'string' } } });
UserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
UserSchema.index({ referredBy: 1, createdAt: -1 });
UserSchema.index({ agentId: 1, createdAt: -1 });

export default defineModel('User', UserSchema);
