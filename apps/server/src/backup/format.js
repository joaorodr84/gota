// The backup file: gzip, then AES-256-GCM in frames, so a file of any size is never held in memory.
//
//   "GOTABK1\n"  then frames of  [4 bytes: ciphertext length][12 bytes IV][ciphertext][16 bytes tag]
//
// Each frame's authenticated data says its position and whether it is the last, so a frame cannot
// be moved, dropped from the middle, or cut off the end without the tag failing. The key is the
// backup key, not the file key: the dump holds the file-key-sealed columns as they are, and the two
// keys are kept apart so that losing or leaking one gives away nothing of the other.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const MAGIC = Buffer.from('GOTABK1\n');
const FRAME = 1024 * 1024;
const IV = 12;
const TAG = 16;

export function backupKeyFrom(text, fileKey) {
  if (!/^[0-9a-f]{64}$/i.test(text ?? '')) throw new Error('GOTA_BACKUP_KEY must be 64 hex characters.');
  const key = Buffer.from(text, 'hex');
  if (fileKey && key.equals(fileKey)) throw new Error('GOTA_BACKUP_KEY must not be the same as GOTA_FILE_KEY.');
  return key;
}

const aad = (index, last) => Buffer.from(`${index}:${last ? 1 : 0}`);

function sealFrame(key, plain, index, last) {
  const iv = randomBytes(IV);
  const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(aad(index, last));
  const content = Buffer.concat([cipher.update(plain), cipher.final()]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(content.length);
  return Buffer.concat([length, iv, content, cipher.getAuthTag()]);
}

/** An async generator transform: buffers in, the encrypted file out. */
export const encryptTo = (key) =>
  async function* encrypt(source) {
    yield MAGIC;
    let pending = Buffer.alloc(0);
    let index = 0;
    // One frame is held back until the next bytes arrive, so the last one can be marked.
    for await (const chunk of source) {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length > FRAME) {
        yield sealFrame(key, pending.subarray(0, FRAME), index++, false);
        pending = pending.subarray(FRAME);
      }
    }
    yield sealFrame(key, pending, index, true);
  };

/** The reverse. Throws on a wrong key, a changed byte, a missing end or anything after it. */
export const decryptFrom = (key) =>
  async function* decrypt(source) {
    let buffer = Buffer.alloc(0);
    let index = 0;
    let started = false;
    let finished = false;
    for await (const chunk of source) {
      buffer = Buffer.concat([buffer, chunk]);
      if (!started) {
        if (buffer.length < MAGIC.length) continue;
        if (!buffer.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('This is not a Gota backup file.');
        buffer = buffer.subarray(MAGIC.length);
        started = true;
      }
      while (buffer.length >= 4) {
        const size = 4 + IV + buffer.readUInt32BE(0) + TAG;
        if (buffer.length < size) break;
        if (finished) throw new Error('The backup has data after its end.');
        const frame = buffer.subarray(0, size);
        buffer = buffer.subarray(size);
        const content = frame.subarray(4 + IV, size - TAG);
        // Which kind it is shows only by which authenticated data makes the tag check out.
        let plain;
        for (const last of [false, true]) {
          try {
            const decipher = createDecipheriv('aes-256-gcm', key, frame.subarray(4, 4 + IV)).setAAD(aad(index, last));
            decipher.setAuthTag(frame.subarray(size - TAG));
            plain = Buffer.concat([decipher.update(content), decipher.final()]);
            finished = last;
            break;
          } catch {
            // try the other
          }
        }
        if (!plain) throw new Error('The backup cannot be opened: wrong key, or the file was changed.');
        index += 1;
        yield plain;
      }
    }
    if (!started) throw new Error('This is not a Gota backup file.');
    if (!finished || buffer.length > 0) throw new Error('The backup is cut short.');
  };
