import { useEffect, useRef } from 'react';
import { router, Stack } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { shiftIdFromPush } from '../lib/notification-route';
import { AuthProvider } from '../lib/session';
import { colors } from '../theme';

export default function RootLayout() {
  // Also fires for a notification tapped while the app was closed. The detail screen shows every
  // application status, so rejected and cancelled applications open correctly too.
  const lastResponse = Notifications.useLastNotificationResponse();
  const handledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!lastResponse) return;
    const key = lastResponse.notification.request.identifier + ':' + lastResponse.notification.date;
    if (handledRef.current === key) return;
    handledRef.current = key;
    const shiftId = shiftIdFromPush(lastResponse.notification.request.content.data);
    if (shiftId) router.push({ pathname: '/jobs/[id]', params: { id: shiftId } });
  }, [lastResponse]);
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="login" />
          <Stack.Screen name="register" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="jobs/[id]"
            options={{
              headerShown: true,
              title: 'Chi tiết ca làm',
              headerTintColor: colors.magenta,
              headerShadowVisible: false,
            }}
          />
          <Stack.Screen
            name="applications"
            options={{
              headerShown: true,
              title: 'Ca của tôi',
              headerTintColor: colors.magenta,
              headerShadowVisible: false,
            }}
          />
          <Stack.Screen
            name="employers/[id]"
            options={{
              headerShown: true,
              title: 'Hồ sơ doanh nghiệp',
              headerTintColor: colors.magenta,
              headerShadowVisible: false,
            }}
          />
        </Stack>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
