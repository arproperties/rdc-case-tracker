// Create or reset a staff account from the command line.
//   npm run user -- <username> <admin|viewer> "<Full name>"
// You are asked for the password. For scripts, pass it in RDC_PASSWORD instead.
import readline from 'node:readline';
import { pool } from '../lib/db.js';
import { hashPassword } from '../lib/auth.js';

const [username, role, name] = process.argv.slice(2);
if (!username || !['admin', 'viewer'].includes(role) || !name) {
  console.log('Usage: npm run user -- <username> <admin|viewer> "<Full name>"');
  process.exit(1);
}
if (!/^[A-Za-z0-9._-]{3,50}$/.test(username)) { console.log('Username: 3–50 letters, numbers, dots or dashes.'); process.exit(1); }

async function askHidden(q) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = s => { if (!rl.muted) rl.output.write(s); };
  return new Promise(res => { rl.question(q, a => { rl.close(); process.stdout.write('\n'); res(a.trim()); }); rl.muted = true; });
}

const pw = process.env.RDC_PASSWORD || await askHidden('Password (10+ characters): ');
if (pw.length < 10) { console.log('Password must be at least 10 characters.'); process.exit(1); }

await pool.query(`INSERT INTO users (username, name, password_hash, role) VALUES ($1, $2, $3, $4)
                  ON CONFLICT (username) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role`,
  [username, name, await hashPassword(pw), role]);
await pool.query('DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = $1)', [username]);
console.log(`Saved ${username} (${role}).`);
await pool.end();
