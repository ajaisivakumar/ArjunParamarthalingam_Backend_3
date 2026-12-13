import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.warn('[DB] Warning: DATABASE_URL is not set in environment variables.');
}

const connectionString = process.env.DATABASE_URL
  ? new URL(process.env.DATABASE_URL)
  : undefined;
connectionString?.searchParams.delete('sslmode');

const isLocalDb =
  process.env.DATABASE_URL?.includes('localhost') ||
  process.env.DATABASE_URL?.includes('127.0.0.1');

export const pool = new Pool({
  connectionString: connectionString?.toString(),
  ssl: isLocalDb ? false : { rejectUnauthorized: true },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('[DB] Unexpected idle client error:', err.message);
});

export async function query(text, params) {
  return pool.query(text, params);
}
