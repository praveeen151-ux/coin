import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import dbConnect from "./db";
import Admin from "./models/Admin";

const getJwtSecret = () => process.env.ADMIN_JWT_SECRET;

// The signed token from the admin cookie, or null if it's missing, expired or tampered with.
export function readAdminToken(req) {
  const token = req.cookies.get("adminToken")?.value;
  const secret = getJwtSecret();
  if (!token || !secret) return null;
  try {
    const decoded = jwt.verify(token, secret);
    return mongoose.isValidObjectId(decoded?.id) ? decoded : null;
  } catch {
    return null;
  }
}

// Verify admin token from cookie (used by server-side admin APIs).
// The account is re-checked in the DB so disabled/deleted accounts lose access immediately.
export async function verifyAdminCookie(req) {
  const decoded = readAdminToken(req);
  if (!decoded) return null;

  await dbConnect();
  const admin = await Admin.findById(decoded.id).select("email role tokenVersion disabled agent").lean();
  if (!admin || admin.disabled || (admin.tokenVersion || 0) !== (decoded.tv || 0)) return null;

  const isSuperAdmin = admin.role === "admin";
  const role = isSuperAdmin ? "admin" : "agent";
  const session = { id: admin._id.toString(), email: admin.email, role };
  if (role === "agent") {
    session.agent = admin.agent?.code
      ? { enabled: Boolean(admin.agent.enabled ?? true), code: admin.agent.code, commissionPercent: admin.agent.commissionPercent || 0 }
      : null;
  }
  return session;
}

export function signAdminToken(admin) {
  const secret = getJwtSecret();
  if (!secret) throw new Error("ADMIN_JWT_SECRET is not set");
  return jwt.sign(
    { id: admin._id, email: admin.email, role: admin.role || "admin", tv: admin.tokenVersion || 0 },
    secret,
    { expiresIn: "7d" }
  );
}

export function setAdminCookie(response, token) {
  response.cookies.set("adminToken", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60, // 7 days
    path: "/",
  });
}
