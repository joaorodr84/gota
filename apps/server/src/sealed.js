// One value, encrypted into one column: 12 bytes of IV, 16 of tag, then the ciphertext.
import { decrypt, encrypt } from './crypto.js';

const IV = 12;
const TAG = 16;

/**
 * `context` says whose the value is and what it is. A row copied to another account, person or
 * table will not open.
 */
export const context = (userId, personId, kind) => `${userId}:${personId}:${kind}`;

export function seal(key, data, about) {
  const { iv, tag, content } = encrypt(key, data, about);
  return Buffer.concat([iv, tag, content]);
}

export const open = (key, sealed, about) =>
  decrypt(key, { iv: sealed.subarray(0, IV), tag: sealed.subarray(IV, IV + TAG), content: sealed.subarray(IV + TAG) }, about);

export const sealJson = (key, value, about) => seal(key, Buffer.from(JSON.stringify(value)), about);
export const openJson = (key, sealed, about) => JSON.parse(open(key, sealed, about).toString('utf8'));
