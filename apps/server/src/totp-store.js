import { sha256 } from './crypto.js';
import { transaction } from './db.js';
import { context, seal } from './sealed.js';
import { base32, newRecoveryCode, newSecret, normaliseRecoveryCode, otpauthUri } from './totp.js';

export const RECOVERY_CODES = 10;

/**
 * Sets up (or replaces) a user's second factor and returns what to hand over once: the secret to
 * type into an authenticator app, the otpauth link for a QR code, and the recovery codes. Only the
 * sealed secret and the hashes of the codes are kept, so this is the last time they can be read.
 * Returns null when there is no such user. The old secret and codes stop working, and so do the
 * user's sessions: whoever held them may be the reason for starting over.
 */
export function enrolTotp(pool, fileKey, name) {
  return transaction(pool, async (db) => {
    const { rows } = await db.query('select id from app_user where username = $1 for update', [name]);
    if (!rows[0]) return null;
    const id = rows[0].id;
    const secret = newSecret();
    const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
    await db.query('update app_user set totp_secret = $1, totp_last_step = 0 where id = $2', [
      seal(fileKey, secret, context(id, 0, 'totp')),
      id,
    ]);
    await db.query('delete from recovery_code where user_id = $1', [id]);
    for (const code of codes) {
      await db.query('insert into recovery_code values ($1, $2)', [id, sha256(normaliseRecoveryCode(code))]);
    }
    await db.query('delete from session where user_id = $1', [id]);
    return { secret: base32(secret), uri: otpauthUri(name, secret), codes };
  });
}
