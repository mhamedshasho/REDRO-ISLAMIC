import type { CapacitorConfig } from '@capacitor/cli';

const remoteServerUrl = process.env.REDRO_SERVER_URL?.trim();

if (remoteServerUrl) {
  const parsedUrl = new URL(remoteServerUrl);
  if (parsedUrl.protocol !== 'https:') {
    throw new Error('REDRO_SERVER_URL must use HTTPS.');
  }
}

const config: CapacitorConfig = {
  appId: 'com.redro.islamic',
  appName: 'Redro Islamic',
  webDir: 'www',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    ...(remoteServerUrl ? { url: remoteServerUrl } : {})
  }
};

export default config;
