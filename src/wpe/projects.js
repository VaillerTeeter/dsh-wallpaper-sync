import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

import { WALLPAPER_ENGINE_ASSETS_PATH } from '../shared/endpoints.js';

import { isDirectory, isFile, normalizeDeclaredFile, readJson, safeRelative } from './paths.js';

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const VIDEO_EXT = /\.(mp4|webm|mkv|mov|avi|m4v)$/i;
const WEB_EXT = /\.(x?html?|js)$/i;
const ENTRY_EXT = {
  scene: new Set(['.pkg', '.json']),
  video: new Set(['.mp4', '.webm', '.mkv', '.mov', '.avi', '.m4v']),
  web: new Set(['.html', '.htm', '.xhtml', '.js']),
  image: new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif']),
};

/** External (non-workshop) projects discovered by the inventory endpoint. */
const externalProjects = new Map();

function inferKind(file) {
  const ext = path.extname(file).toLowerCase();
  if (VIDEO_EXT.test(file)) {
    return 'video';
  }
  if (WEB_EXT.test(file)) {
    return 'web';
  }
  if (IMAGE_EXT.test(file)) {
    return 'image';
  }
  if (ext === '.pkg' || ext === '.json') {
    return 'scene';
  }
  return null;
}

async function firstPresetImage(dir, preset) {
  if (!preset || typeof preset !== 'object') {
    return null;
  }
  const image = normalizeDeclaredFile(preset.image);
  if (image && IMAGE_EXT.test(image)) {
    const safe = safeRelative(dir, image);
    if (safe && (await isFile(safe.absolute))) {
      return safe.relative;
    }
  }
  const custom = normalizeDeclaredFile(preset.customdirectory);
  if (custom) {
    const safeDir = safeRelative(dir, custom);
    if (safeDir && (await isDirectory(safeDir.absolute))) {
      const names = [];
      async function walk(current, relative, depth) {
        if (depth > 3 || names.length >= 2000) {
          return;
        }
        let entries;
        try {
          entries = await readdir(current, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries.sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true }),
        )) {
          if (names.length >= 2000 || entry.name.startsWith('.') || entry.isSymbolicLink()) {
            continue;
          }
          const rel = relative ? `${relative}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            await walk(path.join(current, entry.name), rel, depth + 1);
          } else if (IMAGE_EXT.test(entry.name)) {
            names.push(rel);
          }
        }
      }
      await walk(safeDir.absolute, '', 0);
      if (names.length > 0) {
        const rel = (safeDir.relative === '.' ? '' : `${safeDir.relative}/`) + names[0];
        return rel.replace(/^\.\/+/, '');
      }
    }
  }
  return null;
}

async function resolveMainFile(dir, type, declared) {
  if (type === 'scene') {
    for (const candidate of [declared, 'scene.pkg', 'scene.json']) {
      if (!candidate) {
        continue;
      }
      const safe = safeRelative(dir, candidate);
      if (safe && (await isFile(safe.absolute))) {
        return safe.relative;
      }
    }
    try {
      const pkgs = (await readdir(dir)).filter((name) => name.toLowerCase().endsWith('.pkg'));
      if (pkgs.length === 1) {
        return pkgs[0];
      }
    } catch {
      /* unavailable */
    }
    return null;
  }
  const safe = declared ? safeRelative(dir, declared) : null;
  return safe && (await isFile(safe.absolute)) ? safe.relative : null;
}

export async function inspectProject(dir, source, env) {
  const manifest = await readJson(path.join(dir, 'project.json'));
  if (!manifest || typeof manifest !== 'object') {
    return null;
  }
  const declaredType = typeof manifest.type === 'string' ? manifest.type.trim().toLowerCase() : '';
  const declared = normalizeDeclaredFile(manifest.file);
  const preset = manifest.preset && typeof manifest.preset === 'object' ? manifest.preset : null;
  const category = !declaredType && !declared && preset ? 'preset' : 'wallpaper';
  let type = null;
  let renderType = null;
  let staticImage = null;
  if (
    declaredType === 'scene' ||
    declaredType === 'video' ||
    declaredType === 'web' ||
    declaredType === 'image'
  ) {
    type = declaredType;
    renderType = declaredType;
  } else if (declaredType === 'application' || declaredType === 'preset') {
    type = declaredType;
    renderType = declaredType;
  } else if (declared) {
    type = inferKind(declared);
    renderType = type;
  } else if (preset) {
    type = 'preset';
    staticImage = await firstPresetImage(dir, preset);
    renderType = staticImage ? 'image' : 'preset';
  }
  if (!type) {
    type = 'unknown';
  }
  if (!renderType) {
    renderType = type;
  }
  let file = null;
  let available = false;
  if (renderType === 'image' && staticImage) {
    file = staticImage;
    available = true;
  } else if (type === 'preset' || type === 'application') {
    file = declared || null;
  } else {
    const ext = path.extname(declared).toLowerCase();
    const declaredAllowed =
      !declaredType || !ENTRY_EXT[renderType] || ENTRY_EXT[renderType].has(ext);
    file = await resolveMainFile(dir, renderType, declaredAllowed ? declared : null);
    available = file !== null;
  }
  const previewRaw = normalizeDeclaredFile(manifest.preview);
  const previewSafe = previewRaw ? safeRelative(dir, previewRaw) : null;
  const preview = previewSafe && (await isFile(previewSafe.absolute)) ? previewSafe.relative : null;
  let id;
  const workshopRoot = env.workshopRoots.find(
    (root) => path.dirname(dir).toLowerCase() === root.toLowerCase(),
  );
  if (workshopRoot && /^\d+$/.test(path.basename(dir))) {
    id = path.basename(dir);
  } else {
    const projectsRoot = env.installDir ? path.join(env.installDir, 'projects') : null;
    const relProject = projectsRoot ? path.relative(projectsRoot, dir) : '';
    const parts = relProject.split(path.sep);
    if (
      parts.length === 2 &&
      (parts[0] === 'defaultprojects' || parts[0] === 'myprojects') &&
      parts[1]
    ) {
      id = `local:${parts[0]}:${parts[1]}`;
    } else {
      id = `external:${createHash('sha1').update(dir).digest('hex').slice(0, 16)}`;
      externalProjects.set(id, dir);
    }
  }
  return {
    id,
    title:
      typeof manifest.title === 'string' && manifest.title ? manifest.title : path.basename(dir),
    type,
    category,
    renderType,
    declaredType: declaredType || null,
    file,
    preview,
    available,
    staticImage,
    dir,
    manifest,
    dependency: typeof manifest.dependency === 'string' ? manifest.dependency : null,
    source,
  };
}

export function publicEngine(project) {
  const encodedId = encodeURIComponent(project.id);
  const base = `${WALLPAPER_ENGINE_ASSETS_PATH}${encodedId}/`;
  const encodePath = (value) => value.split('/').map(encodeURIComponent).join('/');
  const liveTypes = new Set(['scene', 'video', 'web']);
  return {
    id: project.id,
    title: project.title,
    type: project.type,
    category: project.category,
    renderType: project.renderType,
    live: project.available && liveTypes.has(project.renderType),
    file: project.file,
    dependency: project.dependency,
    baseUrl: base,
    previewUrl: project.preview ? base + encodePath(project.preview) : null,
    staticImageUrl:
      project.renderType === 'image' && project.available && project.file
        ? base + encodePath(project.file)
        : null,
  };
}

export async function resolveProjectById(id, discovery) {
  if (/^\d+$/.test(id)) {
    for (const root of discovery.workshopRoots) {
      const dir = path.join(root, id);
      if (await isFile(path.join(dir, 'project.json'))) {
        return dir;
      }
    }
    return null;
  }
  if (id.startsWith('local:') && discovery.installDir) {
    const parts = id.split(':');
    if (
      parts.length === 3 &&
      (parts[1] === 'defaultprojects' || parts[1] === 'myprojects') &&
      parts[2] &&
      !/[/\\]/.test(parts[2]) &&
      parts[2] !== '..'
    ) {
      const dir = path.resolve(discovery.installDir, 'projects', parts[1], parts[2]);
      const projectsRoot = path.resolve(discovery.installDir, 'projects');
      if (
        dir.startsWith(projectsRoot + path.sep) &&
        (await isFile(path.join(dir, 'project.json')))
      ) {
        return dir;
      }
    }
    return null;
  }
  if (id.startsWith('external:')) {
    const dir = externalProjects.get(id);
    return dir && (await isFile(path.join(dir, 'project.json'))) ? dir : null;
  }
  return null;
}
