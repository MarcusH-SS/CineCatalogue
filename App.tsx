import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import * as Network from 'expo-network';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';

import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import HomeScreen from './src/screens/HomeScreen';
import { FavoritesScreen } from './src/screens/FavoritesScreen';

import { auth } from './src/services/firebase';
import { loginUser, registerUser } from './src/services/auth';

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
  const [currentScreen, setCurrentScreen] = useState<
    'login' | 'register'
  >('login');

  const [loggedScreen, setLoggedScreen] = useState<
    'home' | 'favorites'
  >('home');

  const [user, setUser] = useState<User | null>(null);
  const [offlineUser, setOfflineUser] = useState<LocalUser | null>(null);
  const [loading, setLoading] = useState(true);

  const [initializationError, setInitializationError] =
    useState<string | null>(null);

  // Inicializa os bancos locais e verifica a sessão.
  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    async function initialize() {
      try {
        await initLocalAuthDB();
        await initLocalMoviesDB();

        if (cancelled) return;

        unsubscribe = onAuthStateChanged(auth, (currentUser) => {
          setUser(currentUser);

          if (currentUser) {
            setOfflineUser(null);
          } else {
            setLoggedScreen('home');
          }

          setLoading(false);
        });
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

  // Sincronização automática dos favoritos.
  useEffect(() => {
    const userId = user?.uid;

    if (!userId || loading) return;

    let cancelled = false;

    async function synchronize() {
      try {
        const state = await Network.getNetworkStateAsync();

        if (
          !cancelled &&
          auth.currentUser?.uid === userId &&
          state.isConnected &&
          state.isInternetReachable !== false
        ) {
          await syncMovies(userId);
          console.log('Favoritos sincronizados com Firebase.');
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
  }, [user?.uid, loading]);

  // Verifica a conexão.
  async function checkIsOnline(): Promise<boolean> {
    const state = await Network.getNetworkStateAsync();

    return Boolean(
      state.isConnected &&
      state.isInternetReachable !== false
    );
  }

  // Vincula a conta local após autenticação no Firebase.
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

  // Cadastro híbrido.
  async function handleRegister(
    name: string,
    email: string,
    password: string
  ) {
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
      } catch (error) {
        await signOut(auth);
        throw error;
      }

      return;
    }

    if (localAccount) {
      setOfflineUser(localAccount);
      return;
    }

    // Cadastro exclusivamente offline.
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

    setOfflineUser(created);
  }

  // Login híbrido.
  async function handleLogin(
    email: string,
    password: string
  ) {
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
          setOfflineUser(localAccount);
          return;
        }

        throw error;
      }

      try {
        await linkOfflineAccount(
          localAccount,
          firebaseUser
        );

        await saveUserLocally(
          firebaseUser.displayName || email.split('@')[0],
          email,
          password,
          firebaseUser.uid,
          1
        );
      } catch (error) {
        await signOut(auth);
        throw error;
      }

      return;
    }

    if (!localAccount) {
      throw new Error(
        'Sem conexão com a internet e nenhuma conta local encontrada para essas credenciais.'
      );
    }

    setOfflineUser(localAccount);
  }

  // Encerra a sessão.
  async function handleLogout() {
    if (auth.currentUser) {
      await signOut(auth);
    }

    setOfflineUser(null);
    setLoggedScreen('home');
    setCurrentScreen('login');
  }

  // Erro de inicialização.
  if (initializationError) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>
          Não foi possível inicializar o banco de dados local:
          {' '}{initializationError}
        </Text>
      </View>
    );
  }

  // Tela de carregamento.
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

  // Usuário autenticado online ou offline.
  if (user || offlineUser) {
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
        onOpenFavorites={() => setLoggedScreen('favorites')}
        onLogout={handleLogout}
        userId={activeUserId}
      />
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
  },

  loadingText: {
    color: colors.text,
    marginTop: 15,
    fontSize: 14,
  },
});
