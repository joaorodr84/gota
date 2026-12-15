// The routine around the backup file: make it, send it away, check it arrived, forget the old ones.
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupToFile, verifyBackupFile } from './backup.js';
import { dateOf, nameFor } from './destination.js';

const DAY = 24 * 60 * 60 * 1000;
/** Never prune below this many, however old, so a long outage cannot empty the storage. */
export const MIN_KEPT = 3;

/** The names to delete: older than `keepDays`, but always leaving the newest MIN_KEPT. */
export function expired(names, now, keepDays) {
  const dated = names.map((name) => ({ name, at: dateOf(name) })).filter((e) => e.at).sort((a, b) => b.at - a.at);
  return dated.slice(MIN_KEPT).filter((e) => now - e.at > keepDays * DAY).map((e) => e.name);
}

/** Makes a backup, sends it, checks it is there at the same size, then prunes. Returns a summary. */
export async function sendBackup({ pool, key, destination, keepDays = 30, now = new Date(), environment = 'production' }) {
  const folder = await mkdtemp(join(tmpdir(), 'gota-offsite-'));
  const path = join(folder, 'backup');
  try {
    const name = nameFor(now);
    await backupToFile(pool, key, path, { environment });
    await destination.put(name, path);
    const { size } = await stat(path);
    const listed = await destination.list();
    const there = listed.find((e) => e.name === name);
    if (!there || there.size !== size) {
      throw new Error(`The backup was sent but the storage does not show it with the same size (${there?.size ?? 'missing'} of ${size}).`);
    }
    // Only after the new one is confirmed, so a failed upload never costs an older backup.
    const removed = expired(listed.map((e) => e.name), now, keepDays);
    for (const old of removed) await destination.remove(old);
    return { name, size, removed, kept: listed.length - removed.length };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function newest(destination) {
  const listed = (await destination.list()).filter((e) => dateOf(e.name)).sort((a, b) => dateOf(b.name) - dateOf(a.name));
  return listed[0] ?? null;
}

/** Throws when there is no backup, or the newest is older than `maxAgeHours`. For the alert to call. */
export async function status({ destination, maxAgeHours = 36, now = new Date() }) {
  const latest = await newest(destination);
  if (!latest) throw new Error('There is no backup in the storage.');
  const hours = (now - dateOf(latest.name)) / 3_600_000;
  if (hours > maxAgeHours) throw new Error(`The newest backup, ${latest.name}, is ${Math.floor(hours)} hours old (limit ${maxAgeHours}).`);
  return { name: latest.name, size: latest.size, hours: Math.floor(hours) };
}

/** The monthly drill: fetches the newest backup and restores it into a scratch schema, checking counts. */
export async function checkNewest({ destination, databaseUrl, key, fileKey, environment = 'production' }) {
  const latest = await newest(destination);
  if (!latest) throw new Error('There is no backup in the storage to check.');
  const folder = await mkdtemp(join(tmpdir(), 'gota-check-'));
  try {
    const path = join(folder, 'backup');
    await destination.get(latest.name, path);
    return { name: latest.name, ...(await verifyBackupFile(databaseUrl, key, fileKey, path, { environment })) };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
