import { mkdir, readFile } from 'node:fs/promises';

import {
  DEFAULT_ACRYLIC,
  DEFAULT_FADE,
  DEFAULT_OPACITY,
  defaultAppearance,
  isValidFade,
  isValidOpacity,
} from '../../shared/appearance.js';
import { appearancePath, storageDirectory } from '../config.js';

import { writeAtomic } from './atomic.js';

export async function readAppearance() {
  let source;
  try {
    source = await readFile(appearancePath(), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return defaultAppearance();
    }
    throw error;
  }
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    return defaultAppearance();
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return defaultAppearance();
  }
  let opacity = DEFAULT_OPACITY;
  if (isValidOpacity(parsed.opacity)) {
    opacity = parsed.opacity;
  } else if (
    Number.isInteger(parsed.transparency) &&
    parsed.transparency >= 10 &&
    parsed.transparency <= 70
  ) {
    // v1.4 and earlier called this "transparency" and used the opposite direction.
    opacity = 100 - parsed.transparency;
  }
  return {
    opacity,
    fade: isValidFade(parsed.fade) ? parsed.fade : DEFAULT_FADE,
    acrylic: typeof parsed.acrylic === 'boolean' ? parsed.acrylic : DEFAULT_ACRYLIC,
  };
}

export async function writeAppearance(appearance) {
  await mkdir(storageDirectory(), { recursive: true });
  await writeAtomic(
    appearancePath(),
    JSON.stringify({
      schema: 2,
      opacity: appearance.opacity,
      fade: appearance.fade,
      acrylic: appearance.acrylic,
    }),
  );
}
