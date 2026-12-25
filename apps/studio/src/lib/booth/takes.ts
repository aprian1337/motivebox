import type { Measured } from "./sound.js";

/** Takes stay in this browser until they are used, so a closed tab does not cost a recording. */
export const KEPT_DAYS = 14;
const DATABASE = "motivebox_takes";
const STORE = "takes";

export interface Take extends Measured {
  recording: Blob;
  at: number;
}

interface Kept extends Measured {
  /** Video and part. */
  key: string;
  videoId: string;
  partId: string;
  /** Safari has lost blobs that were stored as they are. */
  bytes: ArrayBuffer;
  type: string;
  at: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const asked = indexedDB.open(DATABASE, 1);
    asked.onupgradeneeded = () => asked.result.createObjectStore(STORE, { keyPath: "key" });
    asked.onsuccess = () => resolve(asked.result);
    asked.onerror = () => reject(asked.error);
  });
}

async function inStore<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
  const database = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const asked = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(asked?.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

/** False when the browser has no room or keeps nothing, as in a private window. */
export async function keepTake(videoId: string, partId: string, take: Take): Promise<boolean> {
  try {
    const { recording, ...rest } = take;
    const kept: Kept = {
      ...rest,
      key: `${videoId}/${partId}`,
      videoId,
      partId,
      bytes: await recording.arrayBuffer(),
      type: recording.type,
    };
    await inStore("readwrite", (store) => store.put(kept));
    return true;
  } catch {
    return false;
  }
}

/** The takes of an episode by part. Old ones of any episode are thrown away on the way. */
export async function takesOf(videoId: string): Promise<Record<string, Take>> {
  try {
    const all = (await inStore<Kept[]>("readonly", (store) => store.getAll())) ?? [];
    const oldest = Date.now() - KEPT_DAYS * 86_400_000;
    const old = all.filter((take) => take.at < oldest);
    if (old.length) {
      await inStore("readwrite", (store) => old.forEach((take) => store.delete(take.key)));
    }
    return Object.fromEntries(
      all
        .filter((take) => take.videoId === videoId && take.at >= oldest)
        .map(({ key: _key, videoId: _video, partId, bytes, type, ...rest }) => [
          partId,
          { ...rest, recording: new Blob([bytes], { type }) },
        ])
    );
  } catch {
    return {};
  }
}

export async function dropTakes(videoId: string, partIds: string[]): Promise<void> {
  await inStore("readwrite", (store) =>
    partIds.forEach((id) => store.delete(`${videoId}/${id}`))
  ).catch(() => undefined);
}

/** For signing out: the next person at this device has no business with them. */
export const dropAllTakes = () =>
  inStore("readwrite", (store) => void store.clear()).catch(() => undefined);
