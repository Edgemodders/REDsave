// One move at a time across processes: VS Code's REDsave and the MCP server an assistant runs
// both move saves in the same library. A move holds move.lock in the library's folder while it
// runs; a lock whose process is gone, or older than an hour, is stale and taken over.
import * as fs from "node:fs";
import * as path from "node:path";

const STALE_MS = 60 * 60 * 1000;

interface LockFile {
  pid: number;
  at: number;
  who: string;
}

const lockFile = (root: string) => path.join(root, "move.lock");

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM: the process exists but belongs to someone else
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Who holds the lock now, or undefined when no live process does. */
export function lockHolder(root: string): LockFile | undefined {
  try {
    const l = JSON.parse(fs.readFileSync(lockFile(root), "utf8")) as LockFile;
    if (l.pid !== process.pid && alive(l.pid) && Date.now() - l.at < STALE_MS) return l;
  } catch {
    // no lock, or an unreadable one: free
  }
  return undefined;
}

/**
 * Takes the library's move lock for `who` ("VS Code", "an assistant"). Throws when another live
 * process holds it. Returns the function that gives it back.
 */
export function takeLock(root: string, who: string): () => void {
  // this process holds it already (a library write during its own move): nested, given back last
  const key = path.resolve(root).toLowerCase();
  const depth = held.get(key) ?? 0;
  if (depth) {
    held.set(key, depth + 1);
    return once(() => held.set(key, held.get(key)! - 1));
  }
  const release = takeFile(root, who);
  held.set(key, 1);
  return once(() => {
    const d = held.get(key)! - 1;
    held.set(key, d);
    if (!d) release();
  });
}

const held = new Map<string, number>();

function once(fn: () => void): () => void {
  let done = false;
  return () => {
    if (!done) {
      done = true;
      fn();
    }
  };
}

function takeFile(root: string, who: string): () => void {
  const other = lockHolder(root);
  if (other) throw new Error(`REDsave is moving saves already (${other.who}). Wait for it to finish, then try again.`);
  fs.mkdirSync(root, { recursive: true });
  const file = lockFile(root);
  // a stale lock (no live holder, checked above) is cleared; then "wx" makes only one taker win
  fs.rmSync(file, { force: true });
  try {
    fs.writeFileSync(file, JSON.stringify({ pid: process.pid, at: Date.now(), who }), { flag: "wx" });
  } catch {
    const now = lockHolder(root);
    throw new Error(`REDsave is moving saves already (${now?.who ?? "another window"}). Wait for it to finish, then try again.`);
  }
  return () => {
    try {
      const l = JSON.parse(fs.readFileSync(file, "utf8")) as LockFile;
      if (l.pid === process.pid) fs.rmSync(file, { force: true });
    } catch {
      // gone already
    }
  };
}
