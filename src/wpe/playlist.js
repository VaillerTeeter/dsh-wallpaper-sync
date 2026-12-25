/**
 * Read-only access to Wallpaper Engine's playlist rotation state.
 *
 * A manual wallpaper choice is written to `config.json`, but timer-driven
 * playlist rotation and the "next wallpaper" action are persisted in
 * `bin/playliststate.bin` instead. Reading only the JSON config therefore
 * leaves a follower on the last manually chosen wallpaper. This module decodes
 * the active entry from the binary state without modifying anything.
 */
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const SUPPORTED_MAGIC = 'PLPV0008';
const MAX_STATE_BYTES = 4 * 1024 * 1024;
const MAX_STRING_BYTES = 4096;
const MAX_ITEMS = 100_000;
const MAX_SECTIONS = 64;
const MAX_MONITORS = 64;
const READ_RETRY_MS = 40;

class PlaylistReader {
  constructor(bytes) {
    this.bytes = bytes;
    this.offset = 0;
  }

  u32() {
    if (this.offset + 4 > this.bytes.length) {
      throw new RangeError('Truncated playlist state');
    }
    const value = this.bytes.readUInt32LE(this.offset);
    this.offset += 4;
    return value;
  }

  string() {
    const length = this.u32();
    if (length > MAX_STRING_BYTES || this.offset + length > this.bytes.length) {
      throw new RangeError('Invalid playlist state string');
    }
    const value = this.bytes.toString('utf8', this.offset, this.offset + length);
    this.offset += length;
    return value;
  }

  // After the active path each monitor stores five 32-bit counters and the
  // remaining pool of wallpapers. Every pool entry is a string plus one u32.
  skipMonitorTail() {
    for (let index = 0; index < 5; index++) {
      this.u32();
    }
    const pool = this.u32();
    if (pool > MAX_ITEMS) {
      throw new RangeError('Invalid playlist pool size');
    }
    for (let index = 0; index < pool; index++) {
      this.string();
      this.u32();
    }
  }
}

function isSelection(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 2048 &&
    (path.isAbsolute(value) || path.win32.isAbsolute(value)) &&
    !/\p{Cc}/u.test(value)
  );
}

/**
 * Decode the active wallpaper per monitor from a PLPV0008 state file.
 * Returns null for any unknown magic, malformed input, or trailing data.
 * @param {Buffer} bytes raw contents of bin/playliststate.bin.
 * @returns {{ monitors: { monitor: string, selection: string }[] } | null} parsed state or null.
 */
export function parsePlaylistState(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 20) {
    return null;
  }
  try {
    const reader = new PlaylistReader(bytes);
    if (reader.string() !== SUPPORTED_MAGIC) {
      return null;
    }
    const sections = reader.u32();
    if (sections > MAX_SECTIONS) {
      return null;
    }
    const monitors = [];
    for (let sectionIndex = 0; sectionIndex < sections; sectionIndex++) {
      readSection(reader, monitors);
    }
    if (reader.offset !== bytes.length) {
      return null;
    }
    return { monitors };
  } catch {
    return null;
  }
}

function readSection(reader, monitors) {
  const section = reader.string();
  const count = reader.u32();
  if (count > MAX_MONITORS) {
    throw new RangeError('Invalid playlist monitor count');
  }
  for (let monitorIndex = 0; monitorIndex < count; monitorIndex++) {
    readMonitor(reader, section, monitors);
  }
}

function readMonitor(reader, section, monitors) {
  const monitor = reader.string();
  const selection = reader.string();
  if (section.toLowerCase() === 'wallpaperconfig' && isSelection(selection)) {
    monitors.push({ monitor, selection });
  }
  reader.skipMonitorTail();
}

async function readState(file) {
  let info;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- stats playlist data under a discovered Wallpaper Engine installation
    info = await stat(file);
  } catch {
    return null;
  }
  if (!info.isFile() || info.size < 20 || info.size > MAX_STATE_BYTES) {
    return null;
  }
  let bytes;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads playlist data under a discovered Wallpaper Engine installation
    bytes = await readFile(file);
  } catch {
    return null;
  }
  const parsed = parsePlaylistState(bytes);
  return parsed === null ? null : { monitors: parsed.monitors, mtimeMs: info.mtimeMs };
}

function selectMonitor(state, monitor) {
  if (state.monitors.length === 0) {
    return null;
  }
  const wanted = typeof monitor === 'string' && monitor !== '' ? monitor.toLowerCase() : null;
  const exact =
    wanted === null ? null : state.monitors.find((item) => item.monitor.toLowerCase() === wanted);
  const chosen =
    exact ||
    state.monitors.find((item) => item.monitor.toLowerCase() === 'monitor0') ||
    state.monitors[0];
  return {
    monitor: chosen.monitor,
    selection: path.resolve(chosen.selection),
    mtimeMs: state.mtimeMs,
  };
}

/**
 * Read the wallpaper Wallpaper Engine last activated through its playlist.
 * Returns null when the state file is absent, unsupported, or incomplete.
 * @param {string | null} installDir discovered Wallpaper Engine install directory.
 * @param {string | null} monitor config monitor key to prefer, such as Monitor0.
 * @returns {Promise<{ monitor: string, selection: string, mtimeMs: number } | null>} active playlist entry.
 */
export async function readPlaylistState(installDir, monitor) {
  if (typeof installDir !== 'string' || installDir === '') {
    return null;
  }
  const file = path.join(installDir, 'bin', 'playliststate.bin');
  for (let attempt = 0; attempt < 2; attempt++) {
    // A second read after a short pause covers a state file that was still
    // being replaced while the first read happened.
    const state = await readState(file);
    if (state !== null) {
      return selectMonitor(state, monitor);
    }
    if (attempt === 0) {
      await new Promise((resolve) => {
        setTimeout(resolve, READ_RETRY_MS);
      });
    }
  }
  return null;
}
