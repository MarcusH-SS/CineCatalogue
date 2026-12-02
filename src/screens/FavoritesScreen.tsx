import React, { useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  TextInput,
  Modal,
  ScrollView,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { useFavorites } from '../hooks/useFavorites';
import { Movie } from '../types/movie';

interface FavoritesScreenProps {
  userId: string | null;
  onBackToHome: () => void;
}

export function FavoritesScreen({
  userId,
  onBackToHome,
}: FavoritesScreenProps) {
  const {
    favorites,
    loading,
    editFavorite,
    removeFavorite,
  } = useFavorites(userId ?? undefined);

  const [editingMovie, setEditingMovie] = useState<Movie | null>(null);

  const [title, setTitle] = useState('');
  const [year, setYear] = useState('');
  const [overview, setOverview] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Abre o formulário de edição.
  function openEditor(movie: Movie) {
    setEditingMovie(movie);
    setTitle(movie.title);
    setYear(movie.year ?? '');
    setOverview(movie.overview ?? '');
    setError('');
  }

  // Fecha o formulário.
  function closeEditor() {
    if (saving) return;

    setEditingMovie(null);
    setError('');
  }

  // UPDATE - Salva as alterações no SQLite.
  async function handleSave() {
    if (!editingMovie || saving) return;

    if (!title.trim()) {
      setError('O título é obrigatório.');
      return;
    }

    if (year.trim() && !/^\d{4}$/.test(year.trim())) {
      setError('Informe um ano válido com quatro dígitos.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      await editFavorite({
        ...editingMovie,
        title: title.trim(),
        year: year.trim() || null,
        overview: overview.trim(),
      });

      setEditingMovie(null);
    } catch (err) {
      console.error('Erro ao editar filme:', err);
      setError('Não foi possível salvar as alterações.');
    } finally {
      setSaving(false);
    }
  }

  // DELETE - Remove um filme da coleção.
  async function handleRemove(movieId: number) {
    setError('');

    try {
      await removeFavorite(movieId);
    } catch (err) {
      console.error('Erro ao remover filme:', err);
      setError('Não foi possível remover o filme.');
    }
  }

  function renderItem({ item }: { item: Movie }) {
    const rawPoster = item.posterUrl || item.thumbUrl;

    const imageUrl = rawPoster
      ? rawPoster.startsWith('http')
        ? rawPoster
        : `https://image.tmdb.org/t/p/w200${rawPoster}`
      : null;

    return (
      <View style={styles.card}>
        {imageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            style={styles.poster}
          />
        ) : (
          <View style={[styles.poster, styles.posterPlaceholder]}>
            <Text style={styles.placeholderText}>
              Sem imagem
            </Text>
          </View>
        )}

        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={2}>
            {item.title || 'Título indisponível'}
          </Text>

          {item.year ? (
            <Text style={styles.year}>
              Ano: {item.year}
            </Text>
          ) : null}

          {item.overview ? (
            <Text style={styles.overview} numberOfLines={3}>
              {item.overview}
            </Text>
          ) : null}

          <TouchableOpacity
            style={styles.editButton}
            onPress={() => openEditor(item)}
          >
            <Ionicons name="create-outline" size={16} color="#121212" />

            <Text style={styles.editButtonText}>
              Editar filme
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.removeButton}
            onPress={() => void handleRemove(item.id)}
          >
            <Text style={styles.removeButtonText}>
              Remover dos favoritos
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={onBackToHome}
        >
          <Ionicons name="arrow-back" size={20} color="#FFFFFF" />

          <Text style={styles.backButtonText}>
            Voltar
          </Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle}>
          Meus Favoritos
        </Text>
      </View>

      {!editingMovie && error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : null}

      {loading && favorites.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#FFD700" />

          <Text style={styles.statusText}>
            Carregando favoritos...
          </Text>
        </View>
      ) : (
        <FlatList
          data={favorites}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={
            favorites.length === 0
              ? styles.emptyContainer
              : styles.listContent
          }
          ListEmptyComponent={
            <View style={styles.centered}>
              <Text style={styles.emptyTitle}>
                Nenhum filme favoritado ainda
              </Text>

              <Text style={styles.statusText}>
                Explore o catálogo e favorite filmes para salvar
                na sua coleção.
              </Text>
            </View>
          }
        />
      )}

      {/* Formulário de edição */}
      <Modal
        visible={editingMovie !== null}
        transparent
        animationType="fade"
        onRequestClose={closeEditor}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>
                Editar filme
              </Text>

              <Text style={styles.label}>Título</Text>

              <TextInput
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                placeholder="Título do filme"
                placeholderTextColor="#777777"
                editable={!saving}
              />

              <Text style={styles.label}>Ano</Text>

              <TextInput
                style={styles.input}
                value={year}
                onChangeText={setYear}
                placeholder="Ex: 2026"
                placeholderTextColor="#777777"
                keyboardType="numeric"
                maxLength={4}
                editable={!saving}
              />

              <Text style={styles.label}>Sinopse</Text>

              <TextInput
                style={[styles.input, styles.overviewInput]}
                value={overview}
                onChangeText={setOverview}
                placeholder="Sinopse do filme"
                placeholderTextColor="#777777"
                multiline
                editable={!saving}
              />

              {error ? (
                <Text style={styles.errorText}>
                  {error}
                </Text>
              ) : null}

              <TouchableOpacity
                style={styles.saveButton}
                onPress={() => void handleSave()}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="#121212" />
                ) : (
                  <Text style={styles.saveButtonText}>
                    Salvar alterações
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={closeEditor}
                disabled={saving}
              >
                <Text style={styles.cancelButtonText}>
                  Cancelar
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#121212',
    paddingTop: 50,
    paddingHorizontal: 16,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },

  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#222222',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginRight: 12,
  },

  backButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
    marginLeft: 4,
  },

  headerTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },

  listContent: {
    paddingBottom: 24,
  },

  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },

  centered: {
    flex: 1,
    backgroundColor: '#121212',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },

  emptyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 8,
    textAlign: 'center',
  },

  statusText: {
    fontSize: 14,
    color: '#AAAAAA',
    textAlign: 'center',
    marginTop: 8,
  },

  card: {
    flexDirection: 'row',
    backgroundColor: '#1E1E1E',
    borderRadius: 10,
    marginBottom: 14,
    overflow: 'hidden',
  },

  poster: {
    width: 100,
    height: 150,
    backgroundColor: '#2A2A2A',
  },

  posterPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },

  placeholderText: {
    color: '#777777',
    fontSize: 12,
  },

  info: {
    flex: 1,
    padding: 12,
  },

  title: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },

  year: {
    fontSize: 13,
    color: '#FFD700',
    marginTop: 4,
  },

  overview: {
    fontSize: 12,
    color: '#CCCCCC',
    marginTop: 6,
  },

  editButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFD700',
    paddingVertical: 9,
    borderRadius: 6,
    marginTop: 10,
  },

  editButtonText: {
    color: '#121212',
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 5,
  },

  removeButton: {
    backgroundColor: '#E50914',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 8,
  },

  removeButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },

  modalContent: {
    width: '100%',
    maxWidth: 500,
    maxHeight: '90%',
    backgroundColor: '#1E1E1E',
    padding: 24,
    borderRadius: 12,
  },

  modalTitle: {
    color: '#FFD700',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 20,
  },

  label: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },

  input: {
    backgroundColor: '#2A2A2A',
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#444444',
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    marginBottom: 16,
  },

  overviewInput: {
    minHeight: 120,
    textAlignVertical: 'top',
  },

  saveButton: {
    backgroundColor: '#FFD700',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },

  saveButtonText: {
    color: '#121212',
    fontWeight: 'bold',
    fontSize: 14,
  },

  cancelButton: {
    backgroundColor: '#333333',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },

  cancelButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },

  errorText: {
    color: '#FF5555',
    fontSize: 13,
    marginBottom: 10,
  },
});
