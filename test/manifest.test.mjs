import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('manifest exports resolve to the files that are actually shipped', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(await readFile(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, manifest.version);
  assert.equal(lock.packages[''].version, manifest.version);

  assert.equal(manifest.exports['.'], './src/index.js');
  assert.equal(manifest.exports['./client'], './lib/client.js');
  assert.equal(manifest.exports['./icon'], './assets/icon.svg');
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
  for (const relative of [
    manifest.exports['.'],
    manifest.exports['./client'],
    manifest.exports['./icon'],
    manifest.dsh.bundle.patch,
  ]) {
    await access(path.join(root, relative));
    assert.ok(manifest.files.includes(relative.slice(2)), `${relative} must be listed in files`);
  }
  assert.ok(manifest.files.includes('locale/*.json'));
  await access(path.join(root, 'locale/zh.json'));
  await access(path.join(root, 'locale/en.json'));
  assert.equal(manifest.files.includes('icon.svg'), false);
  await assert.rejects(access(path.join(root, 'icon.svg')));

  const icon = await readFile(path.join(root, 'assets/icon.svg'), 'utf8');
  assert.match(icon, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(icon, /<\/svg>\s*$/);
});
