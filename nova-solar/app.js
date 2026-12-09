(function () {
  const SUPABASE_URL = 'https://jroohtihqijkbvuvqenw.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_nkGnDg2fhXCP2rDjlm_Rsg_xXrxQgA_';
  const SHARED_APP_URL = 'https://ais-pre-hmlqddj37x6v5ai3fztepg-664680931133.europe-west1.run.app';

  const memoryStorage = {};
  const safeStorage = {
    getItem: function (key) {
      try {
        return window.localStorage.getItem(key);
      } catch (_e) {
        return Object.prototype.hasOwnProperty.call(memoryStorage, key) ? memoryStorage[key] : null;
      }
    },
    setItem: function (key, value) {
      memoryStorage[key] = String(value);
      try {
        window.localStorage.setItem(key, String(value));
      } catch (_e) {}
    },
    removeItem: function (key) {
      delete memoryStorage[key];
      try {
        window.localStorage.removeItem(key);
      } catch (_e) {}
    }
  };

  const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      storage: safeStorage
    }
  });

  const VIP_PACKAGES = [
    { id: 1, name: 'VIP 1', price: 90, daily: 4, period: 45 },
    { id: 2, name: 'VIP 2', price: 280, daily: 12, period: 47 },
    { id: 3, name: 'VIP 3', price: 500, daily: 21, period: 49 },
    { id: 4, name: 'VIP 4', price: 800, daily: 33, period: 52 },
    { id: 5, name: 'VIP 5', price: 1200, daily: 50, period: 53 },
    { id: 6, name: 'VIP 6', price: 1750, daily: 70, period: 54 },
    { id: 7, name: 'VIP 7', price: 2450, daily: 103, period: 55 }
  ];

  const ADMIN_EMAIL = 'kumarsimeon4@gmail.com';
  const WITHDRAW_MIN_GHS = 20;
  const WITHDRAW_FEE_RATE = 0.10;
  const WITHDRAW_MAX_PER_DAY = 2;
  const VIP_MAX_PURCHASES_PER_LEVEL = 2;
  const VIP2_REQUIRED_INVITES = 3;

  const PROMO_CODES = {
    WELCOME10: { amount: 10, label: 'Welcome Bonus' }
  };

  const PROMO_SQL_SETUP = [
    'create table if not exists public.promo_codes (',
    '  id uuid primary key default gen_random_uuid(),',
    '  code text unique not null,',
    '  amount numeric not null check (amount > 0),',
    '  max_amount numeric,',
    '  max_uses integer,',
    '  used_count integer not null default 0,',
    '  is_active boolean not null default true,',
    '  expires_at timestamptz,',
    '  created_by uuid references auth.users(id),',
    '  created_at timestamptz not null default now()',
    ');',
    '',
    'alter table public.promo_codes add column if not exists max_amount numeric;',
    '',
    'create table if not exists public.promo_redemptions (',
    '  id uuid primary key default gen_random_uuid(),',
    '  promo_id uuid not null references public.promo_codes(id) on delete cascade,',
    '  user_id uuid not null references auth.users(id) on delete cascade,',
    '  code text not null,',
    '  amount numeric not null,',
    '  redeemed_at timestamptz not null default now(),',
    '  unique (promo_id, user_id)',
    ');',
    '',
    'alter table public.promo_codes enable row level security;',
    'alter table public.promo_redemptions enable row level security;',
    '',
    'drop policy if exists "Admin full access to promo_codes" on public.promo_codes;',
    'create policy "Admin full access to promo_codes"',
    '  on public.promo_codes for all to authenticated',
    "  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'kumarsimeon4@gmail.com')",
    "  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'kumarsimeon4@gmail.com');",
    '',
    'drop policy if exists "Users can view own redemptions" on public.promo_redemptions;',
    'create policy "Users can view own redemptions"',
    '  on public.promo_redemptions for select to authenticated',
    '  using (auth.uid() = user_id);',
    '',
    'create or replace function public.redeem_promo_code(p_code text)',
    'returns jsonb',
    'language plpgsql',
    'security definer',
    'set search_path = public',
    'as $$',
    'declare',
    '  v_user_id uuid := auth.uid();',
    "  v_clean_code text := upper(trim(coalesce(p_code, '')));",
    '  v_promo public.promo_codes%rowtype;',
    '  v_min_cents integer;',
    '  v_max_cents integer;',
    '  v_award numeric;',
    '  v_new_balance numeric;',
    'begin',
    '  if v_user_id is null then',
    "    return jsonb_build_object('ok', false, 'message', 'Please log in to redeem a promo code.');",
    '  end if;',
    '',
    "  if v_clean_code = '' then",
    "    return jsonb_build_object('ok', false, 'message', 'Please enter a promo code.');",
    '  end if;',
    '',
    '  select * into v_promo from public.promo_codes where code = v_clean_code for update;',
    '  if not found then',
    "    return jsonb_build_object('ok', false, 'message', 'Invalid or expired redemption code. Please check the code and try again.');",
    '  end if;',
    '',
    '  if not v_promo.is_active then',
    "    return jsonb_build_object('ok', false, 'message', 'This promo code is currently paused.');",
    '  end if;',
    '',
    '  if v_promo.expires_at is not null and v_promo.expires_at < now() then',
    "    return jsonb_build_object('ok', false, 'message', 'This promo code has expired.');",
    '  end if;',
    '',
    '  if v_promo.max_uses is not null and v_promo.max_uses > 0 and v_promo.used_count >= v_promo.max_uses then',
    "    return jsonb_build_object('ok', false, 'message', 'This promo code has reached its maximum claim limit.');",
    '  end if;',
    '',
    '  if exists (select 1 from public.promo_redemptions where promo_id = v_promo.id and user_id = v_user_id)',
    "     or exists (select 1 from public.transactions where user_id = v_user_id and lower(type) = 'redeem' and upper(title) = ('REDEEMED CODE: ' || v_clean_code)) then",
    "    return jsonb_build_object('ok', false, 'message', 'You have already claimed code ' || v_clean_code || '. Each promo code can only be redeemed once per account.');",
    '  end if;',
    '',
    '  if v_promo.max_amount is not null and v_promo.max_amount > v_promo.amount then',
    '    v_min_cents := round(v_promo.amount * 100)::integer;',
    '    v_max_cents := round(v_promo.max_amount * 100)::integer;',
    '    v_award := round(((v_min_cents + floor(random() * (v_max_cents - v_min_cents + 1))::integer) / 100.0)::numeric, 2);',
    '  else',
    '    v_award := round(v_promo.amount::numeric, 2);',
    '  end if;',
    '',
    '  insert into public.promo_redemptions (promo_id, user_id, code, amount)',
    '  values (v_promo.id, v_user_id, v_clean_code, v_award);',
    '',
    '  update public.promo_codes set used_count = used_count + 1 where id = v_promo.id;',
    '',
    '  update public.profiles',
    '  set balance = round((coalesce(balance, 0) + v_award)::numeric, 2)',
    '  where id = v_user_id',
    '  returning balance into v_new_balance;',
    '',
    '  insert into public.transactions (user_id, type, title, amount)',
    "  values (v_user_id, 'redeem', 'Redeemed Code: ' || v_clean_code, v_award);",
    '',
    '  return jsonb_build_object(',
    "    'ok', true,",
    "    'code', v_clean_code,",
    "    'amount', v_award,",
    "    'new_balance', coalesce(v_new_balance, v_award),",
    "    'message', 'Code ' || v_clean_code || ' redeemed! ' || to_char(v_award, 'FM999999990.00') || ' GHS has been added to your balance.'",
    '  );',
    'end;',
    '$$;',
    '',
    'grant execute on function public.redeem_promo_code(text) to authenticated;',
    '',
    "insert into public.promo_codes (code, amount, max_uses, is_active) values ('WELCOME10', 10, null, true) on conflict (code) do nothing;"
  ].join('\n');

  const DEPOSIT_SQL_SETUP = [
    'create table if not exists public.deposit_requests (',
    '  id uuid primary key default gen_random_uuid(),',
    '  user_id uuid not null references auth.users(id) on delete cascade,',
    '  user_name text,',
    '  user_phone text,',
    '  sender_momo text,',
    '  tx_id text not null,',
    '  amount numeric not null check (amount >= 100),',
    '  approved_amount numeric,',
    "  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),",
    '  admin_note text,',
    '  reviewed_by uuid references auth.users(id),',
    '  reviewed_at timestamptz,',
    '  created_at timestamptz not null default now()',
    ');',
    '',
    "alter table public.deposit_requests add column if not exists status text not null default 'pending';",
    'alter table public.deposit_requests add column if not exists approved_amount numeric;',
    'alter table public.deposit_requests add column if not exists admin_note text;',
    'alter table public.deposit_requests add column if not exists reviewed_by uuid references auth.users(id);',
    'alter table public.deposit_requests add column if not exists reviewed_at timestamptz;',
    '',
    'create unique index if not exists deposit_requests_tx_id_unique_idx',
    '  on public.deposit_requests (upper(trim(tx_id)));',
    '',
    'alter table public.deposit_requests enable row level security;',
    '',
    'drop policy if exists "Users can view own deposit requests" on public.deposit_requests;',
    'create policy "Users can view own deposit requests"',
    '  on public.deposit_requests for select to authenticated',
    "  using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'kumarsimeon4@gmail.com');",
    '',
    'drop policy if exists "Users can submit own pending deposit requests" on public.deposit_requests;',
    'create policy "Users can submit own pending deposit requests"',
    '  on public.deposit_requests for insert to authenticated',
    '  with check (',
    '    auth.uid() = user_id',
    "    and status = 'pending'",
    '    and approved_amount is null',
    '    and reviewed_by is null',
    '  );',
    '',
    'create or replace function public.review_deposit_request(',
    '  p_request_id uuid,',
    '  p_action text,',
    '  p_approved_amount numeric default null,',
    '  p_note text default null',
    ')',
    'returns jsonb',
    'language plpgsql',
    'security definer',
    'set search_path = public',
    'as $$',
    'declare',
    "  v_admin_email text := lower(coalesce(auth.jwt() ->> 'email', ''));",
    '  v_req public.deposit_requests%rowtype;',
    '  v_credit numeric;',
    '  v_recharge_col text;',
    '  v_new_balance numeric;',
    'begin',
    "  if v_admin_email <> 'kumarsimeon4@gmail.com' then",
    "    return jsonb_build_object('ok', false, 'message', 'Only the platform administrator can review deposits.');",
    '  end if;',
    '',
    '  select * into v_req from public.deposit_requests where id = p_request_id for update;',
    '  if not found then',
    "    return jsonb_build_object('ok', false, 'message', 'Deposit request not found.');",
    '  end if;',
    '',
    "  if v_req.status <> 'pending' then",
    "    return jsonb_build_object('ok', false, 'message', 'This deposit request has already been ' || v_req.status || '.');",
    '  end if;',
    '',
    "  if lower(trim(coalesce(p_action, ''))) = 'approve' then",
    '    v_credit := round(coalesce(p_approved_amount, v_req.amount)::numeric, 2);',
    '    if v_credit <= 0 then',
    "      return jsonb_build_object('ok', false, 'message', 'Approved amount must be greater than 0 GHS.');",
    '    end if;',
    '',
    '    update public.deposit_requests',
    "    set status = 'approved',",
    '        approved_amount = v_credit,',
    '        admin_note = nullif(trim(coalesce(p_note, \'\')), \'\'),',
    '        reviewed_by = auth.uid(),',
    '        reviewed_at = now()',
    '    where id = v_req.id;',
    '',
    '    select column_name into v_recharge_col',
    '    from information_schema.columns',
    "    where table_schema = 'public' and table_name = 'profiles'",
    "      and column_name in ('totalRecharge', 'totalrecharge', 'total_recharge')",
    '    limit 1;',
    '',
    '    if v_recharge_col is not null then',
    '      execute format(',
    "        'update public.profiles set balance = round((coalesce(balance, 0) + $1)::numeric, 2), %I = round((coalesce(%I, 0) + $1)::numeric, 2) where id = $2 returning balance',",
    '        v_recharge_col, v_recharge_col',
    '      ) into v_new_balance using v_credit, v_req.user_id;',
    '    else',
    '      update public.profiles',
    '      set balance = round((coalesce(balance, 0) + v_credit)::numeric, 2)',
    '      where id = v_req.user_id',
    '      returning balance into v_new_balance;',
    '    end if;',
    '',
    '    insert into public.transactions (user_id, type, title, amount)',
    "    values (v_req.user_id, 'recharge', 'MoMo Recharge Approved (ID: ' || v_req.tx_id || ')', v_credit);",
    '',
    '    return jsonb_build_object(',
    "      'ok', true,",
    "      'status', 'approved',",
    "      'amount', v_credit,",
    "      'new_balance', coalesce(v_new_balance, v_credit),",
    "      'message', 'Deposit approved! ' || to_char(v_credit, 'FM999999990.00') || ' GHS credited to user.'",
    '    );',
    "  elsif lower(trim(coalesce(p_action, ''))) = 'reject' then",
    '    update public.deposit_requests',
    "    set status = 'rejected',",
    '        admin_note = coalesce(nullif(trim(coalesce(p_note, \'\')), \'\'), \'Payment not confirmed\'),',
    '        reviewed_by = auth.uid(),',
    '        reviewed_at = now()',
    '    where id = v_req.id;',
    '',
    '    return jsonb_build_object(',
    "      'ok', true,",
    "      'status', 'rejected',",
    "      'message', 'Deposit request rejected.'",
    '    );',
    '  end if;',
    '',
    "  return jsonb_build_object('ok', false, 'message', 'Unsupported action.');",
    'end;',
    '$$;',
    '',
    'grant execute on function public.review_deposit_request(uuid, text, numeric, text) to authenticated;',
    '',
    "notify pgrst, 'reload schema';"
  ].join('\n');

  const state = {
    user: null,
    pendingEmail: '',
    pendingSignupMeta: null,
    registerCaptcha: '',
    profile: {
      id: '',
      fullName: '',
      phone: '',
      balance: 0,
      totalRecharge: 0,
      inviteCode: '',
      referredBy: ''
    },
    transactions: [],
    depositRequests: [],
    adminDeposits: [],
    adminDepositFilter: 'pending',
    inviteLevel: 'B',
    teamMembers: {
      B: [],
      C: [],
      D: []
    },
    activeTab: 'home',
    busy: false
  };

  // Elements
  const bootScreen = document.getElementById('boot-screen');
  const authSection = document.getElementById('auth-section');
  const loginScreen = document.getElementById('login-screen');
  const registerScreen = document.getElementById('register-screen');
  const confirmScreen = document.getElementById('confirm-screen');
  const mainApp = document.getElementById('main-app');

  const alertModal = document.getElementById('alert-modal');
  const alertIcon = document.getElementById('alert-icon');
  const alertTitle = document.getElementById('alert-title');
  const alertMessage = document.getElementById('alert-message');
  const alertOkBtn = document.getElementById('alert-ok-btn');

  function showAlert(message, type = 'info', title = '') {
    const defaultTitles = {
      success: 'Success',
      error: 'Error',
      info: 'Notice'
    };
    alertTitle.textContent = title || defaultTitles[type] || 'Notice';
    alertMessage.textContent = String(message || '');
    alertIcon.className = 'alert-icon ' + type;

    if (type === 'success') {
      alertIcon.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
    } else if (type === 'error') {
      alertIcon.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>';
    } else {
      alertIcon.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>';
    }

    alertModal.classList.remove('hidden');
    alertOkBtn.focus();
  }

  alertOkBtn.addEventListener('click', function () {
    alertModal.classList.add('hidden');
  });

  alertModal.addEventListener('click', function (e) {
    if (e.target === alertModal) {
      alertModal.classList.add('hidden');
    }
  });

  function formatGHS(value) {
    const num = Number(value) || 0;
    return num.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }) + ' GHS';
  }

  function sanitizePhone(phone) {
    return String(phone || '').trim().replace(/\s+/g, '').replace(/[^0-9+]/g, '');
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
  }

  function getRedirectUrl() {
    return window.location.origin + window.location.pathname;
  }

  function setButtonLoading(btn, loading, defaultText) {
    if (!btn) return;
    btn.disabled = loading;
    if (loading) {
      btn.dataset.originalText = defaultText || btn.textContent;
      btn.innerHTML = '<span class="spinner spinner-sm" aria-hidden="true"></span><span>Processing...</span>';
    } else {
      btn.textContent = btn.dataset.originalText || defaultText || 'Submit';
    }
  }

  function showAuth(mode, emailForConfirm) {
    bootScreen.classList.add('hidden');
    mainApp.classList.add('hidden');
    authSection.classList.remove('hidden');
    loginScreen.classList.add('hidden');
    registerScreen.classList.add('hidden');
    confirmScreen.classList.add('hidden');

    if (mode === 'register') {
      generateRegisterCaptcha();
      const captchaInput = document.getElementById('reg-captcha-input');
      if (captchaInput) {
        captchaInput.value = '';
      }
      registerScreen.classList.remove('hidden');
    } else if (mode === 'confirm') {
      if (emailForConfirm) {
        state.pendingEmail = emailForConfirm;
      }
      document.getElementById('confirm-email-display').textContent = state.pendingEmail || '';
      const verifyInput = document.getElementById('verify-code-input');
      if (verifyInput) {
        verifyInput.value = '';
      }
      confirmScreen.classList.remove('hidden');
    } else {
      if (state.pendingEmail) {
        const loginEmailInput = document.getElementById('login-email');
        if (loginEmailInput && !loginEmailInput.value) {
          loginEmailInput.value = state.pendingEmail;
        }
      }
      loginScreen.classList.remove('hidden');
    }
  }

  function generateRegisterCaptcha() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const length = 5;
    let code = '';

    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(length);
      window.crypto.getRandomValues(bytes);
      for (let i = 0; i < length; i++) {
        code += chars.charAt(bytes[i] % chars.length);
      }
    } else {
      for (let i = 0; i < length; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
      }
    }

    state.registerCaptcha = code;
    const canvas = document.getElementById('reg-captcha-canvas');
    if (!canvas || !canvas.getContext) return;

    const width = 122;
    const height = 46;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#eef7f1');
    grad.addColorStop(1, '#f7faf8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Background interference lines
    const lineColors = ['rgba(11, 102, 35, 0.18)', 'rgba(46, 204, 113, 0.28)', 'rgba(15, 23, 42, 0.14)'];
    for (let l = 0; l < 4; l++) {
      ctx.strokeStyle = lineColors[l % lineColors.length];
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(Math.random() * 25, Math.random() * height);
      ctx.bezierCurveTo(
        width * 0.35, Math.random() * height,
        width * 0.65, Math.random() * height,
        width - Math.random() * 18, Math.random() * height
      );
      ctx.stroke();
    }

    // Subtle security dots
    for (let d = 0; d < 26; d++) {
      ctx.fillStyle = d % 2 === 0 ? 'rgba(11, 102, 35, 0.2)' : 'rgba(100, 116, 139, 0.22)';
      ctx.beginPath();
      ctx.arc(Math.random() * width, Math.random() * height, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Render rotated verification characters
    const textColors = ['#0b6623', '#123d20', '#1e293b', '#14532d'];
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const step = (width - 20) / length;

    for (let i = 0; i < length; i++) {
      const ch = code.charAt(i);
      const x = 14 + step * i + step * 0.35;
      const y = height / 2 + (Math.random() * 6 - 3);
      const angle = (Math.random() * 0.44) - 0.22;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.font = '700 20px "Poppins", ui-monospace, monospace';
      ctx.fillStyle = textColors[i % textColors.length];
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
  }

  let midnightCountdownIntervalId = null;
  let lastRenderedCycleDate = '';
  let autoCreditingIncome = false;

  function startMidnightCountdownTimer() {
    if (midnightCountdownIntervalId !== null) {
      return;
    }
    midnightCountdownIntervalId = window.setInterval(function () {
      if (!state.user || mainApp.classList.contains('hidden')) {
        return;
      }
      const todayKey = getLocalDateKey(new Date());
      if (lastRenderedCycleDate && lastRenderedCycleDate !== todayKey) {
        renderPurchasedProductsUI();
        autoCreditMidnightIncome(true);
      }
    }, 2000);
  }

  function stopMidnightCountdownTimer() {
    if (midnightCountdownIntervalId !== null) {
      window.clearInterval(midnightCountdownIntervalId);
      midnightCountdownIntervalId = null;
    }
    lastRenderedCycleDate = '';
  }

  function showMainApp() {
    bootScreen.classList.add('hidden');
    authSection.classList.add('hidden');
    mainApp.classList.remove('hidden');
    renderPurchasedProductsUI();
    startMidnightCountdownTimer();
    switchTab(state.activeTab || 'home');
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    const tabs = ['home', 'products', 'wallet', 'profile'];
    tabs.forEach(function (t) {
      const panel = document.getElementById('tab-' + t);
      const navBtn = document.querySelector('.nav-tab[data-tab="' + t + '"]');
      if (panel) {
        panel.classList.toggle('hidden', t !== tabName);
      }
      if (navBtn) {
        navBtn.classList.toggle('active', t === tabName);
      }
    });
    if (tabName === 'products' && state.user) {
      fetchTeamMembers();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function isAdminUser(user) {
    return Boolean(user && String(user.email || '').trim().toLowerCase() === ADMIN_EMAIL);
  }

  function openOverlay(name) {
    if (name === 'recharge') {
      const senderInput = document.getElementById('recharge-sender-phone');
      if (senderInput && !senderInput.value && state.profile.phone && state.profile.phone !== '-') {
        senderInput.value = state.profile.phone;
      }
      fetchUserDepositRequests();
    }
    if (name === 'admin-promos') {
      if (!isAdminUser(state.user)) {
        showAlert('Only the platform administrator can manage promo codes.', 'error');
        return;
      }
      const sqlPreview = document.getElementById('admin-sql-preview');
      if (sqlPreview) {
        sqlPreview.textContent = PROMO_SQL_SETUP;
      }
      fetchAdminPromoCodes();
    }
    if (name === 'admin-deposits') {
      if (!isAdminUser(state.user)) {
        showAlert('Only the platform administrator can review deposits.', 'error');
        return;
      }
      const sqlPreview = document.getElementById('admin-deposit-sql-preview');
      if (sqlPreview) {
        sqlPreview.textContent = DEPOSIT_SQL_SETUP;
      }
      fetchAdminDeposits();
    }
    if (name === 'redeem') {
      renderRedeemHistoryUI();
    }
    if (name === 'withdraw') {
      renderWithdrawSummaryUI();
    }
    const el = document.getElementById('overlay-' + name);
    if (el) {
      el.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    }
  }

  function closeOverlay(name) {
    const el = document.getElementById('overlay-' + name);
    if (el) {
      el.classList.add('hidden');
      document.body.style.overflow = '';
    }
  }

  function closeAllOverlays() {
    ['recharge', 'withdraw', 'redeem', 'contact', 'invite', 'admin-promos', 'admin-deposits'].forEach(closeOverlay);
  }

  function getInitials(name) {
    const parts = String(name || 'NS').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'NS';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function getCurrentVipLevel() {
    let maxVip = 0;
    if (!Array.isArray(state.transactions)) return maxVip;
    state.transactions.forEach(function (tx) {
      const type = String(tx.type || '').toLowerCase();
      const title = String(tx.title || '');
      if (type === 'purchase' || /vip\s*[1-7]/i.test(title)) {
        const match = title.match(/vip\s*([1-7])/i);
        if (match) {
          const level = Number(match[1]);
          if (level > maxVip) {
            maxVip = level;
          }
        }
      }
    });
    return maxVip;
  }

  function renderProfileUI() {
    const meta = (state.user && state.user.user_metadata) || {};
    const balanceStr = formatGHS(state.profile.balance);
    const totalRechargeStr = formatGHS(state.profile.totalRecharge);
    const rawProfileName = state.profile.fullName && state.profile.fullName !== 'Investor' ? state.profile.fullName : '';
    const fullName = rawProfileName || meta.fullName || meta.full_name || meta.name || (state.user && state.user.email ? state.user.email.split('@')[0] : '-');
    const phone = state.profile.phone || meta.phone || '-';
    const vipLevel = getCurrentVipLevel();

    document.getElementById('header-balance-text').textContent = balanceStr;
    document.getElementById('home-greeting').textContent = 'Welcome back, ' + fullName;
    document.getElementById('home-balance').textContent = balanceStr;
    document.getElementById('home-total-recharge').textContent = totalRechargeStr;
    document.getElementById('wallet-balance').textContent = balanceStr;
    document.getElementById('wallet-total-recharge').textContent = totalRechargeStr;
    document.getElementById('withdraw-available-balance').textContent = balanceStr;

    document.getElementById('profile-avatar').textContent = getInitials(fullName);
    document.getElementById('profile-fullname').textContent = fullName;
    document.getElementById('profile-phone').textContent = phone;

    const vipLabelEl = document.getElementById('profile-vip-label');
    if (vipLabelEl) {
      vipLabelEl.textContent = 'VIP ' + vipLevel;
    }

    const adminMenuBtn = document.getElementById('admin-promos-menu-btn');
    if (adminMenuBtn) {
      adminMenuBtn.classList.toggle('hidden', !isAdminUser(state.user));
    }

    const adminDepositsBtn = document.getElementById('admin-deposits-menu-btn');
    if (adminDepositsBtn) {
      adminDepositsBtn.classList.toggle('hidden', !isAdminUser(state.user));
    }

    renderWithdrawSummaryUI();
    renderPurchasedProductsUI();
    renderPackages();
  }

  function getMidnightWindow(nowInput) {
    const now = nowInput instanceof Date ? nowInput : new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    const remainingMs = Math.max(0, nextMidnight.getTime() - now.getTime());
    const totalSec = Math.floor(remainingMs / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = function (n) { return String(n).padStart(2, '0'); };

    return {
      nowMs: now.getTime(),
      todayStartMs: todayStart.getTime(),
      nextMidnightMs: nextMidnight.getTime(),
      remainingMs: remainingMs,
      countdownText: pad(hrs) + ':' + pad(mins) + ':' + pad(secs)
    };
  }

  function getClaimedIncomeStats(txList, nowInput) {
    const list = Array.isArray(txList) ? txList : (Array.isArray(state.transactions) ? state.transactions : []);
    const todayKey = getLocalDateKey(nowInput instanceof Date ? nowInput : new Date());
    let total = 0;
    let today = 0;

    list.forEach(function (tx) {
      const tType = String(tx.type || '').toLowerCase();
      if (tType === 'income') {
        const amt = Math.abs(Number(tx.amount) || 0);
        total += amt;
        const rawDate = tx.created_at || tx.createdAt || tx.inserted_at;
        if (rawDate && getLocalDateKey(rawDate) === todayKey) {
          today += amt;
        }
      }
    });

    return {
      total: Number(total.toFixed(2)),
      today: Number(today.toFixed(2))
    };
  }

  function parsePurchasedProducts(txList, nowInput) {
    const now = nowInput instanceof Date ? nowInput : new Date();
    const list = Array.isArray(txList) ? txList : (Array.isArray(state.transactions) ? state.transactions : []);
    const win = getMidnightWindow(now);
    const items = [];

    list.forEach(function (tx) {
      const tType = String(tx.type || '').toLowerCase();
      const title = String(tx.title || '');
      if (tType !== 'purchase' && !/purchased\s+vip\s*[1-7]/i.test(title)) {
        return;
      }

      let pkg = null;
      const vipMatch = title.match(/vip\s*([1-7])/i);
      if (vipMatch) {
        const idNum = Number(vipMatch[1]);
        pkg = VIP_PACKAGES.find(function (p) { return p.id === idNum; }) || null;
      }
      if (!pkg) {
        const amt = Math.abs(Number(tx.amount) || 0);
        pkg = VIP_PACKAGES.find(function (p) { return p.price === amt; }) || null;
      }
      if (!pkg) return;

      const rawDate = tx.created_at || tx.createdAt || tx.inserted_at;
      const parsedDate = rawDate ? new Date(rawDate) : new Date(win.nowMs);
      const purchasedMs = Number.isNaN(parsedDate.getTime()) ? win.nowMs : parsedDate.getTime();
      const pDate = new Date(purchasedMs);
      const pDayStartMs = new Date(pDate.getFullYear(), pDate.getMonth(), pDate.getDate(), 0, 0, 0, 0).getTime();

      const daysElapsedBeforeToday = Math.max(0, Math.round((win.todayStartMs - pDayStartMs) / 86400000));
      const isActive = daysElapsedBeforeToday < pkg.period;
      const daysRemaining = Math.max(0, pkg.period - daysElapsedBeforeToday);
      const maxReturn = Number((pkg.daily * pkg.period).toFixed(2));

      // Income is credited at 12:00 AM midnight after each active day
      const daysCredited = Math.min(pkg.period, daysElapsedBeforeToday);
      const totalEarned = Number(Math.min(maxReturn, daysCredited * pkg.daily).toFixed(2));
      const progressPct = Math.min(100, Math.max(0, Math.round((daysCredited / pkg.period) * 100)));

      items.push({
        txId: tx.id,
        pkg: pkg,
        purchasedAt: parsedDate,
        purchasedMs: purchasedMs,
        isActive: isActive,
        daysRemaining: daysRemaining,
        daysCredited: daysCredited,
        totalEarned: totalEarned,
        maxReturn: maxReturn,
        progressPct: progressPct
      });
    });

    items.sort(function (a, b) {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      return b.purchasedMs - a.purchasedMs;
    });

    const activeItems = items.filter(function (i) { return i.isActive; });
    const totalDailyRate = Number(activeItems.reduce(function (s, i) { return s + i.pkg.daily; }, 0).toFixed(2));
    const totalEarnedAll = Number(items.reduce(function (s, i) { return s + i.totalEarned; }, 0).toFixed(2));
    const claimedStats = getClaimedIncomeStats(list, now);
    const collectable = Number(Math.max(0, totalEarnedAll - claimedStats.total).toFixed(2));

    return {
      window: win,
      todayKey: getLocalDateKey(now),
      items: items,
      activeCount: activeItems.length,
      totalDailyRate: totalDailyRate,
      todayClaimed: claimedStats.today,
      totalEarnedAll: totalEarnedAll,
      totalClaimed: claimedStats.total,
      collectable: collectable
    };
  }

  function renderPurchasedProductsUI() {
    const summary = parsePurchasedProducts(state.transactions, new Date());
    lastRenderedCycleDate = summary.todayKey;

    const homeTodayEl = document.getElementById('home-today-income');
    const homeActiveCountEl = document.getElementById('home-active-count');
    const productsCountEl = document.getElementById('purchased-products-count');
    const profileSubEl = document.getElementById('profile-products-sub');
    const listEl = document.getElementById('purchased-products-list');

    if (homeTodayEl) homeTodayEl.textContent = formatGHS(summary.totalDailyRate);
    if (homeActiveCountEl) homeActiveCountEl.textContent = summary.activeCount + ' Active';
    if (productsCountEl) productsCountEl.textContent = summary.activeCount + ' Active';

    if (profileSubEl) {
      profileSubEl.textContent = summary.activeCount > 0
        ? (summary.activeCount + ' active plan' + (summary.activeCount === 1 ? '' : 's') + ' · ' + formatGHS(summary.totalDailyRate) + '/day')
        : 'View active plans & midnight income';
    }

    if (!listEl) return;

    if (summary.items.length === 0) {
      listEl.className = '';
      listEl.innerHTML =
        '<div class="purchased-empty-card">' +
          '<div style="font-weight: 700; font-size: 0.96rem; margin-bottom: 4px;">No Purchased Products Yet</div>' +
          '<p style="font-size: 0.84rem; color: var(--text-muted);">Choose any VIP solar package below. Active plans appear here and credit daily income at 12:00 midnight.</p>' +
        '</div>';
      return;
    }

    listEl.className = 'purchased-grid';
    listEl.innerHTML = summary.items.map(function (item) {
      const pkg = item.pkg;
      const dateStr = formatMemberDate(item.purchasedAt).slice(0, 10);
      const statusCls = item.isActive ? 'active' : 'completed';
      const statusLabel = item.isActive ? 'Active' : 'Completed';
      const metaText = 'Purchased ' + dateStr + ' · ' + (item.isActive ? (item.daysRemaining + ' of ' + pkg.period + ' Days left') : (pkg.period + ' Days finished'));

      return (
        '<article class="purchased-card">' +
          '<div class="vip-header">' +
            '<div class="vip-title-group">' +
              '<div class="vip-thumb">' +
                '<img src="./assets/vip-panel.png" alt="' + escapeHtml(pkg.name) + ' Solar Panel" referrerpolicy="no-referrer" />' +
              '</div>' +
              '<div>' +
                '<div class="vip-name">' + escapeHtml(pkg.name) + '</div>' +
                '<div class="vip-meta tabular-nums">' + escapeHtml(metaText) + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="purchased-status-text ' + statusCls + '">' + escapeHtml(statusLabel) + '</div>' +
          '</div>' +
          '<div class="vip-stats" style="margin-top: 14px;">' +
            '<div>' +
              '<div class="vip-stat-label">Daily Income</div>' +
              '<div class="vip-stat-val highlight tabular-nums">' + escapeHtml(formatGHS(pkg.daily)) + '</div>' +
            '</div>' +
            '<div>' +
              '<div class="vip-stat-label">Period</div>' +
              '<div class="vip-stat-val tabular-nums">' + pkg.period + ' Days</div>' +
            '</div>' +
            '<div>' +
              '<div class="vip-stat-label">Credited</div>' +
              '<div class="vip-stat-val tabular-nums">' + escapeHtml(formatGHS(item.totalEarned)) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="purchased-progress-wrap">' +
            '<div class="purchased-progress-meta tabular-nums">' +
              '<span>' + item.daysCredited + ' of ' + pkg.period + ' midnights credited</span>' +
              '<span>Target: ' + escapeHtml(formatGHS(item.maxReturn)) + '</span>' +
            '</div>' +
            '<div class="purchased-progress-track">' +
              '<div class="purchased-progress-fill" style="width: ' + item.progressPct + '%;"></div>' +
            '</div>' +
          '</div>' +
        '</article>'
      );
    }).join('');
  }

  function renderTransactionsUI() {
    const container = document.getElementById('transactions-list');
    if (!state.transactions || state.transactions.length === 0) {
      container.innerHTML = '<div class="tx-empty">No transactions yet. Recharge or redeem a code to get started.</div>';
      return;
    }

    container.innerHTML = state.transactions.map(function (tx) {
      const type = String(tx.type || '').toLowerCase();
      const rawAmount = Number(tx.amount) || 0;
      const isDebit = type === 'purchase' || type === 'withdraw' || rawAmount < 0;
      const displayAmount = Math.abs(rawAmount);
      const sign = isDebit ? '-' : '+';
      const cls = isDebit ? 'negative' : 'positive';
      const titleSafe = escapeHtml(tx.title || 'Transaction');
      const typeSafe = escapeHtml(tx.type || 'activity');

      return (
        '<div class="tx-item">' +
          '<div>' +
            '<div class="tx-title">' + titleSafe + '</div>' +
            '<div class="tx-type">' + typeSafe + '</div>' +
          '</div>' +
          '<div class="tx-amount tabular-nums ' + cls + '">' + sign + formatGHS(displayAmount) + '</div>' +
        '</div>'
      );
    }).join('');
  }

  function extractRedeemedCodeFromTx(tx) {
    if (!tx) return '';
    const type = String(tx.type || '').toLowerCase();
    const title = String(tx.title || '').trim();
    if (type !== 'redeem') return '';
    const match = title.match(/redeemed\s+code:\s*([A-Za-z0-9_-]+)/i);
    if (match && match[1]) {
      return match[1].toUpperCase();
    }
    return '';
  }

  function getClaimedPromoCodes(txList, user) {
    const claimed = new Set();
    const lists = [Array.isArray(txList) ? txList : [], Array.isArray(state.transactions) ? state.transactions : []];
    lists.forEach(function (arr) {
      arr.forEach(function (tx) {
        const code = extractRedeemedCodeFromTx(tx);
        if (code) {
          claimed.add(code);
        }
      });
    });

    const meta = (user && user.user_metadata) || {};
    if (Array.isArray(meta.redeemed_codes)) {
      meta.redeemed_codes.forEach(function (c) {
        const normalized = String(c || '').trim().toUpperCase();
        if (normalized) {
          claimed.add(normalized);
        }
      });
    }
    return claimed;
  }

  function renderRedeemHistoryUI() {
    const card = document.getElementById('redeem-claimed-card');
    const listEl = document.getElementById('redeem-claimed-list');
    if (!card || !listEl) return;

    const claimedSet = getClaimedPromoCodes(state.transactions, state.user);
    const claimedCodes = Array.from(claimedSet);

    if (claimedCodes.length === 0) {
      card.classList.add('hidden');
      listEl.innerHTML = '';
      return;
    }

    card.classList.remove('hidden');
    listEl.innerHTML = claimedCodes.map(function (code) {
      const promo = PROMO_CODES[code];
      const matchingTx = Array.isArray(state.transactions)
        ? state.transactions.find(function (t) { return extractRedeemedCodeFromTx(t) === code; })
        : null;
      const amountVal = matchingTx && Number(matchingTx.amount) > 0
        ? Number(matchingTx.amount)
        : (promo ? promo.amount : 0);
      const rewardText = amountVal > 0 ? '+' + formatGHS(amountVal) : 'Claimed';
      return (
        '<div class="tx-item" style="padding: 10px 0;">' +
          '<div>' +
            '<div class="tx-title">' + escapeHtml(code) + '</div>' +
            '<div class="tx-type">Already redeemed on this account</div>' +
          '</div>' +
          '<div class="tx-amount tabular-nums positive">' + escapeHtml(rewardText) + '</div>' +
        '</div>'
      );
    }).join('');
  }

  function isMissingPromoSchemaError(err) {
    if (!err) return false;
    const code = String(err.code || '');
    const msg = String(err.message || '').toLowerCase();
    return (
      code === 'PGRST205' ||
      code === 'PGRST204' ||
      code === 'PGRST202' ||
      code === '42P01' ||
      code === '42703' ||
      code === '42883' ||
      msg.includes('could not find the table') ||
      msg.includes('could not find the function') ||
      msg.includes('max_amount') ||
      msg.includes('does not exist')
    );
  }

  function generateRandomPromoCode(prefixLabel) {
    const base = String(prefixLabel || 'NOVA').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'NOVA';
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 5; i++) {
      suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return base + '-' + suffix;
  }

  function pickRandomDecimalInRange(minVal, maxVal) {
    const minCents = Math.round(Number(minVal) * 100);
    const maxCents = Math.round(Number(maxVal) * 100);
    const pickedCents = minCents + Math.floor(Math.random() * (maxCents - minCents + 1));
    return Number((pickedCents / 100).toFixed(2));
  }

  function syncAdminPromoModeUI() {
    const modeEl = document.getElementById('admin-promo-mode-select');
    const fixedGroup = document.getElementById('admin-fixed-amount-group');
    const rangeGroup = document.getElementById('admin-range-amount-group');
    const rangeHint = document.getElementById('admin-range-hint');
    const amountInput = document.getElementById('admin-promo-amount-input');
    const minInput = document.getElementById('admin-promo-min-input');
    const maxInput = document.getElementById('admin-promo-max-input');
    if (!modeEl || !fixedGroup || !rangeGroup) return;

    const isRange = modeEl.value === 'range';
    fixedGroup.classList.toggle('hidden', isRange);
    rangeGroup.classList.toggle('hidden', !isRange);
    rangeGroup.style.display = isRange ? 'grid' : 'none';
    if (rangeHint) rangeHint.classList.toggle('hidden', !isRange);
    if (amountInput) amountInput.required = !isRange;
    if (minInput) minInput.required = isRange;
    if (maxInput) maxInput.required = isRange;
  }

  async function fetchAdminPromoCodes() {
    if (!isAdminUser(state.user)) return;
    const setupCard = document.getElementById('admin-sql-setup-card');
    const listEl = document.getElementById('admin-promo-list');
    if (!listEl) return;

    listEl.innerHTML = '<div class="tx-empty">Loading promo codes...</div>';

    try {
      const { data, error } = await supabase
        .from('promo_codes')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        if (isMissingPromoSchemaError(error)) {
          if (setupCard) setupCard.classList.remove('hidden');
          listEl.innerHTML = '<div class="tx-empty">Run the SQL setup above once in Supabase to start generating codes.</div>';
          return;
        }
        throw error;
      }

      if (setupCard) setupCard.classList.add('hidden');
      renderAdminPromoList(data || []);
    } catch (err) {
      listEl.innerHTML = '<div class="tx-empty">' + escapeHtml(err.message || 'Unable to load promo codes.') + '</div>';
    }
  }

  function renderAdminPromoList(codes) {
    const listEl = document.getElementById('admin-promo-list');
    if (!listEl) return;

    if (!Array.isArray(codes) || codes.length === 0) {
      listEl.innerHTML = '<div class="tx-empty">No promo codes created yet. Use the form above to generate one.</div>';
      return;
    }

    listEl.innerHTML = codes.map(function (row) {
      const codeSafe = escapeHtml(row.code || '');
      const minAmt = Number(row.amount) || 0;
      const maxAmt = row.max_amount !== null && row.max_amount !== undefined ? Number(row.max_amount) : null;
      const amountStr = maxAmt && maxAmt > minAmt
        ? (minAmt.toFixed(2) + ' – ' + maxAmt.toFixed(2) + ' GHS')
        : formatGHS(minAmt);
      const used = Number(row.used_count) || 0;
      const maxUses = row.max_uses === null || row.max_uses === undefined || Number(row.max_uses) <= 0 ? null : Number(row.max_uses);
      const usageStr = maxUses ? used + ' / ' + maxUses + ' claimed' : used + ' claimed (Unlimited)';
      const isExpired = Boolean(row.expires_at && new Date(row.expires_at).getTime() < Date.now());
      const isUsedUp = Boolean(maxUses && used >= maxUses);

      let statusLabel = 'Active';
      let statusCls = 'active';
      if (!row.is_active) {
        statusLabel = 'Paused';
        statusCls = 'inactive';
      } else if (isExpired) {
        statusLabel = 'Expired';
        statusCls = 'expired';
      } else if (isUsedUp) {
        statusLabel = 'Fully Claimed';
        statusCls = 'inactive';
      }

      const toggleText = row.is_active ? 'Pause' : 'Activate';

      return (
        '<div class="admin-promo-row">' +
          '<div>' +
            '<div class="admin-promo-code">' + codeSafe + ' · <span style="color: var(--primary);">' + escapeHtml(amountStr) + '</span></div>' +
            '<div class="admin-promo-meta tabular-nums">' + escapeHtml(usageStr) + '</div>' +
            '<div class="admin-promo-status ' + statusCls + '">' + escapeHtml(statusLabel) + '</div>' +
          '</div>' +
          '<div class="admin-promo-actions">' +
            '<button type="button" class="copy-btn" data-copy-promo="' + codeSafe + '">Copy</button>' +
            '<button type="button" class="copy-btn" data-toggle-promo-id="' + escapeHtml(row.id) + '" data-toggle-promo-active="' + (row.is_active ? 'true' : 'false') + '">' + toggleText + '</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function isMissingDepositSchemaError(err) {
    if (!err) return false;
    const code = String(err.code || '');
    const msg = String(err.message || '').toLowerCase();
    return (
      code === 'PGRST205' ||
      code === 'PGRST204' ||
      code === 'PGRST202' ||
      code === '42P01' ||
      code === '42703' ||
      code === '42883' ||
      msg.includes('could not find the table') ||
      msg.includes('could not find the function') ||
      msg.includes('does not exist')
    );
  }

  async function fetchUserDepositRequests() {
    if (!state.user) return;
    try {
      const { data, error } = await supabase
        .from('deposit_requests')
        .select('*')
        .eq('user_id', state.user.id)
        .order('created_at', { ascending: false })
        .limit(15);

      if (error) {
        if (isMissingDepositSchemaError(error)) {
          state.depositRequests = [];
          renderUserDepositsUI();
          return;
        }
        throw error;
      }

      state.depositRequests = data || [];
      renderUserDepositsUI();
    } catch (_err) {
      // Keep UI clean if deposit table is not yet initialized
    }
  }

  function renderUserDepositsUI() {
    const card = document.getElementById('user-deposits-card');
    const listEl = document.getElementById('user-deposits-list');
    if (!card || !listEl) return;

    if (!Array.isArray(state.depositRequests) || state.depositRequests.length === 0) {
      card.classList.add('hidden');
      listEl.innerHTML = '';
      return;
    }

    card.classList.remove('hidden');
    listEl.innerHTML = state.depositRequests.map(function (req) {
      const status = String(req.status || 'pending').toLowerCase();
      const displayAmount = status === 'approved' && req.approved_amount ? Number(req.approved_amount) : Number(req.amount);
      const statusLabel = status === 'approved' ? 'Approved & Credited' : (status === 'rejected' ? 'Rejected' : 'Pending Verification');
      const noteText = status === 'rejected' && req.admin_note ? ' · ' + req.admin_note : '';

      return (
        '<div class="tx-item" style="padding: 10px 0;">' +
          '<div>' +
            '<div class="tx-title">MoMo ID: ' + escapeHtml(req.tx_id || '-') + '</div>' +
            '<div class="deposit-status-text ' + escapeHtml(status) + '">' + escapeHtml(statusLabel + noteText) + '</div>' +
          '</div>' +
          '<div class="tx-amount tabular-nums">' + escapeHtml(formatGHS(displayAmount || 0)) + '</div>' +
        '</div>'
      );
    }).join('');
  }

  async function fetchAdminDeposits() {
    if (!isAdminUser(state.user)) return;
    const setupCard = document.getElementById('admin-deposit-sql-card');
    const listEl = document.getElementById('admin-deposit-list');
    if (!listEl) return;

    listEl.innerHTML = '<div class="tx-empty">Loading deposit requests...</div>';

    try {
      const { data, error } = await supabase
        .from('deposit_requests')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        if (isMissingDepositSchemaError(error)) {
          if (setupCard) setupCard.classList.remove('hidden');
          listEl.innerHTML = '<div class="tx-empty">Run the SQL setup above once in Supabase to review and approve deposits.</div>';
          return;
        }
        throw error;
      }

      if (setupCard) setupCard.classList.add('hidden');
      state.adminDeposits = data || [];
      const pendingCount = state.adminDeposits.filter(function (d) { return d.status === 'pending'; }).length;
      const subEl = document.getElementById('admin-deposits-menu-sub');
      if (subEl) {
        subEl.textContent = pendingCount > 0 ? ('Admin · ' + pendingCount + ' pending verification') : 'Admin · Verify MoMo deposits';
      }
      renderAdminDepositsUI();
    } catch (err) {
      listEl.innerHTML = '<div class="tx-empty">' + escapeHtml(err.message || 'Unable to load deposit requests.') + '</div>';
    }
  }

  function renderAdminDepositsUI() {
    const listEl = document.getElementById('admin-deposit-list');
    if (!listEl) return;

    const filter = state.adminDepositFilter || 'pending';
    const filtered = (state.adminDeposits || []).filter(function (row) {
      return String(row.status || 'pending').toLowerCase() === filter;
    });

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="tx-empty">No ' + escapeHtml(filter) + ' deposit requests.</div>';
      return;
    }

    listEl.innerHTML = filtered.map(function (row) {
      const reqIdSafe = escapeHtml(row.id || '');
      const userNameSafe = escapeHtml(row.user_name || 'Nova Solar User');
      const userPhoneSafe = escapeHtml(row.user_phone || '-');
      const senderMomoSafe = escapeHtml(row.sender_momo || row.user_phone || '-');
      const txIdSafe = escapeHtml(row.tx_id || '-');
      const reqAmountNum = Number(row.amount) || 0;
      const approvedAmountNum = row.approved_amount !== null && row.approved_amount !== undefined ? Number(row.approved_amount) : reqAmountNum;
      const dateStr = row.created_at ? formatDateTime(row.created_at) : '-';
      const status = String(row.status || 'pending').toLowerCase();
      const statusText = status === 'approved'
        ? ('Approved (' + formatGHS(approvedAmountNum) + ')')
        : (status === 'rejected' ? ('Rejected' + (row.admin_note ? ' · ' + row.admin_note : '')) : 'Pending Verification');

      const actionsHtml = status === 'pending'
        ? (
            '<div class="admin-deposit-actions">' +
              '<div>' +
                '<label class="form-label" style="font-size: 0.76rem; margin-bottom: 4px;" for="confirm-amt-' + reqIdSafe + '">Confirmed Amount Received (GHS)</label>' +
                '<input id="confirm-amt-' + reqIdSafe + '" class="form-input tabular-nums" type="number" min="1" step="0.01" value="' + escapeHtml(reqAmountNum.toFixed(2)) + '" />' +
              '</div>' +
              '<div class="admin-deposit-btn-row">' +
                '<button type="button" class="btn btn-primary" data-deposit-action="approve" data-deposit-id="' + reqIdSafe + '">Approve &amp; Credit</button>' +
                '<button type="button" class="btn btn-outline" style="color: var(--danger); border-color: var(--danger);" data-deposit-action="reject" data-deposit-id="' + reqIdSafe + '">Reject</button>' +
              '</div>' +
            '</div>'
          )
        : '';

      return (
        '<article class="admin-deposit-card">' +
          '<div class="admin-deposit-top">' +
            '<div>' +
              '<div style="font-weight: 700; font-size: 0.95rem;">' + userNameSafe + '</div>' +
              '<div class="admin-promo-meta tabular-nums">Account: ' + userPhoneSafe + ' · Sender MoMo: ' + senderMomoSafe + '</div>' +
              '<div class="admin-promo-meta">' + escapeHtml(dateStr) + '</div>' +
              '<div class="deposit-status-text ' + escapeHtml(status) + '">' + escapeHtml(statusText) + '</div>' +
            '</div>' +
            '<div style="text-align: right;">' +
              '<div style="font-size: 1.05rem; font-weight: 700;" class="tabular-nums">' + escapeHtml(formatGHS(reqAmountNum)) + '</div>' +
              '<div style="font-size: 0.72rem; color: var(--text-muted);">Submitted</div>' +
            '</div>' +
          '</div>' +
          '<div class="admin-deposit-details">' +
            '<div>' +
              '<div class="momo-label">MoMo Transaction ID</div>' +
              '<div style="font-weight: 700; font-size: 0.9rem; word-break: break-all;">' + txIdSafe + '</div>' +
            '</div>' +
            '<button type="button" class="copy-btn" data-copy-txid="' + txIdSafe + '">Copy ID</button>' +
          '</div>' +
          actionsHtml +
        '</article>'
      );
    }).join('');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getDirectInviteCount() {
    return Array.isArray(state.teamMembers && state.teamMembers.B) ? state.teamMembers.B.length : 0;
  }

  function getVipLockState(pkgId, inviteCountOverride) {
    if (pkgId === 1) {
      return {
        locked: false,
        muted: false,
        note: '',
        buttonLabel: ''
      };
    }
    if (pkgId === 2) {
      const invites = typeof inviteCountOverride === 'number' ? inviteCountOverride : getDirectInviteCount();
      if (invites < VIP2_REQUIRED_INVITES) {
        return {
          locked: true,
          muted: false,
          note: 'Invite 3 members to unlock VIP 2 (' + invites + ' / ' + VIP2_REQUIRED_INVITES + ')',
          buttonLabel: 'Locked · Invite 3 Members (' + invites + '/' + VIP2_REQUIRED_INVITES + ')'
        };
      }
      return {
        locked: false,
        muted: false,
        note: '',
        buttonLabel: ''
      };
    }
    return {
      locked: true,
      muted: true,
      note: 'VIP ' + pkgId + ' is currently locked.',
      buttonLabel: 'Locked'
    };
  }

  function getVipPurchaseCount(pkgId, txList) {
    const list = Array.isArray(txList) ? txList : (Array.isArray(state.transactions) ? state.transactions : []);
    const summary = parsePurchasedProducts(list, new Date());
    let count = 0;
    summary.items.forEach(function (item) {
      if (item.pkg && item.pkg.id === pkgId) {
        count += 1;
      }
    });
    return count;
  }

  function renderPackages() {
    const container = document.getElementById('vip-packages-list');
    if (!container) return;
    const directInvites = getDirectInviteCount();
    container.innerHTML = VIP_PACKAGES.map(function (pkg) {
      const totalReturn = pkg.daily * pkg.period;
      const purchasedCount = getVipPurchaseCount(pkg.id, state.transactions);
      const limitReached = purchasedCount >= VIP_MAX_PURCHASES_PER_LEVEL;
      const lockState = getVipLockState(pkg.id, directInvites);
      const isDisabled = lockState.locked || limitReached;
      let btnLabel = 'Purchase Now';
      if (lockState.locked) {
        btnLabel = lockState.buttonLabel;
      } else if (limitReached) {
        btnLabel = 'Limit Reached (' + purchasedCount + '/' + VIP_MAX_PURCHASES_PER_LEVEL + ')';
      } else if (purchasedCount > 0) {
        btnLabel = 'Purchase Again (' + purchasedCount + '/' + VIP_MAX_PURCHASES_PER_LEVEL + ')';
      }
      const lockHtml = lockState.locked
        ? (
          '<div class="vip-lock-note' + (lockState.muted ? ' muted' : '') + ' tabular-nums">' +
            '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0;">' +
              '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>' +
              '<path d="M7 11V7a5 5 0 0 1 10 0v4"></path>' +
            '</svg>' +
            '<span>' + escapeHtml(lockState.note) + '</span>' +
          '</div>'
        )
        : '';
      return (
        '<article class="vip-card' + (lockState.locked ? ' locked' : '') + '">' +
          '<div>' +
            '<div class="vip-header">' +
              '<div class="vip-title-group">' +
                '<div class="vip-thumb">' +
                  '<img src="./assets/vip-panel.png" alt="' + escapeHtml(pkg.name) + ' Solar Panel" referrerpolicy="no-referrer" />' +
                '</div>' +
                '<div>' +
                  '<div class="vip-name">' + pkg.name + '</div>' +
                  '<div class="vip-meta tabular-nums">Clean Solar Yield · ' + pkg.period + ' Days · Limit ' + purchasedCount + '/' + VIP_MAX_PURCHASES_PER_LEVEL + '</div>' +
                '</div>' +
              '</div>' +
              '<div class="vip-price">' +
                '<div class="vip-price-amount tabular-nums">' + pkg.price.toLocaleString('en-US') + ' GHS</div>' +
                '<div class="vip-price-unit">Package Price</div>' +
              '</div>' +
            '</div>' +
            '<div class="vip-stats" style="margin-top: 14px;">' +
              '<div>' +
                '<div class="vip-stat-label">Daily Income</div>' +
                '<div class="vip-stat-val highlight tabular-nums">' + pkg.daily + ' GHS</div>' +
              '</div>' +
              '<div>' +
                '<div class="vip-stat-label">Period</div>' +
                '<div class="vip-stat-val tabular-nums">' + pkg.period + ' Days</div>' +
              '</div>' +
              '<div>' +
                '<div class="vip-stat-label">Total Return</div>' +
                '<div class="vip-stat-val tabular-nums">' + totalReturn.toLocaleString('en-US') + ' GHS</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          lockHtml +
          '<button type="button" class="btn btn-primary btn-full purchase-pkg-btn" data-pkg-id="' + pkg.id + '"' + (isDisabled ? ' disabled' : '') + '>' + escapeHtml(btnLabel) + '</button>' +
        '</article>'
      );
    }).join('');
  }

  function deriveInviteCode(userId) {
    const str = String(userId || 'novasolar');
    let hash = 2166136261;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const num = (Math.abs(hash) % 900000) + 100000;
    return String(num);
  }

  function getInviteBaseUrl() {
    const origin = String(window.location.origin || '');
    const pathname = String(window.location.pathname || '/');
    if (origin.includes('ais-dev-')) {
      return SHARED_APP_URL;
    }
    return origin + (pathname === '/' ? '' : pathname);
  }

  function getInviteLink() {
    const code = state.profile.inviteCode || (state.user ? deriveInviteCode(state.user.id) : '');
    return getInviteBaseUrl() + '/?ref=' + encodeURIComponent(code);
  }

  function maskPhoneOrName(member) {
    const raw = String(member.phone || member.fullName || 'Member').trim();
    if (/^[0-9+]{7,}$/.test(raw)) {
      return raw.slice(0, 3) + '****' + raw.slice(-4);
    }
    return raw;
  }

  function formatMemberDate(dateStr) {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '-';
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function formatDateTime(dateStr) {
    return formatMemberDate(dateStr);
  }

  function getLocalDateKey(dateInput) {
    const d = dateInput ? new Date(dateInput) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function getTodayWithdrawCount(txList, user) {
    const todayKey = getLocalDateKey(new Date());
    let dbCount = 0;
    const list = Array.isArray(txList) ? txList : (Array.isArray(state.transactions) ? state.transactions : []);
    list.forEach(function (tx) {
      const tType = String(tx.type || '').toLowerCase();
      if (tType !== 'withdraw') return;
      const rawDate = tx.created_at || tx.createdAt || tx.inserted_at;
      if (rawDate && getLocalDateKey(rawDate) === todayKey) {
        dbCount += 1;
      }
    });

    const meta = (user && user.user_metadata) || {};
    let metaCount = 0;
    if (meta.withdraw_log && meta.withdraw_log.date === todayKey) {
      metaCount = Number(meta.withdraw_log.count) || 0;
    }
    return Math.max(dbCount, metaCount);
  }

  function renderWithdrawSummaryUI() {
    const usedToday = getTodayWithdrawCount(state.transactions, state.user);
    const usageEl = document.getElementById('withdraw-daily-usage');
    const limitNote = document.getElementById('withdraw-limit-note');
    const submitBtn = document.getElementById('withdraw-submit-btn');
    const amtInput = document.getElementById('withdraw-amount');

    if (usageEl) {
      usageEl.textContent = usedToday + ' / ' + WITHDRAW_MAX_PER_DAY + ' today';
      usageEl.style.color = usedToday >= WITHDRAW_MAX_PER_DAY ? 'var(--danger)' : 'var(--primary)';
    }

    const limitReached = usedToday >= WITHDRAW_MAX_PER_DAY;
    if (limitNote) {
      limitNote.classList.toggle('hidden', !limitReached);
    }
    if (submitBtn && !state.busy) {
      submitBtn.disabled = limitReached;
    }

    const rawAmount = amtInput ? Number(amtInput.value) : 0;
    const gross = Number.isFinite(rawAmount) && rawAmount > 0 ? Number(rawAmount.toFixed(2)) : 0;
    const fee = Number((gross * WITHDRAW_FEE_RATE).toFixed(2));
    const net = Number((gross - fee).toFixed(2));

    const grossEl = document.getElementById('withdraw-gross-display');
    const feeEl = document.getElementById('withdraw-fee-display');
    const netEl = document.getElementById('withdraw-net-display');
    if (grossEl) grossEl.textContent = formatGHS(gross);
    if (feeEl) feeEl.textContent = '-' + formatGHS(fee);
    if (netEl) netEl.textContent = formatGHS(net);
  }

  function renderInviteUI() {
    const code = state.profile.inviteCode || (state.user ? deriveInviteCode(state.user.id) : '-');
    const link = state.user ? getInviteLink() : '-';
    const countB = state.teamMembers.B.length;
    const countC = state.teamMembers.C.length;
    const countD = state.teamMembers.D.length;
    const totalTeam = countB + countC + countD;

    // Compute team commissions from commission/referral transactions if present
    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    const yestDate = new Date(now.getTime() - 86400000);
    const yesterdayKey = yestDate.toISOString().slice(0, 10);
    let todayComm = 0;
    let yestComm = 0;
    let totalComm = 0;

    (state.transactions || []).forEach(function (tx) {
      const tType = String(tx.type || '').toLowerCase();
      if (tType === 'commission' || tType === 'referral') {
        const amt = Math.abs(Number(tx.amount) || 0);
        totalComm += amt;
        const txDate = tx.created_at ? String(tx.created_at).slice(0, 10) : '';
        if (txDate === todayKey) todayComm += amt;
        if (txDate === yesterdayKey) yestComm += amt;
      }
    });

    document.getElementById('invite-comm-yesterday').textContent = yestComm.toFixed(2);
    document.getElementById('invite-comm-today').textContent = todayComm.toFixed(2);
    document.getElementById('invite-comm-total').textContent = totalComm.toFixed(2);
    document.getElementById('invite-total-team').textContent = String(totalTeam);
    const inviteLinkEl = document.getElementById('invite-link-text');
    inviteLinkEl.textContent = link;
    inviteLinkEl.href = state.user ? link : '#';
    document.getElementById('invite-code-text').textContent = code;
    document.getElementById('invite-count-b').textContent = String(countB);
    document.getElementById('invite-count-c').textContent = String(countC);
    document.getElementById('invite-count-d').textContent = String(countD);

    document.querySelectorAll('.invite-level-tab').forEach(function (tab) {
      const isActive = tab.dataset.inviteLevel === state.inviteLevel;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    const listEl = document.getElementById('invite-members-list');
    const activeList = state.teamMembers[state.inviteLevel] || [];
    const rates = { B: '10%', C: '2%', D: '1%' };

    if (activeList.length === 0) {
      listEl.innerHTML = '<div class="tx-empty">No Level ' + state.inviteLevel + ' members yet. Share your invitation link to earn ' + rates[state.inviteLevel] + ' commission.</div>';
      return;
    }

    listEl.innerHTML = activeList.map(function (m) {
      return (
        '<div class="invite-member-row">' +
          '<div class="invite-member-name tabular-nums">' + escapeHtml(maskPhoneOrName(m)) + '</div>' +
          '<div class="invite-member-vip tabular-nums">VIP ' + (Number(m.vipLevel) || 0) + '</div>' +
          '<div class="invite-member-date tabular-nums">' + escapeHtml(formatMemberDate(m.createdAt)) + '</div>' +
        '</div>'
      );
    }).join('');
  }

  async function fetchTeamMembers() {
    if (!state.user) return;
    const myCode = state.profile.inviteCode || deriveInviteCode(state.user.id);
    try {
      const { data: allProfiles, error } = await supabase
        .from('profiles')
        .select('*');

      if (error || !Array.isArray(allProfiles)) {
        state.teamMembers = { B: [], C: [], D: [] };
        renderInviteUI();
        renderPackages();
        return;
      }

      const normalizeCode = function (row) {
        return String(row.invite_code || row.inviteCode || deriveInviteCode(row.id) || '').trim().toUpperCase();
      };
      const normalizeRef = function (row) {
        return String(row.referred_by || row.referredBy || '').trim().toUpperCase();
      };

      const myCodes = new Set(
        [myCode, deriveInviteCode(state.user.id)]
          .map(function (c) { return String(c || '').trim().toUpperCase(); })
          .filter(Boolean)
      );
      const mapMember = function (row) {
        return {
          id: row.id,
          fullName: row.fullName || row.fullname || row.full_name || '',
          phone: row.phone || '',
          vipLevel: Number(row.vip_level ?? row.vipLevel) || 0,
          createdAt: row.created_at || row.createdAt || '',
          code: normalizeCode(row)
        };
      };

      const levelB = allProfiles.filter(function (row) {
        return row.id !== state.user.id && myCodes.has(normalizeRef(row));
      }).map(mapMember);

      const bCodes = new Set(levelB.map(function (m) { return m.code; }));
      const levelC = allProfiles.filter(function (row) {
        return row.id !== state.user.id && bCodes.has(normalizeRef(row));
      }).map(mapMember);

      const cCodes = new Set(levelC.map(function (m) { return m.code; }));
      const levelD = allProfiles.filter(function (row) {
        return row.id !== state.user.id && cCodes.has(normalizeRef(row));
      }).map(mapMember);

      state.teamMembers = { B: levelB, C: levelC, D: levelD };
    } catch (_err) {
      state.teamMembers = { B: [], C: [], D: [] };
    }
    renderInviteUI();
    renderPackages();
  }

  function extractProfileFields(row, user) {
    const meta = (user && user.user_metadata) || {};
    const metaName = String(meta.fullName || meta.full_name || meta.name || '').trim();
    const metaPhone = String(meta.phone || meta.phone_number || '').trim();
    const rowName = row ? String(row.fullName || row.fullname || row.full_name || '').trim() : '';
    const cleanRowName = rowName && rowName !== 'Investor' ? rowName : '';
    const fallbackName = user && user.email ? user.email.split('@')[0] : '';
    const inviteCode = String((row && (row.invite_code || row.inviteCode)) || meta.invite_code || (user ? deriveInviteCode(user.id) : '')).trim();
    const referredBy = String((row && (row.referred_by || row.referredBy)) || meta.referred_by || '').trim();

    return {
      id: (row && row.id) || (user && user.id) || '',
      fullName: cleanRowName || metaName || fallbackName,
      phone: (row && row.phone) || metaPhone || '',
      balance: row ? (Number(row.balance) || 0) : 0,
      totalRecharge: row ? (Number(row.totalRecharge ?? row.totalrecharge ?? row.total_recharge) || 0) : 0,
      inviteCode: inviteCode,
      referredBy: referredBy
    };
  }

  async function ensureProfileRow(user, fallbackMeta) {
    const meta = Object.assign({}, user.user_metadata || {}, fallbackMeta || {});
    const registeredName = String(meta.fullName || meta.full_name || meta.name || '').trim();
    const registeredPhone = String(meta.phone || meta.phone_number || '').trim();
    const myInviteCode = String(meta.invite_code || deriveInviteCode(user.id)).trim().toUpperCase();
    const myReferredBy = String(meta.referred_by || '').trim().toUpperCase();

    const { data: existing, error: fetchError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (fetchError) {
      throw fetchError;
    }

    if (existing) {
      const updatePayload = {};
      const existingName = String(existing.fullName || existing.fullname || existing.full_name || '').trim();
      if ((!existingName || existingName === 'Investor') && registeredName) {
        const nameCol = Object.prototype.hasOwnProperty.call(existing, 'fullname')
          ? 'fullname'
          : (Object.prototype.hasOwnProperty.call(existing, 'full_name') ? 'full_name' : 'fullName');
        updatePayload[nameCol] = registeredName;
      }
      if (!existing.phone && registeredPhone) {
        updatePayload.phone = registeredPhone;
      }
      if (Object.prototype.hasOwnProperty.call(existing, 'invite_code') && !existing.invite_code && myInviteCode) {
        updatePayload.invite_code = myInviteCode;
      }
      if (Object.prototype.hasOwnProperty.call(existing, 'referred_by') && !existing.referred_by && myReferredBy) {
        updatePayload.referred_by = myReferredBy;
      }

      if (Object.keys(updatePayload).length > 0) {
        const { data: updated } = await supabase
          .from('profiles')
          .update(updatePayload)
          .eq('id', user.id)
          .select('*')
          .maybeSingle();
        if (updated) {
          return updated;
        }
      }
      return existing;
    }

    const displayName = registeredName || (user.email ? user.email.split('@')[0] : '');
    const attempts = [
      {
        id: user.id,
        fullname: displayName,
        phone: registeredPhone,
        balance: 0,
        totalrecharge: 0,
        invite_code: myInviteCode,
        referred_by: myReferredBy || null
      },
      {
        id: user.id,
        fullName: displayName,
        phone: registeredPhone,
        balance: 0,
        totalRecharge: 0,
        invite_code: myInviteCode,
        referred_by: myReferredBy || null
      },
      {
        id: user.id,
        fullname: displayName,
        phone: registeredPhone,
        balance: 0,
        totalrecharge: 0
      },
      {
        id: user.id,
        fullName: displayName,
        phone: registeredPhone,
        balance: 0,
        totalRecharge: 0
      }
    ];

    let lastErr = null;
    for (let i = 0; i < attempts.length; i++) {
      const { data: upserted, error: upsertErr } = await supabase
        .from('profiles')
        .upsert(attempts[i], { onConflict: 'id' })
        .select('*')
        .single();
      if (!upsertErr && upserted) {
        return upserted;
      }
      lastErr = upsertErr;
    }

    throw lastErr || new Error('Unable to initialize user profile.');
  }

  async function fetchProfileAndTransactions() {
    if (!state.user) return;
    // Immediately reflect auth user_metadata name & phone while DB loads
    state.profile = extractProfileFields(null, state.user);
    renderProfileUI();

    try {
      const profileData = await ensureProfileRow(state.user);
      state.profile = extractProfileFields(profileData, state.user);
      renderProfileUI();

      let txQuery = await supabase
        .from('transactions')
        .select('*')
        .eq('user_id', state.user.id)
        .order('id', { ascending: false });

      if (txQuery.error) {
        throw txQuery.error;
      }

      state.transactions = txQuery.data || [];
      renderProfileUI();
      renderTransactionsUI();
      renderRedeemHistoryUI();
      await autoCreditMidnightIncome(false);
      await fetchUserDepositRequests();
      await fetchTeamMembers();
      if (isAdminUser(state.user)) {
        fetchAdminDeposits();
      }
    } catch (err) {
      showAlert(err.message || 'Failed to load account data.', 'error');
    }
  }

  async function autoCreditMidnightIncome(notifyUser) {
    if (!state.user || state.busy || autoCreditingIncome) return false;
    const initialSummary = parsePurchasedProducts(state.transactions, new Date());
    if (initialSummary.collectable < 0.01) return false;

    autoCreditingIncome = true;
    try {
      const { data: freshTxs, error: txCheckErr } = await supabase
        .from('transactions')
        .select('*')
        .eq('user_id', state.user.id)
        .order('id', { ascending: false });

      if (txCheckErr) {
        return false;
      }

      const freshSummary = parsePurchasedProducts(freshTxs, new Date());
      const payout = freshSummary.collectable;
      if (payout < 0.01) {
        state.transactions = freshTxs || state.transactions;
        renderProfileUI();
        renderTransactionsUI();
        return false;
      }

      const { data: latestProfile, error: profErr } = await supabase
        .from('profiles')
        .select('balance')
        .eq('id', state.user.id)
        .single();

      if (profErr) {
        return false;
      }

      const currentBalance = Number(latestProfile.balance) || 0;
      const newBalance = Number((currentBalance + payout).toFixed(2));

      const { error: updateErr } = await supabase
        .from('profiles')
        .update({ balance: newBalance })
        .eq('id', state.user.id);

      if (updateErr) {
        return false;
      }

      const { data: insertedIncomeTx, error: insertTxErr } = await supabase
        .from('transactions')
        .insert({
          user_id: state.user.id,
          type: 'income',
          title: 'Daily Solar Income Credited (12:00 AM)',
          amount: payout
        })
        .select('*')
        .single();

      if (insertTxErr) {
        await supabase
          .from('profiles')
          .update({ balance: currentBalance })
          .eq('id', state.user.id);
        return false;
      }

      state.profile.balance = newBalance;
      state.transactions = [insertedIncomeTx].concat(freshTxs || []);
      renderProfileUI();
      renderTransactionsUI();

      if (notifyUser) {
        showAlert('12:00 AM daily solar income of ' + formatGHS(payout) + ' has been credited to your wallet balance!', 'success');
      }
      return true;
    } catch (_err) {
      return false;
    } finally {
      autoCreditingIncome = false;
    }
  }

  // Auth Handlers
  document.getElementById('go-to-register-btn').addEventListener('click', function () {
    showAuth('register');
  });

  document.getElementById('go-to-login-btn').addEventListener('click', function () {
    showAuth('login');
  });

  document.getElementById('confirm-back-login-btn').addEventListener('click', function () {
    showAuth('login');
  });

  document.getElementById('resend-confirm-btn').addEventListener('click', async function () {
    const btn = document.getElementById('resend-confirm-btn');
    const email = state.pendingEmail;
    if (!email) {
      showAlert('No pending email found. Please register or log in again.', 'error');
      return;
    }

    setButtonLoading(btn, true, 'Resend Verification Code');
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email
      });
      if (error) {
        throw error;
      }
      showAlert('Verification code resent to ' + email + '. Please check your inbox and spam folder.', 'success');
    } catch (err) {
      showAlert(err.message || 'Could not resend verification code. Please wait a moment and try again.', 'error');
    } finally {
      setButtonLoading(btn, false, 'Resend Verification Code');
    }
  });

  document.getElementById('verify-code-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const btn = document.getElementById('verify-code-submit-btn');
    const email = state.pendingEmail;
    const token = document.getElementById('verify-code-input').value.trim().replace(/\s+/g, '');

    if (!email) {
      showAlert('No pending account found. Please create an account or log in again.', 'error');
      showAuth('register');
      return;
    }
    if (!/^\d{6,8}$/.test(token)) {
      showAlert('Please enter the 6-digit verification code sent to ' + email + '.', 'error');
      return;
    }

    setButtonLoading(btn, true, 'Verify & Activate Account');
    try {
      let verifyRes = await supabase.auth.verifyOtp({
        email: email,
        token: token,
        type: 'signup'
      });

      if (verifyRes.error) {
        const fallbackRes = await supabase.auth.verifyOtp({
          email: email,
          token: token,
          type: 'email'
        });
        if (!fallbackRes.error) {
          verifyRes = fallbackRes;
        }
      }

      if (verifyRes.error) {
        throw verifyRes.error;
      }

      const data = verifyRes.data || {};
      if (data.user && data.session) {
        state.user = data.user;
        const fallbackMeta = state.pendingSignupMeta || {};
        state.pendingEmail = '';
        state.pendingSignupMeta = null;
        await ensureProfileRow(data.user, fallbackMeta);
        await fetchProfileAndTransactions();
        document.getElementById('verify-code-form').reset();
        showMainApp();
        showAlert('Account verified! Welcome to Nova Solar.', 'success');
      } else {
        state.pendingSignupMeta = null;
        document.getElementById('verify-code-form').reset();
        showAuth('login');
        showAlert('Verification code accepted! You can now log in with your email and password.', 'success');
      }
    } catch (err) {
      showAlert((err && err.message) || 'Invalid or expired verification code. Please check the code or tap Resend.', 'error');
    } finally {
      setButtonLoading(btn, false, 'Verify & Activate Account');
    }
  });

  document.getElementById('reg-captcha-refresh').addEventListener('click', function () {
    generateRegisterCaptcha();
    const captchaInput = document.getElementById('reg-captcha-input');
    if (captchaInput) {
      captchaInput.value = '';
      captchaInput.focus();
    }
  });

  document.getElementById('reg-captcha-canvas').addEventListener('click', function () {
    generateRegisterCaptcha();
    const captchaInput = document.getElementById('reg-captcha-input');
    if (captchaInput) {
      captchaInput.value = '';
      captchaInput.focus();
    }
  });

  document.getElementById('register-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const btn = document.getElementById('register-submit-btn');
    const fullName = document.getElementById('reg-fullname').value.trim();
    const rawPhone = document.getElementById('reg-phone').value.trim();
    const email = document.getElementById('reg-email').value.trim().toLowerCase();
    const password = document.getElementById('reg-password').value;
    const confirm = document.getElementById('reg-confirm').value;
    const referredBy = document.getElementById('reg-invite-code').value.trim().toUpperCase();
    const captchaInput = document.getElementById('reg-captcha-input');
    const enteredCaptcha = captchaInput ? captchaInput.value.trim().toUpperCase() : '';

    const cleanedPhone = sanitizePhone(rawPhone);
    if (!fullName) {
      showAlert('Please enter your full name.', 'error');
      return;
    }
    if (cleanedPhone.length < 7) {
      showAlert('Please enter a valid phone number.', 'error');
      return;
    }
    if (!isValidEmail(email)) {
      showAlert('Please enter a valid email address.', 'error');
      return;
    }
    if (password.length < 6) {
      showAlert('Password must be at least 6 characters.', 'error');
      return;
    }
    if (password !== confirm) {
      showAlert('Passwords do not match.', 'error');
      return;
    }
    if (!enteredCaptcha || enteredCaptcha !== state.registerCaptcha) {
      generateRegisterCaptcha();
      if (captchaInput) {
        captchaInput.value = '';
        captchaInput.focus();
      }
      showAlert('Incorrect verification code. Please enter the code shown in the image.', 'error');
      return;
    }

    setButtonLoading(btn, true, 'Create Account');

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email,
        password: password,
        options: {
          data: {
            fullName: fullName,
            full_name: fullName,
            phone: cleanedPhone,
            referred_by: referredBy
          }
        }
      });

      if (error) {
        throw error;
      }

      if (data.user) {
        if (data.session) {
          state.user = data.user;
          state.pendingEmail = '';
          state.pendingSignupMeta = null;
          await ensureProfileRow(data.user, { fullName: fullName, phone: cleanedPhone, referred_by: referredBy });
          await fetchProfileAndTransactions();
          document.getElementById('register-form').reset();
          generateRegisterCaptcha();
          showMainApp();
          showAlert('Account created successfully! Welcome to Nova Solar.', 'success');
        } else {
          // Fallback if email verification is still enabled on the auth server
          state.pendingEmail = email;
          state.pendingSignupMeta = { fullName: fullName, phone: cleanedPhone, referred_by: referredBy };
          document.getElementById('register-form').reset();
          generateRegisterCaptcha();
          showAuth('confirm', email);
          showAlert('A verification code has been sent to ' + email + '. Enter the code below to activate your account.', 'success', 'Enter Verification Code');
        }
      }
    } catch (err) {
      generateRegisterCaptcha();
      if (captchaInput) {
        captchaInput.value = '';
      }
      showAlert(err.message || 'Registration failed. Please try again.', 'error');
    } finally {
      setButtonLoading(btn, false, 'Create Account');
    }
  });

  document.getElementById('login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const btn = document.getElementById('login-submit-btn');
    const email = document.getElementById('login-email').value.trim().toLowerCase();
    const password = document.getElementById('login-password').value;

    if (!isValidEmail(email)) {
      showAlert('Please enter a valid email address.', 'error');
      return;
    }
    if (!password) {
      showAlert('Please enter your password.', 'error');
      return;
    }

    setButtonLoading(btn, true, 'Login');

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email,
        password: password
      });

      if (error) {
        throw error;
      }

      state.user = data.user;
      state.pendingEmail = '';
      state.pendingSignupMeta = null;
      await fetchProfileAndTransactions();
      document.getElementById('login-form').reset();
      showMainApp();
    } catch (err) {
      const msg = String((err && err.message) || '');
      if (msg.toLowerCase().includes('email not confirmed')) {
        state.pendingEmail = email;
        showAuth('confirm', email);
        showAlert('Your account needs verification. Enter the verification code sent to ' + email + ', or tap Resend Verification Code.', 'info', 'Verification Required');
      } else {
        showAlert(msg || 'Login failed. Check your email and password.', 'error');
      }
    } finally {
      setButtonLoading(btn, false, 'Login');
    }
  });

  // Navigation & Overlay Listeners
  document.querySelectorAll('.nav-tab').forEach(function (btn) {
    btn.addEventListener('click', function () {
      switchTab(btn.dataset.tab);
    });
  });

  document.querySelectorAll('[data-nav-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      switchTab(btn.dataset.navTab);
    });
  });

  document.getElementById('header-balance-btn').addEventListener('click', function () {
    switchTab('wallet');
  });

  document.querySelectorAll('[data-open-overlay]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const target = btn.dataset.openOverlay;
      openOverlay(target);
      if (target === 'invite') {
        renderInviteUI();
        fetchTeamMembers();
      }
    });
  });

  document.querySelectorAll('[data-close-overlay]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      closeOverlay(btn.dataset.closeOverlay);
    });
  });

  document.getElementById('contact-us-btn').addEventListener('click', function () {
    openOverlay('contact');
  });

  document.getElementById('refresh-wallet-btn').addEventListener('click', async function () {
    await fetchProfileAndTransactions();
  });

  // Copy MoMo Number
  async function copyText(text, labelEl) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const temp = document.createElement('textarea');
        temp.value = text;
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      if (labelEl) {
        const orig = labelEl.textContent;
        labelEl.textContent = 'Copied!';
        setTimeout(function () { labelEl.textContent = orig; }, 1600);
      } else {
        showAlert('Mobile number ' + text + ' copied to clipboard.', 'success');
      }
    } catch (err) {
      showAlert('Unable to copy automatically. Number: ' + text, 'info');
    }
  }

  document.getElementById('copy-momo-btn').addEventListener('click', function () {
    copyText('0203885401', document.getElementById('copy-momo-label'));
  });

  document.getElementById('copy-support-btn').addEventListener('click', function () {
    copyText('@novasolar02', document.getElementById('copy-support-btn'));
  });

  // Invite and Earn Listeners
  document.querySelectorAll('.invite-level-tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      state.inviteLevel = tab.dataset.inviteLevel || 'B';
      renderInviteUI();
    });
  });

  document.getElementById('copy-invite-link-btn').addEventListener('click', function () {
    copyText(getInviteLink(), document.getElementById('copy-invite-link-btn'));
  });

  document.getElementById('copy-invite-code-btn').addEventListener('click', function () {
    const code = state.profile.inviteCode || (state.user ? deriveInviteCode(state.user.id) : '');
    copyText(code, document.getElementById('copy-invite-code-btn'));
  });

  const qrModal = document.getElementById('qr-modal');
  document.getElementById('view-invite-qr-btn').addEventListener('click', function () {
    const link = getInviteLink();
    const code = state.profile.inviteCode || (state.user ? deriveInviteCode(state.user.id) : '');
    const container = document.getElementById('qr-code-container');
    document.getElementById('qr-code-label').textContent = code;

    if (typeof window.qrcode === 'function') {
      const qr = window.qrcode(0, 'M');
      qr.addData(link);
      qr.make();
      container.innerHTML = qr.createSvgTag(6, 2);
    } else {
      container.innerHTML = '<div style="font-size: 0.78rem; color: var(--text-muted); padding: 12px; word-break: break-all;">' + escapeHtml(link) + '</div>';
    }
    qrModal.classList.remove('hidden');
  });

  document.getElementById('qr-close-btn').addEventListener('click', function () {
    qrModal.classList.add('hidden');
  });

  qrModal.addEventListener('click', function (e) {
    if (e.target === qrModal) {
      qrModal.classList.add('hidden');
    }
  });

  // Purchase VIP Package (Max 2 purchases per VIP level)
  document.getElementById('vip-packages-list').addEventListener('click', async function (e) {
    const btn = e.target.closest('.purchase-pkg-btn');
    if (!btn || btn.disabled || state.busy) return;

    const pkgId = Number(btn.dataset.pkgId);
    const pkg = VIP_PACKAGES.find(function (p) { return p.id === pkgId; });
    if (!pkg || !state.user) return;

    const originalBtnText = btn.textContent || 'Purchase Now';
    state.busy = true;
    setButtonLoading(btn, true, originalBtnText);

    try {
      if (pkg.id === 2) {
        await fetchTeamMembers();
      }
      const lockState = getVipLockState(pkg.id, getDirectInviteCount());
      if (lockState.locked) {
        renderPackages();
        showAlert(lockState.note, 'error');
        return;
      }

      const { data: freshTxs, error: txCheckErr } = await supabase
        .from('transactions')
        .select('id, type, title, amount, created_at')
        .eq('user_id', state.user.id);

      if (txCheckErr) {
        throw txCheckErr;
      }

      const existingCount = getVipPurchaseCount(pkg.id, freshTxs || []);
      if (existingCount >= VIP_MAX_PURCHASES_PER_LEVEL) {
        state.transactions = freshTxs || state.transactions;
        renderPackages();
        showAlert(
          'Purchase limit reached. You can purchase ' + pkg.name + ' a maximum of ' + VIP_MAX_PURCHASES_PER_LEVEL + ' times.',
          'error'
        );
        return;
      }

      const { data: latestProfile, error: fetchErr } = await supabase
        .from('profiles')
        .select('balance')
        .eq('id', state.user.id)
        .single();

      if (fetchErr) {
        throw fetchErr;
      }

      const currentBalance = Number(latestProfile.balance) || 0;
      if (currentBalance < pkg.price) {
        showAlert(
          'Insufficient balance. You need ' + formatGHS(pkg.price) + ' to purchase ' + pkg.name + ', but your available balance is ' + formatGHS(currentBalance) + '.',
          'error'
        );
        return;
      }

      const newBalance = Number((currentBalance - pkg.price).toFixed(2));
      const { error: updateErr } = await supabase
        .from('profiles')
        .update({ balance: newBalance })
        .eq('id', state.user.id);

      if (updateErr) {
        throw updateErr;
      }

      const { error: txErr } = await supabase
        .from('transactions')
        .insert({
          user_id: state.user.id,
          type: 'purchase',
          title: 'Purchased ' + pkg.name + ' (' + pkg.period + ' Days)',
          amount: pkg.price
        });

      if (txErr) {
        throw txErr;
      }

      await fetchProfileAndTransactions();
      showAlert(
        'Congratulations! You have purchased ' + pkg.name + ' for ' + formatGHS(pkg.price) + '. Daily yield: ' + formatGHS(pkg.daily) + '. View your active product at the top of the Products tab.',
        'success'
      );
    } catch (err) {
      showAlert(err.message || 'Purchase failed. Please try again.', 'error');
    } finally {
      state.busy = false;
      setButtonLoading(btn, false, originalBtnText);
      renderPackages();
    }
  });

  // Recharge Submit (Creates Pending Deposit Request for Admin Verification)
  document.getElementById('recharge-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!state.user || state.busy) return;

    const btn = document.getElementById('recharge-submit-btn');
    const amount = Number(document.getElementById('recharge-amount').value);
    const senderMomo = document.getElementById('recharge-sender-phone').value.trim();
    const txId = document.getElementById('recharge-txid').value.trim().toUpperCase();

    if (!Number.isFinite(amount) || amount < 100) {
      showAlert('Minimum deposit is 100 GHS.', 'error');
      return;
    }
    if (!txId || txId.length < 4) {
      showAlert('Please enter your valid MoMo Transaction ID.', 'error');
      return;
    }

    state.busy = true;
    setButtonLoading(btn, true, 'Submit Deposit for Verification');

    try {
      const payload = {
        user_id: state.user.id,
        user_name: state.profile.fullName || (state.user.user_metadata && state.user.user_metadata.fullName) || '',
        user_phone: state.profile.phone || (state.user.user_metadata && state.user.user_metadata.phone) || '',
        sender_momo: senderMomo || state.profile.phone || '',
        tx_id: txId,
        amount: Number(amount.toFixed(2)),
        status: 'pending'
      };

      const { error } = await supabase
        .from('deposit_requests')
        .insert(payload);

      if (error) {
        if (isMissingDepositSchemaError(error)) {
          showAlert(
            isAdminUser(state.user)
              ? 'Please open Profile > Deposit Approvals and run the one-time SQL setup in Supabase first.'
              : 'Deposit verification is being finalized. Please try again shortly or contact support.',
            'error'
          );
          return;
        }
        if (String(error.code) === '23505') {
          showAlert('This MoMo Transaction ID has already been submitted. Each payment ID can only be used once.', 'error');
          return;
        }
        throw error;
      }

      await fetchUserDepositRequests();
      document.getElementById('recharge-form').reset();
      showAlert(
        'Deposit request submitted! Your ' + formatGHS(payload.amount) + ' payment (ID: ' + txId + ') is pending verification and will be credited once confirmed.',
        'success',
        'Pending Verification'
      );
    } catch (err) {
      showAlert(err.message || 'Failed to submit deposit request. Please try again.', 'error');
    } finally {
      state.busy = false;
      setButtonLoading(btn, false, 'Submit Deposit for Verification');
    }
  });

  // Admin Deposit Approvals Handlers
  document.getElementById('copy-deposit-sql-btn').addEventListener('click', function () {
    copyText(DEPOSIT_SQL_SETUP, 'Supabase deposit SQL setup');
  });

  document.getElementById('retry-admin-deposits-btn').addEventListener('click', function () {
    fetchAdminDeposits();
  });

  document.querySelectorAll('.admin-filter-btn').forEach(function (tabBtn) {
    tabBtn.addEventListener('click', function () {
      state.adminDepositFilter = tabBtn.getAttribute('data-deposit-filter') || 'pending';
      document.querySelectorAll('.admin-filter-btn').forEach(function (b) {
        b.classList.toggle('active', b === tabBtn);
      });
      renderAdminDepositsUI();
    });
  });

  document.getElementById('admin-deposit-list').addEventListener('click', async function (e) {
    const copyBtn = e.target.closest('[data-copy-txid]');
    if (copyBtn) {
      copyText(copyBtn.getAttribute('data-copy-txid'), 'Transaction ID');
      return;
    }

    const actionBtn = e.target.closest('[data-deposit-action]');
    if (!actionBtn || state.busy || !isAdminUser(state.user)) return;

    const reqId = actionBtn.getAttribute('data-deposit-id');
    const action = actionBtn.getAttribute('data-deposit-action');
    if (!reqId || (action !== 'approve' && action !== 'reject')) return;

    let approvedAmount = null;
    if (action === 'approve') {
      const amtInput = document.getElementById('confirm-amt-' + reqId);
      approvedAmount = amtInput ? Number(amtInput.value) : NaN;
      if (!Number.isFinite(approvedAmount) || approvedAmount <= 0) {
        showAlert('Please enter a valid confirmed GHS amount greater than 0.', 'error');
        return;
      }
    }

    state.busy = true;
    const originalLabel = actionBtn.textContent;
    setButtonLoading(actionBtn, true, originalLabel);

    try {
      const { data: rpcResult, error: rpcError } = await supabase.rpc('review_deposit_request', {
        p_request_id: reqId,
        p_action: action,
        p_approved_amount: action === 'approve' ? Number(approvedAmount.toFixed(2)) : null,
        p_note: action === 'reject' ? 'MoMo receipt not found' : null
      });

      if (rpcError) {
        throw rpcError;
      }
      if (!rpcResult || !rpcResult.ok) {
        showAlert((rpcResult && rpcResult.message) || 'Unable to process deposit request.', 'error');
        return;
      }

      await fetchProfileAndTransactions();
      await fetchAdminDeposits();
      showAlert(rpcResult.message || 'Deposit updated.', 'success');
    } catch (err) {
      showAlert(err.message || 'Failed to update deposit request.', 'error');
    } finally {
      state.busy = false;
      setButtonLoading(actionBtn, false, originalLabel);
    }
  });

  // Withdraw Live Fee Breakdown
  document.getElementById('withdraw-amount').addEventListener('input', function () {
    renderWithdrawSummaryUI();
  });

  // Withdraw Submit (Min 20 GHS, 10% Fee, Max 2 Withdrawals/Day)
  document.getElementById('withdraw-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!state.user || state.busy) return;

    const btn = document.getElementById('withdraw-submit-btn');
    const amount = Number(document.getElementById('withdraw-amount').value);

    if (!Number.isFinite(amount) || amount < WITHDRAW_MIN_GHS) {
      showAlert('Minimum withdrawal amount is ' + WITHDRAW_MIN_GHS + ' GHS.', 'error');
      return;
    }

    state.busy = true;
    setButtonLoading(btn, true, 'Confirm Withdrawal');

    try {
      // Fresh daily limit check against Supabase transactions & user_metadata
      const { data: withdrawTxs, error: txCheckErr } = await supabase
        .from('transactions')
        .select('*')
        .eq('user_id', state.user.id)
        .eq('type', 'withdraw');

      if (txCheckErr) {
        throw txCheckErr;
      }

      const usedToday = getTodayWithdrawCount(withdrawTxs, state.user);
      if (usedToday >= WITHDRAW_MAX_PER_DAY) {
        renderWithdrawSummaryUI();
        showAlert('Daily withdrawal limit reached. You can withdraw a maximum of ' + WITHDRAW_MAX_PER_DAY + ' times per day.', 'error');
        return;
      }

      const { data: latestProfile, error: fetchErr } = await supabase
        .from('profiles')
        .select('balance')
        .eq('id', state.user.id)
        .single();

      if (fetchErr) {
        throw fetchErr;
      }

      const currentBalance = Number(latestProfile.balance) || 0;
      const grossAmount = Number(amount.toFixed(2));
      if (currentBalance < grossAmount) {
        showAlert(
          'Insufficient balance. Your available balance is ' + formatGHS(currentBalance) + '.',
          'error'
        );
        return;
      }

      const feeAmount = Number((grossAmount * WITHDRAW_FEE_RATE).toFixed(2));
      const netPayout = Number((grossAmount - feeAmount).toFixed(2));
      const newBalance = Number((currentBalance - grossAmount).toFixed(2));

      const { error: updateErr } = await supabase
        .from('profiles')
        .update({ balance: newBalance })
        .eq('id', state.user.id);

      if (updateErr) {
        throw updateErr;
      }

      const { error: txErr } = await supabase
        .from('transactions')
        .insert({
          user_id: state.user.id,
          type: 'withdraw',
          title: 'Wallet Withdrawal (Net: ' + formatGHS(netPayout) + ', 10% Fee: ' + formatGHS(feeAmount) + ')',
          amount: grossAmount
        });

      if (txErr) {
        await supabase
          .from('profiles')
          .update({ balance: currentBalance })
          .eq('id', state.user.id);
        throw txErr;
      }

      const todayKey = getLocalDateKey(new Date());
      const { data: userUpdateData } = await supabase.auth.updateUser({
        data: {
          withdraw_log: {
            date: todayKey,
            count: usedToday + 1
          }
        }
      });
      if (userUpdateData && userUpdateData.user) {
        state.user = userUpdateData.user;
      }

      await fetchProfileAndTransactions();
      document.getElementById('withdraw-form').reset();
      renderWithdrawSummaryUI();
      closeOverlay('withdraw');
      showAlert(
        'Withdrawal of ' + formatGHS(grossAmount) + ' processed! 10% fee: ' + formatGHS(feeAmount) + ' · Net payout: ' + formatGHS(netPayout) + '.',
        'success'
      );
    } catch (err) {
      showAlert(err.message || 'Withdrawal failed. Please try again.', 'error');
    } finally {
      state.busy = false;
      setButtonLoading(btn, false, 'Confirm Withdrawal');
      renderWithdrawSummaryUI();
    }
  });

  // Admin Promo Code Generator Handlers
  document.getElementById('admin-promo-mode-select').addEventListener('change', syncAdminPromoModeUI);
  syncAdminPromoModeUI();

  document.getElementById('admin-generate-code-btn').addEventListener('click', function () {
    const mode = document.getElementById('admin-promo-mode-select').value;
    const prefix = mode === 'range'
      ? 'NOVA'
      : 'NOVA' + (Number(document.getElementById('admin-promo-amount-input').value) > 0 ? Math.round(Number(document.getElementById('admin-promo-amount-input').value)) : '');
    document.getElementById('admin-promo-code-input').value = generateRandomPromoCode(prefix);
  });

  document.getElementById('copy-promo-sql-btn').addEventListener('click', function () {
    copyText(PROMO_SQL_SETUP, 'Supabase SQL setup');
  });

  document.getElementById('retry-admin-promos-btn').addEventListener('click', function () {
    fetchAdminPromoCodes();
  });

  document.getElementById('refresh-admin-promos-btn').addEventListener('click', function () {
    fetchAdminPromoCodes();
  });

  document.getElementById('admin-promo-list').addEventListener('click', async function (e) {
    const copyBtn = e.target.closest('[data-copy-promo]');
    if (copyBtn) {
      copyText(copyBtn.getAttribute('data-copy-promo'), 'Promo code');
      return;
    }

    const toggleBtn = e.target.closest('[data-toggle-promo-id]');
    if (toggleBtn && isAdminUser(state.user)) {
      const promoId = toggleBtn.getAttribute('data-toggle-promo-id');
      const currentlyActive = toggleBtn.getAttribute('data-toggle-promo-active') === 'true';
      try {
        const { error } = await supabase
          .from('promo_codes')
          .update({ is_active: !currentlyActive })
          .eq('id', promoId);
        if (error) throw error;
        await fetchAdminPromoCodes();
      } catch (err) {
        showAlert(err.message || 'Failed to update promo code status.', 'error');
      }
    }
  });

  document.getElementById('admin-promo-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!state.user || state.busy || !isAdminUser(state.user)) return;

    const btn = document.getElementById('admin-promo-submit-btn');
    const mode = document.getElementById('admin-promo-mode-select').value;
    const baseCode = document.getElementById('admin-promo-code-input').value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const fixedAmount = Number(document.getElementById('admin-promo-amount-input').value);
    const minAmount = Number(document.getElementById('admin-promo-min-input').value);
    const maxAmount = Number(document.getElementById('admin-promo-max-input').value);
    const maxUsesRaw = document.getElementById('admin-promo-max-uses-input').value.trim();
    const maxUsesNum = maxUsesRaw === '' ? 0 : parseInt(maxUsesRaw, 10);
    const batchCount = parseInt(document.getElementById('admin-promo-batch-input').value, 10) || 1;
    const expiresRaw = document.getElementById('admin-promo-expires-input').value;

    if (!baseCode || baseCode.length < 3) {
      showAlert('Please enter a valid promo code (at least 3 letters/numbers).', 'error');
      return;
    }
    if (mode === 'fixed') {
      if (!Number.isFinite(fixedAmount) || fixedAmount <= 0) {
        showAlert('Please enter a reward amount greater than 0 GHS.', 'error');
        return;
      }
    } else {
      if (!Number.isFinite(minAmount) || minAmount <= 0 || !Number.isFinite(maxAmount) || maxAmount < minAmount) {
        showAlert('Please enter a valid Min and Max GHS range (Max must be greater than or equal to Min).', 'error');
        return;
      }
    }
    if (Number.isNaN(maxUsesNum) || maxUsesNum < 0) {
      showAlert('Max claims must be 0 (unlimited) or a positive whole number.', 'error');
      return;
    }
    if (batchCount < 1 || batchCount > 50) {
      showAlert('You can generate between 1 and 50 codes at a time.', 'error');
      return;
    }

    state.busy = true;
    setButtonLoading(btn, true, 'Create Promo Code');

    try {
      const rowsToInsert = [];
      const expiresIso = expiresRaw ? new Date(expiresRaw).toISOString() : null;
      const resolvedMaxUses = maxUsesNum === 0 ? null : maxUsesNum;

      if (batchCount === 1) {
        if (mode === 'fixed') {
          rowsToInsert.push({
            code: baseCode,
            amount: Number(fixedAmount.toFixed(2)),
            max_amount: null,
            max_uses: resolvedMaxUses,
            is_active: true,
            expires_at: expiresIso,
            created_by: state.user.id
          });
        } else {
          const minRounded = Number(minAmount.toFixed(2));
          const maxRounded = Number(maxAmount.toFixed(2));
          rowsToInsert.push({
            code: baseCode,
            amount: minRounded,
            max_amount: maxRounded > minRounded ? maxRounded : null,
            max_uses: resolvedMaxUses,
            is_active: true,
            expires_at: expiresIso,
            created_by: state.user.id
          });
        }
      } else {
        const usedGenerated = new Set();
        for (let i = 0; i < batchCount; i++) {
          let genCode = '';
          do {
            genCode = generateRandomPromoCode(baseCode);
          } while (usedGenerated.has(genCode));
          usedGenerated.add(genCode);

          const rowAmount = mode === 'fixed'
            ? Number(fixedAmount.toFixed(2))
            : pickRandomDecimalInRange(minAmount, maxAmount);

          rowsToInsert.push({
            code: genCode,
            amount: rowAmount,
            max_amount: null,
            max_uses: resolvedMaxUses,
            is_active: true,
            expires_at: expiresIso,
            created_by: state.user.id
          });
        }
      }

      const { error } = await supabase
        .from('promo_codes')
        .insert(rowsToInsert);

      if (error) {
        if (isMissingPromoSchemaError(error)) {
          document.getElementById('admin-sql-setup-card').classList.remove('hidden');
          showAlert('Please run the updated SQL setup in your Supabase SQL Editor first.', 'error');
          return;
        }
        if (String(error.code) === '23505') {
          showAlert('One of those promo codes already exists. Please use a different code or prefix.', 'error');
          return;
        }
        throw error;
      }

      document.getElementById('admin-promo-form').reset();
      document.getElementById('admin-promo-mode-select').value = mode;
      document.getElementById('admin-promo-amount-input').value = '50';
      document.getElementById('admin-promo-min-input').value = '1.00';
      document.getElementById('admin-promo-max-input').value = '2.50';
      document.getElementById('admin-promo-max-uses-input').value = '1';
      document.getElementById('admin-promo-batch-input').value = '1';
      syncAdminPromoModeUI();
      await fetchAdminPromoCodes();

      if (batchCount === 1) {
        const created = rowsToInsert[0];
        const rewardDesc = created.max_amount
          ? (created.amount.toFixed(2) + ' – ' + created.max_amount.toFixed(2) + ' GHS')
          : formatGHS(created.amount);
        showAlert('Promo code ' + created.code + ' (' + rewardDesc + ') created!', 'success');
      } else {
        showAlert(batchCount + ' unique promo codes created!', 'success');
      }
    } catch (err) {
      showAlert(err.message || 'Failed to create promo code.', 'error');
    } finally {
      state.busy = false;
      setButtonLoading(btn, false, 'Create Promo Code');
    }
  });

  // Redeem Code Submit
  document.getElementById('redeem-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!state.user || state.busy) return;

    const btn = document.getElementById('redeem-submit-btn');
    const code = document.getElementById('redeem-code-input').value.trim().toUpperCase();

    if (!code) {
      showAlert('Please enter a promo code.', 'error');
      return;
    }

    state.busy = true;
    setButtonLoading(btn, true, 'Redeem Now');

    try {
      // Primary path: atomic server-side Supabase RPC (supports dynamic codes + strict 1-claim-per-user lock)
      const { data: rpcResult, error: rpcError } = await supabase.rpc('redeem_promo_code', {
        p_code: code
      });

      if (!rpcError && rpcResult) {
        if (!rpcResult.ok) {
          showAlert(rpcResult.message || 'Unable to redeem promo code.', 'error');
          return;
        }

        const metaClaimed = getClaimedPromoCodes(state.transactions, state.user);
        metaClaimed.add(code);
        const { data: userUpdateData } = await supabase.auth.updateUser({
          data: { redeemed_codes: Array.from(metaClaimed) }
        });
        if (userUpdateData && userUpdateData.user) {
          state.user = userUpdateData.user;
        }

        await fetchProfileAndTransactions();
        document.getElementById('redeem-form').reset();
        closeOverlay('redeem');
        showAlert(rpcResult.message || ('Code ' + code + ' redeemed!'), 'success');
        return;
      }

      // If RPC is not yet installed in Supabase, fall back cleanly to built-in codes
      if (rpcError && !isMissingPromoSchemaError(rpcError)) {
        throw rpcError;
      }

      const promo = PROMO_CODES[code];
      if (!promo) {
        showAlert('Invalid or expired redemption code. Please check the code and try again.', 'error');
        return;
      }

      const { data: existingRedemptions, error: checkErr } = await supabase
        .from('transactions')
        .select('id, type, title')
        .eq('user_id', state.user.id)
        .eq('type', 'redeem');

      if (checkErr) {
        throw checkErr;
      }

      const claimedSet = getClaimedPromoCodes(existingRedemptions, state.user);
      if (claimedSet.has(code)) {
        showAlert('You have already claimed code ' + code + '. Each promo code can only be redeemed once per account.', 'error');
        return;
      }

      const rewardAmount = promo.amount;

      const { data: insertedTx, error: txErr } = await supabase
        .from('transactions')
        .insert({
          user_id: state.user.id,
          type: 'redeem',
          title: 'Redeemed Code: ' + code,
          amount: rewardAmount
        })
        .select('id')
        .maybeSingle();

      if (txErr) {
        throw txErr;
      }

      const { data: latestProfile, error: fetchErr } = await supabase
        .from('profiles')
        .select('balance')
        .eq('id', state.user.id)
        .single();

      if (fetchErr) {
        if (insertedTx && insertedTx.id) {
          await supabase.from('transactions').delete().eq('id', insertedTx.id).eq('user_id', state.user.id);
        }
        throw fetchErr;
      }

      const newBalance = Number(((Number(latestProfile.balance) || 0) + rewardAmount).toFixed(2));
      const { error: updateErr } = await supabase
        .from('profiles')
        .update({ balance: newBalance })
        .eq('id', state.user.id);

      if (updateErr) {
        if (insertedTx && insertedTx.id) {
          await supabase.from('transactions').delete().eq('id', insertedTx.id).eq('user_id', state.user.id);
        }
        throw updateErr;
      }

      claimedSet.add(code);
      const { data: userUpdateData } = await supabase.auth.updateUser({
        data: { redeemed_codes: Array.from(claimedSet) }
      });
      if (userUpdateData && userUpdateData.user) {
        state.user = userUpdateData.user;
      }

      await fetchProfileAndTransactions();
      document.getElementById('redeem-form').reset();
      closeOverlay('redeem');
      showAlert('Code ' + code + ' redeemed! ' + formatGHS(rewardAmount) + ' has been added to your balance.', 'success');
    } catch (err) {
      showAlert(err.message || 'Failed to redeem code. Please try again.', 'error');
    } finally {
      state.busy = false;
      setButtonLoading(btn, false, 'Redeem Now');
    }
  });

  // Logout
  document.getElementById('logout-btn').addEventListener('click', async function () {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        throw error;
      }
      stopMidnightCountdownTimer();
      state.user = null;
      state.profile = { id: '', fullName: '', phone: '', balance: 0, totalRecharge: 0, inviteCode: '', referredBy: '' };
      state.transactions = [];
      state.depositRequests = [];
      state.adminDeposits = [];
      state.adminDepositFilter = 'pending';
      state.teamMembers = { B: [], C: [], D: [] };
      state.inviteLevel = 'B';
      renderPackages();
      state.activeTab = 'home';
      document.getElementById('qr-modal').classList.add('hidden');
      closeAllOverlays();
      showAuth('login');
    } catch (err) {
      showAlert(err.message || 'Failed to log out.', 'error');
    }
  });

  // Boot, Email Confirmation Callback & Session Check
  supabase.auth.onAuthStateChange(async function (event, session) {
    if (event === 'SIGNED_IN' && session && session.user) {
      const isNewUserLogin = !state.user || state.user.id !== session.user.id;
      state.user = session.user;
      if (isNewUserLogin) {
        await fetchProfileAndTransactions();
        showMainApp();
        if (window.location.hash.includes('access_token') || window.location.search.includes('code=')) {
          window.history.replaceState({}, document.title, window.location.pathname);
          showAlert('Account verified! Welcome to Nova Solar.', 'success');
        }
      }
    } else if (event === 'SIGNED_OUT') {
      state.user = null;
    }
  });

  async function initApp() {
    renderPackages();
    try {
      // Capture ?ref= invitation code if present
      const searchParams = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const refCode = searchParams.get('ref');
      if (refCode) {
        safeStorage.setItem('novasolar_ref', refCode.trim().toUpperCase());
      }
      const storedRef = safeStorage.getItem('novasolar_ref') || '';
      const regInviteInput = document.getElementById('reg-invite-code');
      if (regInviteInput && storedRef && !regInviteInput.value) {
        regInviteInput.value = storedRef;
      }

      // Surface any error returned by verification callback
      const urlErrorDesc = searchParams.get('error_description') || hashParams.get('error_description');
      if (urlErrorDesc) {
        window.history.replaceState({}, document.title, window.location.pathname);
        showAuth('login');
        showAlert(urlErrorDesc.replace(/\+/g, ' '), 'error', 'Verification Error');
        return;
      }

      const { data, error } = await supabase.auth.getSession();
      if (error) {
        throw error;
      }

      if (data && data.session && data.session.user) {
        const alreadyLoaded = state.user && state.user.id === data.session.user.id;
        state.user = data.session.user;
        if (!alreadyLoaded) {
          await fetchProfileAndTransactions();
          showMainApp();
        }
        if (window.location.hash.includes('access_token') || window.location.search.includes('code=')) {
          window.history.replaceState({}, document.title, window.location.pathname);
          showAlert('Account verified! Welcome to Nova Solar.', 'success');
        }
      } else {
        showAuth(refCode ? 'register' : 'login');
      }
    } catch (err) {
      showAuth('login');
      showAlert(err.message || 'Unable to verify session.', 'error');
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && state.user) {
      fetchTeamMembers();
    }
  });

  initApp();
})();
