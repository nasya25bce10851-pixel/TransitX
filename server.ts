import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/src/app.js';
import { env } from './server/src/config/env.js';
import { errorHandler } from './server/src/middleware/errorHandler.js';
import { logger } from './server/src/utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startUnifiedServer() {
  const app = createApp({ standalone: false });
  const port = env.unifiedPort;

  if (env.nodeEnv !== 'production') {
    const vite = await createViteServer({
      configFile: path.resolve(__dirname, 'vite.config.ts'),
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Production build not found. Run npm run build first.');
      }
    });
  }

  app.use(errorHandler);

  app.listen(port, '0.0.0.0', () => {
    logger.info(`TransitX unified server listening on http://localhost:${port}`);
    logger.info(`API health check available at http://localhost:${port}/api/health`);
  });
}

startUnifiedServer().catch((err) => {
  logger.error('Failed to start TransitX unified server', err);
  process.exit(1);
});
