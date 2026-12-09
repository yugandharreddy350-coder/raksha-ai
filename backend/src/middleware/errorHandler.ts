import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    const details = err.errors.map((e) => ({
      field: e.path.join('.') || 'request',
      path: e.path.join('.'),
      message: e.message,
    }));
    const readable = details.map((d) => `${d.field}: ${d.message}`).join('; ');
    res.status(400).json({
      error: readable || 'Invalid request input',
      code: 'VALIDATION_ERROR',
      details,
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
