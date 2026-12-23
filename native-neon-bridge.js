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

async function sendVerificationOtp({ email }) {
  const response = await fetch(`${AUTH_URL}/email-otp/send-verification-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, type: 'email-verification' })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.message || payload?.error?.message || 'تعذر إرسال رمز التحقق.');
  }
  return { data: payload, error: null };
}

const auth = {
  getSession: currentSession,
  emailOtp: {
    sendVerificationOtp,
    verifyEmail: async ({ email, otp }) => normalizeAuthResult(
      await CapacitorNeon.verifyOtp({ email, token: otp, type: 'signup' })
    )
  },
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
