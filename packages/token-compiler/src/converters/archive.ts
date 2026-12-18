/**
 * Reading a vendor export: a zip (bytes or a file) or an extracted folder, as `read(name)` returning parsed JSON.
 *
 * The zip reader is dependency-free (stored and deflated entries) and treats the archive as untrusted: size,
 * entry-count and per-entry limits, no encryption, no zip64, and it only ever inflates the entries asked for,
 * in memory. Nothing is written to disk, so entry names cannot traverse anywhere.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

export interface ArchiveLimits {
  /** Bytes of the archive itself. */
  zipBytes: number;
  /** Entries in the central directory. */
  entries: number;
  /** Bytes one entry may inflate to (declared and actual). */
  entryBytes: number;
}

export const archiveLimits: ArchiveLimits = { zipBytes: 32 * 1024 * 1024, entries: 5_000, entryBytes: 4 * 1024 * 1024 };

/** The reader the converters take: `read(name)` is parsed JSON; `names()` lists the files when the source can. */
export interface ExportReader {
  (name: string): any;
  names?: () => string[];
}

/** Minimal zip reader. `read(name)` is the entry's text; `read.names()` lists every entry. */
export function readZip(buf: Uint8Array, limits: ArchiveLimits = archiveLimits): ((name: string) => string) & { names: () => string[] } {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b.length > limits.zipBytes) throw new Error(`zip is larger than ${limits.zipBytes} bytes`);
  let end = b.length - 22;
  while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip file (no end-of-central-directory record)');
  const count = b.readUInt16LE(end + 10);
  if (count === 0xffff) throw new Error('zip64 archives are not supported');
  if (count > limits.entries) throw new Error(`zip has more than ${limits.entries} entries`);
  let p = b.readUInt32LE(end + 16);
  const entries = new Map<string, { method: number; size: number; length: number; offset: number }>();
  for (let i = 0; i < count; i++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('corrupt zip central directory');
    const flags = b.readUInt16LE(p + 8);
    const [method, size, length, nameLen, extraLen, commentLen, offset] = [b.readUInt16LE(p + 10), b.readUInt32LE(p + 20), b.readUInt32LE(p + 24), b.readUInt16LE(p + 28), b.readUInt16LE(p + 30), b.readUInt16LE(p + 32), b.readUInt32LE(p + 42)] as const;
    const name = b.toString('utf8', p + 46, p + 46 + nameLen);
    if (flags & 1) throw new Error(`${name}: encrypted zip entries are not supported`);
    if (size === 0xffffffff || length === 0xffffffff || offset === 0xffffffff) throw new Error('zip64 archives are not supported');
    entries.set(name, { method, size, length, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  const read = (name: string): string => {
    const entry = entries.get(name);
    if (!entry) throw new Error(`${name} is not in the zip`);
    if (entry.length > limits.entryBytes) throw new Error(`${name} is larger than ${limits.entryBytes} bytes once unpacked`);
    const start = entry.offset + 30 + b.readUInt16LE(entry.offset + 26) + b.readUInt16LE(entry.offset + 28);
    const data = b.subarray(start, start + entry.size);
    if (entry.method === 0) return data.toString('utf8');
    if (entry.method === 8) {
      try {
        return inflateRawSync(data, { maxOutputLength: limits.entryBytes }).toString('utf8');
      } catch (err) {
        const tooLarge = err instanceof RangeError || (err as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE';
        const reason = tooLarge ? `larger than ${limits.entryBytes} bytes once unpacked` : 'cannot be unpacked';
        throw new Error(`${name}: ${reason}`);
      }
    }
    throw new Error(`${name}: unsupported zip compression method ${entry.method}`);
  };
  read.names = () => [...entries.keys()].filter((n) => !n.endsWith('/'));
  return read;
}

const posix = (p: string) => p.replaceAll('\\', '/');

/** `read(path)` for zip bytes, a zip file or an extracted folder; returns parsed JSON. */
export function exportReader({ bytes, zip, from }: { bytes?: Uint8Array; zip?: string; from?: string }, limits: ArchiveLimits = archiveLimits): ExportReader {
  let raw: (name: string) => string;
  let names: () => string[];
  if (bytes || zip) {
    const reader = readZip(bytes ?? readFileSync(zip!), limits);
    raw = reader;
    names = reader.names;
  } else if (from) {
    raw = (name) => readFileSync(join(from, name), 'utf8');
    names = () => (readdirSync(from, { recursive: true, withFileTypes: true }) as { name: string; parentPath: string; isFile(): boolean }[]).filter((d) => d.isFile()).map((d) => posix(join(d.parentPath, d.name)).slice(posix(from).length + 1));
  } else {
    throw new Error('exportReader needs bytes, a zip path or a folder');
  }
  const read: ExportReader = (name) => JSON.parse(raw(name));
  read.names = names;
  return read;
}
