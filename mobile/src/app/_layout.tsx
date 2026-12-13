import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, useFonts } from '@expo-google-fonts/inter'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { LockProvider, useLock } from '@/auth/lock'
import { SessionProvider, useSession } from '@/auth/session'
import { DrawerProvider } from '@/ui/drawer'
import { feel, loadVibration } from '@/ui/haptics'
import { LockOffer, LockScreen } from '@/ui/lock'
import { glide } from '@/ui/kit'
import { NoticeBanner } from '@/ui/notice'
import { ThemeProvider as AppTheme, useTheme } from '@/theme'

void SplashScreen.preventAutoHideAsync()
loadVibration()

function Locked() {
  const { me, loading } = useSession()
  return (
    <LockProvider signedIn={!!me} loading={loading}>
      <Routes />
    </LockProvider>
  )
}

function Routes() {
  const { me, loading } = useSession()
  const lock = useLock()
  const { c, dark } = useTheme()
  const [fontsReady, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold })
  const ready = !loading && lock.ready && (fontsReady || !!fontError)
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync()
  }, [ready])
  if (!ready) return null
  const base = dark ? DarkTheme : DefaultTheme
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, background: c.background, card: c.surface, text: c.text, border: c.border, primary: c.primary } }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <DrawerProvider>
      <Stack screenOptions={{ headerShown: false, ...glide }}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={!!me}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="conversation/[id]" />
          <Stack.Screen name="search" options={{ animation: "fade_from_bottom" }} />
          <Stack.Screen name="pdf" options={{ animation: "slide_from_bottom", animationDuration: 300, gestureEnabled: true, gestureDirection: "vertical", fullScreenGestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!me}>
          <Stack.Screen name="sign-in" options={{ animation: "fade" }} />
        </Stack.Protected>
      </Stack>
      </DrawerProvider>
      {me && !lock.locked ? <NoticeBanner /> : null}
      {lock.locked ? <LockScreen /> : <LockOffer />}
    </ThemeProvider>
  )
}

export default function RootLayout() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } }, mutationCache: new MutationCache({ onError: (_e, _v, _c, m) => (m.meta?.quiet ? undefined : feel('failed')) }) }))
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={client}>
          <AppTheme>
            <SessionProvider>
              <Locked />
            </SessionProvider>
          </AppTheme>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
