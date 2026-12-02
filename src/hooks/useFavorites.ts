
import { useCallback, useEffect, useState } from 'react';

import { Movie } from '../types/movie';

import {
  insertMovie,
  listMovies,
  deleteMovie,
  LocalMovie,
} from '../services/sqliteMovies';

export function useFavorites(userId?: string) {
  const [favorites, setFavorites] = useState<Movie[]>([]);
  const [localMovies, setLocalMovies] = useState<LocalMovie[]>([]);
  const [loading, setLoading] = useState(true);

  const loadFavorites = useCallback(async () => {
    if (!userId) {
      setFavorites([]);
      setLocalMovies([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const movies = await listMovies(userId);

      setLocalMovies(movies);
      setFavorites(
        movies.map((movie) => ({
          id: movie.id,
          title: movie.title,
          year: movie.year,
          thumbUrl: movie.thumbUrl,
          posterUrl: movie.posterUrl,
          overview: movie.overview,
        }))
      );
    } catch (error) {
      console.error('Erro ao carregar favoritos locais:', error);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  const toggleFavorite = async (movie: Movie) => {
    if (!userId) {
      console.warn('Usuário não identificado.');
      return;
    }

    try {
      const existing = localMovies.find(
        (item) => item.id === movie.id
      );

      if (existing) {
        await deleteMovie(existing.localId, userId);
      } else {
        await insertMovie(userId, movie);
      }

      await loadFavorites();
    } catch (error) {
      console.error('Erro ao alterar favorito:', error);
    }
  };

  const isFavorite = (movieId: number) =>
    favorites.some((movie) => movie.id === movieId);

  return {
    favorites,
    loading,
    toggleFavorite,
    isFavorite,
    refreshFavorites: loadFavorites,
  };
}
