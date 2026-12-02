
import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';

export interface LocalMovie {
  id: string;
  userId: string;
  title: string;
  year: string | null;
  overview: string | null;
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
            id TEXT PRIMARY KEY NOT NULL,
            userId TEXT NOT NULL,
            title TEXT NOT NULL,
            year TEXT,
            overview TEXT,
            syncStatus TEXT NOT NULL DEFAULT 'pending',
            updatedAt INTEGER NOT NULL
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
  title: string,
  year: string | null = null,
  overview: string | null = null
): Promise<LocalMovie> {
  const db = await getDatabase();

  const movie: LocalMovie = {
    id: Crypto.randomUUID(),
    userId,
    title: title.trim(),
    year,
    overview,
    syncStatus: 'pending',
    updatedAt: Date.now(),
  };

  await db.runAsync(
    `INSERT INTO movies
    (id, userId, title, year, overview, syncStatus, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?);`,
    [
      movie.id,
      movie.userId,
      movie.title,
      movie.year,
      movie.overview,
      movie.syncStatus,
      movie.updatedAt,
    ]
  );

  return movie;
}

export async function listMovies(
  userId: string
): Promise<LocalMovie[]> {
  const db = await getDatabase();

  return db.getAllAsync<LocalMovie>(
    `SELECT * FROM movies
     WHERE userId = ? AND syncStatus != 'deleted'
     ORDER BY updatedAt DESC;`,
    [userId]
  );
}

export async function updateMovie(
  id: string,
  userId: string,
  title: string,
  year: string | null,
  overview: string | null
): Promise<void> {
  const db = await getDatabase();

  await db.runAsync(
    `UPDATE movies
     SET title = ?, year = ?, overview = ?,
         syncStatus = 'pending', updatedAt = ?
     WHERE id = ? AND userId = ?;`,
    [title.trim(), year, overview, Date.now(), id, userId]
  );
}

export async function deleteMovie(
  id: string,
  userId: string
): Promise<void> {
  const db = await getDatabase();

  await db.runAsync(
    `UPDATE movies
     SET syncStatus = 'deleted', updatedAt = ?
     WHERE id = ? AND userId = ?;`,
    [Date.now(), id, userId]
  );
}

import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';

export interface LocalMovie {
  id: string;
  userId: string;
  title: string;
  year: string | null;
  overview: string | null;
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
            id TEXT PRIMARY KEY NOT NULL,
            userId TEXT NOT NULL,
            title TEXT NOT NULL,
            year TEXT,
            overview TEXT,
            syncStatus TEXT NOT NULL DEFAULT 'pending',
            updatedAt INTEGER NOT NULL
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
  title: string,
  year: string | null = null,
  overview: string | null = null
): Promise<LocalMovie> {
  const db = await getDatabase();

  const movie: LocalMovie = {
    id: Crypto.randomUUID(),
    userId,
    title: title.trim(),
    year,
    overview,
    syncStatus: 'pending',
    updatedAt: Date.now(),
  };

  await db.runAsync(
    `INSERT INTO movies
    (id, userId, title, year, overview, syncStatus, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?);`,
    [
      movie.id,
      movie.userId,
      movie.title,
      movie.year,
      movie.overview,
      movie.syncStatus,
      movie.updatedAt,
    ]
  );

  return movie;
}

export async function listMovies(
  userId: string
): Promise<LocalMovie[]> {
  const db = await getDatabase();

  return db.getAllAsync<LocalMovie>(
    `SELECT * FROM movies
     WHERE userId = ? AND syncStatus != 'deleted'
     ORDER BY updatedAt DESC;`,
    [userId]
  );
}

export async function updateMovie(
  id: string,
  userId: string,
  title: string,
  year: string | null,
  overview: string | null
): Promise<void> {
  const db = await getDatabase();

  await db.runAsync(
    `UPDATE movies
     SET title = ?, year = ?, overview = ?,
         syncStatus = 'pending', updatedAt = ?
     WHERE id = ? AND userId = ?;`,
    [title.trim(), year, overview, Date.now(), id, userId]
  );
}

export async function deleteMovie(
  id: string,
  userId: string
): Promise<void> {
  const db = await getDatabase();

  await db.runAsync(
    `UPDATE movies
     SET syncStatus = 'deleted', updatedAt = ?
     WHERE id = ? AND userId = ?;`,
    [Date.now(), id, userId]
  );
}
