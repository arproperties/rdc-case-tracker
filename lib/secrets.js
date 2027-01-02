// Mailbox passwords at rest: AES-256-GCM with EMAIL_KEY from the environment.
// The app must read the password back to log in to IMAP, so this protects a stolen
// database dump, not the running server. (Same scheme as the Reem app.)
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { UserError } from './db.js';

function key() {
  const k = Buffer.from(process.env.EMAIL_KEY || '', 'base64');
  if (k.length !== 32) throw new UserError('Email is not set up on the server yet: EMAIL_KEY is missing (see README).');
  return k;
}

export function encrypt(text) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map(b => b.toString('base64')).join('.');
}

export function decrypt(stored) {
  const [iv, tag, data] = String(stored).split('.').map(s => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}
