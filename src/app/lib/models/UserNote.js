import mongoose from 'mongoose';
import { defineModel } from '../db';
import { ActorSchema } from './Actor';

// Internal notes admins keep about a user (never shown to the user)
const UserNoteSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, maxlength: 2000 },
  author: { type: ActorSchema, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

UserNoteSchema.index({ userId: 1, createdAt: -1 });

export default defineModel('UserNote', UserNoteSchema);
