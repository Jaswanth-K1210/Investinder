import type { OutboxFiles } from './outbox';

/** The browser build is for development. Files live in memory and are gone after a reload. */
export function createOutboxFiles(): OutboxFiles {
  const blobs = new Map<string, Blob>();
  return {
    async keep(uri, name) {
      if (uri.startsWith('sample:')) return { name: uri, size: Number(uri.slice(7)) };
      const blob = await (await fetch(uri)).blob();
      blobs.set(name, blob);
      return { name, size: blob.size };
    },
    async send(name, start, bytes, url) {
      const body = blobs.get(name)!.slice(start, start + bytes);
      const headers = { 'content-type': 'application/octet-stream' };
      return (await fetch(url, { method: 'PUT', body, headers })).status;
    },
    async discard(names) {
      for (const name of names) blobs.delete(name);
    },
    load: async () => null,
    save: async () => undefined,
  };
}
