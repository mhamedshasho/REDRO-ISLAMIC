import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.redro.islamic',
  appName: 'Redro Islamic',
  webDir: 'www',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https'
  },
  plugins: {
    CapacitorUpdater: {
      autoUpdate: 'off',
      version: '1.2.0',
      autoDeleteFailed: true,
      autoDeletePrevious: false,
      resetWhenUpdate: false,
      appReadyTimeout: 10000
    }
  }
};

export default config;
