import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(req, res, _next) {
  res.status(404).json({
    status: 'error',
    message: `Route not found: ${req.method} ${req.originalUrl}`,
    timestamp: new Date().toISOString(),
  });
}

export function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || err.status || 500;
  const message =
    statusCode >= 500 && env.nodeEnv === 'production'
      ? 'Internal server error'
      : err.message || 'Internal server error';

  logger.error(`${req.method} ${req.originalUrl} -> ${statusCode}`, err.stack || err.message);

  res.status(statusCode).json({
    status: 'error',
    message,
    ...(env.nodeEnv !== 'production' && err.stack ? { stack: err.stack } : {}),
    timestamp: new Date().toISOString(),
  });
}
