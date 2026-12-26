import { Stack } from 'expo-router';
import { LogBox, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';
import { SessionProvider } from '../src/api/session';
import { HomeProvider, useHome } from '../src/api/HomeProvider';
import { RealtimeProvider } from '../src/api/RealtimeProvider';
import { ToastProvider } from '../src/components/Toast';
import { installGlobalErrorHandler, reportError } from '../src/lib/crashReporting';
import { ErrorState } from '../src/components';

/**
 * Deux tentatives sur les erreurs réseau, aucune sur les erreurs applicatives :
 * réessayer un 403 ne le transformera pas en 200, et ça retarde l'affichage du
 * message d'erreur.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    // Une commande n'est jamais mise en attente puis rejouée au retour du réseau :
    // l'utilisateur a vu l'échec, et la rejouer plus tard allumerait une lampe qu'il
    // a déjà rallumée à la main. Pas de nouvelle tentative non plus.
    mutations: { retry: false, networkMode: 'always' },
    queries: {
      retry: (failureCount, error) => {
        const status = (error as { status?: number }).status;
        if (status && status >= 400 && status < 500) return false;
        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
    },
  },
});

installGlobalErrorHandler();

// Avertissements internes de React Native (`websocketClosed`, `onAnimatedValueUpdate`),
// émis en développement quand un événement natif arrive après la perte de son écouteur. Sans effet sur
// l'app, et sans source dans notre code : on évite qu'il masque les vrais messages.
LogBox.ignoreLogs(['with no listeners registered']);

/** Filet d'expo-router : une erreur de rendu affiche cet écran au lieu de fermer l'app. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  reportError(error, { source: 'boundary' });
  const theme = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 16, backgroundColor: theme.bg }}>
      <ErrorState message="Un problème est survenu dans l’application." onRetry={retry} />
    </View>
  );
}

function Root() {
  const t = useTheme();
  return (
    <>
      <StatusBar style={t.name === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: t.bg },
          // Doc §5 : glissement horizontal discret, jamais de rebond ni de zoom.
          animation: 'slide_from_right',
        }}
      />
    </>
  );
}

/**
 * Canal temps réel du foyer courant, pour **tous** les écrans : branché sur les
 * seuls onglets, l'ajout d'appareil ne recevait jamais les découvertes.
 */
function Realtime({ children }: { children: React.ReactNode }) {
  const { home } = useHome();
  return <RealtimeProvider homeId={home?.id}>{children}</RealtimeProvider>;
}

export default function Layout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <HomeProvider>
              <ThemeProvider>
                <ToastProvider>
                  <Realtime>
                    <Root />
                  </Realtime>
                </ToastProvider>
              </ThemeProvider>
            </HomeProvider>
          </SessionProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
