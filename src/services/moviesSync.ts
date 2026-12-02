
import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
} from 'firebase/firestore';

import { db } from './firebase';
import { Movie } from '../types/movie';

import {
  listMovies,
  insertMovie,
  markMovieSynced,
} from './sqliteMovies';

export async function syncMovies(userId: string): Promise<void> {
  if (!userId) return;

  const favoritesRef = collection(db, `users/${userId}/favorites`);
  const snapshot = await getDocs(favoritesRef);

  const cloudMovies = snapshot.docs.map(
    (item) => item.data() as Movie
  );

  const localMovies = await listMovies(userId);

  // 1. Envia para o Firebase os filmes novos ou alterados localmente.
  for (const local of localMovies) {
    const movieRef = doc(
      db,
      `users/${userId}/favorites`,
      String(local.id)
    );

    if (local.syncStatus === 'deleted') {
      await deleteDoc(movieRef);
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
      await markMovieSynced(local.localId, userId);
    }
  }

  // 2. Baixa do Firebase os filmes que ainda não existem localmente.
  for (const movie of cloudMovies) {
    const alreadyLocal = localMovies.some(
      (local) => local.id === movie.id
    );

    if (!alreadyLocal) {
      await insertMovie(userId, movie);
      await markMovieSynced(
        (await listMovies(userId)).find(
          (local) => local.id === movie.id
        )!.localId,
        userId
      );
    }
  }
}
