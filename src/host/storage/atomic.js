import { randomBytes } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';

export function makeVersion() {
  return `${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;
}

/**
 * Serialize mutations so a slow upload cannot race a reset or appearance save.
 * @returns {Function} Queue function accepting async tasks.
 */
export function createQueue() {
  let tail = Promise.resolve();
  return (task) => {
    const run = tail.then(task, task);
    tail = run.then(
      () => null,
      () => null,
    );
    return run;
  };
}

/**
 * Write a sibling temporary file, then rename it over the target.
 * @param {string} target - Destination file path.
 * @param {string | Buffer} data - Bytes to write.
 * @returns {Promise<void>} Resolves when the atomic write completes.
 */
export async function writeAtomic(target, data) {
  const temporary = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  let written = false;
  try {
    await writeFile(temporary, data, { flag: 'wx' });
    written = true;
    await rename(temporary, target);
  } catch (error) {
    if (written && (error.code === 'EPERM' || error.code === 'EACCES' || error.code === 'EEXIST')) {
      await rm(target, { force: true });
      await rename(temporary, target);
    } else {
      throw error;
    }
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}
