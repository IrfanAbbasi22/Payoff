import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useMemo } from 'react';
import { ActivityIndicator, AppState, Platform, useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { planReminders } from '../lib/reminderPlan';
import { configureNotifications, onReminderTapped, syncReminders } from '../platform/notifications';
import { useAppStore } from '../stores/appStore';
import { initSyncStatus, useSyncStore } from '../stores/syncStore';
import { Button, Text, ThemeContext, themes } from '../ui';

/** Deep links straight into a modal (e.g. a reminder opening "Record payment") keep the tabs underneath. */
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  const system = useColorScheme();
  const preference = useAppStore((s) => s.settings.theme);
  const status = useAppStore((s) => s.status);
  const error = useAppStore((s) => s.error);
  const init = useAppStore((s) => s.init);

  const scheme = preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
  const theme = themes[scheme];
  const c = theme.colors;

  useEffect(() => {
    void init();
  }, [init]);

  // Keep scheduled reminders in step with the data: any payment, edit or setting change re-plans them.
  const loans = useAppStore((s) => s.loans);
  const reminders = useAppStore((s) => s.settings.reminders);
  const asOf = useAppStore((s) => s.asOf);
  useEffect(() => {
    if (status !== 'ready') return;
    configureNotifications();
    const plan = planReminders(
      loans.map((l) => ({ id: l.loan.id, name: l.loan.name, status: l.loan.status, schedule: l.snapshot.schedule })),
      reminders,
      new Date(),
      asOf,
    );
    syncReminders(plan).catch(() => undefined);
  }, [status, loans, reminders, asOf]);

  useEffect(() => {
    if (status !== 'ready') return;
    return onReminderTapped((url) => router.push(url as never));
  }, [status]);

  // Sync with Google Drive when the app opens and whenever it comes back to the foreground.
  useEffect(() => {
    if (status !== 'ready') return;
    initSyncStatus();
    const run = () => void useSyncStore.getState().sync(false);
    run();
    if (Platform.OS === 'web') {
      const onVisible = () => {
        if (document.visibilityState === 'visible') run();
      };
      document.addEventListener('visibilitychange', onVisible);
      return () => document.removeEventListener('visibilitychange', onVisible);
    }
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') run();
    });
    return () => sub.remove();
  }, [status]);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(c.background);
  }, [c.background]);

  const navTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, primary: c.primary, background: c.background, card: c.surface, text: c.text, border: c.border },
    };
  }, [scheme, c]);

  let body;
  if (status === 'error') {
    body = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: c.background }}>
        <Text variant="heading">Couldn't open your data</Text>
        <Text color="textMuted" align="center">
          {error}
        </Text>
        <Button title="Try again" onPress={() => void init()} />
      </View>
    );
  } else if (status !== 'ready') {
    body = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.background }}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  } else {
    body = (
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.background },
          headerTintColor: c.primary,
          headerTitleStyle: { color: c.text },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.background },
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="add" options={{ presentation: 'modal', title: 'Add' }} />
        <Stack.Screen name="loan/new" options={{ presentation: 'modal', title: 'Add loan' }} />
        <Stack.Screen name="loan/[id]/index" options={{ title: '' }} />
        <Stack.Screen name="loan/[id]/edit" options={{ presentation: 'modal', title: 'Edit loan' }} />
        <Stack.Screen name="loan/[id]/schedule" options={{ title: 'Repayment schedule' }} />
        <Stack.Screen name="payment/new" options={{ presentation: 'modal', title: 'Record EMI payment' }} />
        <Stack.Screen name="payment/[id]" options={{ title: 'Payment' }} />
        <Stack.Screen name="simulator" options={{ title: 'Prepayment simulator' }} />
        <Stack.Screen name="prepayment/new" options={{ presentation: 'modal', title: 'Record prepayment' }} />
        <Stack.Screen name="prepayment/[id]" options={{ title: 'Prepayment' }} />
        <Stack.Screen name="loan/[id]/close" options={{ presentation: 'modal', title: 'Close loan' }} />
        <Stack.Screen name="loan/[id]/correct" options={{ presentation: 'modal', title: 'Correct loan' }} />
        <Stack.Screen name="reports" options={{ title: 'Reports' }} />
      </Stack>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeContext.Provider value={theme}>
        <ThemeProvider value={navTheme}>
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
          {body}
        </ThemeProvider>
      </ThemeContext.Provider>
    </SafeAreaProvider>
  );
}
