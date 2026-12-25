import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

import { WALLPAPER_ENGINE_ASSETS_PATH } from '../shared/endpoints.js';

import { isDirectory, isFile, normalizeDeclaredFile, readJson, safeRelative } from './paths.js';

const PROJECT_MANIFEST = 'project.json';
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const VIDEO_EXT = /\.(mp4|webm|mkv|mov|avi|m4v)$/i;
const WEB_EXT = /\.(x?html?|js)$/i;
const ENTRY_EXT = new Map([
  ['scene', new Set(['.pkg', '.json'])],
  ['video', new Set(['.mp4', '.webm', '.mkv', '.mov', '.avi', '.m4v'])],
  ['web', new Set(['.html', '.htm', '.xhtml', '.js'])],
  ['image', new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif'])],
]);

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

function presetLimitReached(names) {
  return names.length >= 2000;
}

function skipPresetEntry(entry, names) {
  return presetLimitReached(names) || entry.name.startsWith('.') || entry.isSymbolicLink();
}

function relativeEntry(relative, name) {
  return relative ? `${relative}/${name}` : name;
}

async function collectPresetImages(current, relative, depth, names) {
  if (depth > 3 || presetLimitReached(names)) {
    return;
  }
  let entries;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- scans a preset directory validated against the project root
    entries = await readdir(current, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  )) {
    if (skipPresetEntry(entry, names)) {
      continue;
    }
    const rel = relativeEntry(relative, entry.name);
    if (entry.isDirectory()) {
      await collectPresetImages(path.join(current, entry.name), rel, depth + 1, names);
    } else if (IMAGE_EXT.test(entry.name)) {
      names.push(rel);
    }
  }
}

async function existingRelativeFile(dir, declared) {
  const safe = safeRelative(dir, declared);
  if (safe && (await isFile(safe.absolute))) {
    return safe.relative;
  }
  return null;
}

async function firstDirectoryImage(dir, custom) {
  if (!custom) {
    return null;
  }
  const safeDir = safeRelative(dir, custom);
  if (!safeDir) {
    return null;
  }
  if (!(await isDirectory(safeDir.absolute))) {
    return null;
  }
  const names = [];
  await collectPresetImages(safeDir.absolute, '', 0, names);
  if (names.length === 0) {
    return null;
  }
  const prefix = safeDir.relative === '.' ? '' : `${safeDir.relative}/`;
  return `${prefix}${names[0]}`.replace(/^\.\/+/, '');
}

async function firstPresetImage(dir, preset) {
  if (!preset || typeof preset !== 'object') {
    return null;
  }
  const image = normalizeDeclaredFile(preset.image);
  if (image && IMAGE_EXT.test(image)) {
    const relative = await existingRelativeFile(dir, image);
    if (relative) {
      return relative;
    }
  }
  return firstDirectoryImage(dir, normalizeDeclaredFile(preset.customdirectory));
}

async function soleScenePackage(dir) {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- lists files in a project directory resolved from a trusted WPE root
    const entries = await readdir(dir);
    const packages = entries.filter((name) => name.toLowerCase().endsWith('.pkg'));
    return packages.length === 1 ? packages[0] : null;
  } catch {
    return null;
  }
}

async function sceneMainFile(dir, declared) {
  for (const candidate of [declared, 'scene.pkg', 'scene.json']) {
    if (!candidate) {
      continue;
    }
    const relative = await existingRelativeFile(dir, candidate);
    if (relative) {
      return relative;
    }
  }
  return soleScenePackage(dir);
}

function resolveMainFile(dir, type, declared) {
  if (type === 'scene') {
    return sceneMainFile(dir, declared);
  }
  return declared ? existingRelativeFile(dir, declared) : null;
}

const DECLARED_TYPES = new Set(['scene', 'video', 'web', 'image', 'application', 'preset']);

function declaredTypeOf(manifest) {
  return typeof manifest.type === 'string' ? manifest.type.trim().toLowerCase() : '';
}

function presetOf(manifest) {
  return manifest.preset && typeof manifest.preset === 'object' ? manifest.preset : null;
}

async function inferProjectKind(dir, declaredType, declared, preset) {
  if (DECLARED_TYPES.has(declaredType)) {
    return { type: declaredType, renderType: declaredType, staticImage: null };
  }
  if (declared) {
    const type = inferKind(declared) ?? 'unknown';
    return { type, renderType: type, staticImage: null };
  }
  if (preset) {
    const staticImage = await firstPresetImage(dir, preset);
    return {
      type: 'preset',
      renderType: staticImage ? 'image' : 'preset',
      staticImage,
    };
  }
  return { type: 'unknown', renderType: 'unknown', staticImage: null };
}

function declaredFileAllowed(declaredType, renderType, declared) {
  if (!declaredType) {
    return true;
  }
  const allowed = ENTRY_EXT.get(renderType);
  if (!allowed) {
    return true;
  }
  return allowed.has(path.extname(declared).toLowerCase());
}

async function resolveProjectFile(dir, declaredType, declared, kind) {
  if (kind.renderType === 'image' && kind.staticImage) {
    return { file: kind.staticImage, available: true };
  }
  if (kind.type === 'preset' || kind.type === 'application') {
    return { file: declared || null, available: false };
  }
  const declaredAllowed = declaredFileAllowed(declaredType, kind.renderType, declared);
  const file = await resolveMainFile(dir, kind.renderType, declaredAllowed ? declared : null);
  return { file, available: file !== null };
}

function resolvePreview(dir, raw) {
  const previewRaw = normalizeDeclaredFile(raw);
  if (!previewRaw) {
    return null;
  }
  return existingRelativeFile(dir, previewRaw);
}

function workshopProjectId(dir, env) {
  const workshopRoot = env.workshopRoots.find(
    (root) => path.dirname(dir).toLowerCase() === root.toLowerCase(),
  );
  if (workshopRoot && /^\d+$/.test(path.basename(dir))) {
    return path.basename(dir);
  }
  return null;
}

function localProjectId(dir, env) {
  if (!env.installDir) {
    return null;
  }
  const projectsRoot = path.join(env.installDir, 'projects');
  const relProject = path.relative(projectsRoot, dir);
  const parts = relProject.split(path.sep);
  if (parts.length !== 2) {
    return null;
  }
  if (parts[0] !== 'defaultprojects' && parts[0] !== 'myprojects') {
    return null;
  }
  if (!parts[1]) {
    return null;
  }
  return `local:${parts[0]}:${parts[1]}`;
}

function externalProjectId(dir) {
  const id = `external:${createHash('sha1').update(dir).digest('hex').slice(0, 16)}`;
  externalProjects.set(id, dir);
  return id;
}

function projectId(dir, env) {
  return workshopProjectId(dir, env) ?? localProjectId(dir, env) ?? externalProjectId(dir);
}

export async function inspectProject(dir, source, env) {
  const manifest = await readJson(path.join(dir, PROJECT_MANIFEST));
  if (!manifest || typeof manifest !== 'object') {
    return null;
  }
  const declaredType = declaredTypeOf(manifest);
  const declared = normalizeDeclaredFile(manifest.file);
  const preset = presetOf(manifest);
  const category = preset && !(declaredType || declared) ? 'preset' : 'wallpaper';
  const kind = await inferProjectKind(dir, declaredType, declared, preset);
  const { file, available } = await resolveProjectFile(dir, declaredType, declared, kind);
  const preview = await resolvePreview(dir, manifest.preview);
  const id = projectId(dir, env);
  return {
    id,
    title:
      typeof manifest.title === 'string' && manifest.title ? manifest.title : path.basename(dir),
    type: kind.type,
    category,
    renderType: kind.renderType,
    declaredType: declaredType || null,
    file,
    preview,
    available,
    staticImage: kind.staticImage,
    dir,
    manifest,
    dependency: typeof manifest.dependency === 'string' ? manifest.dependency : null,
    source,
  };
}

export function publicEngine(project) {
  const encodedId = encodeURIComponent(project.id);
  const base = `${WALLPAPER_ENGINE_ASSETS_PATH}${encodedId}/`;
  const encodePath = (value) =>
    value
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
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

async function workshopProjectDir(id, discovery) {
  for (const root of discovery.workshopRoots) {
    const dir = path.join(root, id);
    if (await isFile(path.join(dir, PROJECT_MANIFEST))) {
      return dir;
    }
  }
  return null;
}

function localIdParts(id) {
  const parts = id.split(':');
  if (parts.length !== 3) {
    return null;
  }
  if (parts[1] !== 'defaultprojects' && parts[1] !== 'myprojects') {
    return null;
  }
  if (!parts[2] || /[/\\]/.test(parts[2]) || parts[2] === '..') {
    return null;
  }
  return parts;
}

async function localProjectDir(id, discovery) {
  if (!discovery.installDir) {
    return null;
  }
  const parts = localIdParts(id);
  if (!parts) {
    return null;
  }
  const dir = path.resolve(discovery.installDir, 'projects', parts[1], parts[2]);
  const projectsRoot = path.resolve(discovery.installDir, 'projects');
  if (!dir.startsWith(projectsRoot + path.sep)) {
    return null;
  }
  if (!(await isFile(path.join(dir, PROJECT_MANIFEST)))) {
    return null;
  }
  return dir;
}

async function externalProjectDir(id) {
  const dir = externalProjects.get(id);
  if (!dir) {
    return null;
  }
  if (!(await isFile(path.join(dir, PROJECT_MANIFEST)))) {
    return null;
  }
  return dir;
}

export function resolveProjectById(id, discovery) {
  if (/^\d+$/.test(id)) {
    return workshopProjectDir(id, discovery);
  }
  if (id.startsWith('local:')) {
    return localProjectDir(id, discovery);
  }
  if (id.startsWith('external:')) {
    return externalProjectDir(id);
  }
  return null;
}
