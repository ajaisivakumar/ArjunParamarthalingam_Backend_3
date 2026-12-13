import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { pool } from './db/pool.js';
import { seedDatabase } from './db/seed.js';
import publicRoutes from './routes/publicRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'production';
}

function validateProductionConfig() {
  if (process.env.NODE_ENV !== 'production') return;

  const required = ['DATABASE_URL', 'ADMIN_ID', 'ADMIN_PASSWORD', 'JWT_SECRET', 'FRONTEND_URL'];
  const missing = required.filter((name) => !process.env[name]?.trim());
  const invalid = [];

  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    invalid.push('JWT_SECRET must be at least 32 characters long');
  }
  if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length < 16) {
    invalid.push('ADMIN_PASSWORD must be at least 16 characters long');
  }
  if (process.env.DATABASE_URL && !/^postgres(?:ql)?:\/\//i.test(process.env.DATABASE_URL)) {
    invalid.push('DATABASE_URL must be a PostgreSQL connection URL');
  }
  if (process.env.FRONTEND_URL) {
    for (const origin of process.env.FRONTEND_URL.split(',').map((value) => value.trim()).filter(Boolean)) {
      try {
        if (new URL(origin).protocol !== 'https:') {
          invalid.push('FRONTEND_URL entries must use HTTPS');
          break;
        }
      } catch {
        invalid.push('FRONTEND_URL must contain valid HTTPS origins');
        break;
      }
    }
  }
  if (
    process.env.PORT &&
    (!Number.isInteger(Number(process.env.PORT)) ||
      Number(process.env.PORT) < 1 ||
      Number(process.env.PORT) > 65535)
  ) {
    invalid.push('PORT must be a valid TCP port');
  }

  if (missing.length || invalid.length) {
    const details = [...missing.map((name) => `${name} is required`), ...invalid];
    throw new Error(`Invalid production configuration: ${details.join('; ')}`);
  }
}

validateProductionConfig();

const schemaState = await pool.query(`
  SELECT
    to_regclass('site_content') IS NOT NULL AS has_site_content,
    to_regclass('portfolio_records') IS NOT NULL AS has_portfolio_records
`);
if (!schemaState.rows[0].has_site_content || !schemaState.rows[0].has_portfolio_records) {
  console.log('[DB] Portfolio schema is missing; initializing and seeding the database.');
  await seedDatabase();
}

const app = express();
const PORT = Number(process.env.PORT) || 4000;

// Needed behind Render / reverse proxy for secure cookies & rate limiting
app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
      },
    },
  })
);

app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again later.' },
  })
);

const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173,http://localhost:4173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map((origin) => new URL(origin).origin);

app.use(
  cors({
    origin(origin, callback) {
      // Allow server-to-server / curl without Origin header, and explicitly listed origins
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} is not allowed by CORS policy.`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/', (_req, res) => {
  res.json({
    service: 'Dr. P. Arjun Academic Portfolio API',
    health: '/api/health',
  });
});

app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);

// Central error handler without leaking stack traces
app.use((err, _req, res, _next) => {
  if (err?.message?.includes('CORS policy')) {
    return res.status(403).json({ error: err.message });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body contains invalid JSON.' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large.' });
  }
  console.error('[SERVER] Unhandled error:', err?.message || err);
  return res.status(500).json({ error: 'Internal server error.' });
});

const server = app.listen(PORT, () => {
  console.log(`[SERVER] Portfolio API listening on port ${PORT}`);
});

function shutdown(signal) {
  console.log(`[SERVER] ${signal} received; closing server.`);
  server.close((err) => {
    if (err) {
      console.error('[SERVER] Failed to close HTTP server cleanly:', err.message);
      process.exitCode = 1;
    }
    pool
      .end()
      .then(() => console.log('[SERVER] Database pool closed.'))
      .catch((poolError) => {
        console.error('[SERVER] Failed to close database pool:', poolError.message);
        process.exitCode = 1;
      });
  });
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
