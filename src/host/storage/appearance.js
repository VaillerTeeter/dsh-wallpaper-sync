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

async function loadAppearanceSource() {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads the fixed appearance path under plugin storage
    return await readFile(appearancePath(), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

function parseAppearanceObject(source) {
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  return parsed;
}

function normalizedOpacity(parsed) {
  if (isValidOpacity(parsed.opacity)) {
    return parsed.opacity;
  }
  if (
    Number.isInteger(parsed.transparency) &&
    parsed.transparency >= 10 &&
    parsed.transparency <= 70
  ) {
    // v1.4 and earlier called this "transparency" and used the opposite direction.
    return 100 - parsed.transparency;
  }
  return DEFAULT_OPACITY;
}

export async function readAppearance() {
  const source = await loadAppearanceSource();
  if (source === null) {
    return defaultAppearance();
  }
  const parsed = parseAppearanceObject(source);
  if (parsed === null) {
    return defaultAppearance();
  }
  return {
    opacity: normalizedOpacity(parsed),
    fade: isValidFade(parsed.fade) ? parsed.fade : DEFAULT_FADE,
    acrylic: typeof parsed.acrylic === 'boolean' ? parsed.acrylic : DEFAULT_ACRYLIC,
  };
}

export async function writeAppearance(appearance) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- creates the plugin-owned storage directory under DSH_HOME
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
