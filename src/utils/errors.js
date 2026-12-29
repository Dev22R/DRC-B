export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export const badRequest = (message, details) =>
  new AppError(message, 400, 'BAD_REQUEST', details);
export const unauthorized = (message = 'Unauthorized') =>
  new AppError(message, 401, 'UNAUTHORIZED');
export const forbidden = (message = 'Forbidden') =>
  new AppError(message, 403, 'FORBIDDEN');
export const notFound = (message = 'Resource not found') =>
  new AppError(message, 404, 'NOT_FOUND');
export const tooManyRequests = (message = 'Too many requests') =>
  new AppError(message, 429, 'RATE_LIMITED');
