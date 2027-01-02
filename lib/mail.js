// Each person's own IMAP mailbox (Titan, Gmail with an app password, Zoho, cPanel hosting…),
// for the AI chat. Ported from the Reem app (~/Sites/jarvis/server/imap.js), read-only only:
// folders are opened read-only, so reading never marks mail as read, and nothing is ever
// sent, moved or deleted. Mail is fetched when asked for, never copied into the database.
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { resolveMx } from 'node:dns/promises';
import { pool, UserError } from './db.js';
import { encrypt, decrypt } from './secrets.js';

export async function mailAccount(userId) {
  const { rows } = await pool.query('SELECT * FROM mail_accounts WHERE user_id = $1', [userId]);
  return rows[0] || null;
}

// ---------- finding the server ----------
const KNOWN = [ // mail server (MX) of the domain → its IMAP server
  [/titan\.email$/, 'imap.titan.email'],
  [/(google|googlemail)\.com$/, 'imap.gmail.com'],
  [/(outlook|office365)\.com$/, 'outlook.office365.com'],
  [/zoho\.(com|eu|in)$/, 'imap.zoho.com'],
  [/yahoodns\.net$/, 'imap.mail.yahoo.com'],
  [/icloud\.com$/, 'imap.mail.me.com'],
  [/secureserver\.net$/, 'imap.secureserver.net'],
];
export async function detectHost(email) {
  const domain = email.split('@')[1]?.toLowerCase();
  if (!domain) throw new UserError('Enter a valid email address.');
  const mx = await resolveMx(domain).catch(() => []);
  for (const { exchange } of mx.sort((a, b) => a.priority - b.priority)) {
    const hit = KNOWN.find(([re]) => re.test(exchange.toLowerCase()));
    if (hit) return hit[1];
  }
  return `imap.${domain}`;
}

const client = ({ host, port, username, password }) => new ImapFlow({
  host, port, secure: port === 993, auth: { user: username, pass: password },
  logger: false, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 60000,
});

function friendly(e, host) {
  if (e.authenticationFailed) return 'Wrong email or password, or IMAP access is turned off in your email settings.';
  if (/ENOTFOUND|EAI_AGAIN/.test(e.code || e.message)) return `Couldn't find the mail server ${host}. Check the server under Advanced.`;
  if (/ETIMEDOUT|ECONNREFUSED|timeout/i.test(e.code || e.message)) return `Couldn't reach ${host}. Check the server and port under Advanced.`;
  return e.responseText || e.message;
}

// connect, run fn, always log out
async function withMailbox(acc, fn) {
  if (!acc) throw new UserError('No mailbox is connected. Connect one on the Email page.');
  const c = client({ host: acc.host, port: acc.port, username: acc.username, password: decrypt(acc.password_enc) });
  c.on('error', () => {}); // socket errors after logout must not crash the server
  try { await c.connect(); } catch (e) { throw new UserError(`Email: ${friendly(e, acc.host)}`); }
  try { return await fn(c); } finally { await c.logout().catch(() => c.close()); }
}

/** Test the login, then store it. Nothing is saved when the login fails. */
export async function connectMailbox(userId, body) {
  const email = String(body.email || '').trim().toLowerCase().slice(0, 200);
  const password = String(body.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError('Enter a valid email address.');
  if (!password) throw new UserError('Enter your email password.');
  const host = String(body.host || '').trim().toLowerCase().slice(0, 200) || await detectHost(email);
  if (!/^[a-z0-9.-]+$/.test(host)) throw new UserError('The server name looks wrong.');
  const port = Number(body.port) || 993;
  if (port < 1 || port > 65535) throw new UserError('The port looks wrong.');
  const username = String(body.username || '').trim().slice(0, 200) || email;
  const enc = encrypt(password); // before connecting: a missing EMAIL_KEY fails fast

  const c = client({ host, port, username, password });
  c.on('error', () => {});
  try {
    await c.connect();
    await c.logout().catch(() => c.close());
  } catch (e) {
    throw new UserError(friendly(e, host));
  }
  await pool.query(`INSERT INTO mail_accounts (user_id, email, host, port, username, password_enc) VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email, host = EXCLUDED.host, port = EXCLUDED.port,
      username = EXCLUDED.username, password_enc = EXCLUDED.password_enc, connected_at = now()`,
  [userId, email, host, port, username, enc]);
}

export const disconnectMailbox = userId => pool.query('DELETE FROM mail_accounts WHERE user_id = $1', [userId]);

// ---------- reading, for the chat's tools ----------
const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
function htmlToText(html) {
  return String(html || '')
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|table|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<\/t[dh]>/gi, ' | ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (all, e) => {
      if (/^#x/i.test(e)) return String.fromCodePoint(parseInt(e.slice(2), 16));
      if (/^#\d/.test(e) && e !== '#39') return String.fromCodePoint(Number(e.slice(1)));
      return ENTITIES[e.toLowerCase()] ?? all;
    })
    .replace(/[ \t]*\|[ \t]*\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
// Many phones and webmail apps send HTML only; then the text part is empty.
const mailText = p => (String(p?.text || '').trim() ? String(p.text) : htmlToText(p?.html));

const person = list => (list || []).map(a => `${a.name || ''} <${a.address || ''}>`.trim()).join(', ') || 'unknown';
// Times in Dubai time (UTC+4, no daylight saving): that is how staff read them.
const stamp = d => (d ? new Date(new Date(d).getTime() + 4 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + ' Dubai time' : 'unknown date');
const hasAttachment = node => !!node && (node.disposition === 'attachment' || (node.childNodes || []).some(hasAttachment));

async function sentPath(c) {
  const boxes = await c.list();
  return boxes.find(f => f.specialUse === '\\Sent')?.path
    || boxes.find(f => /^(sent|sent items|sent messages|inbox\.sent)$/i.test(f.path))?.path || null;
}
async function folders(c, which) {
  if (which === 'inbox') return ['INBOX'];
  const sent = await sentPath(c);
  if (which === 'sent') return sent ? [sent] : [];
  return ['INBOX', ...(sent ? [sent] : [])];
}

/** The newest matching mails, one line each plus a preview. */
async function listMatching(acc, criteria, { folder = 'all', limit = 10, keep = () => true } = {}) {
  const top = Math.min(Math.max(Number(limit) || 10, 1), 25);
  const date = m => new Date(m.envelope?.date || m.internalDate || 0);
  return withMailbox(acc, async c => {
    const out = [];
    for (const path of await folders(c, folder)) {
      const lock = await c.getMailboxLock(path, { readOnly: true });
      try {
        const uids = ((await c.search(criteria, { uid: true })) || []).slice(-top * 3); // highest UIDs = newest
        if (!uids.length) continue;
        for await (const m of c.fetch(uids, { uid: true, envelope: true, flags: true, internalDate: true, bodyStructure: true, source: { maxLength: 20000 } }, { uid: true })) {
          const text = await simpleParser(m.source).then(mailText).catch(() => '');
          const row = { id: `${path}:${m.uid}`, m, at: date(m), subject: m.envelope?.subject || '', text };
          if (keep(row)) out.push(row);
        }
      } finally { lock.release(); }
    }
    return out.sort((a, b) => b.at - a.at).slice(0, top);
  });
}

const formatList = rows => (rows.length ? rows.map(({ id, m, at, text }) => [
  `[id: ${id}] ${stamp(at)} · From: ${person(m.envelope?.from)} · To: ${person(m.envelope?.to)} · Subject: ${m.envelope?.subject || '(no subject)'}` +
    `${m.flags?.has('\\Seen') ? '' : ' · UNREAD'}${hasAttachment(m.bodyStructure) ? ' · has attachments' : ''}`,
  `  ${text.replace(/\s+/g, ' ').slice(0, 300)}`,
].join('\n')).join('\n\n') : 'No emails found.');

export async function searchEmail(userId, { query = '', folder, since, limit } = {}) {
  const q = String(query).trim().slice(0, 200);
  const criteria = {
    ...(q ? { text: q } : { all: true }),
    ...(/^\d{4}-\d{2}-\d{2}$/.test(since || '') ? { since: new Date(`${since}T00:00:00Z`) } : {}),
  };
  return formatList(await listMatching(await mailAccount(userId), criteria, { folder: folder || (q ? 'all' : 'inbox'), limit }));
}

/**
 * Every mail about one RDC case. The mailbox is asked for the 5-digit serial (the net), then each
 * hit is checked for the serial and year together, written 12345/2026, 12345-2026 or 12345 / 2026,
 * so another case with the same serial in a different year does not count.
 */
export async function caseEmails(userId, { case_no, limit = 20 }) {
  const m = String(case_no || '').match(/(\d{5})\s*\/\s*(\d{4})/);
  if (!m) throw new UserError('Give the case number like 04/12345/2026.');
  const re = new RegExp(`(?<!\\d)${m[1]}\\s*[/\\-–_.]\\s*${m[2]}(?!\\d)`);
  const rows = await listMatching(await mailAccount(userId), { text: m[1] },
    { folder: 'all', limit, keep: r => re.test(r.subject) || re.test(r.text) });
  return formatList(rows);
}

async function fetchParsed(userId, id) {
  const s = String(id || ''), i = s.lastIndexOf(':');
  const path = s.slice(0, i), uid = Number(s.slice(i + 1));
  if (i < 1 || !uid) throw new UserError('Unknown email id: use an id from search_email.');
  const p = await withMailbox(await mailAccount(userId), async c => {
    const lock = await c.getMailboxLock(path, { readOnly: true });
    try {
      const msg = await c.fetchOne(String(uid), { source: true }, { uid: true });
      if (!msg?.source) throw new UserError('That email no longer exists.');
      return simpleParser(msg.source);
    } finally { lock.release(); }
  });
  return { p, path };
}

const attached = p => (p.attachments || []).filter(a => a.contentDisposition !== 'inline');

export async function readEmail(userId, { id }) {
  const { p, path } = await fetchParsed(userId, id);
  const files = attached(p).map(a => a.filename || 'unnamed');
  const body = mailText(p).replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
  return [
    `Subject: ${p.subject || '(no subject)'}`,
    `From: ${p.from?.text || 'unknown'}`,
    `To: ${p.to?.text || ''}`,
    ...(p.cc?.text ? [`Cc: ${p.cc.text}`] : []),
    `Date: ${stamp(p.date)}`,
    `Folder: ${path}`,
    ...(files.length ? [`Attachments: ${files.join(', ')}`] : []),
    '',
    body.length > 15000 ? `${body.slice(0, 15000)}\n…(truncated)` : body,
  ].join('\n');
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

/** One attachment as content Claude can read: a PDF or image block, or its text. */
export async function readAttachment(userId, { id, name }) {
  const { p } = await fetchParsed(userId, id);
  const all = attached(p);
  const want = String(name || '').trim().toLowerCase();
  const a = all.find(x => (x.filename || '').toLowerCase() === want)
    || all.find(x => (x.filename || '').toLowerCase().includes(want)) || (all.length === 1 ? all[0] : null);
  if (!a) return `No attachment called "${name}". This email has: ${all.map(x => x.filename || 'unnamed').join(', ') || 'none'}.`;
  const type = String(a.contentType || '').toLowerCase(), fname = a.filename || 'unnamed';
  if (type === 'application/pdf' || /\.pdf$/i.test(fname)) {
    if (a.content.length > 20e6) return `${fname} is too large to read here (over 20 MB).`;
    return [{ type: 'text', text: `Attachment: ${fname}` },
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: a.content.toString('base64') } }];
  }
  if (IMAGE_TYPES.includes(type)) {
    if (a.content.length > 5e6) return `${fname} is too large to view here (over 5 MB).`;
    return [{ type: 'text', text: `Attachment: ${fname}` },
      { type: 'image', source: { type: 'base64', media_type: type, data: a.content.toString('base64') } }];
  }
  if (type.startsWith('text/') || /\.(txt|csv|md|json|xml|html?)$/i.test(fname)) {
    const t = a.content.toString('utf8');
    return `Attachment: ${fname}\n\n${/html/.test(type) ? htmlToText(t) : t}`.slice(0, 30000);
  }
  return `${fname} (${type || 'unknown type'}) can't be read here. PDFs, images and text files can.`;
}
