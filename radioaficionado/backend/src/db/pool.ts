import { Pool } from 'pg';

export const pool = new Pool({
  host: process.env.RADIOAFICIONADO_DB_HOST || 'localhost',
  database: process.env.RADIOAFICIONADO_DB_NAME || 'radioaficionado',
  user: process.env.RADIOAFICIONADO_DB_USER || 'radioaficionado',
  password: process.env.RADIOAFICIONADO_DB_PASSWORD,
  port: parseInt(process.env.RADIOAFICIONADO_DB_PORT || '5432', 10),
});

// Without a listener, Postgres closing an idle connection would crash the process.
pool.on('error', (err) => {
  console.error('Unexpected pg pool error:', err.message);
});
