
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
  updateMovie,
  deleteMovie,
} from './sqliteMovies';

export async function syncMovies(userId: string): Promise<void> {
  if (!userId) return;

  const favoritesRef = collection(db, `users/${userId}/favorites`);
  const snapshot = await getDocs(favoritesRef);

  const cloudMovies = snapshot.docs.map(
    (item) => item.data() as Movie
  );

  const localMovies = await listMovies(userId);

  for (const local of localMovies) {
    const movieRef = doc(
      db,
      `users/${userId}/favorites`,
      String(local.movieId)
    );

    if (local.syncStatus === 'deleted') {
      await deleteDoc(movieRef);
      await deleteMovie(local.id, userId);
      continue;
    }

    if (local.syncStatus === 'pending') {
      const movie: Movie = {
        id: local.movieId,
        title: local.title,
        year: local.year,
        overview: local.overview ?? '',
        thumbUrl: null,
        posterUrl: null,
      };

      await setDoc(movieRef, movie);

      await updateMovie(
        local.id,
        userId,
        local.title,
        local.year,
        local.overview
      );

      continue;
    }
  }

  for (const movie of cloudMovies) {
    const alreadyLocal = localMovies.some(
      (local) => local.movieId === movie.id
    );

    if (!alreadyLocal) {
      const { insertMovie } = await import('./sqliteMovies');

      await insertMovie(
        userId,
        movie.id,
        movie.title,
        movie.year,
        movie.overview
      );
    }
  }
}
