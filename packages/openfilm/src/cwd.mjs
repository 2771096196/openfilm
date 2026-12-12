/** Recover a command launched from a directory removed while its shell was still there. */
import { statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { isAbsolute } from 'node:path';

/**
 * Keep a valid project cwd untouched. Do not guess another project when the old one vanished: use an existing
 * command/workspace folder, tell the caller, and let an explicit project argument choose the film.
 * @param {{ candidates?: (string | undefined)[], warn?: (message:string)=>void }} [options]
 */
export function recoverWorkingDirectory({ candidates = [], warn = message => console.error(message) } = {}) {
  try {
    const cwd = process.cwd();
    // Node may cache cwd after its first read, even after the directory has been removed.
    if (statSync(cwd).isDirectory()) return { cwd, recovered: false };
    throw Object.assign(new Error('The working directory is not a directory'), { code: 'ENOTDIR' });
  }
  catch (error) {
    if (!['ENOENT', 'ENOTDIR', 'ESTALE'].includes(error?.code)) throw error;
  }
  for (const candidate of [...candidates, homedir(), tmpdir()]) {
    if (!candidate || !isAbsolute(candidate)) continue;
    try {
      if (!statSync(candidate).isDirectory()) continue;
      process.chdir(candidate);
      const cwd = process.cwd();
      process.env.PWD = cwd;
      warn(`OpenFilm: the previous working directory no longer exists. Switched to ${cwd}; specify the project path explicitly.`);
      return { cwd, recovered: true };
    } catch { /* try the next existing folder, without creating or modifying anything */ }
  }
  throw new Error('OpenFilm: the working directory was removed and no existing fallback directory is available. Open a terminal in the project folder and retry.');
}
