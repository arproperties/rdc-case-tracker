// Reading and writing cases.
import { pool, tx, UserError, normCaseNo, validDate, CASE_TYPES, CATEGORIES, STATUSES, RESULTS } from './db.js';

const str = (o, k, max = 1000) => {
  const v = String(o?.[k] ?? '').trim();
  if (v.length > max) throw new UserError(`“${k}” is too long.`);
  return v;
};

/** Everything the page needs, in the same shape as the prototype's documents. */
export async function loadAll() {
  const [cs, act, upd, rel, dis, set] = await Promise.all([
    pool.query(`SELECT c.*, j.case_no AS j_case, j.kind AS j_kind, j.verdict_no AS j_no, j.date AS j_date, j.result AS j_result,
                       j.short AS j_short, j.summary_en AS j_en, j.text_ar AS j_ar
                  FROM cases c LEFT JOIN judgments j ON j.case_no = c.case_no`),
    pool.query('SELECT case_no, date, text FROM activity ORDER BY date NULLS FIRST, id'),
    pool.query('SELECT case_no, date, text, "user" FROM updates ORDER BY date, id'),
    pool.query('SELECT case_no, related_no FROM related_cases ORDER BY related_no'),
    pool.query('SELECT id, title, unit FROM disputes'),
    pool.query('SELECT k, v FROM settings'),
  ]);
  const cases = new Map();
  for (const r of cs.rows) {
    const c = {
      no: r.case_no, type: r.type, cat: r.category, status: r.status, family: r.dispute_id,
      parent: r.parent_case_no || '', party: r.party, parties: r.parties_on_portal, unit: r.unit,
      sub: r.submitted_date || '', act: r.activated_date || '', verdict: r.verdict_no, saifsys: r.in_saifsys,
      flag: r.flag, notes: r.notes, events: [], activity: [], related: [],
    };
    if (r.j_case) c.judgment = { kind: r.j_kind, no: r.j_no, date: r.j_date || '', result: r.j_result || '', short: r.j_short, en: r.j_en, ar: r.j_ar };
    cases.set(r.case_no, c);
  }
  for (const r of act.rows) cases.get(r.case_no)?.activity.push({ d: r.date || '', t: r.text });
  for (const r of upd.rows) cases.get(r.case_no)?.events.push({ d: r.date, t: r.text, u: r.user });
  for (const r of rel.rows) cases.get(r.case_no)?.related.push(r.related_no);
  return {
    cases: [...cases.values()],
    disputes: Object.fromEntries(dis.rows.map(r => [r.id, r])),
    meta: Object.fromEntries(set.rows.map(r => [r.k, r.v])),
  };
}

export async function saveCase(inp, user) {
  const no = normCaseNo(inp.no);
  if (!no) throw new UserError('Write the case number as it shows on the portal, like 04/12345/2026.');
  const orig = inp.orig_no ? normCaseNo(inp.orig_no) : null;
  if (!CASE_TYPES.includes(inp.type)) throw new UserError('Pick a case type.');
  if (!CATEGORIES.includes(inp.cat)) throw new UserError('Pick a category.');
  if (!STATUSES.includes(inp.status)) throw new UserError('Pick a status.');
  const party = str(inp, 'party', 255);
  if (!party) throw new UserError('Add the other party’s name.');
  const family = String(inp.family ?? '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(family)) throw new UserError('Missing dispute.');
  const sub = validDate(inp.sub), act = validDate(inp.act);
  if (inp.sub && !sub) throw new UserError('Submitted date is not a valid date.');
  if (inp.act && !act) throw new UserError('Activated date is not a valid date.');
  const unit = str(inp, 'unit', 255);
  const fields = [inp.type, inp.cat, inp.status, family, null, party, unit, sub, act,
    str(inp, 'verdict', 50), !!inp.saifsys, str(inp, 'flag', 500), str(inp, 'notes', 20000), user.name];

  const j = inp.judgment && typeof inp.judgment === 'object' ? inp.judgment : {};
  const jv = {
    kind: str(j, 'kind', 100), no: str(j, 'no', 50), short: str(j, 'short', 255), en: str(j, 'en', 20000), ar: str(j, 'ar', 200000),
    date: validDate(j.date), result: RESULTS.includes(j.result) ? j.result : null,
  };

  await tx(async db => {
    if (no !== orig) {
      const { rowCount } = await db.query('SELECT 1 FROM cases WHERE case_no = $1', [no]);
      if (rowCount) throw new UserError('That case number is already in the tracker.');
    }
    // A new dispute is created the first time a case is saved into it.
    await db.query('INSERT INTO disputes (id, title, unit) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING', [family, party, unit]);

    // "Follows case": only a case the user picked from the same dispute.
    let parent = inp.parent ? normCaseNo(inp.parent) : null;
    if (inp.parent && !parent) throw new UserError('“Follows case” is not a valid case number.');
    if (parent) {
      if (parent === no || parent === orig) throw new UserError('A case cannot follow itself.');
      const { rows } = await db.query('SELECT dispute_id FROM cases WHERE case_no = $1', [parent]);
      if (rows[0]?.dispute_id !== family) throw new UserError('“Follows case” must be a case in the same dispute.');
    }
    fields[4] = parent;

    if (orig) {
      const { rowCount } = await db.query('SELECT 1 FROM cases WHERE case_no = $1 FOR UPDATE', [orig]);
      if (!rowCount) throw new UserError('This case was removed by someone else. Reload the page.');
      if (orig !== no) {
        // Renamed: judgments, activity, updates and parent links follow by ON UPDATE CASCADE.
        await db.query('UPDATE cases SET case_no = $1 WHERE case_no = $2', [no, orig]);
        await db.query('UPDATE related_cases SET related_no = $1 WHERE related_no = $2', [no, orig]);
      }
      await db.query(`UPDATE cases SET type=$1, category=$2, status=$3, dispute_id=$4, parent_case_no=$5, party=$6, unit=$7,
                        submitted_date=$8, activated_date=$9, verdict_no=$10, in_saifsys=$11, flag=$12, notes=$13, updated_by=$14,
                        updated_at=now()
                      WHERE case_no=$15`, [...fields, no]);
    } else {
      await db.query(`INSERT INTO cases (type, category, status, dispute_id, parent_case_no, party, unit, submitted_date,
                        activated_date, verdict_no, in_saifsys, flag, notes, updated_by, case_no)
                      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`, [...fields, no]);
    }

    // Judgment: saved when any field is filled, removed when all are cleared.
    if (jv.kind || jv.no || jv.short || jv.en || jv.ar || jv.date || jv.result) {
      await db.query(`INSERT INTO judgments (case_no, kind, verdict_no, date, result, short, summary_en, text_ar)
                      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
                      ON CONFLICT (case_no) DO UPDATE SET kind=EXCLUDED.kind, verdict_no=EXCLUDED.verdict_no, date=EXCLUDED.date,
                        result=EXCLUDED.result, short=EXCLUDED.short, summary_en=EXCLUDED.summary_en, text_ar=EXCLUDED.text_ar`,
        [no, jv.kind, jv.no, jv.date, jv.result, jv.short, jv.en, jv.ar]);
    } else {
      await db.query('DELETE FROM judgments WHERE case_no = $1', [no]);
    }
  });
}

export async function deleteCase(inp) {
  const no = normCaseNo(inp.no);
  if (!no) throw new UserError('Unknown case.');
  await tx(async db => {
    // Judgments, activity, updates and related lines cascade; cases that followed it lose the link.
    const { rows } = await db.query('DELETE FROM cases WHERE case_no = $1 RETURNING dispute_id', [no]);
    if (rows[0]) {
      await db.query('DELETE FROM disputes WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM cases WHERE dispute_id = $1)', [rows[0].dispute_id]);
    }
  });
}

export async function addUpdate(inp, user) {
  const no = normCaseNo(inp.no);
  const text = str(inp, 't', 5000);
  if (!no) throw new UserError('Unknown case.');
  if (!text) throw new UserError('Write what happened.');
  const date = validDate(inp.d) || new Date().toISOString().slice(0, 10);
  const { rowCount } = await pool.query(
    `INSERT INTO updates (case_no, date, text, "user") SELECT $1, $2, $3, $4 WHERE EXISTS (SELECT 1 FROM cases WHERE case_no = $1)`,
    [no, date, text, user.name]);
  if (!rowCount) throw new UserError('This case was removed. Reload the page.');
}

export async function toggleSaifsys(inp, user) {
  const no = normCaseNo(inp.no);
  if (!no) throw new UserError('Unknown case.');
  await pool.query('UPDATE cases SET in_saifsys = $1, updated_by = $2, updated_at = now() WHERE case_no = $3', [!!inp.value, user.name, no]);
}
