/**
 * Read-only Wallpaper Engine discovery and local asset serving.
 *
 * Nothing in the user's Wallpaper Engine installation is modified. Discovery
 * starts from Steam's registry path, then follows libraryfolders.vdf so a
 * second library or another machine works without hard-coded D:\ paths.
 * DSH_WPE_INSTALL_DIR / DSH_WPE_STEAM_ROOT / DSH_WPE_WORKSHOP_ROOTS may be used
 * as explicit overrides for unusual or portable setups.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const WE_APP_ID = '431960';
const DISCOVERY_TTL_MS = 30000;
const VENDOR_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'vendor');
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const VIDEO_EXT = /\.(mp4|webm|mkv|mov|avi|m4v)$/i;
const WEB_EXT = /\.(x?html?|js)$/i;
const ENTRY_EXT = {
  scene: new Set(['.pkg', '.json']),
  video: new Set(['.mp4', '.webm', '.mkv', '.mov', '.avi', '.m4v']),
  web: new Set(['.html', '.htm', '.xhtml', '.js']),
  image: new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif']),
};

let discoveryCache = null;
let vendorCache = null;
const externalProjects = new Map();

async function isFile(file) {
  try { return (await stat(file)).isFile(); } catch { return false; }
}

async function isDirectory(file) {
  try { return (await stat(file)).isDirectory(); } catch { return false; }
}

async function readJson(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; }
}

function uniquePaths(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    if (typeof value !== 'string' || value.trim() === '') continue;
    const resolved = path.resolve(value);
    const key = resolved.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(resolved);
  }
  return out;
}

function envList(value) {
  if (typeof value !== 'string' || value.trim() === '') return [];
  return value.split(process.platform === 'win32' ? ';' : ',').map((part) => part.trim()).filter(Boolean);
}

async function steamFromRegistry(env) {
  if (process.platform !== 'win32') return null;
  const reg = path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
  const probes = [
    { key: 'HKCU\\Software\\Valve\\Steam', value: 'SteamPath' },
    { key: 'HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', value: 'InstallPath' },
    { key: 'HKLM\\SOFTWARE\\Valve\\Steam', value: 'InstallPath' },
  ];
  for (const probe of probes) {
    try {
      const { stdout } = await execFileAsync(reg, ['query', probe.key, '/v', probe.value], {
        encoding: 'utf8', windowsHide: true, timeout: 4000,
      });
      const match = new RegExp(`${probe.value}\\s+REG_SZ\\s+(.+)`, 'i').exec(stdout);
      if (match && match[1]) return path.normalize(match[1].trim());
    } catch {
      // Missing registry views are normal; try the next location.
    }
  }
  return null;
}

async function pathsFromLibraryFolders(vdfFile) {
  let text;
  try { text = await readFile(vdfFile, 'utf8'); } catch { return []; }
  const out = [];
  const re = /^\s*"path"\s+"([^"]+)"\s*$/gm;
  let match;
  while ((match = re.exec(text)) !== null) {
    out.push(path.normalize(match[1].replace(/\\\\/g, '\\')));
  }
  return out;
}

async function discoverUncached(env, force) {
  const overrideInstall = env.DSH_WPE_INSTALL_DIR?.trim();
  const overrideRoot = env.DSH_WPE_STEAM_ROOT?.trim();
  const overrideWorkshop = envList(env.DSH_WPE_WORKSHOP_ROOTS || '');
  const steamProbes = [];
  if (overrideRoot) steamProbes.push(overrideRoot);
  const fromRegistry = await steamFromRegistry(env);
  if (fromRegistry) steamProbes.push(fromRegistry);
  if (process.platform === 'win32') {
    steamProbes.push(
      'C:\\Program Files (x86)\\Steam',
      'C:\\Program Files\\Steam',
      'D:\\SteamLibrary',
      'D:\\Steam',
      'E:\\SteamLibrary',
      'E:\\Steam',
    );
  } else if (process.platform === 'darwin') {
    steamProbes.push(path.join(homedir(), 'Library', 'Application Support', 'Steam'));
  }
  const libraries = [];
  for (const probe of uniquePaths(steamProbes)) {
    libraries.push(probe);
    libraries.push(...await pathsFromLibraryFolders(path.join(probe, 'steamapps', 'libraryfolders.vdf')));
  }
  const libraryDirs = uniquePaths(libraries);
  const workshopRoots = [];
  for (const dir of overrideWorkshop) if (await isDirectory(dir)) workshopRoots.push(path.resolve(dir));
  if (workshopRoots.length === 0) {
    for (const library of libraryDirs) {
      const root = path.join(library, 'steamapps', 'workshop', 'content', WE_APP_ID);
      if (await isDirectory(root)) workshopRoots.push(root);
    }
  }
  let installDir = null;
  const installCandidates = [];
  if (overrideInstall) installCandidates.push(overrideInstall);
  for (const library of libraryDirs) installCandidates.push(path.join(library, 'steamapps', 'common', 'wallpaper_engine'));
  for (const candidate of uniquePaths(installCandidates)) {
    if (await isFile(path.join(candidate, 'config.json'))
      && (await isDirectory(path.join(candidate, 'projects')) || await isFile(path.join(candidate, 'wallpaper64.exe')))) {
      installDir = candidate;
      break;
    }
  }
  return { installDir, libraryDirs, workshopRoots };
}

export async function discoverWallpaperEngine({ env = process.env, force = false } = {}) {
  const key = JSON.stringify([
    env.DSH_WPE_INSTALL_DIR || '', env.DSH_WPE_STEAM_ROOT || '', env.DSH_WPE_WORKSHOP_ROOTS || '',
  ]);
  if (!force && discoveryCache && discoveryCache.key === key && Date.now() - discoveryCache.at < DISCOVERY_TTL_MS) {
    return discoveryCache.value;
  }
  const value = await discoverUncached(env, force);
  discoveryCache = { key, at: Date.now(), value };
  return value;
}

function chooseProfile(config, env) {
  if (!config || typeof config !== 'object') return { name: null, profile: null };
  const entries = Object.entries(config).filter(([name, value]) => name !== '?installdirectory'
    && value && typeof value === 'object' && value.general && typeof value.general === 'object');
  if (entries.length === 0) return { name: null, profile: null };
  const explicit = env.DSH_WPE_PROFILE?.trim();
  if (explicit) {
    const found = entries.find(([name]) => name.toLowerCase() === explicit.toLowerCase());
    if (found) return { name: found[0], profile: found[1] };
  }
  const user = env.USERNAME || env.USER || '';
  if (user) {
    const found = entries.find(([name]) => name.toLowerCase() === user.toLowerCase());
    if (found) return { name: found[0], profile: found[1] };
  }
  const withWallpaper = entries.find(([, profile]) => profile.general.wallpaperconfig?.selectedwallpapers
    && typeof profile.general.wallpaperconfig.selectedwallpapers === 'object');
  return withWallpaper ? { name: withWallpaper[0], profile: withWallpaper[1] } : { name: entries[0][0], profile: entries[0][1] };
}

function safeRelative(root, relative) {
  if (typeof relative !== 'string' || relative.trim() === '' || relative.includes('\0')) return null;
  const normalized = relative.replace(/\\/g, '/');
  const absolute = path.resolve(root, normalized);
  const relativeCheck = path.relative(root, absolute);
  if (relativeCheck === '' || relativeCheck.startsWith('..') || path.isAbsolute(relativeCheck)) return null;
  return { absolute, relative: normalized.replace(/^\.\/+/, '') };
}

function normalizeDeclaredFile(file) {
  return typeof file === 'string' ? file.trim().replace(/\\/g, '/') : '';
}

function inferKind(file) {
  const ext = path.extname(file).toLowerCase();
  if (VIDEO_EXT.test(file)) return 'video';
  if (WEB_EXT.test(file)) return 'web';
  if (IMAGE_EXT.test(file)) return 'image';
  if (ext === '.pkg' || ext === '.json') return 'scene';
  return null;
}

async function firstPresetImage(dir, preset) {
  if (!preset || typeof preset !== 'object') return null;
  const image = normalizeDeclaredFile(preset.image);
  if (image && IMAGE_EXT.test(image)) {
    const safe = safeRelative(dir, image);
    if (safe && await isFile(safe.absolute)) return safe.relative;
  }
  const custom = normalizeDeclaredFile(preset.customdirectory);
  if (custom) {
    const safeDir = safeRelative(dir, custom);
    if (safeDir && await isDirectory(safeDir.absolute)) {
      const names = [];
      async function walk(current, relative, depth) {
        if (depth > 3 || names.length >= 2000) return;
        let entries;
        try { entries = await readdir(current, { withFileTypes: true }); } catch { return; }
        for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
          if (names.length >= 2000 || entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
          const rel = relative ? `${relative}/${entry.name}` : entry.name;
          if (entry.isDirectory()) await walk(path.join(current, entry.name), rel, depth + 1);
          else if (IMAGE_EXT.test(entry.name)) names.push(rel);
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
      if (!candidate) continue;
      const safe = safeRelative(dir, candidate);
      if (safe && await isFile(safe.absolute)) return safe.relative;
    }
    try {
      const pkgs = (await readdir(dir)).filter((name) => name.toLowerCase().endsWith('.pkg'));
      if (pkgs.length === 1) return pkgs[0];
    } catch { /* unavailable */ }
    return null;
  }
  const safe = declared ? safeRelative(dir, declared) : null;
  return safe && await isFile(safe.absolute) ? safe.relative : null;
}

async function inspectProject(dir, source, env) {
  const manifest = await readJson(path.join(dir, 'project.json'));
  if (!manifest || typeof manifest !== 'object') return null;
  const declaredType = typeof manifest.type === 'string' ? manifest.type.trim().toLowerCase() : '';
  const declared = normalizeDeclaredFile(manifest.file);
  const preset = manifest.preset && typeof manifest.preset === 'object' ? manifest.preset : null;
  const category = !declaredType && !declared && preset ? 'preset' : 'wallpaper';
  let type = null;
  let renderType = null;
  let staticImage = null;
  if (declaredType === 'scene' || declaredType === 'video' || declaredType === 'web' || declaredType === 'image') {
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
  if (!type) type = 'unknown';
  if (!renderType) renderType = type;
  let file = null;
  let available = false;
  if (renderType === 'image' && staticImage) {
    file = staticImage;
    available = true;
  } else if (type === 'preset' || type === 'application') {
    file = declared || null;
  } else {
    const ext = path.extname(declared).toLowerCase();
    const declaredAllowed = !declaredType || !ENTRY_EXT[renderType] || ENTRY_EXT[renderType].has(ext);
    file = await resolveMainFile(dir, renderType, declaredAllowed ? declared : null);
    available = file !== null;
  }
  const previewRaw = normalizeDeclaredFile(manifest.preview);
  const previewSafe = previewRaw ? safeRelative(dir, previewRaw) : null;
  const preview = previewSafe && await isFile(previewSafe.absolute) ? previewSafe.relative : null;
  let id;
  const workshopRoot = env.workshopRoots.find((root) => path.dirname(dir).toLowerCase() === root.toLowerCase());
  if (workshopRoot && /^\d+$/.test(path.basename(dir))) id = path.basename(dir);
  else {
    const projectsRoot = env.installDir ? path.join(env.installDir, 'projects') : null;
    const relProject = projectsRoot ? path.relative(projectsRoot, dir) : '';
    const parts = relProject.split(path.sep);
    if (parts.length === 2 && (parts[0] === 'defaultprojects' || parts[0] === 'myprojects') && parts[1]) {
      id = `local:${parts[0]}:${parts[1]}`;
    } else {
      id = `external:${createHash('sha1').update(dir).digest('hex').slice(0, 16)}`;
      externalProjects.set(id, dir);
    }
  }
  return {
    id, title: typeof manifest.title === 'string' && manifest.title ? manifest.title : path.basename(dir),
    type, category, renderType, declaredType: declaredType || null, file,
    preview, available, staticImage, dir, manifest,
    dependency: typeof manifest.dependency === 'string' ? manifest.dependency : null,
    source,
  };
}

function publicEngine(project) {
  const encodedId = encodeURIComponent(project.id);
  const base = `/api/background-skin/wallpaper-engine/assets/${encodedId}/`;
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
    staticImageUrl: project.renderType === 'image' && project.available && project.file ? base + encodePath(project.file) : null,
  };
}

async function readProfileAndSelection(discovery, env) {
  if (!discovery.installDir) return { config: null, profileName: null, profile: null, selection: null, monitor: null };
  const config = await readJson(path.join(discovery.installDir, 'config.json'));
  const chosen = chooseProfile(config, env);
  const selected = chosen.profile?.general?.wallpaperconfig?.selectedwallpapers;
  let monitor = null;
  let selection = null;
  if (selected && typeof selected === 'object') {
    const keys = Object.keys(selected).sort((a, b) => {
      const na = Number(/(\d+)$/.exec(a)?.[1] ?? Number.MAX_SAFE_INTEGER);
      const nb = Number(/(\d+)$/.exec(b)?.[1] ?? Number.MAX_SAFE_INTEGER);
      return na - nb || a.localeCompare(b);
    });
    monitor = keys.find((key) => key.toLowerCase() === 'monitor0') || keys[0] || null;
    const file = monitor ? selected[monitor]?.file : null;
    if (typeof file === 'string' && file.trim()) selection = path.resolve(file.trim());
  }
  return { config, ...chosen, selection, monitor };
}

function selectionId(selection, env) {
  const normalized = selection.replace(/\\/g, '/');
  const workshop = /\/431960\/([^/]+)\//i.exec(normalized);
  if (workshop) return workshop[1];
  const local = /\/projects\/(defaultprojects|myprojects)\/([^/]+)\//i.exec(normalized);
  if (local) return `local:${local[1]}:${local[2]}`;
  return null;
}

async function findProjectDir(discovery, selection) {
  const candidates = [];
  const direct = path.basename(selection).toLowerCase() === 'project.json' || !path.extname(selection)
    ? selection
    : path.dirname(selection);
  candidates.push(direct);
  const id = selectionId(selection, discovery);
  if (id && /^\d+$/.test(id)) {
    for (const root of discovery.workshopRoots) candidates.push(path.join(root, id));
  } else if (id && id.startsWith('local:') && discovery.installDir) {
    const [, scope, name] = id.split(':');
    candidates.push(path.join(discovery.installDir, 'projects', scope, name));
  }
  for (const dir of uniquePaths(candidates)) {
    if (await isFile(path.join(dir, 'project.json'))) return dir;
  }
  return null;
}

export async function getActiveWallpaper({ env = process.env, force = false } = {}) {
  const discovery = await discoverWallpaperEngine({ env, force });
  const selected = await readProfileAndSelection(discovery, env);
  if (!selected.selection) {
    return { discovery, engine: null, monitor: null, selection: null, profileName: selected.profileName };
  }
  const dir = await findProjectDir(discovery, selected.selection);
  if (!dir) return { discovery, engine: null, monitor: selected.monitor, selection: selected.selection, profileName: selected.profileName };
  const project = await inspectProject(dir, 'active', { ...discovery, env });
  return {
    discovery, engine: project ? publicEngine(project) : null, project,
    monitor: selected.monitor, selection: selected.selection, profileName: selected.profileName,
  };
}

export async function getWallpaperEngineInventory({ env = process.env, force = false } = {}) {
  const discovery = await discoverWallpaperEngine({ env, force });
  const active = await getActiveWallpaper({ env, force });
  const roots = [];
  if (discovery.installDir) {
    for (const scope of ['defaultprojects', 'myprojects']) {
      const dir = path.join(discovery.installDir, 'projects', scope);
      if (await isDirectory(dir)) roots.push({ root: dir, source: `builtin-${scope}` });
    }
  }
  for (const dir of discovery.workshopRoots) roots.push({ root: dir, source: 'workshop' });
  const byType = {};
  const byCategory = {};
  const byRenderType = {};
  let total = 0;
  for (const entry of roots) {
    let dirs;
    try { dirs = await readdir(entry.root, { withFileTypes: true }); } catch { continue; }
    for (const child of dirs) {
      if (!child.isDirectory()) continue;
      const project = await inspectProject(path.join(entry.root, child.name), entry.source, { ...discovery, env });
      if (!project) continue;
      total++;
      byType[project.type] = (byType[project.type] || 0) + 1;
      byCategory[project.category] = (byCategory[project.category] || 0) + 1;
      byRenderType[project.renderType] = (byRenderType[project.renderType] || 0) + 1;
    }
  }
  return {
    total, byType, byCategory, byRenderType,
    installFound: Boolean(discovery.installDir),
    workshopRoots: discovery.workshopRoots,
    libraryCount: discovery.libraryDirs.length,
    profile: active.profileName,
    active: active.engine,
    activeMonitor: active.monitor,
    roots: roots.map((entry) => entry.source),
  };
}

async function resolveProjectById(id, env, discovery) {
  if (/^\d+$/.test(id)) {
    for (const root of discovery.workshopRoots) {
      const dir = path.join(root, id);
      if (await isFile(path.join(dir, 'project.json'))) return dir;
    }
    return null;
  }
  if (id.startsWith('local:') && discovery.installDir) {
    const parts = id.split(':');
    if (parts.length === 3 && (parts[1] === 'defaultprojects' || parts[1] === 'myprojects')
      && parts[2] && !/[\\/]/.test(parts[2]) && parts[2] !== '..') {
      const dir = path.resolve(discovery.installDir, 'projects', parts[1], parts[2]);
      const projectsRoot = path.resolve(discovery.installDir, 'projects');
      if (dir.startsWith(projectsRoot + path.sep) && await isFile(path.join(dir, 'project.json'))) return dir;
    }
    return null;
  }
  if (id.startsWith('external:')) {
    const dir = externalProjects.get(id);
    return dir && await isFile(path.join(dir, 'project.json')) ? dir : null;
  }
  return null;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.xhtml': 'application/xhtml+xml; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp', '.ico': 'image/x-icon', '.avif': 'image/avif',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mov': 'video/quicktime', '.m4v': 'video/mp4',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.flac': 'audio/flac',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.pkg': 'application/octet-stream',
};

function fail(res, status, message) {
  if (res.headersSent) { res.end(); return; }
  const body = Buffer.from(message);
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'content-length': body.length, 'cache-control': 'no-store' });
  res.end(body);
}

export async function serveWallpaperEngineAsset(req, res, encodedRest, env = process.env) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    fail(res, 405, 'Method not allowed');
    return;
  }
  let segments;
  try {
    segments = encodedRest.split('/').map((part) => decodeURIComponent(part));
  } catch {
    fail(res, 400, 'Bad path');
    return;
  }
  if (segments.length < 2 || segments.some((part) => part === '' || part === '.' || part === '..'
    || part.includes('/') || part.includes('\\') || part.includes('\0'))) {
    fail(res, 400, 'Bad path');
    return;
  }
  const [id, ...relativeParts] = segments;
  const discovery = await discoverWallpaperEngine({ env });
  const dir = await resolveProjectById(id, env, discovery);
  if (!dir) { fail(res, 404, 'Wallpaper not found'); return; }
  const candidate = path.resolve(dir, ...relativeParts);
  try {
    const [realRoot, realTarget] = await Promise.all([realpath(dir), realpath(candidate)]);
    if (!realTarget.startsWith(realRoot + path.sep)) { fail(res, 403, 'Forbidden'); return; }
    const info = await stat(realTarget);
    if (!info.isFile()) { fail(res, 404, 'Not found'); return; }
    const ext = path.extname(realTarget).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const headers = {
      'content-type': type,
      'accept-ranges': 'bytes',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'cross-origin-resource-policy': 'cross-origin',
      'x-content-type-options': 'nosniff',
    };
    // Workshop assets are executable third-party content. Even when opened
    // directly as a top-level same-origin URL (outside WebWallGL's iframe),
    // HTML and SVG must not receive the owner's DSH origin or APIs.
    if (type.startsWith('text/html') || type === 'application/xhtml+xml') {
      headers['content-security-policy'] = 'sandbox allow-scripts';
    } else if (type === 'image/svg+xml') {
      headers['content-security-policy'] = 'sandbox';
    }
    let start = 0;
    let end = info.size - 1;
    let status = 200;
    const range = req.headers.range;
    if (range && info.size > 0) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      let valid = Boolean(match) && !(match[1] === '' && match[2] === '');
      if (valid) {
        if (match[1] === '') {
          const suffix = Number(match[2]);
          valid = Number.isSafeInteger(suffix) && suffix > 0;
          start = Math.max(0, info.size - suffix);
        } else {
          start = Number(match[1]);
          end = match[2] === '' ? info.size - 1 : Number(match[2]);
          valid = Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end && start < info.size;
          if (end >= info.size) end = info.size - 1;
        }
      }
      if (!valid) {
        res.writeHead(416, { 'content-range': `bytes */${info.size}`, 'cache-control': 'no-store' });
        res.end();
        return;
      }
      status = 206;
      headers['content-range'] = `bytes ${start}-${end}/${info.size}`;
    }
    headers['content-length'] = String(info.size === 0 ? 0 : end - start + 1);
    res.writeHead(status, headers);
    if (req.method === 'HEAD' || info.size === 0) { res.end(); return; }
    const stream = createReadStream(realTarget, { start, end });
    stream.on('error', () => { if (!res.destroyed) res.destroy(); });
    stream.pipe(res);
  } catch (error) {
    if (error && error.code === 'ENOENT') { fail(res, 404, 'Not found'); return; }
    fail(res, 500, 'Asset read failed');
  }
}

export async function serveWebWallGl(req, res, fileName = 'webwallgl.global.min.js') {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    fail(res, 405, 'Method not allowed');
    return;
  }
  if (fileName !== 'webwallgl.global.min.js') { fail(res, 404, 'Not found'); return; }
  try {
    if (vendorCache === null) vendorCache = await readFile(path.join(VENDOR_DIR, fileName));
    res.writeHead(200, {
      'content-type': 'text/javascript; charset=utf-8',
      'content-length': String(vendorCache.length),
      'cache-control': 'public, max-age=86400',
      'x-content-type-options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(vendorCache);
  } catch {
    fail(res, 500, 'Renderer asset unavailable');
  }
}
