import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import healthRoutes from './routes/healthRoutes.js';
import protectedRoutes from './routes/protectedRoutes.js';

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (env.clientOrigins.includes(origin)) return true;
  if (env.appUrl && origin === env.appUrl) return true;

  try {
    const parsed = new URL(origin);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname.endsWith('.run.app'))
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export function createApp({ standalone = true } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(
    cors({
      origin(origin, callback) {
        if (isAllowedOrigin(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  // API routes
  app.use('/api/health', healthRoutes);
  app.use('/api', protectedRoutes);

  // Guard unmatched /api/* endpoints before any SPA fallback
  app.use('/api', notFoundHandler);

  if (standalone) {
    app.get('/', (_req, res) => {
      res.status(200).json({
        name: 'TransitX API Server',
        healthEndpoint: '/api/health',
      });
    });
    app.use(notFoundHandler);
    app.use(errorHandler);
  }

  return app;
}
