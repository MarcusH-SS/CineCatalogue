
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

export async function initLocalMoviesDB(): Promise<void> {
  await getDatabase();
}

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

  return rows.map((row) => ({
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
  }));
}
  return rows.map((row) => ({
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
  }));
}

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
}
