// Create the tables (safe to re-run).   npm run db:init
import fs from 'node:fs';
import { pool } from '../lib/db.js';

const sql = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
try {
  await pool.query(sql);
  console.log('Database ready.');
} catch (e) {
  console.error('Could not create the tables:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
