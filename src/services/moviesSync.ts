import {
  collection,
  doc,
  getDocsFromServer,
  setDoc,
  deleteDoc,
} from 'firebase/firestore';

import { db } from './firebase';
import { Movie } from '../types/movie';

import {
  listMoviesForSync,
  insertMovie,
  markMovieSynced,
  permanentlyDeleteMovie,
} from './sqliteMovies';

const activeSyncs = new Map<string, Promise<void>>();

export function syncMovies(userId: string): Promise<void> {
  if (!userId || userId.startsWith('local:')) {
    return Promise.resolve();
  }

  const existing = activeSyncs.get(userId);

  if (existing) return existing;

  const task = performSync(userId).finally(() => {
    activeSyncs.delete(userId);
  });

  activeSyncs.set(userId, task);

  return task;
}

async function performSync(userId: string): Promise<void> {
  const favoritesRef = collection(
    db,
    `users/${userId}/favorites`
  );

  const localMovies = await listMoviesForSync(userId);

  // 1. Envia alterações locais para o Firebase.
  for (const local of localMovies) {
    const movieRef = doc(
      favoritesRef,
      String(local.id)
    );

    if (local.syncStatus === 'deleted') {
      await deleteDoc(movieRef);

      await permanentlyDeleteMovie(
        local.localId,
        userId
      );

      continue;
    }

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

      await markMovieSynced(
        local.localId,
        userId
      );
    }
  }

  // 2. Busca os favoritos existentes no Firebase.
  const snapshot = await getDocsFromServer(favoritesRef);

  const cloudMovies = snapshot.docs.map(
    (item) => item.data() as Movie
  );

  const updatedLocalMovies = await listMoviesForSync(userId);

  // 3. Importa filmes que ainda não existem no SQLite.
  for (const movie of cloudMovies) {
    const alreadyLocal = updatedLocalMovies.some(
      (local) => local.id === movie.id
    );

    if (!alreadyLocal) {
      await insertMovie(userId, movie);

      const imported = (await listMoviesForSync(userId)).find(
        (local) => local.id === movie.id
      );

      if (imported) {
        await markMovieSynced(
          imported.localId,
          userId
        );
      }
    }
  }
}
