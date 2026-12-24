import { NextResponse } from 'next/server';
import { verifyAdminCookie } from '@/lib/adminAuth';

// MARKET_PRICE_URL is only for pointing at a local stub in tests
const getSourceUrl = () => process.env.MARKET_PRICE_URL || 'https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=inr';
const CACHE_MS = 60 * 1000;
let cached = { at: 0, price: null };

// GET /api/admin/market-price — live USDT/INR for reference next to the rate field. Only
// informational, so any failure just answers price: null and the page leaves it out.
export async function GET(req) {
  const admin = await verifyAdminCookie(req);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (admin.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  if (Date.now() - cached.at > CACHE_MS) {
    let price = null;
    try {
      const res = await fetch(getSourceUrl(), { signal: AbortSignal.timeout(4000), cache: 'no-store' });
      const value = res.ok ? (await res.json())?.tether?.inr : null;
      price = typeof value === 'number' && value > 0 ? value : null;
    } catch {
      price = null;
    }
    cached = { at: Date.now(), price };
  }
  return NextResponse.json({ price: cached.price, source: 'CoinGecko', at: new Date(cached.at) }, { headers: { 'Cache-Control': 'no-store' } });
}
