// One-time import of the Claude artifact prototype's data.
//
//   npm run import                    reads data/import/cases/*.json and data/import/meta.json
//   npm run import -- --dry-run       checks everything, writes nothing
//   npm run import -- --dir=/path     another export folder
//
// Each JSON file is one prototype document:
//   no, type, cat, status, party, parties, sub, act, family, parent, related[], unit, verdict,
//   flag, notes, saifsys, events[] {d,t}, activity[] {d,t}, judgment {kind,no,date,result,short,en,ar}
//
// Safe to re-run: cases, judgments, portal activity and related lines are replaced with the file data.
// Our own updates are only added when the same date + text is not already there.
import fs from 'node:fs';
import path from 'node:path';
import { pool, tx, normCaseNo, validDate, CASE_TYPES, CATEGORIES, STATUSES, RESULTS } from '../lib/db.js';

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const dir = path.resolve(args.find(a => a.startsWith('--dir='))?.slice(6) || new URL('../data/import', import.meta.url).pathname);
const casesDir = path.join(dir, 'cases');
const s = v => String(v ?? '').trim();

if (!fs.existsSync(casesDir)) { console.error(`No folder ${casesDir}`); process.exit(1); }
const files = fs.readdirSync(casesDir).filter(f => f.endsWith('.json'));
if (!files.length) { console.error(`No .json files in ${casesDir}`); process.exit(1); }

// ---------- Read and check ----------
const docs = new Map(), problems = [];
for (const f of files) {
  let d;
  try { d = JSON.parse(fs.readFileSync(path.join(casesDir, f), 'utf8')); } catch { problems.push(`${f}: not valid JSON`); continue; }
  if (d && d.data && !d.no) d = d.data; // tolerate a {id, data, version} wrapper
  const no = normCaseNo(d.no);
  if (!no) { problems.push(`${f}: bad case number "${d.no}"`); continue; }
  if (!CASE_TYPES.includes(d.type)) problems.push(`${no}: unknown type "${d.type}"`);
  if (!STATUSES.includes(d.status)) problems.push(`${no}: unknown status "${d.status}"`);
  if (!CATEGORIES.includes(d.cat || 'Residential')) problems.push(`${no}: unknown category "${d.cat}"`);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(d.family || '')) problems.push(`${no}: missing or odd dispute id "${d.family}"`);
  if (docs.has(no)) problems.push(`${no}: appears twice`);
  docs.set(no, d);
}
for (const [no, d] of docs) {
  const p = d.parent ? normCaseNo(d.parent) : null;
  if (d.parent && !p) problems.push(`${no}: bad parent "${d.parent}"`);
  else if (p && !docs.has(p)) problems.push(`${no}: parent ${p} is not in the import`);
  else if (p && docs.get(p).family !== d.family) problems.push(`${no}: parent ${p} is in a different dispute`);
}
if (problems.length) {
  console.error('Fix these first, nothing was written:\n  - ' + problems.join('\n  - '));
  process.exit(1);
}

// ---------- Disputes: title = party of the latest live case ----------
const byFam = new Map();
for (const d of docs.values()) (byFam.get(d.family) || byFam.set(d.family, []).get(d.family)).push(d);
const disputes = [...byFam].map(([id, list]) => {
  list.sort((a, b) => (a.sub || '9999').localeCompare(b.sub || '9999') || a.no.localeCompare(b.no));
  const live = list.filter(c => c.status !== 'Deleted');
  const cur = live.at(-1) || list.at(-1);
  return { id, title: s(cur.party), unit: [...new Set(list.map(c => s(c.unit)).filter(Boolean))].join('; ') };
});

const n = { disputes: disputes.length, cases: docs.size, judgments: 0, activity: 0, related: 0, parents: 0, updates: 0 };
for (const d of docs.values()) {
  n.judgments += d.judgment ? 1 : 0;
  n.activity += (d.activity || []).length;
  n.related += (d.related || []).length;
  n.parents += d.parent ? 1 : 0;
}
if (dry) {
  console.log('Dry run OK. Would import:');
  for (const [k, v] of Object.entries(n)) if (k !== 'updates') console.log(`  ${k.padEnd(10)} ${v}`);
  await pool.end();
  process.exit(0);
}

// ---------- Write (all or nothing) ----------
try {
  await tx(async db => {
    for (const d of disputes) {
      await db.query(`INSERT INTO disputes (id, title, unit) VALUES ($1, $2, $3)
                      ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, unit = EXCLUDED.unit`, [d.id, d.title, d.unit]);
    }
    // Cases first without parents, so every parent exists before it is linked.
    for (const [no, d] of docs) {
      await db.query(`INSERT INTO cases (case_no, type, category, status, dispute_id, party, parties_on_portal, unit,
                        submitted_date, activated_date, verdict_no, in_saifsys, flag, notes, updated_by)
                      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'import')
                      ON CONFLICT (case_no) DO UPDATE SET type=EXCLUDED.type, category=EXCLUDED.category, status=EXCLUDED.status,
                        dispute_id=EXCLUDED.dispute_id, party=EXCLUDED.party, parties_on_portal=EXCLUDED.parties_on_portal,
                        unit=EXCLUDED.unit, submitted_date=EXCLUDED.submitted_date, activated_date=EXCLUDED.activated_date,
                        verdict_no=EXCLUDED.verdict_no, in_saifsys=EXCLUDED.in_saifsys, flag=EXCLUDED.flag, notes=EXCLUDED.notes,
                        updated_by=EXCLUDED.updated_by, updated_at=now()`,
        [no, d.type, d.cat || 'Residential', d.status, d.family, s(d.party), s(d.parties), s(d.unit),
          validDate(d.sub), validDate(d.act), s(d.verdict), !!d.saifsys, s(d.flag), s(d.notes)]);
    }
    // Parent links: only the ones the prototype already had (confirmed by the portal or a user).
    for (const [no, d] of docs) {
      await db.query('UPDATE cases SET parent_case_no = $1 WHERE case_no = $2', [d.parent ? normCaseNo(d.parent) : null, no]);
    }
    for (const [no, d] of docs) {
      await db.query('DELETE FROM judgments WHERE case_no = $1', [no]);
      const j = d.judgment;
      if (j && typeof j === 'object') {
        await db.query(`INSERT INTO judgments (case_no, kind, verdict_no, date, result, short, summary_en, text_ar)
                        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [no, s(j.kind), s(j.no), validDate(j.date), RESULTS.includes(j.result) ? j.result : null, s(j.short), s(j.en), s(j.ar)]);
      }
      await db.query('DELETE FROM activity WHERE case_no = $1', [no]);
      for (const a of d.activity || []) {
        if (s(a.t)) await db.query('INSERT INTO activity (case_no, date, text) VALUES ($1, $2, $3)', [no, validDate(a.d), s(a.t)]);
      }
      await db.query(`DELETE FROM related_cases WHERE case_no = $1 AND source = 'portal'`, [no]);
      for (const r of d.related || []) {
        const rn = normCaseNo(r);
        if (rn) await db.query(`INSERT INTO related_cases (case_no, related_no, source) VALUES ($1, $2, 'portal') ON CONFLICT DO NOTHING`, [no, rn]);
      }
      for (const e of d.events || []) {
        const t = s(e.t); if (!t) continue;
        const dd = validDate(e.d) || new Date().toISOString().slice(0, 10);
        const r = await db.query(`INSERT INTO updates (case_no, date, text, "user")
                                  SELECT $1, $2, $3, $4 WHERE NOT EXISTS (SELECT 1 FROM updates WHERE case_no = $1 AND date = $2 AND text = $3)`,
          [no, dd, t, s(e.u) || 'import']);
        n.updates += r.rowCount;
      }
    }
    // Sync info from the prototype's meta/sync document.
    const metaFile = path.join(dir, 'meta.json');
    if (fs.existsSync(metaFile)) {
      let meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
      if (meta.data && typeof meta.data === 'object') meta = meta.data;
      for (const [k, v] of Object.entries(meta)) {
        if (v !== null && typeof v !== 'object') {
          await db.query('INSERT INTO settings (k, v) VALUES ($1, $2) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v', [k, String(v)]);
        }
      }
    }
  });
  console.log('Import done:');
  for (const [k, v] of Object.entries(n)) console.log(`  ${k.padEnd(10)} ${v}`);
} catch (e) {
  console.error('Import failed, nothing was written:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
