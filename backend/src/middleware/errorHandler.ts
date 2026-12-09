import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  if (err instanceof Error) {
    const status = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(status).json({
      error: status === 500 ? 'Internal server error' : err.message,
      ...(process.env.NODE_ENV !== 'production' ? { detail: err.message } : {}),
    });
    return;
  }

  res.status(500).json({ error: 'Unknown server error' });
}
