// Database connection and shared reference lists.
import pg from 'pg';

// Load .env when present (local use). On a server, set the variables in the host's panel instead.
try { process.loadEnvFile(); } catch { /* no .env file */ }

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

// Keep DATE columns as plain 'YYYY-MM-DD' strings (no time-zone shifts).
pg.types.setTypeParser(1082, v => v);

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: 10,
});

/** Run fn(client) inside a transaction; rolls back on any error. */
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// ---------- Portal wording ----------
export const CASE_TYPES = ['Conciliation', 'First Instance', 'Appeal', 'Reconsideration', 'Objection',
  'Enforcement', 'Offer And Deposit', 'Payment Writ', 'Petition Order', 'Grievance'];
export const CATEGORIES = ['Residential', 'Commercial', 'Industrial'];
export const STATUSES = ['Active', 'Pending', 'On Hold', 'PendingForPayment', 'Draft', 'Closed', 'Cancel', 'Rejected', 'Deleted'];
export const RESULTS = ['Won', 'Lost', 'Settled', 'No settlement'];

/** An error whose message is safe to show the user. */
export class UserError extends Error {}

/** "4/12345/2026" or "04/12345/2026-Residential" → "04/12345/2026"; otherwise null. */
export function normCaseNo(s) {
  const m = String(s ?? '').match(/^\s*(\d{1,2})\/(\d{5})\/(\d{4})/);
  return m ? m[1].padStart(2, '0') + '/' + m[2] + '/' + m[3] : null;
}

/** 'YYYY-MM-DD' that is a real date → same string; otherwise null. */
export function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : null;
}

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
