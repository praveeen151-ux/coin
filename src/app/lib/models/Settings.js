import mongoose from 'mongoose';
import { defineModel } from '../db';

const TickerSchema = new mongoose.Schema({
  pair: { type: String, required: true },
  price: { type: String, default: '' },
  change: { type: String, default: '' },
}, { _id: false });

// Bonus INR per USDT added to the platform rate for sells of at least minAmount USDT
const RateTierSchema = new mongoose.Schema({
  minAmount: { type: Number, required: true },
  bonus: { type: Number, required: true },
}, { _id: false });

// Cryptographic anti-tamper seal signed by the admin via Authenticator App (TOTP)
const WalletSealSchema = new mongoose.Schema({
  signature: { type: String, default: '' },
  signedAt: { type: Date, default: null },
  signedByAdminId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  signedByEmail: { type: String, default: '' },
  totpStep: { type: Number, default: 0 },
}, { _id: false });

const SettingsSchema = new mongoose.Schema({
  rate: { type: Number, default: 102 },
  rateTiers: {
    type: [RateTierSchema],
    default: [
      { minAmount: 980.4, bonus: 0.25 },
      { minAmount: 1960.79, bonus: 0.5 },
      { minAmount: 2941.18, bonus: 1 },
      { minAmount: 4901.97, bonus: 1.5 },
    ],
  },
  withdrawMin: { type: Number, default: 50 },
  withdrawMax: { type: Number, default: 0 },
  withdrawFee: { type: Number, default: 0 },
  withdrawFeePercent: { type: Number, default: 0 },
  depositMin: { type: Number, default: 100 },
  // Deposit wallets must only ever come from the admin panel, never from code defaults
  trc20Address: { type: String, default: '' },
  erc20Address: { type: String, default: '' },
  trc20QrUrl: { type: String, default: '' },
  erc20QrUrl: { type: String, default: '' },
  walletSeal: { type: WalletSealSchema, default: () => ({}) },
  referralLevel1: { type: Number, default: 0.1 },
  referralLevel2: { type: Number, default: 0.03 },
  referralLevel3: { type: Number, default: 0.02 },
  referralLevel4: { type: Number, default: 0.01 },
  referralLevel5: { type: Number, default: 0.01 },
  moderatorAmountLimit: { type: Number, default: 500 },
  // Agents: the highest commission an agent can be given, how long commission stays on
  // hold before it can be paid, and agent self-service withdrawal limits (USDT)
  agentMaxCommission: { type: Number, default: 10 },
  agentHoldDays: { type: Number, default: 7 },
  agentWithdrawMin: { type: Number, default: 10 },
  agentWithdrawMax: { type: Number, default: 0 },
  // Exchange rates shown in the UI (admin configurable)
  wazirxAvg: { type: Number, default: 90.69 },
  wazirxMin: { type: Number, default: 90.69 },
  wazirxMax: { type: Number, default: 90.76 },
  binanceAvg: { type: Number, default: 94.34 },
  binanceMin: { type: Number, default: 94.99 },
  binanceMax: { type: Number, default: 96.2 },
  // App content & links (admin configurable)
  supportUrl: { type: String, default: '' },
  apkUrl: { type: String, default: 'https://app.coinswitch.pro/CoinSwitch.apk' },
  businessUrl: { type: String, default: 'https://t.me/Coinswitch' },
  appVersion: { type: String, default: 'v3.2.1' },
  tickers: {
    type: [TickerSchema],
    default: [
      { pair: 'ETH USDT', price: '1.2491', change: '+2.29%' },
      { pair: 'BTC USDT', price: '1.1891', change: '+1.72%' },
      { pair: 'USD USDT', price: '1.0003', change: '+0.11%' },
    ],
  },
}, { timestamps: true });

export default defineModel('Settings', SettingsSchema, { reloadInDev: true });
