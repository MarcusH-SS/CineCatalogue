import { useCallback, useEffect, useState } from 'react';
import * as Network from 'expo-network';

import { Movie } from '../types/movie';
import { auth } from '../services/firebase';
import { syncMovies } from '../services/moviesSync';

import {
  insertMovie,
  listMovies,
  updateMovie,
  deleteMovie,
  LocalMovie,
} from '../services/sqliteMovies';

export function useFavorites(userId?: string) {
  const [favorites, setFavorites] = useState<Movie[]>([]);
  const [localMovies, setLocalMovies] = useState<LocalMovie[]>([]);
  const [loading, setLoading] = useState(true);

  // READ - Lista os filmes armazenados no SQLite.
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
      console.error('Erro ao carregar favoritos:', error);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // Sincroniza com o Firebase quando possível.
  const synchronize = useCallback(async () => {
    if (!userId || auth.currentUser?.uid !== userId) {
      return;
    }

    try {
      const state = await Network.getNetworkStateAsync();

      if (
        state.isConnected &&
        state.isInternetReachable !== false
      ) {
        await syncMovies(userId);
        await loadFavorites();
      }
    } catch (error) {
      console.warn('Sincronização pendente:', error);
    }
  }, [userId, loadFavorites]);

  // Carrega os favoritos ao abrir a tela.
  useEffect(() => {
    void loadFavorites();
    void synchronize();

    const subscription = Network.addNetworkStateListener(
      (state) => {
        if (
          state.isConnected &&
          state.isInternetReachable !== false
        ) {
          void synchronize();
        }
      }
    );

    return () => subscription.remove();
  }, [loadFavorites, synchronize]);

  // CREATE - Adiciona um filme.
  const addFavorite = async (movie: Movie) => {
    if (!userId) return;

    await insertMovie(userId, movie);
    await loadFavorites();

    void synchronize();
  };

  // UPDATE - Edita um filme.
  const editFavorite = async (movie: Movie) => {
    if (!userId) return;

    const existing = localMovies.find(
      (item) => item.id === movie.id
    );

    if (!existing) {
      throw new Error('Filme não encontrado na coleção.');
    }

    await updateMovie(
      existing.localId,
      userId,
      movie
    );

    await loadFavorites();

    void synchronize();
  };

  // DELETE - Exclui um filme.
  const removeFavorite = async (movieId: number) => {
    if (!userId) return;

    const existing = localMovies.find(
      (item) => item.id === movieId
    );

    if (!existing) return;

    await deleteMovie(
      existing.localId,
      userId
    );

    await loadFavorites();

    void synchronize();
  };

  // Mantém a compatibilidade com o botão de favoritos.
  const toggleFavorite = async (movie: Movie) => {
    try {
      const existing = localMovies.find(
        (item) => item.id === movie.id
      );

      if (existing) {
        await removeFavorite(movie.id);
      } else {
        await addFavorite(movie);
      }
    } catch (error) {
      console.error('Erro ao alterar favorito:', error);
    }
  };

  const isFavorite = (movieId: number) =>
    favorites.some((movie) => movie.id === movieId);

  return {
    favorites,
    loading,
    addFavorite,
    editFavorite,
    removeFavorite,
    toggleFavorite,
    isFavorite,
    refreshFavorites: loadFavorites,
  };
}
