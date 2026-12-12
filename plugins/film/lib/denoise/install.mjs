import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { modelHome, modelStatus } from './process.mjs';

const run = promisify(execFile);
const commit = 'c8fdf6182a0340e89dd18f5df25b47337cbede6f';
const dependencies = { torch: '2.15.0', numpy: '2.5.4', filelock: '4.5.1' };

export async function installDenoise() {
  const root = modelHome();
  await mkdir(root, { recursive: true });
  const { python, sha256 } = await modelStatus();
  if (!existsSync(python)) await run('uv', ['venv', '--python', '3.12', join(root, 'venv')]);
  const packages = Object.entries(dependencies).map(([name, version]) => `${name}==${version}`);
  await run('uv', ['pip', 'install', '--python', python, ...packages], { timeout: 600000, maxBuffer: 2e6 });
  if (!(await modelStatus()).ready) {
    const tmp = await mkdtemp(join(tmpdir(), 'openfilm-model-'));
    try {
      await run('git', ['clone', '--depth', '1', 'https://github.com/m-tassano/fastdvdnet.git', tmp], { timeout: 180000 });
      await run('git', ['-C', tmp, 'fetch', '--depth', '1', 'origin', commit], { timeout: 180000 });
      await run('git', ['-C', tmp, 'checkout', '--detach', commit]);
      const file = join(tmp, 'model_clipped_noise.pth');
      if (createHash('sha256').update(await readFile(file)).digest('hex') !== sha256) {
        throw new Error('Model checksum mismatch');
      }
      await copyFile(file, join(root, 'model.pth'));
      await copyFile(join(tmp, 'LICENSE'), join(root, 'LICENSE'));
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
  const result = await modelStatus();
  await writeFile(join(root, 'installation.json'), JSON.stringify({ ...result, commit, dependencies, installedAt: new Date().toISOString() }, null, 2));
  return result;
}
