import mongoose from 'mongoose';
import { defineModel } from '../db';

const CryptoWalletSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  address: { type: String, required: true },
  network: { type: String, default: 'TRC20' },
  currency: { type: String, default: 'USDT' },
  label: { type: String, default: '' },
  isSelected: { type: Boolean, default: false },
}, { timestamps: true });

CryptoWalletSchema.index({ userId: 1, address: 1 }, { unique: true });

export default defineModel('CryptoWallet', CryptoWalletSchema);

