import { execFileSync } from 'child_process';

interface Proc {
  pid: number;
  ppid: number;
  command: string;
}

/** stdout of a probe command, or '' when it is missing (no lsof) or finds nothing. */
function probe(cmd: string, args: string[]): string {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function readProc(pid: number): Proc | null {
  const match = /^\s*(\d+)\s+(.*)$/.exec(probe('ps', ['-ww', '-o', 'ppid=,command=', '-p', pid.toString()]));
  return match ? { pid, ppid: Number(match[1]), command: match[2] } : null;
}

/**
 * The PIDs of a test server that a killed run left listening on `port`, or null.
 *
 * Playwright's `reuseExistingServer` happily reuses it, but its notes root belongs to the
 * dead run (and global-setup.ts sweeps such roots), so every test then fails at login.
 * Recognised by its process chain: listener → … → `sh -c <webServerCommand>` whose parent
 * is gone (re-parented to PID 1). A server started by the current run hangs below the
 * live runner instead, and a deliberately started dev server runs a different command.
 */
export function findOrphanedTestServer(port: number, webServerCommand: string): number[] | null {
  const listener = Number(probe('lsof', [`-tiTCP:${port.toString()}`, '-sTCP:LISTEN']).split('\n')[0]);
  if (!Number.isInteger(listener) || listener <= 0) {
    return null;
  }

  const chain: number[] = [];
  let proc = readProc(listener);
  while (proc !== null) {
    chain.push(proc.pid);
    if (proc.command.includes(webServerCommand)) {
      return proc.ppid === 1 ? chain : null;
    }

    if (proc.ppid <= 1) {
      return null;
    }

    proc = readProc(proc.ppid);
  }

  return null;
}
