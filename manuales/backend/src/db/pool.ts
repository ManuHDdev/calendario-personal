import { Pool } from 'pg';

export const pool = new Pool({
  host: process.env.MANUALES_DB_HOST || 'localhost',
  database: process.env.MANUALES_DB_NAME || 'manuales',
  user: process.env.MANUALES_DB_USER || 'manuales',
  password: process.env.MANUALES_DB_PASSWORD,
  port: parseInt(process.env.MANUALES_DB_PORT || '5432', 10),
});

// Without a listener, Postgres closing an idle connection would crash the process.
pool.on('error', (err) => {
  console.error('Unexpected pg pool error:', err.message);
});
