import { Request, Response, NextFunction } from "express";
import { verifyToken, COOKIE_NAME } from "../lib/jwt";
import { prisma } from "../db";
import { ApiError } from "../lib/errors";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

/** Emails granted the admin role via the ADMIN_EMAILS env var (comma-separated). */
function isAdminEmail(email: string): boolean {
  const list = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) {
      throw new ApiError(401, "Authentication required", "UNAUTHORIZED");
    }
    const payload = verifyToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true, name: true, role: true },
    });
    if (!user) {
      throw new ApiError(401, "Account no longer exists", "UNAUTHORIZED");
    }
    req.user = { ...user, role: isAdminEmail(user.email) ? "admin" : user.role };
    next();
  } catch (err) {
    if (err instanceof ApiError) {
      next(err);
      return;
    }
    next(new ApiError(401, "Invalid or expired session", "UNAUTHORIZED"));
  }
}