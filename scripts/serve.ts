// Entry of the production container (Dockerfile CMD). Next's standalone server ends its SIGTERM
// cleanup with exit 143 (since Next 16.5), and Synology DSM mails every non-zero exit as
// "unerwartet beendet" — so after a SIGTERM, and only then, 143 becomes 0. A crash (exit without
// a prior SIGTERM, or a kill by the kernel) keeps its code and still mails.
// Optional argument: the server module to load (tests pass a stub).
import path from 'path';

const SIGTERM_EXIT = 143;
let stopping = false;

process.on('SIGTERM', () => {
  stopping = true;
  // Next registers its own handler only after its startup work. Until then this is the only
  // listener, and without an exit here docker would SIGKILL after its timeout (exit 137).
  if (process.listenerCount('SIGTERM') === 1) {
    process.exit(0);
  }
});

const exit = process.exit.bind(process);
process.exit = ((code?: number | string | null) =>
  exit(stopping && code === SIGTERM_EXIT ? 0 : code)) as typeof process.exit;

await import(process.argv[2] ?? path.join(import.meta.dir, '..', 'server.js'));
