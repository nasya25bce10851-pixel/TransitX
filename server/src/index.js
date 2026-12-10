import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';

const app = createApp({ standalone: true });

app.listen(env.serverPort, '0.0.0.0', () => {
  logger.info(`TransitX standalone API server listening on http://localhost:${env.serverPort}`);
  logger.info(`Health check available at http://localhost:${env.serverPort}/api/health`);
});
