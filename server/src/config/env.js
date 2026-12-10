import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load server/.env if present, then fall back to root .env
const serverEnvPath = path.resolve(__dirname, '../../.env');
const rootEnvPath = path.resolve(__dirname, '../../../.env');

if (fs.existsSync(serverEnvPath)) {
  dotenv.config({ path: serverEnvPath });
} else if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
} else {
  dotenv.config();
}

const normalizeOrigin = (value) => String(value || '').trim().replace(/\/+$/, '');

const parseOrigins = (rawOrigins) => {
  if (!rawOrigins) {
    return ['http://localhost:5173', 'http://localhost:3000'];
  }
  return rawOrigins
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);
};

const nodeEnv = process.env.NODE_ENV || 'development';

export const env = {
  nodeEnv,
  serverPort:
    nodeEnv === 'production'
      ? Number(process.env.PORT || process.env.SERVER_PORT || 5000)
      : Number(process.env.SERVER_PORT || process.env.PORT || 5000),
  unifiedPort: Number(process.env.PORT || 3000),
  clientOrigins: parseOrigins(process.env.CLIENT_ORIGIN),
  appUrl: normalizeOrigin(process.env.APP_URL),
};
