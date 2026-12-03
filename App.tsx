import React, { useEffect, useState, useRef } from 'react';

import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import * as Network from 'expo-network';

import {
  onAuthStateChanged,
  signOut,
  User,
} from 'firebase/auth';

import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import HomeScreen from './src/screens/HomeScreen';
import { FavoritesScreen } from './src/screens/FavoritesScreen';

import { auth } from './src/services/firebase';

import {
  loginUser,
  registerUser,
} from './src/services/auth';

import {
  initLocalAuthDB,
  LocalUser,
  loginOffline,
  saveUserLocally,
  linkLocalUserToFirebase,
} from './src/services/sqliteAuth';

import {
  initLocalMoviesDB,
  migrateMoviesUserId,
} from './src/services/sqliteMovies';

import { syncMovies } from './src/services/moviesSync';
import { colors } from './src/theme';

export default function App() {
  const [currentScreen, setCurrentScreen] =
    useState<'login' | 'register'>('login');

  const [loggedScreen, setLoggedScreen] =
    useState<'home' | 'favorites'>('home');

  const [user, setUser] = useState<User | null>(null);

  const [offlineUser, setOfflineUser] =
    useState<LocalUser | null>(null);

  const [loading, setLoading] = useState(true);

  const [authBusy, setAuthBusy] = useState(false);

  const authOperation = useRef(false);

  const [initializationError, setInitializationError] =
    useState<string | null>(null);

  // Inicializa os bancos locais e observa o Firebase.
  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    async function initialize() {
      try {
        await initLocalAuthDB();
        await initLocalMoviesDB();

        if (cancelled) return;

        unsubscribe = onAuthStateChanged(
          auth,
          (currentUser) => {
            if (!authOperation.current) {
              setUser(currentUser);

              if (currentUser) {
                setOfflineUser(null);
              } else {
                setLoggedScreen('home');
              }
            }

            setLoading(false);
          }
        );
      } catch (error) {
        if (cancelled) return;

        setInitializationError(
          error instanceof Error
            ? error.message
            : 'Erro desconhecido.'
        );

        setLoading(false);
      }
    }

    void initialize();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  // Sincroniza automaticamente quando existe conexão.
  useEffect(() => {
    const userId = user?.uid;

    if (!userId || loading || authBusy) return;

    let cancelled = false;

    async function synchronize() {
      try {
        const state = await Network.getNetworkStateAsync();

        if (
          !cancelled &&
          !authOperation.current &&
          auth.currentUser?.uid === userId &&
          state.isConnected &&
          state.isInternetReachable !== false
        ) {
          if (userId) {
            await syncMovies(userId);
          }
        }
      } catch (error) {
        console.warn('Sincronização pendente:', error);
      }
    }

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

    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [user?.uid, loading, authBusy]);

  // Verifica a conexão com a internet.
  async function checkIsOnline(): Promise<boolean> {
    const state = await Network.getNetworkStateAsync();

    return Boolean(
      state.isConnected &&
      state.isInternetReachable !== false
    );
  }

  // Controla o início de uma operação de autenticação.
  function beginAuthOperation() {
    if (authOperation.current) {
      throw new Error(
        'Já existe uma autenticação em andamento.'
      );
    }

    authOperation.current = true;
    setAuthBusy(true);
  }

  // Libera o aplicativo após a autenticação.
  function finishAuthOperation() {
    authOperation.current = false;
    setAuthBusy(false);
  }

  // Vincula a conta offline à conta do Firebase.
  async function linkOfflineAccount(
    localAccount: LocalUser | null,
    firebaseUser: User
  ): Promise<void> {
    if (!localAccount) return;

    if (
      localAccount.uid &&
      localAccount.uid !== firebaseUser.uid
    ) {
      throw new Error(
        'Esta conta local está vinculada a outro usuário.'
      );
    }

    if (
      localAccount.email.toLowerCase() !==
      firebaseUser.email?.toLowerCase()
    ) {
      throw new Error(
        'Os e-mails das contas não correspondem.'
      );
    }

    await migrateMoviesUserId(
      `local:${localAccount.id}`,
      firebaseUser.uid
    );

    await linkLocalUserToFirebase(
      localAccount.id,
      firebaseUser.uid
    );
  }

  // Conclui a autenticação online.
  async function completeOnlineAuth(
    firebaseUser: User,
    localAccount: LocalUser | null,
    name: string,
    email: string,
    password: string
  ) {
    try {
      await linkOfflineAccount(
        localAccount,
        firebaseUser
      );

      await saveUserLocally(
        name,
        email,
        password,
        firebaseUser.uid,
        1
      );

      setOfflineUser(null);
      setLoggedScreen('home');
      setUser(firebaseUser);
    } catch (error) {
      await signOut(auth);
      setUser(null);
      throw error;
    }
  }

  // Cadastro online ou offline.
  async function handleRegister(
    name: string,
    email: string,
    password: string
  ) {
    beginAuthOperation();

    try {
      const isOnline = await checkIsOnline();

      const localAccount = await loginOffline(
        email,
        password
      );

      if (isOnline) {
        const firebaseUser = await registerUser(
          name,
          email,
          password
        );

        await completeOnlineAuth(
          firebaseUser,
          localAccount,
          name,
          email,
          password
        );

        return;
      }

      if (localAccount) {
        throw new Error(
          'Esta conta já existe. Utilize a tela de login.'
        );
      }

      await saveUserLocally(
        name,
        email,
        password,
        null,
        0
      );

      const created = await loginOffline(
        email,
        password
      );

      if (!created) {
        throw new Error(
          'Não foi possível criar a conta local.'
        );
      }

      setUser(null);
      setOfflineUser(created);
      setLoggedScreen('home');
    } catch (error) {
      if (auth.currentUser) {
        await signOut(auth);
      }

      setUser(null);
      throw error;
    } finally {
      finishAuthOperation();
    }
  }

  // Login online ou offline.
  async function handleLogin(
    email: string,
    password: string
  ) {
    beginAuthOperation();

    try {
      const isOnline = await checkIsOnline();

      const localAccount = await loginOffline(
        email,
        password
      );

      if (isOnline) {
        let firebaseUser: User;

        try {
          firebaseUser = await loginUser(
            email,
            password
          );
        } catch (error: any) {
          if (
            error?.code === 'auth/network-request-failed' &&
            localAccount
          ) {
            setUser(null);
            setOfflineUser(localAccount);
            setLoggedScreen('home');
            return;
          }

          throw error;
        }

        await completeOnlineAuth(
          firebaseUser,
          localAccount,
          firebaseUser.displayName ||
            email.split('@')[0],
          email,
          password
        );

        return;
      }

      if (!localAccount) {
        throw new Error(
          'Sem conexão com a internet e nenhuma conta local encontrada para essas credenciais.'
        );
      }

      setUser(null);
      setOfflineUser(localAccount);
      setLoggedScreen('home');
    } finally {
      finishAuthOperation();
    }
  }

  // Encerra a sessão.
  async function handleLogout() {
    beginAuthOperation();

    try {
      if (auth.currentUser) {
        await signOut(auth);
      }

      setUser(null);
      setOfflineUser(null);
      setLoggedScreen('home');
      setCurrentScreen('login');
    } finally {
      finishAuthOperation();
    }
  }

  // Exibe erros de inicialização.
  if (initializationError) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>
          Não foi possível inicializar o banco de dados
          local: {initializationError}
        </Text>
      </View>
    );
  }

  // Aguarda a inicialização.
  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator
          size="large"
          color={colors.accent}
        />

        <Text style={styles.loadingText}>
          Verificando sua conta...
        </Text>
      </View>
    );
  }

  // Área autenticada.
  if ((user || offlineUser) && !authBusy) {
    const activeUserId =
      user?.uid ??
      offlineUser?.uid ??
      (offlineUser ? `local:${offlineUser.id}` : null);

    if (loggedScreen === 'favorites') {
      return (
        <FavoritesScreen
          userId={activeUserId}
          onBackToHome={() => setLoggedScreen('home')}
        />
      );
    }

    return (
      <HomeScreen
        userId={activeUserId}
        onOpenFavorites={() =>
          setLoggedScreen('favorites')
        }
        onLogout={handleLogout}
      />
    );
  }

  if (authBusy && (user || offlineUser)) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator
          size="large"
          color={colors.accent}
        />

        <Text style={styles.loadingText}>
          Processando sua conta...
        </Text>
      </View>
    );
  }

  // Tela de cadastro.
  if (currentScreen === 'register') {
    return (
      <RegisterScreen
        onRegister={handleRegister}
        onBackToLogin={() => setCurrentScreen('login')}
      />
    );
  }

  // Tela de login.
  return (
    <LoginScreen
      onLogin={handleLogin}
      onGoToRegister={() => setCurrentScreen('register')}
    />
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },

  loadingText: {
    color: colors.text,
    marginTop: 15,
    fontSize: 14,
    textAlign: 'center',
  },
});
