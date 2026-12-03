import type { ExpoConfig } from 'expo/config';

/**
 * Expo config. Two build-time switches (environment variables):
 *   EXPO_PUBLIC_DEMO=1        — run on the offline demo engine instead of the FastAPI backend
 *   EXPO_PUBLIC_API_URL       — backend URL for the real mode (default http://localhost:8000)
 *   EXPO_BASE_URL=/demos/forma — serve the web export from a sub-path
 */
const config: ExpoConfig = {
  name: 'Forma',
  slug: 'forma',
  scheme: 'forma',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#0B0B10',
  ios: { supportsTablet: false, bundleIdentifier: 'app.forma.mobile' },
  android: {
    package: 'app.forma.mobile',
    adaptiveIcon: {
      backgroundColor: '#0B0B10',
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: { output: 'static', bundler: 'metro', favicon: './assets/favicon.png', name: 'Forma' },
  plugins: ['expo-router', 'expo-secure-store'],
  experiments: { typedRoutes: true, baseUrl: process.env.EXPO_BASE_URL || '' },
};

export default config;
