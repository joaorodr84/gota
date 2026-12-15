// Time-based one-time passwords (RFC 6238) with the settings every authenticator app assumes:
// HMAC-SHA1, 6 digits, 30-second steps. No library: it is 30 lines, and a dependency that handles
// secrets is one more thing to keep updated (GOTA-86).
import { createHmac, randomBytes } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const STEP_SECONDS = 30;
/** One step either side, for a phone clock a few seconds off. More would make a stolen code last. */
const WINDOW = 1;

export function base32(bytes) {
  let bits = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  return (bits.match(/.{1,5}/g) ?? []).map((chunk) => ALPHABET[Number.parseInt(chunk.padEnd(5, '0'), 2)]).join('');
}

export function fromBase32(text) {
  const bits = [...text.replace(/[\s=-]/g, '').toUpperCase()]
    .map((char) => {
      const value = ALPHABET.indexOf(char);
      if (value < 0) throw new Error('not base32');
      return value.toString(2).padStart(5, '0');
    })
    .join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
}

export const newSecret = () => randomBytes(20);

export function codeAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', secret).update(counter).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export const stepAt = (milliseconds) => Math.floor(milliseconds / 1000 / STEP_SECONDS);

/** The step the code belongs to, or null. The caller must refuse a step it has already accepted. */
export function matchingStep(secret, code, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const current = stepAt(now);
  for (let step = current - WINDOW; step <= current + WINDOW; step += 1) {
    if (codeAt(secret, step) === code) return step;
  }
  return null;
}

export const otpauthUri = (account, secret) =>
  `otpauth://totp/Gota:${encodeURIComponent(account)}?secret=${base32(secret)}&issuer=Gota&digits=6&period=${STEP_SECONDS}`;

/** 12 letters and digits from an alphabet with no look-alikes: 60 bits, written as xxxx-xxxx-xxxx. */
export function newRecoveryCode() {
  const letters = [...randomBytes(12)].map((byte) => ALPHABET[byte % 32]);
  return [0, 4, 8].map((i) => letters.slice(i, i + 4).join('')).join('-');
}

export const normaliseRecoveryCode = (text) => text.replace(/[\s-]/g, '').toUpperCase();
