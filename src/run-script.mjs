// Runs a Node script with this process's output and resolves with its exit code, or null when a signal ended it.
// Aborting `signal` stops the script and everything it started. The weekly search does its work in a second script, which
// would otherwise go on probing beside the capture.
import { spawn } from 'node:child_process';

export function runScript(args, { cwd, env = process.env, signal } = {}) {
  return new Promise((resolve, reject) => {
    // `detached` gives the script its own process group, so one kill reaches all of it.
    const child = spawn(process.execPath, args, { cwd, env, stdio: 'inherit', detached: Boolean(signal) });
    const stop = () => process.kill(-child.pid, 'SIGTERM');
    signal?.addEventListener('abort', stop, { once: true });
    child.on('error', reject);
    child.on('close', (code) => { signal?.removeEventListener('abort', stop); resolve(code); });
  });
}
