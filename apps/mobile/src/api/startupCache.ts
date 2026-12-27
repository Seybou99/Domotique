import { File, Paths } from 'expo-file-system';
import type { QueryClient } from '@tanstack/react-query';

/**
 * Dernier foyer connu, gardé sur le téléphone.
 *
 * Sans lui, l'ouverture attend le serveur avant de montrer quoi que ce soit, et
 * un serveur en veille met plusieurs secondes à répondre. Ces données s'affichent
 * tout de suite puis sont relues : elles sont marquées périmées dès la reprise.
 */
const KEPT = new Set(['homes', 'home-state']);

const file = () => new File(Paths.cache, 'demarrage.json');

type Snapshot = { userId: string; entries: [readonly unknown[], unknown][] };

export async function restoreStartupCache(client: QueryClient, userId: string): Promise<void> {
  try {
    const snapshot = JSON.parse(await file().text()) as Snapshot;
    if (snapshot.userId !== userId) return;
    for (const [key, data] of snapshot.entries) client.setQueryData(key, data, { updatedAt: 0 });
  } catch {
    // Absent ou illisible : on attendra le serveur, comme à la première ouverture.
  }
}

/** Enregistre à chaque nouvelle réponse. Renvoie de quoi arrêter. */
export function persistStartupCache(client: QueryClient, userId: string): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const write = () => {
    try {
      const entries = client
        .getQueryCache()
        .getAll()
        .filter((q) => KEPT.has(q.queryKey[0] as string) && q.state.data !== undefined)
        .map((q) => [q.queryKey, q.state.data] as Snapshot['entries'][number]);
      if (entries.length > 0) file().write(JSON.stringify({ userId, entries } satisfies Snapshot));
    } catch {
      // Au mieux : sans ce fichier, seule la prochaine ouverture est plus lente.
    }
  };

  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || !KEPT.has(event.query.queryKey[0] as string)) return;
    clearTimeout(timer);
    timer = setTimeout(write, 1_000);
  });

  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}

export function clearStartupCache(): void {
  try {
    if (file().exists) file().delete();
  } catch {
    // Le fichier porte l'identifiant du compte : un autre ne le relira pas.
  }
}
