// Password hashing (bcrypt), session tokens and one-time codes.
import bcrypt from 'bcryptjs';
import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

export const hashPassword = (plain) => bcrypt.hash(plain, config.bcryptRounds);
export const checkPassword = (plain, hash) => bcrypt.compare(plain, hash);

// A dummy hash lets login spend the same time whether or not an email exists,
// so response timing does not reveal which emails are registered.
let dummyHash;
export async function dummyPasswordCheck(plain) {
  dummyHash ||= await bcrypt.hash('not-a-real-password-1', config.bcryptRounds);
  await bcrypt.compare(plain, dummyHash);
  return false;
}

export const sha256 = (value) => createHash('sha256').update(String(value)).digest('hex');
export const newSessionToken = () => randomBytes(32).toString('base64url');
export const newOtp = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export function safeEqualHex(a, b) {
  const x = Buffer.from(String(a), 'hex');
  const y = Buffer.from(String(b), 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}
