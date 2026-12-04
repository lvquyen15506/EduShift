import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const REFRESH_TOKEN_KEY = 'edushift.student.refresh_token';
const LEGACY_SESSION_KEY = 'edushift.student.session';

// Web builds of the Expo app do not support SecureStore, so keep refresh_token in memory there.
let webMemoryRefreshToken: string | null = null;

export async function getStoredRefreshToken(): Promise<string | null> {
  if (Platform.OS === 'web') return webMemoryRefreshToken;
  try {
    return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setStoredRefreshToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    webMemoryRefreshToken = token;
    return;
  }
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
}

export async function clearStoredRefreshToken(): Promise<void> {
  if (Platform.OS === 'web') {
    webMemoryRefreshToken = null;
    return;
  }
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY).catch(() => {});
  await SecureStore.deleteItemAsync(LEGACY_SESSION_KEY).catch(() => {});
}
