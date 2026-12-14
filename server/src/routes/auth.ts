import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { prisma } from "../db";
import { signToken, COOKIE_NAME, cookieOptions } from "../lib/jwt";
import { ApiError } from "../lib/errors";
import { validateBody } from "../middleware/validate";
import { requireAuth } from "../middleware/auth";
import { defaultFields } from "../services/fields";

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      message: "Too many attempts. Please try again in a few minutes.",
      code: "RATE_LIMITED",
    },
  },
});

const registerSchema = z.object({
  email: z.string().email("Invalid email address").transform((v) => v.toLowerCase()),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  name: z.string().min(1, "Name is required").max(100),
});

const loginSchema = z.object({
  email: z.string().email("Invalid email address").transform((v) => v.toLowerCase()),
  password: z.string().min(1, "Password is required"),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(128),
});

function publicUser(u: { id: string; email: string; name: string; role: string }) {
  return { id: u.id, email: u.email, name: u.name, role: u.role };
}

router.post(
  "/register",
  authLimiter,
  validateBody(registerSchema),
  async (req, res, next) => {
    try {
      const { email, password, name } = req.body;
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        throw new ApiError(409, "An account with this email already exists", "EMAIL_TAKEN");
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          name,
          settings: {
            create: {
              fields: defaultFields() as any,
            },
          },
        },
      });

      const token = signToken({ userId: user.id, email: user.email });
      res.cookie(COOKIE_NAME, token, cookieOptions());
      res.status(201).json({ user: publicUser(user) });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/login",
  authLimiter,
  validateBody(loginSchema),
  async (req, res, next) => {
    try {
      const { email, password } = req.body;
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) {
        throw new ApiError(401, "Invalid email or password", "INVALID_CREDENTIALS");
      }
      const ok = await bcrypt.compare(password, user.passwordHash);
      if (!ok) {
        throw new ApiError(401, "Invalid email or password", "INVALID_CREDENTIALS");
      }

      const token = signToken({ userId: user.id, email: user.email });
      res.cookie(COOKIE_NAME, token, cookieOptions());
      res.json({ user: publicUser(user) });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/change-password",
  authLimiter,
  requireAuth,
  validateBody(changePasswordSchema),
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body;
      const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
      if (!user) {
        throw new ApiError(401, "Account no longer exists", "UNAUTHORIZED");
      }
      const ok = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!ok) {
        throw new ApiError(401, "Current password is incorrect", "INVALID_CREDENTIALS");
      }
      const passwordHash = await bcrypt.hash(newPassword, 10);
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });
      // Refresh the session cookie so the user stays signed in (and gets a
      // fresh 7-day expiry) right after the password change.
      const token = signToken({ userId: user.id, email: user.email });
      res.cookie(COOKIE_NAME, token, cookieOptions());
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

router.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE_NAME, { path: "/" });
  res.json({ ok: true });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default router;