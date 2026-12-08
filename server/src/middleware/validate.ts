import { Request, Response, NextFunction } from "express";
import { ZodSchema } from "zod";

export function validateBody(schema: ZodSchema<any>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const first = result.error.issues[0];
      const path = first?.path?.length ? `${first.path.join(".")}: ` : "";
      const message = `${path}${first?.message || "Invalid request"}`;
      res.status(400).json({
        error: { message, code: "VALIDATION_ERROR", issues: result.error.issues },
      });
      return;
    }
    req.body = result.data;
    next();
  };
}