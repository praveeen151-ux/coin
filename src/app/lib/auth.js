// lib/auth.js
import dbConnect from "./db";
import User from "./models/User";
import Wallet from "./models/Wallet";
import jwt from "jsonwebtoken";

// No fallback: a guessable default secret would let anyone forge login tokens
const getJwtSecret = () => process.env.JWT_SECRET;

/**
 * Generate JWT for a user
 * @param {Object} user - User object
 * @returns {string} token
 */
export function generateToken(user) {
  const secret = getJwtSecret();
  if (!secret) throw new Error("JWT_SECRET is not set");
  const payload = { id: user._id };
  return jwt.sign(payload, secret, { expiresIn: "30d" });
}

/**
 * Verify JWT token and return payload
 * @param {string} token
 * @returns {Object|null} payload
 */
export function verifyToken(token) {
  const secret = getJwtSecret();
  if (!secret) return null;
  try {
    return jwt.verify(token, secret);
  } catch (err) {
    console.error("JWT verification failed:", err);
    return null;
  }
}

/**
 * Get current logged-in user from the request
 * @param {Request} req - Next.js App Router request
 * @returns {Promise<Object|null>} User
 */
export async function getCurrentUser(req) {
  try {
    const authHeader = req.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;

    const token = authHeader.split(" ")[1];
    const payload = verifyToken(token);
    if (!payload) return null;

    await dbConnect();
    const user = await User.findById(payload.id).lean();
    // A suspended account is signed out everywhere at once: its tokens stop working here
    if (!user || user.status === "SUSPENDED") return null;
    if (user.tokensValidFrom && payload.iat * 1000 < new Date(user.tokensValidFrom).getTime()) return null;

    const wallet = await Wallet.findOne({ userId: user._id }).lean();
    user.wallet = wallet || null;

    return user;
  } catch (err) {
    console.error("getCurrentUser error:", err);
    return null;
  }
}
