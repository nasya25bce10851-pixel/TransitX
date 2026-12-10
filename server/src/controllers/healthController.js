import { env } from '../config/env.js';

export function getHealth(_req, res) {
  res.status(200).json({
    status: 'ok',
    service: 'TransitX API',
    version: '1.0.0',
    stage: 'Stage 11 — Production',
    environment: env.nodeEnv,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
