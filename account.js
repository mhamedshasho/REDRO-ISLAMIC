import { createAuthClient } from 'https://esm.sh/@neon/neon-js@latest/auth';

const AUTH_URL = 'https://ep-lucky-voice-bl2dh2ss.neonauth.c-17.us-east-1.aws.neon.tech/redro_islamic/auth';
const auth = createAuthClient(AUTH_URL);

const byId = (id) => document.getElementById(id);
const accountState = {
  isAuthenticated: false,
  user: null,
  session: null,
  activityLog: [],
  // Intentionally unavailable until the secure server-side scoring RPC is deployed.
  recordActivity: null
};
window.RedroAccount = accountState;

function setMessage(message, isError = false) {
  const node = byId('accountMessage');
  if (!node) return;
  node.textContent = message;
  node.dataset.state = isError ? 'error' : 'success';
}

function renderSession() {
  const title = byId('accountStatusTitle');
  const text = byId('accountStatusText');
  const signIn = byId('accountSignInForm');
  const signUp = byId('accountSignUpForm');
  const signOut = byId('accountSignOut');

  if (accountState.isAuthenticated && accountState.user) {
    if (title) title.textContent = 'أهلاً ' + (accountState.user.name || accountState.user.email);
    if (text) text.textContent = 'تم تسجيل الدخول. سيبقى استخدام المصحف والأذكار وبقية الأدوات متاحاً كالمعتاد.';
    if (signIn) signIn.classList.add('hidden');
    if (signUp) signUp.classList.add('hidden');
    if (signOut) signOut.classList.remove('hidden');
  } else {
    if (title) title.textContent = 'استخدم التطبيق دون حساب';
    if (text) text.textContent = 'تسجيل الدخول اختياري. تحتاج إلى حساب فقط لحفظ نقاط المنافسة العائلية ومزامنتها.';
    if (signIn) signIn.classList.remove('hidden');
    if (signUp) signUp.classList.remove('hidden');
    if (signOut) signOut.classList.add('hidden');
  }
  window.dispatchEvent(new CustomEvent('redro:auth-change', { detail: { user: accountState.user } }));
  if (typeof window.renderMyActivities === 'function') window.renderMyActivities();
}

async function refreshSession() {
  try {
    const result = await auth.getSession();
    accountState.session = result?.data?.session || null;
    accountState.user = result?.data?.user || null;
    accountState.isAuthenticated = Boolean(accountState.session && accountState.user);
  } catch (error) {
    accountState.session = null;
    accountState.user = null;
    accountState.isAuthenticated = false;
    console.error('Redro account session check failed:', error);
  }
  renderSession();
}

function setBusy(form, busy) {
  const button = form?.querySelector('button[type="submit"]');
  if (!button) return;
  button.disabled = busy;
  button.dataset.originalText ||= button.textContent;
  button.textContent = busy ? 'يرجى الانتظار…' : button.dataset.originalText;
}

byId('accountBtn')?.addEventListener('click', () => {
  byId('moreMenu')?.classList.add('hidden');
  byId('accountModal')?.classList.remove('hidden');
  refreshSession();
});
byId('closeAccount')?.addEventListener('click', () => byId('accountModal')?.classList.add('hidden'));

byId('accountSignInForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const email = byId('accountSignInEmail').value.trim();
  const password = byId('accountSignInPassword').value;
  setBusy(form, true);
  setMessage('جارٍ تسجيل الدخول…');
  try {
    await auth.signIn.email({ email, password, rememberMe: true });
    await refreshSession();
    setMessage('تم تسجيل الدخول بنجاح.');
  } catch (error) {
    setMessage(error?.message || 'تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور.', true);
  } finally {
    setBusy(form, false);
  }
});

byId('accountSignUpForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const name = byId('accountSignUpName').value.trim();
  const email = byId('accountSignUpEmail').value.trim();
  const password = byId('accountSignUpPassword').value;
  if (password.length < 8) {
    setMessage('كلمة المرور يجب ألا تقل عن 8 أحرف.', true);
    return;
  }
  setBusy(form, true);
  setMessage('جارٍ إنشاء الحساب…');
  try {
    await auth.signUp.email({ name, email, password });
    await refreshSession();
    setMessage('تم إنشاء الحساب وتسجيل الدخول.');
  } catch (error) {
    setMessage(error?.message || 'تعذر إنشاء الحساب. تحقق من البيانات وحاول مجدداً.', true);
  } finally {
    setBusy(form, false);
  }
});

byId('accountSignOut')?.addEventListener('click', async () => {
  try {
    await auth.signOut();
    accountState.activityLog = [];
    await refreshSession();
    setMessage('تم تسجيل الخروج. لن تُسجّل نقاط جديدة دون تسجيل الدخول.');
  } catch (error) {
    setMessage(error?.message || 'تعذر تسجيل الخروج.', true);
  }
});

window.addEventListener('online', refreshSession);
refreshSession();
