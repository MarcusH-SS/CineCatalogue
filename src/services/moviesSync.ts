import {
  collection,
  doc,
  getDocsFromServer,
  setDoc,
  deleteDoc,
} from 'firebase/firestore';

import { auth, db } from './firebase';
import { Movie } from '../types/movie';

import {
  listMoviesForSync,
  markMovieSynced,
  permanentlyDeleteMovie,
  importCloudMovie,
} from './sqliteMovies';

// Controla as sincronizações em andamento.
const activeSyncs = new Map<string, Promise<void>>();

// Controla solicitações feitas durante uma sincronização.
const pendingSyncs = new Set<string>();

// Verifica se o usuário está autenticado no Firebase.
function isAuthenticated(userId: string): boolean {
  return auth.currentUser?.uid === userId;
}

// Inicia a sincronização dos favoritos.
export function syncMovies(userId: string): Promise<void> {
  if (
    !userId ||
    userId.startsWith('local:') ||
    !isAuthenticated(userId)
  ) {
    return Promise.resolve();
  }

  const existingSync = activeSyncs.get(userId);

  if (existingSync) {
    pendingSyncs.add(userId);
    return existingSync;
  }

  const task = runSync(userId).finally(() => {
    activeSyncs.delete(userId);
    pendingSyncs.delete(userId);
  });

  activeSyncs.set(userId, task);

  return task;
}

// Repete a sincronização quando existem novas solicitações.
async function runSync(userId: string): Promise<void> {
  do {
    pendingSyncs.delete(userId);

    if (!isAuthenticated(userId)) {
      return;
    }

    await performSync(userId);
  } while (
    pendingSyncs.has(userId) &&
    isAuthenticated(userId)
  );
}

// Executa a comunicação entre SQLite e Firebase.
async function performSync(userId: string): Promise<void> {
  const favoritesRef = collection(
    db,
    'users',
    userId,
    'favorites'
  );

  const localMovies = await listMoviesForSync(userId);

  for (const local of localMovies) {
    if (!isAuthenticated(userId)) {
      return;
    }

    const movieRef = doc(
      favoritesRef,
      String(local.id)
    );

    // DELETE - Exclui do Firebase.
    if (local.syncStatus === 'deleted') {
      await deleteDoc(movieRef);

      if (!isAuthenticated(userId)) {
        return;
      }

      const removed = await permanentlyDeleteMovie(
        local.localId,
        userId,
        local.updatedAt
      );

      if (!removed) {
        pendingSyncs.add(userId);
      }

      continue;
    }

    // CREATE e UPDATE - Envia alterações ao Firebase.
    if (local.syncStatus === 'pending') {
      const movie: Movie = {
        id: local.id,
        title: local.title,
        year: local.year,
        thumbUrl: local.thumbUrl,
        posterUrl: local.posterUrl,
        overview: local.overview,
      };

      await setDoc(movieRef, movie);

      if (!isAuthenticated(userId)) {
        return;
      }

      const marked = await markMovieSynced(
        local.localId,
        userId,
        local.updatedAt
      );

      if (!marked) {
        pendingSyncs.add(userId);
      }
    }
  }

  if (!isAuthenticated(userId)) {
    return;
  }

  // READ - Busca os favoritos armazenados no Firebase.
  const snapshot = await getDocsFromServer(favoritesRef);

  for (const item of snapshot.docs) {
    if (!isAuthenticated(userId)) {
      return;
    }

    const movie = item.data() as Movie;

    // Importa sem sobrescrever registros locais.
    await importCloudMovie(userId, movie);
  }

  console.log('Sincronização dos favoritos concluída.');
}
