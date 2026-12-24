import mongoose from 'mongoose';
import { defineModel } from '../db';

// Tracks OTP sends and check attempts per mobile number, before an account exists.
// The code itself lives at Twilio. Records expire 15 minutes after the last send.
const OtpRequestSchema = new mongoose.Schema({
  mobile: { type: String, required: true, unique: true },
  sentAt: { type: Date, required: true, expires: 15 * 60 },
  attempts: { type: Number, default: 0 },
});

export default defineModel('OtpRequest', OtpRequestSchema);
