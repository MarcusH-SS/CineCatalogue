import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';

export interface LocalUser {
  id: number;
  uid: string | null;
  name: string;
  email: string;
  passwordHash: string;
  synced: number;
}

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;

function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync('cinecatalogue.db')
      .then(async (db) => {
        await db.execAsync(`
          CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uid TEXT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            passwordHash TEXT NOT NULL,
            synced INTEGER DEFAULT 1
          );
        `);

        return db;
      })
      .catch((error: unknown) => {
        databasePromise = undefined;
        throw error;
      });
  }

  return databasePromise;
}

// Inicializa o banco local.
export async function initLocalAuthDB(): Promise<void> {
  await getDatabase();
}

// Gera o hash da senha.
async function hashPassword(password: string): Promise<string> {
  return await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    password
  );
}

// Salva ou atualiza uma conta local.
export async function saveUserLocally(
  name: string,
  email: string,
  password: string,
  uid: string | null = null,
  synced: number = 1
): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await hashPassword(password);

  const db = await getDatabase();

  // Cadastro exclusivamente offline.
  // Não permite sobrescrever contas existentes.
  if (!uid) {
    const result = await db.runAsync(
      `INSERT INTO users (
        uid, name, email, passwordHash, synced
      )
      VALUES (NULL, ?, ?, ?, 0)
      ON CONFLICT(email) DO NOTHING;`,
      [
        name.trim(),
        normalizedEmail,
        passwordHash,
      ]
    );

    if (result.changes === 0) {
      throw new Error(
        'Já existe uma conta local com este e-mail. Utilize a tela de login.'
      );
    }

    return;
  }

  // Atualização de uma conta autenticada no Firebase.
  const result = await db.runAsync(
    `INSERT INTO users (
      uid, name, email, passwordHash, synced
    )
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(email) DO UPDATE SET
      uid = excluded.uid,
      name = excluded.name,
      passwordHash = excluded.passwordHash,
      synced = excluded.synced
    WHERE users.uid = excluded.uid
       OR (
         users.uid IS NULL
         AND users.passwordHash = excluded.passwordHash
       );`,
    [
      uid,
      name.trim(),
      normalizedEmail,
      passwordHash,
      synced,
    ]
  );

  if (result.changes === 0) {
    throw new Error(
      'Não foi possível atualizar a conta local com segurança.'
    );
  }
}

// Realiza o login offline.
export async function loginOffline(
  email: string,
  password: string
): Promise<LocalUser | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await hashPassword(password);

  const db = await getDatabase();

  const user = await db.getFirstAsync<LocalUser>(
    `SELECT * FROM users
     WHERE email = ?
       AND passwordHash = ?;`,
    [normalizedEmail, passwordHash]
  );

  return user ?? null;
}

// Vincula uma conta local ao Firebase.
export async function linkLocalUserToFirebase(
  localUserId: number,
  firebaseUid: string
): Promise<void> {
  const db = await getDatabase();

  const result = await db.runAsync(
    `UPDATE users
     SET uid = ?, synced = 1
     WHERE id = ?
       AND (uid IS NULL OR uid = ?);`,
    [
      firebaseUid,
      localUserId,
      firebaseUid,
    ]
  );

  if (result.changes === 0) {
    throw new Error(
      'Não foi possível vincular a conta local ao Firebase.'
    );
  }
}
