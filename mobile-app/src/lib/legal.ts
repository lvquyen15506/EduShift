import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

export const SUPPORT_EMAIL = 'support@edushift.site';
export const SITE_URL = 'https://edushift.site';
export const TERMS_URL = `${SITE_URL}/terms`;
export const PRIVACY_URL = `${SITE_URL}/privacy`;

export function openPage(url: string): void {
  void WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url));
}

export function contactSupport(): void {
  void Linking.openURL(`mailto:${SUPPORT_EMAIL}`);
}
