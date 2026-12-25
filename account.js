const AUTH_URL = 'https://ep-lucky-voice-bl2dh2ss.neonauth.c-17.us-east-1.aws.neon.tech/redro_islamic/auth';
const DATA_API_URL = 'https://ep-lucky-voice-bl2dh2ss.apirest.c-17.us-east-1.aws.neon.tech/redro_islamic/rest/v1';

// Native builds must not depend on a remote browser SDK or WebView cookies.
let nativeNeonBridge = null;
let createWebNeonClient = null;
if (window.Capacitor?.isNativePlatform?.()) {
  try {
    nativeNeonBridge = await import('./native-neon-bridge.js');
  } catch (error) {
    console.error('Redro native Neon bridge could not start; using the legacy web client:', error);
    ({ createClient: createWebNeonClient } = await import('https://esm.sh/@neon/neon-js@latest'));
  }
} else {
  ({ createClient: createWebNeonClient } = await import('https://esm.sh/@neon/neon-js@latest'));
}

const neon = nativeNeonBridge?.neon ?? createWebNeonClient({ auth: { url: AUTH_URL }, dataApi: { url: DATA_API_URL } });
const auth = nativeNeonBridge?.auth ?? neon.auth;

const byId = (id) => document.getElementById(id);
const accountState = {
  isAuthenticated: false,
  user: null,
  session: null,
  activityLog: [],
  progress: { totalXp: 0, currentStreak: 0, bestStreak: 0, weekly: {}, schemaReady: false },
  families: [],
  activeFamilyId: null,
  recordActivity: null
};
window.RedroAccount = accountState;

function setMessage(message, isError = false) {
  const node = byId('accountMessage');
  if (!node) return;
  node.textContent = message;
  node.dataset.state = isError ? 'error' : 'success';
  node.setAttribute('role', isError ? 'alert' : 'status');
  if (isError) window.RedroActivityFeedback?.(message, true);
}

function friendlyAccountError(error, fallback = 'تعذر إكمال العملية. حاول مجدداً.') {
  const code = String(error?.code || error?.cause?.code || '').toLowerCase();
  const message = String(error?.message || error || '').trim();
  const normalized = message.toLowerCase();
  if (error instanceof TypeError || /failed to fetch|networkerror|load failed|network request failed|fetch failed/.test(normalized)) {
    return 'تعذر الاتصال بخادم الحساب. تحقق من الإنترنت ثم أعد المحاولة. لم يتم تأكيد إنشاء الحساب أو تسجيل الدخول.';
  }
  if (code.includes('invalid_credentials') || normalized.includes('invalid email or password')) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  if (code.includes('user_already_exists') || normalized.includes('already exists') || normalized.includes('already registered')) return 'هذا البريد مسجّل مسبقاً. جرّب تسجيل الدخول بدلاً من إنشاء حساب جديد.';
  if (code.includes('email_not_valid') || normalized.includes('invalid email')) return 'صيغة البريد الإلكتروني غير صحيحة.';
  if (code.includes('password_too_short') || normalized.includes('password is too short')) return 'كلمة المرور قصيرة جداً؛ استخدم 8 أحرف على الأقل.';
  if (code.includes('too_many_requests') || normalized.includes('too many requests')) return 'محاولات كثيرة خلال وقت قصير. انتظر قليلاً ثم حاول مجدداً.';
  if (normalized.includes('quran_reference_invalid')) return 'مرجع السورة أو الآية غير صالح؛ لم تُسجّل نقاط لهذا النشاط.';
  if (normalized.includes('activity_type_or_points_invalid')) return 'نوع النشاط أو نتيجته غير صالح؛ لم تُسجّل نقاط.';
  if (normalized.includes('cors')) return 'المتصفح منع الاتصال بخادم الحساب. افتح التطبيق من رابط Redro الرسمي وتحقق من الاتصال.';
  return message && !/^(error|unknown error)$/i.test(message) ? message : fallback;
}

function localDateKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function makeIdempotencyKey() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').replace(
    /^(\w{8})(\w{4})(\w{4})(\w{4})(\w{12})$/,
    '$1-$2-$3-$4-$5'
  );
}

function titleForActivity(key) {
  if (key.startsWith('prayer-')) return 'تسجيل صلاة يومية';
  if (key.startsWith('deed-')) return 'إكمال عمل يومي';
  if (key.startsWith('azkar-category-')) return 'إكمال باب من الأذكار';
  if (key.startsWith('azkar-')) return 'إكمال ذكر';
  if (key.startsWith('sebha-')) return 'تسبيح بالسبحة الإلكترونية';
  if (key.startsWith('quran-page-')) return 'إكمال صفحة من القرآن';
  if (key.startsWith('quran-ayah-repeat-')) return 'تكرار قراءة آية';
  if (key.startsWith('quran-complete-surah-')) return 'إكمال سورة';
  if (key.startsWith('quiz-')) return 'تحدي المعلومات الإسلامية';
  return 'نشاط في Redro Islamic';
}

function renderSession() {
  const title = byId('accountStatusTitle');
  const text = byId('accountStatusText');
  const signIn = byId('accountSignInForm');
  const signUp = byId('accountSignUpForm');
  const signOut = byId('accountSignOut');
  const familyPanel = byId('familyCompetitionPanel');

  if (accountState.isAuthenticated && accountState.user) {
    if (title) title.textContent = 'أهلاً ' + (accountState.user.name || accountState.user.email);
    if (text) text.textContent = 'حسابك متصل. يمكنك إنشاء عائلة أو الانضمام إليها لمزامنة نقاط المنافسة بين أجهزتك.';
    if (signIn) signIn.classList.add('hidden');
    if (signUp) signUp.classList.add('hidden');
    if (signOut) signOut.classList.remove('hidden');
    if (familyPanel) familyPanel.classList.remove('hidden');
  } else {
    if (title) title.textContent = 'استخدم التطبيق دون حساب';
    if (text) text.textContent = 'تسجيل الدخول اختياري. تحتاج إلى حساب فقط لحفظ نقاط المنافسة العائلية ومزامنتها.';
    if (signIn) signIn.classList.remove('hidden');
    if (signUp) signUp.classList.remove('hidden');
    if (signOut) signOut.classList.add('hidden');
    if (familyPanel) familyPanel.classList.add('hidden');
    accountState.families = [];
    accountState.activeFamilyId = null;
    accountState.activityLog = [];
    accountState.progress = { totalXp: 0, currentStreak: 0, bestStreak: 0, weekly: {}, schemaReady: false };
  }
  window.dispatchEvent(new CustomEvent('redro:auth-change', { detail: { user: accountState.user } }));
  if (typeof window.renderMyActivities === 'function') window.renderMyActivities();
}

async function loadActivity() {
  if (!accountState.isAuthenticated || !accountState.user || !accountState.activeFamilyId) {
    accountState.activityLog = [];
    accountState.progress = { totalXp: 0, currentStreak: 0, bestStreak: 0, weekly: {}, schemaReady: false };
    if (typeof window.renderMyActivities === 'function') window.renderMyActivities();
    return;
  }
  let activityResult = await neon
    .from('activity_events')
    .select('id,activity_key,activity_date,points,xp_points,created_at')
    .eq('family_id', accountState.activeFamilyId)
    .eq('user_id', accountState.user.id)
    .order('created_at', { ascending: false })
    .limit(1500);
  let legacyXpMode = false;
  if (activityResult.error) {
    // Keep the existing app usable until the forward-only XP migration is applied.
    activityResult = await neon
      .from('activity_events')
      .select('id,activity_key,activity_date,points,created_at')
      .eq('family_id', accountState.activeFamilyId)
      .eq('user_id', accountState.user.id)
      .order('created_at', { ascending: false })
      .limit(1500);
    legacyXpMode = true;
  }
  const { data, error } = activityResult;
  if (error) {
    setMessage(error.message || 'تعذر تحميل سجل النقاط.', true);
    return;
  }

  const grouped = new Map();
  (data || []).forEach((row) => {
    const key = String(row.activity_key || '');
    const date = String(row.activity_date || '');
    const groupKey = `${date}:${key}`;
    const existing = grouped.get(groupKey);
    if (existing) {
      existing.points += Number(row.points) || 0;
      existing.xpPoints += legacyXpMode ? (Number(row.points) || 0) : (Number(row.xp_points) || 0);
      existing.repeatCount += 1;
    } else {
      grouped.set(groupKey, {
        id: groupKey,
        eventKey: groupKey,
        key,
        title: titleForActivity(key),
        detail: key.startsWith('quran-ayah-repeat-') ? 'تكرارات القراءة المسجلة' : 'نشاط مسجل في حسابك',
        points: Number(row.points) || 0,
        xpPoints: legacyXpMode ? (Number(row.points) || 0) : (Number(row.xp_points) || 0),
        repeatCount: 1,
        createdAt: row.created_at,
        date
      });
    }
  });
  accountState.activityLog = Array.from(grouped.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  await loadProgress();
  if (typeof window.renderMyActivities === 'function') window.renderMyActivities();
  await loadLeaderboard();
}

function localDateOffset(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

function localWeekStart() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

async function loadProgress() {
  if (!accountState.isAuthenticated || !accountState.user || !accountState.activeFamilyId) {
    accountState.progress = { totalXp: 0, currentStreak: 0, bestStreak: 0, weekly: {}, schemaReady: false };
    return;
  }
  let result = await neon.from('daily_score_summaries')
    .select('score_date,points_total,xp_total,current_streak,streak_bonus')
    .eq('family_id', accountState.activeFamilyId)
    .eq('user_id', accountState.user.id)
    .order('score_date', { ascending: false })
    .limit(2000);
  let legacyXpMode = false;
  if (result.error) {
    result = await neon.from('daily_score_summaries')
      .select('score_date,points_total')
      .eq('family_id', accountState.activeFamilyId)
      .eq('user_id', accountState.user.id)
      .order('score_date', { ascending: false })
      .limit(2000);
    legacyXpMode = true;
  }
  if (result.error) {
    console.warn('Redro XP progress could not be loaded:', result.error);
    accountState.progress = { totalXp: 0, currentStreak: 0, bestStreak: 0, weekly: {}, schemaReady: false };
    return;
  }
  const rows = result.data || [];
  const totalPoints = rows.reduce((sum, row) => sum + (Number(row.points_total) || 0), 0);
  const totalXp = rows.reduce((sum, row) => sum + (legacyXpMode ? (Number(row.points_total) || 0) : (Number(row.xp_total) || 0)), 0);
  const latest = rows[0];
  const yesterday = localDateOffset(-1);
  const currentStreak = !legacyXpMode && latest && (latest.score_date === localDateKey() || latest.score_date === yesterday)
    ? Number(latest.current_streak) || 0
    : 0;
  const bestStreak = legacyXpMode ? 0 : rows.reduce((best, row) => Math.max(best, Number(row.current_streak) || 0), 0);
  const weekStart = localWeekStart();
  const weeklyXp = rows.reduce((sum, row) => {
    if (row.score_date < weekStart) return sum;
    return sum + (legacyXpMode ? (Number(row.points_total) || 0) : (Number(row.xp_total) || 0));
  }, 0);
  const weekLog = accountState.activityLog.filter(item => item.date >= weekStart);
  const weekly = {
    xp: weeklyXp,
    prayers: weekLog.filter(item => item.key.startsWith('prayer-')).reduce((sum, item) => sum + item.repeatCount, 0),
    azkar: weekLog.filter(item => item.key.startsWith('azkar-') && !item.key.startsWith('azkar-category-')).length,
    quizzes: weekLog.filter(item => item.key.startsWith('quiz-')).length
  };
  accountState.progress = { totalPoints, totalXp, currentStreak, bestStreak, weekly, schemaReady: !legacyXpMode };
}

function escapeAccountText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

async function loadLeaderboard() {
  const host = byId('familyLeaderboard');
  if (!host) return;
  if (!accountState.isAuthenticated || !accountState.activeFamilyId) {
    host.innerHTML = '<p class="setting-hint">أنشئ عائلة أو انضم إلى عائلة لعرض الترتيب.</p>';
    return;
  }

  const { data: members, error: memberError } = await neon
    .from('family_members')
    .select('user_id')
    .eq('family_id', accountState.activeFamilyId);
  if (memberError) {
    host.textContent = 'تعذر تحميل أعضاء العائلة.';
    return;
  }
  const userIds = (members || []).map((member) => member.user_id);
  if (!userIds.length) {
    host.innerHTML = '<p class="setting-hint">لا يوجد أعضاء في هذه العائلة بعد.</p>';
    return;
  }

  const period = byId('familyLeaderboardPeriod')?.value || 'today';
  let scoresQuery = neon.from('daily_score_summaries')
    .select('user_id,points_total,score_date')
    .eq('family_id', accountState.activeFamilyId);
  if (period === 'today') scoresQuery = scoresQuery.eq('score_date', localDateKey());
  if (period === 'week') scoresQuery = scoresQuery.gte('score_date', localWeekStart());
  if (period === 'month') scoresQuery = scoresQuery.gte('score_date', localDateKey().slice(0, 8) + '01');
  const [profilesResult, scoresResult] = await Promise.all([
    neon.from('app_users').select('id,display_name').in('id', userIds),
    scoresQuery
  ]);
  if (profilesResult.error || scoresResult.error) {
    host.textContent = 'تعذر تحميل ترتيب المنافسة.';
    return;
  }

  const scoreByUser = new Map();
  (scoresResult.data || []).forEach(row => {
    scoreByUser.set(row.user_id, (scoreByUser.get(row.user_id) || 0) + (Number(row.points_total) || 0));
  });
  const rows = (profilesResult.data || []).map((profile) => ({
    id: profile.id,
    name: profile.display_name || 'مستخدم Redro',
    points: scoreByUser.get(profile.id) || 0
  })).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));

  // Competition ranking: equal scores share the same rank (1, 1, 3).
  let previousPoints = null;
  let previousRank = 0;
  rows.forEach((row, index) => {
    row.rank = row.points === previousPoints ? previousRank : index + 1;
    previousPoints = row.points;
    previousRank = row.rank;
  });

  host.innerHTML = rows.map((row) => `
    <div class="family-leaderboard-row">
      <span class="family-leaderboard-rank">${row.rank}</span>
      <strong>${escapeAccountText(row.name)}</strong>
      <b>${row.points.toLocaleString('ar')} نقطة</b>
    </div>
  `).join('') || '<p class="setting-hint">لا توجد نتائج لهذا اليوم حتى الآن.</p>';
}

async function loadFamilies(preferredFamilyId = null) {
  if (!accountState.isAuthenticated || !accountState.user) return;
  const { data: memberships, error: memberError } = await neon
    .from('family_members')
    .select('family_id,role')
    .eq('user_id', accountState.user.id);
  if (memberError) {
    setMessage(memberError.message || 'تعذر تحميل عضويات العائلة.', true);
    return;
  }

  const ids = (memberships || []).map((item) => item.family_id);
  if (!ids.length) {
    accountState.families = [];
    accountState.activeFamilyId = null;
    accountState.activityLog = [];
    accountState.progress = { totalXp: 0, currentStreak: 0, bestStreak: 0, weekly: {}, schemaReady: false };
    const board = byId('familyLeaderboard');
    if (board) board.innerHTML = '<p class="setting-hint">أنشئ عائلة أو انضم إلى عائلة لعرض الترتيب.</p>';
    const select = byId('accountFamilySelect');
    if (select) select.innerHTML = '<option value="">أنشئ عائلة أو انضم إلى عائلة</option>';
    if (typeof window.renderMyActivities === 'function') window.renderMyActivities();
    return;
  }

  const { data: groups, error: groupError } = await neon
    .from('family_groups')
    .select('id,name')
    .in('id', ids);
  if (groupError) {
    setMessage(groupError.message || 'تعذر تحميل بيانات العائلات.', true);
    return;
  }

  accountState.families = (groups || []).map((group) => ({
    ...group,
    role: memberships.find((item) => item.family_id === group.id)?.role || 'member'
  }));
  const saved = preferredFamilyId || localStorage.getItem('redro_active_family_id');
  accountState.activeFamilyId = accountState.families.some((item) => item.id === saved)
    ? saved
    : accountState.families[0].id;
  localStorage.setItem('redro_active_family_id', accountState.activeFamilyId);

  const select = byId('accountFamilySelect');
  if (select) {
    select.innerHTML = accountState.families.map((family) =>
      `<option value="${family.id}">${String(family.name).replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))}</option>`
    ).join('');
    select.value = accountState.activeFamilyId;
  }
  await loadActivity();
}

// Explicit server refresh used when the user reopens the activity report.
accountState.refreshActivity = async () => {
  if (!accountState.isAuthenticated) return refreshSession();
  if (!accountState.activeFamilyId) return loadFamilies();
  return loadActivity();
};

let sessionRefreshPromise = null;

const waitForAccountRetry = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function refreshSession() {
  if (sessionRefreshPromise) return sessionRefreshPromise;
  sessionRefreshPromise = (async () => {
    let result = null;
    let lastError = null;

    // A cold app launch can race the WebView/network becoming ready.
    // Retry transient fetch failures without clearing the user's signed-in state.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        result = throwIfAuthError(await auth.getSession());
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        console.error('Redro account session check failed:', error);
        if (attempt < 2) await waitForAccountRetry(700 * (attempt + 1));
      }
    }

    if (lastError) {
      // A network failure is not proof that the user signed out.
      // Keep any already-restored session visible and retry when connectivity returns.
      setMessage('تعذر الاتصال بخدمة الحساب الآن. لم يتم تسجيل خروجك؛ ستتم إعادة المحاولة تلقائياً.', true);
      if (navigator.onLine) {
        setTimeout(() => {
          if (!sessionRefreshPromise) refreshSession();
        }, 5000);
      }
      return;
    }

    accountState.session = result?.session || null;
    accountState.user = result?.user || null;
    accountState.isAuthenticated = Boolean(accountState.session && accountState.user);
    renderSession();

    if (accountState.isAuthenticated) {
      try {
        await loadFamilies();
      } catch (error) {
        console.error('Redro family data refresh failed:', error);
        setMessage(friendlyAccountError(error, 'تعذر تحميل بيانات العائلة. ستتم إعادة المحاولة.'), true);
        if (navigator.onLine) {
          setTimeout(() => {
            if (accountState.isAuthenticated && !sessionRefreshPromise) refreshSession();
          }, 5000);
        }
      }
    }
  })();
  try {
    await sessionRefreshPromise;
  } finally {
    sessionRefreshPromise = null;
  }
}

function throwIfAuthError(result) {
  if (result?.error) {
    const error = result.error;
    throw error instanceof Error ? error : new Error(error.message || 'تعذر إكمال عملية الحساب.');
  }
  return result?.data ?? result;
}

let pendingVerificationEmail = '';
let pendingVerificationPassword = '';

function showEmailVerification(email, password = '') {
  pendingVerificationEmail = String(email || '').trim();
  pendingVerificationPassword = password;
  const verifyForm = byId('accountVerifyEmailForm');
  const signIn = byId('accountSignInForm');
  const signUp = byId('accountSignUpForm');
  if (signIn) signIn.classList.add('hidden');
  if (signUp) signUp.classList.add('hidden');
  if (verifyForm) {
    verifyForm.classList.remove('hidden');
    const emailField = byId('accountVerifyEmail');
    if (emailField) emailField.value = pendingVerificationEmail;
    byId('accountVerificationCode')?.focus();
  }
}

async function sendEmailVerificationCode(email = pendingVerificationEmail) {
  const targetEmail = String(email || '').trim();
  if (!targetEmail) throw new Error('أدخل البريد الإلكتروني أولاً.');
  const result = await auth.emailOtp.sendVerificationOtp({
    email: targetEmail,
    type: 'email-verification'
  });
  throwIfAuthError(result);
  pendingVerificationEmail = targetEmail;
  return true;
}

function setBusy(form, busy) {
  const button = form?.querySelector('button[type="submit"]');
  if (!button) return;
  button.disabled = busy;
  button.dataset.originalText ||= button.textContent;
  button.textContent = busy ? 'يرجى الانتظار…' : button.dataset.originalText;
}

accountState.pendingActivities = new Map();

accountState.recordActivity = ({ key, title, detail, points }) => {
  const activityKey = String(key || '').trim();
  if (!activityKey || activityKey.length > 80) {
    setMessage('نوع النشاط غير صالح؛ لم تُسجّل النقاط.', true);
    return Promise.resolve(false);
  }
  if (!accountState.isAuthenticated || !accountState.user) {
    setMessage('سجّل الدخول أولاً؛ لن تُحتسب نقاط دون حساب.', true);
    return Promise.resolve(false);
  }
  if (!accountState.activeFamilyId) {
    setMessage('أنشئ عائلة أو انضم إلى عائلة قبل تسجيل نقاط المنافسة.', true);
    return Promise.resolve(false);
  }

  // Coalesce duplicate submissions for once-per-day activities. Quran ayah
  // repeats are intentionally repeatable, so every tap remains a distinct event.
  const coalesceKey = activityKey.startsWith('quran-ayah-repeat-') ? null : activityKey;
  if (coalesceKey && accountState.pendingActivities.has(coalesceKey)) {
    return accountState.pendingActivities.get(coalesceKey);
  }

  const familyId = accountState.activeFamilyId;
  const safePoints = Math.max(0, Math.min(10, Math.floor(Number(points) || 0)));
  const request = (async () => {
    try {
      const { error } = await neon.rpc('record_activity', {
        p_family_id: familyId,
        p_activity_key: activityKey,
        p_points: safePoints,
        p_idempotency_key: makeIdempotencyKey(),
        p_activity_date: localDateKey()
      });
      if (error) {
        setMessage(friendlyAccountError(error, 'تعذر تسجيل النقاط على الخادم.'), true);
        return false;
      }
      try {
        await loadActivity();
        window.RedroActivityFeedback?.('تم تسجيل النشاط وتحديث رصيد النقاط والخبرة.');
      } catch (refreshError) {
        console.warn('Redro activity was saved, but its history could not be refreshed:', refreshError);
        setMessage('تم تسجيل النقاط على الخادم، لكن تعذر تحديث السجل حالياً.', true);
      }
      return true;
    } catch (error) {
      console.error('Redro activity submission failed:', error);
      setMessage('تعذر تأكيد تسجيل النشاط. افحص سجل النقاط قبل إعادة المحاولة.', true);
      return false;
    }
  })();

  if (coalesceKey) accountState.pendingActivities.set(coalesceKey, request);
  request.finally(() => {
    if (coalesceKey && accountState.pendingActivities.get(coalesceKey) === request) {
      accountState.pendingActivities.delete(coalesceKey);
    }
  });
  return request;
};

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
    const signedIn = throwIfAuthError(await auth.signIn.email({ email, password, rememberMe: true }));
    if (signedIn?.session && signedIn?.user) {
      accountState.session = signedIn.session;
      accountState.user = signedIn.user;
      accountState.isAuthenticated = true;
      renderSession();
      await loadFamilies();
    } else {
      await refreshSession();
    }
    if (!accountState.isAuthenticated) throw new Error('لم تكتمل جلسة الدخول. تحقق من بيانات الحساب وحاول مجدداً.');
    setMessage('تم تسجيل الدخول بنجاح.');
  } catch (error) {
    const code = String(error?.code || error?.cause?.code || '').toLowerCase();
    const message = String(error?.message || '').toLowerCase();
    if (code.includes('email_not_verified') || message.includes('email not verified') || message.includes('email_not_verified')) {
      showEmailVerification(email, password);
      try {
        await sendEmailVerificationCode(email);
        setMessage('هذا البريد غير مؤكّد بعد. أرسلنا رمز تحقق جديداً؛ افحص الوارد والرسائل غير المرغوبة.');
      } catch (sendError) {
        setMessage(friendlyAccountError(sendError, 'تعذر إرسال رمز التحقق. استخدم زر إعادة إرسال الرمز.'), true);
      }
    } else {
      setMessage(friendlyAccountError(error, 'تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور.'), true);
    }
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
    const createdAccount = throwIfAuthError(await auth.signUp.email({ name, email, password }));
    if (createdAccount?.session && createdAccount?.user) {
      accountState.session = createdAccount.session;
      accountState.user = createdAccount.user;
      accountState.isAuthenticated = true;
      renderSession();
      await loadFamilies();
      setMessage('تم إنشاء الحساب وتأكيد الجلسة بنجاح.');
    } else {
      showEmailVerification(email, password);
      setMessage('أنشأنا الحساب. أدخل رمز التحقق الذي أرسلناه إلى بريدك الإلكتروني لإكمال التسجيل.');
    }
  } catch (error) {
    setMessage(friendlyAccountError(error, 'تعذر إنشاء الحساب. تحقق من البيانات وحاول مجدداً.'), true);
  } finally {
    setBusy(form, false);
  }
});

byId('accountVerifyEmailForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const email = (byId('accountVerifyEmail')?.value || pendingVerificationEmail).trim();
  const otp = (byId('accountVerificationCode')?.value || '').trim();
  if (!email || !/^[0-9]{6}$/.test(otp)) {
    setMessage('أدخل البريد الإلكتروني ورمز التحقق المكوّن من 6 أرقام.', true);
    return;
  }
  setBusy(form, true);
  setMessage('جارٍ التحقق من الرمز…');
  try {
    const verified = throwIfAuthError(await auth.emailOtp.verifyEmail({ email, otp }));
    let session = verified?.session || null;
    let user = verified?.user || verified?.data?.user || null;
    if (!session && pendingVerificationPassword) {
      const signedIn = throwIfAuthError(await auth.signIn.email({
        email,
        password: pendingVerificationPassword,
        rememberMe: true
      }));
      session = signedIn?.session || null;
      user = signedIn?.user || user;
    }
    if (session && user) {
      accountState.session = session;
      accountState.user = user;
      accountState.isAuthenticated = true;
      pendingVerificationPassword = '';
      pendingVerificationEmail = '';
      form.classList.add('hidden');
      if (byId('accountSignInForm')) byId('accountSignInForm').classList.add('hidden');
      if (byId('accountSignUpForm')) byId('accountSignUpForm').classList.add('hidden');
      renderSession();
      await loadFamilies();
      setMessage('تم تأكيد بريدك الإلكتروني وتفعيل حسابك بنجاح.');
    } else {
      pendingVerificationPassword = '';
      pendingVerificationEmail = '';
      form.classList.add('hidden');
      if (byId('accountSignInForm')) byId('accountSignInForm').classList.remove('hidden');
      if (byId('accountSignUpForm')) byId('accountSignUpForm').classList.remove('hidden');
      setMessage('تم تأكيد البريد الإلكتروني. سجّل الدخول الآن باستخدام كلمة مرورك.');
    }
  } catch (error) {
    setMessage(friendlyAccountError(error, 'رمز التحقق غير صحيح أو انتهت صلاحيته. اطلب رمزاً جديداً.'), true);
  } finally {
    setBusy(form, false);
  }
});

byId('resendAccountVerification')?.addEventListener('click', async () => {
  const email = (byId('accountVerifyEmail')?.value || pendingVerificationEmail).trim();
  const button = byId('resendAccountVerification');
  if (button) button.disabled = true;
  try {
    await sendEmailVerificationCode(email);
    setMessage('تم إرسال رمز تحقق جديد. افحص بريدك الإلكتروني.');
  } catch (error) {
    setMessage(friendlyAccountError(error, 'تعذر إعادة إرسال رمز التحقق.'), true);
  } finally {
    if (button) button.disabled = false;
  }
});

byId('cancelAccountVerification')?.addEventListener('click', () => {
  pendingVerificationPassword = '';
  pendingVerificationEmail = '';
  byId('accountVerifyEmailForm')?.classList.add('hidden');
  byId('accountSignInForm')?.classList.remove('hidden');
  byId('accountSignUpForm')?.classList.remove('hidden');
  setMessage('يمكنك متابعة تسجيل الدخول أو إنشاء الحساب لاحقاً.');
});

byId('accountFamilySelect')?.addEventListener('change', async (event) => {
  accountState.activeFamilyId = event.target.value || null;
  if (accountState.activeFamilyId) localStorage.setItem('redro_active_family_id', accountState.activeFamilyId);
  else localStorage.removeItem('redro_active_family_id');
  await loadActivity();
});

byId('createFamilyForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const name = byId('createFamilyName').value.trim();
  setBusy(form, true);
  setMessage('جارٍ إنشاء العائلة…');
  try {
    const { data, error } = await neon.rpc('create_family', { p_name: name });
    if (error) throw error;
    const created = Array.isArray(data) ? data[0] : data;
    if (!created?.family_id || !created?.invite_code) throw new Error('لم يصل رمز دعوة العائلة من الخادم.');
    byId('familyInviteCode').textContent = 'رمز الدعوة: ' + created.invite_code + ' — شاركه مع أفراد أسرتك.';
    byId('createFamilyName').value = '';
    await loadFamilies(created.family_id);
    setMessage('تم إنشاء العائلة بنجاح.');
  } catch (error) {
    setMessage(friendlyAccountError(error, 'تعذر إنشاء العائلة.'), true);
  } finally {
    setBusy(form, false);
  }
});

byId('joinFamilyForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const code = byId('joinFamilyCode').value.trim().toUpperCase();
  setBusy(form, true);
  setMessage('جارٍ التحقق من رمز الدعوة…');
  try {
    const { data, error } = await neon.rpc('join_family', { p_invite_code: code });
    if (error) throw error;
    const familyId = Array.isArray(data) ? data[0] : data;
    if (!familyId) throw new Error('رمز الدعوة غير صالح أو منتهي.');
    byId('joinFamilyCode').value = '';
    await loadFamilies(familyId);
    setMessage('تم الانضمام إلى العائلة بنجاح.');
  } catch (error) {
    setMessage(friendlyAccountError(error, 'تعذر الانضمام. تحقق من رمز الدعوة.'), true);
  } finally {
    setBusy(form, false);
  }
});

byId('accountSignOut')?.addEventListener('click', async () => {
  try {
    throwIfAuthError(await auth.signOut());
    accountState.activityLog = [];
    accountState.activeFamilyId = null;
    localStorage.removeItem('redro_active_family_id');
    await refreshSession();
    setMessage('تم تسجيل الخروج. لن تُسجّل نقاط جديدة دون تسجيل الدخول.');
  } catch (error) {
    setMessage(friendlyAccountError(error, 'تعذر تسجيل الخروج.'), true);
  }
});

window.addEventListener('online', refreshSession);
refreshSession();


byId('familyLeaderboardPeriod')?.addEventListener('change', () => loadLeaderboard());
