import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { recoverWorkingDirectory } from './cwd.mjs';

const cli = fileURLToPath(new URL('../bin/openfilm.mjs', import.meta.url));
const wrapper = fileURLToPath(new URL('../../../scripts/portrait-openfilm', import.meta.url));

test('a valid project working directory is preserved', () => {
  const cwd = process.cwd();
  assert.deepEqual(recoverWorkingDirectory({ candidates: [tmpdir()], warn: () => assert.fail('must not warn') }), { cwd, recovered: false });
});

test('recovery from a genuinely deleted cwd skips missing candidates and reports the existing fallback', { skip: process.platform === 'win32' }, () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'of-cwd-')));
  const gone = join(dir, 'gone'), fallback = join(dir, 'workspace');
  mkdirSync(gone); mkdirSync(fallback);
  try {
    const code = `import {rmSync} from 'node:fs';rmSync(process.cwd(),{recursive:true});const {recoverWorkingDirectory}=await import(${JSON.stringify(new URL('./cwd.mjs', import.meta.url).href)});let warning;const result=recoverWorkingDirectory({candidates:[${JSON.stringify(join(dir,'missing'))},${JSON.stringify(fallback)}],warn:x=>warning=x});console.log(JSON.stringify({...result,warning,pwd:process.env.PWD}));`;
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: gone, encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr);
    const data = JSON.parse(child.stdout);
    assert.equal(data.recovered, true);
    assert.equal(data.cwd, fallback);
    assert.equal(data.pwd, fallback);
    assert.match(data.warning, /no longer exists/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the local wrapper repairs cwd before Node preloads run, while leaving a valid project alone', { skip: process.platform === 'win32' }, () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'of-wrapper-cwd-')));
  const gone = join(dir, 'gone'), valid = join(dir, 'real-project'), fallback = join(dir, 'workspace');
  for (const path of [gone, valid, fallback]) mkdirSync(path);
  const probe = join(dir, 'probe.mjs');
  writeFileSync(probe, "process.stderr.write('CWD_PROBE='+process.cwd()+'\\n');\n");
  const env = { ...process.env, OPENFILM_CWD_FALLBACK: fallback, NODE_OPTIONS: `--import=${pathToFileURL(probe).href}` };
  try {
    const stable = spawnSync(wrapper, ['--version'], { cwd: valid, env, encoding: 'utf8' });
    assert.equal(stable.status, 0, stable.stderr);
    assert.ok(stable.stderr.includes('CWD_PROBE=' + valid), stable.stderr);
    assert.doesNotMatch(stable.stderr, /原工作目录已被移除/);
    const removed = spawnSync('/bin/sh', ['-c', 'cd "$1" && rmdir "$1" && exec "$2" --version', '_', gone, wrapper], { cwd: dir, env, encoding: 'utf8' });
    assert.equal(removed.status, 0, removed.stderr);
    assert.ok(removed.stderr.includes('CWD_PROBE=' + fallback), removed.stderr);
    assert.match(removed.stderr, /原工作目录已被移除/);
    assert.doesNotMatch(removed.stderr, /uv_cwd|process\.cwd failed/);
    assert.match(removed.stdout.trim(), /^\d+\.\d+\.\d+/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the packaged CLI itself recovers a deleted cwd before importing command dependencies', { skip: process.platform === 'win32' }, () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'of-cli-cwd-'))), gone = join(dir, 'gone');
  mkdirSync(gone);
  try {
    const child = spawnSync('/bin/sh', ['-c', 'cd "$1" && rmdir "$1" && exec "$2" "$3" --version', '_', gone, process.execPath, cli], { cwd: dir, env: { ...process.env, OPENFILM_CWD_FALLBACK: dir }, encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr);
    assert.match(child.stdout.trim(), /^\d+\.\d+\.\d+/);
    assert.match(child.stderr, /previous working directory no longer exists/);
    assert.doesNotMatch(child.stderr, /uv_cwd/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
