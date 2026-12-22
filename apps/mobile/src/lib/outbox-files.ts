import { Directory, File, FileMode, Paths, UploadType } from 'expo-file-system';
import type { OutboxFiles } from './outbox';

const folder = () => {
  const directory = new Directory(Paths.document, 'outbox');
  directory.create({ intermediates: true, idempotent: true });
  return directory;
};
// Only names are stored. The full path of an app's folder changes with updates on iPhone.
const kept = (name: string) => new File(folder(), name);
const list = () => new File(folder(), 'list.json');

export function createOutboxFiles(): OutboxFiles {
  return {
    async keep(uri, name) {
      if (uri.startsWith('sample:')) return { name: uri, size: Number(uri.slice(7)) };
      const target = kept(name);
      if (!target.exists) await new File(uri).copy(target);
      return { name, size: target.size ?? 0 };
    },
    async send(name, start, bytes, url) {
      // A background transfer needs a file of its own, so each part is written out first.
      const part = new File(Paths.cache, `${name}-${start}.part`);
      const source = kept(name).open(FileMode.ReadOnly);
      try {
        source.offset = start;
        const data = await source.readBytes(bytes);
        if (part.exists) part.delete();
        part.create();
        part.write(data);
      } finally {
        source.close();
      }
      try {
        const result = await part.upload(url, {
          httpMethod: 'PUT',
          uploadType: UploadType.BINARY_CONTENT,
          headers: { 'content-type': 'application/octet-stream' },
          // On iPhone the part keeps going while the app is in the background.
          sessionType: 'background',
        });
        return result.status;
      } finally {
        if (part.exists) part.delete();
      }
    },
    async discard(names) {
      for (const name of names) {
        if (name.startsWith('sample:')) continue;
        const file = kept(name);
        if (file.exists) file.delete();
      }
    },
    load: async () => (list().exists ? list().text() : null),
    async save(text) {
      await list().write(text);
    },
  };
}
