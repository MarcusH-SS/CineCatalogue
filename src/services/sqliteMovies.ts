import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import { Movie } from '../types/movie';

export interface LocalMovie extends Movie {
  localId: string;
  userId: string;
  syncStatus: 'pending' | 'synced' | 'deleted';
  updatedAt: number;
}

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;

async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync('cinecatalogue.db')
      .then(async (db) => {
        await db.execAsync(`
          CREATE TABLE IF NOT EXISTS movies (
            localId TEXT PRIMARY KEY NOT NULL,
            movieId INTEGER NOT NULL,
            userId TEXT NOT NULL,
            title TEXT NOT NULL,
            year TEXT,
            thumbUrl TEXT,
            posterUrl TEXT,
            overview TEXT,
            syncStatus TEXT NOT NULL DEFAULT 'pending',
            updatedAt INTEGER NOT NULL,
            UNIQUE(userId, movieId)
          );

          CREATE INDEX IF NOT EXISTS idx_movies_user
          ON movies(userId);
        `);

        return db;
      })
      .catch((error) => {
        databasePromise = undefined;
        throw error;
      });
  }

  return databasePromise;
}

function mapRow(row: any): LocalMovie {
  return {
    localId: row.localId,
    userId: row.userId,
    id: row.movieId,
    title: row.title,
    year: row.year,
    thumbUrl: row.thumbUrl,
    posterUrl: row.posterUrl,
    overview: row.overview,
    syncStatus: row.syncStatus,
    updatedAt: row.updatedAt,
  };
}

// Inicializa o banco local de filmes.
export async function initLocalMoviesDB(): Promise<void> {
  await getDatabase();
}

// CREATE - Adiciona um filme.
export async function insertMovie(
  userId: string,
  movie: Movie
): Promise<void> {
  const db = await getDatabase();

  await db.runAsync(
    `INSERT INTO movies
    (localId, movieId, userId, title, year, thumbUrl,
     posterUrl, overview, syncStatus, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    ON CONFLICT(userId, movieId) DO UPDATE SET
      title = excluded.title,
      year = excluded.year,
      thumbUrl = excluded.thumbUrl,
      posterUrl = excluded.posterUrl,
      overview = excluded.overview,
      syncStatus = 'pending',
      updatedAt = excluded.updatedAt;`,
    [
      Crypto.randomUUID(),
      movie.id,
      userId,
      movie.title,
      movie.year,
      movie.thumbUrl,
      movie.posterUrl,
      movie.overview,
      Date.now(),
    ]
  );
}

// READ - Lista os filmes disponíveis.
export async function listMovies(
  userId: string
): Promise<LocalMovie[]> {
  const db = await getDatabase();

  const rows = await db.getAllAsync<any>(
    `SELECT * FROM movies
     WHERE userId = ? AND syncStatus != 'deleted'
     ORDER BY updatedAt DESC;`,
    [userId]
  );

  return rows.map(mapRow);
}

// Lista todos os filmes, incluindo exclusões pendentes.
export async function listMoviesForSync(
  userId: string
): Promise<LocalMovie[]> {
  const db = await getDatabase();

  const rows = await db.getAllAsync<any>(
    `SELECT * FROM movies
     WHERE userId = ?
     ORDER BY updatedAt DESC;`,
    [userId]
  );

  return rows.map(mapRow);
}

// UPDATE - Atualiza os dados de um filme.
export async function updateMovie(
  localId: string,
  userId: string,
  movie: Movie
): Promise<void> {
  const db = await getDatabase();

  await db.runAsync(
    `UPDATE movies SET
      title = ?, year = ?, thumbUrl = ?, posterUrl = ?,
      overview = ?, syncStatus = 'pending', updatedAt = ?
     WHERE localId = ? AND userId = ?;`,
    [
      movie.title,
      movie.year,
      movie.thumbUrl,
      movie.posterUrl,
      movie.overview,
      Date.now(),
      localId,
      userId,
    ]
  );
}

// Marca um filme como sincronizado.
export async function markMovieSynced(
  localId: string,
  userId: string
): Promise<void> {
  const db = await getDatabase();

  await db.runAsync(
    `UPDATE movies SET syncStatus = 'synced'
     WHERE localId = ? AND userId = ?;`,
    [localId, userId]
  );
}

// DELETE - Marca um filme para exclusão.
export async function deleteMovie(
  localId: string,
  userId: string
): Promise<void> {
  const db = await getDatabase();

  await db.runAsync(
    `UPDATE movies SET
      syncStatus = 'deleted', updatedAt = ?
     WHERE localId = ? AND userId = ?;`,
    [Date.now(), localId, userId]
  );
}

// Remove definitivamente um filme após sincronização.
export async function permanentlyDeleteMovie(
  localId: string,
  userId: string
): Promise<void> {
  const db = await getDatabase();

  await db.runAsync(
    'DELETE FROM movies WHERE localId = ? AND userId = ?;',
    [localId, userId]
  );
}

// Transfere os filmes de uma conta offline para o Firebase.
export async function migrateMoviesUserId(
  fromUserId: string,
  toUserId: string
): Promise<void> {
  if (
    !fromUserId ||
    !toUserId ||
    fromUserId === toUserId
  ) {
    return;
  }

  if (
    !fromUserId.startsWith('local:') ||
    toUserId.startsWith('local:')
  ) {
    throw new Error('Identificadores de migração inválidos.');
  }

  const db = await getDatabase();

  await db.withTransactionAsync(async () => {
    const rows = await db.getAllAsync<any>(
      'SELECT * FROM movies WHERE userId = ?;',
      [fromUserId]
    );

    for (const row of rows) {
      const movie = mapRow(row);

      await db.runAsync(
        `INSERT INTO movies (
          localId,
          movieId,
          userId,
          title,
          year,
          thumbUrl,
          posterUrl,
          overview,
          syncStatus,
          updatedAt
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(userId, movieId) DO UPDATE SET
          title = excluded.title,
          year = excluded.year,
          thumbUrl = excluded.thumbUrl,
          posterUrl = excluded.posterUrl,
          overview = excluded.overview,
          syncStatus = excluded.syncStatus,
          updatedAt = excluded.updatedAt
        WHERE excluded.updatedAt >= movies.updatedAt;`,
        [
          Crypto.randomUUID(),
          movie.id,
          toUserId,
          movie.title,
          movie.year,
          movie.thumbUrl,
          movie.posterUrl,
          movie.overview,
          movie.syncStatus === 'deleted'
            ? 'deleted'
            : 'pending',
          movie.updatedAt,
        ]
      );
    }

    // Remove os registros antigos somente após a transferência.
    await db.runAsync(
      'DELETE FROM movies WHERE userId = ?;',
      [fromUserId]
    );
  });
}
