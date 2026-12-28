import { randomBytes } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';

const SHARING_ERROR_CODES = new Set(['EPERM', 'EACCES', 'EEXIST']);

/**
Ignore a rejected best-effort operation so cleanup cannot mask the real result.
@param {Promise<unknown>} promise - Operation whose failure can be ignored.
@returns {Promise<void>} Resolves after the operation settles.
*/
export async function ignoreFailure(promise) {
  try {
    await promise;
  } catch {
    // Best-effort cleanup; a failure here is not actionable.
  }
}

export function makeVersion() {
  return `${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;
}

/**
Serialize mutations so a slow upload cannot race a reset or appearance save.
@returns {(task: () => unknown) => Promise<unknown>} Queue function accepting tasks.
*/
export function createQueue() {
  let tail = Promise.resolve();
  return (task) => {
    const run = (async () => {
      await tail;
      return task();
    })();
    tail = ignoreFailure(run);
    return run;
  };
}

/**
Write a sibling temporary file, then rename it over the target.
@param {string} target - Destination file path.
@param {string | Buffer} data - Bytes to write.
@returns {Promise<void>} Resolves when the atomic write completes.
*/
export async function writeAtomic(target, data) {
  const temporary = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  let isWritten = false;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- creates a sibling temporary file for the validated storage target
    await writeFile(temporary, data, { flag: 'wx' });
    isWritten = true;
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- renames the validated target after writing its temporary sibling
    await rename(temporary, target);
  } catch (error) {
    if (isWritten && SHARING_ERROR_CODES.has(error.code)) {
      await rm(target, { force: true });
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- retries rename of the validated target after a Windows sharing error
      await rename(temporary, target);
    } else {
      throw error;
    }
  } finally {
    await ignoreFailure(rm(temporary, { force: true }));
  }
}
