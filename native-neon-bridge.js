import { Capacitor } from '@capacitor/core';
import { CapacitorNeon } from '@capgo/capacitor-neon';
import { createClient } from '@neondatabase/neon-js';

const AUTH_URL = 'https://ep-lucky-voice-bl2dh2ss.neonauth.c-17.us-east-1.aws.neon.tech/redro_islamic/auth';
const DATA_API_URL = 'https://ep-lucky-voice-bl2dh2ss.apirest.c-17.us-east-1.aws.neon.tech/redro_islamic/rest/v1';

if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('CapacitorNeon')) {
  throw new Error('Native Neon authentication is unavailable. Install the updated Redro Islamic Android app.');
}

await CapacitorNeon.initialize({
  authUrl: AUTH_URL,
  dataApiUrl: DATA_API_URL
});

const neon = createClient({
  dataApi: {
    url: DATA_API_URL,
    getToken: async () => (await CapacitorNeon.getSession()).session?.accessToken ?? null
  }
});

async function currentSession() {
  const [{ session }, { user }] = await Promise.all([
    CapacitorNeon.getSession(),
    CapacitorNeon.getUser()
  ]);
  return { session, user: user ?? session?.user ?? null };
}

function normalizeAuthResult(result) {
  return {
    ...result,
    user: result?.user ?? result?.session?.user ?? null
  };
}

const auth = {
  getSession: currentSession,
  signIn: {
    email: async ({ email, password }) => normalizeAuthResult(
      await CapacitorNeon.signInWithPassword({ email, password })
    )
  },
  signUp: {
    email: async ({ name, email, password }) => normalizeAuthResult(
      await CapacitorNeon.signUp({ name, email, password })
    )
  },
  signOut: () => CapacitorNeon.signOut()
};

export { neon, auth };
