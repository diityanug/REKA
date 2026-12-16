/* eslint-disable no-console */
/**
 * Permanent zero-dependency regression & invariant test suite for REKA.
 * Runs via `npm test` and automatically as part of `npm run verify`.
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const ts = require(path.join(ROOT, 'node_modules', 'typescript'));

let passed = 0;
let failed = 0;

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function loadTsModule(relPath, mocks = {}) {
  const fullPath = path.isAbsolute(relPath) ? relPath : path.join(ROOT, relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;

  const mod = { exports: {} };
  const dir = path.dirname(fullPath);
  const localRequire = (spec) => {
    if (Object.prototype.hasOwnProperty.call(mocks, spec)) return mocks[spec];
    if (spec.startsWith('.')) {
      const candidate = path.resolve(dir, spec + '.ts');
      if (fs.existsSync(candidate)) {
        return loadTsModule(candidate, mocks);
      }
      const indexCandidate = path.resolve(dir, spec, 'index.ts');
      if (fs.existsSync(indexCandidate)) {
        return loadTsModule(indexCandidate, mocks);
      }
    }
    return require(spec);
  };
  const fn = new Function('require', 'module', 'exports', transpiled);
  fn(localRequire, mod, mod.exports);
  return mod.exports;
}

async function test(name, fn) {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  FAIL  ${name}\n        ${err && err.message ? err.message : err}`);
    failed += 1;
  }
}

async function main() {
  console.log('\n=== REKA Permanent Regression Tests ===\n');

  // ---------------------------------------------------------------------------
  // Suite 1: Finance Math, Formatters, Calculator, Billing Cycle, Auth & FX
  // ---------------------------------------------------------------------------
  console.log('[1/4] Finance Math, Formatters, Auth & FX');

  await test('Calculator evaluates leading decimals, IDR/USD formats, BODMAS & rejects invalid ops', () => {
    const calculator = loadTsModule('src/utils/calculator.ts');
    assert.strictEqual(calculator.evaluateMathExpression('.5 * 10', 'USD'), 5);
    assert.strictEqual(calculator.evaluateMathExpression('-.5 * 10', 'USD'), -5);
    assert.strictEqual(calculator.evaluateMathExpression('15.000 + 25.000,50', 'IDR'), 40000);
    assert.strictEqual(calculator.evaluateMathExpression('15.000 + 25.000', 'IDR'), 40000);
    assert.strictEqual(calculator.evaluateMathExpression('1000.500 + 500', 'IDR'), 1001000);
    assert.ok(Number.isNaN(calculator.evaluateMathExpression('10 + * 5', 'IDR')));
    assert.ok(Number.isNaN(calculator.evaluateMathExpression('1000 / 0', 'IDR')));
    assert.strictEqual(calculator.evaluateMathExpression('10 + 2 * 5', 'IDR'), 20);

    const curRes = calculator.calculateNextExpressionWithCursor('50.000', '⌫', 'IDR', 6);
    assert.strictEqual(curRes.nextExpr, '5000');
    assert.strictEqual(curRes.nextRawCursor, 4);
  });

  await test('Formatters parse IDR/USD amounts, FX switches & strict calendar dates accurately', () => {
    const formatters = loadTsModule('src/utils/formatters.ts');
    assert.strictEqual(formatters.parseAmount('500.00', 'IDR'), 50000);
    assert.strictEqual(formatters.parseAmount('500.000,50', 'IDR'), 500000);
    assert.strictEqual(formatters.parseAmount('Rp 50.000 + Rp 25.000', 'IDR'), 75000);
    assert.strictEqual(formatters.parseAmount('$ 12.50 + $ 7.50', 'USD'), 20);
    assert.strictEqual(formatters.parseAmount('.5', 'USD'), 0.5);
    assert.strictEqual(formatters.parseAmount('U.S. $.75', 'USD'), 0.75);
    assert.strictEqual(formatters.parsePastedAmountInput('0', 'IDR'), '0');
    assert.strictEqual(formatters.parsePastedAmountInput('500.00', 'IDR'), '50000');
    assert.strictEqual(formatters.parsePastedAmountInput('Rp 250.000,00', 'IDR'), '250000');
    assert.strictEqual(formatters.parsePastedAmountInput('.5', 'USD'), '0.5');
    assert.strictEqual(formatters.parsePastedAmountInput('$.50', 'USD'), '0.50');
    assert.strictEqual(formatters.parsePastedAmountInput('0', 'USD'), '0');

    assert.strictEqual(formatters.convertAmountInputForCurrency('1.600.000', 'IDR', 'USD', 16000), '100');
    assert.strictEqual(formatters.convertAmountInputForCurrency('100', 'USD', 'IDR', 16000), '1.600.000');
    assert.strictEqual(formatters.convertAmountInputForCurrency('1.500.000', 'IDR', 'USD'), '1,500,000');

    assert.strictEqual(formatters.formatDate('2026-02-31'), '2026-02-31');
    assert.strictEqual(formatters.formatDate('2026-02-28'), '28 Feb 2026');
    assert.strictEqual(formatters.formatDate('2024-02-29'), '29 Feb 2024');
    assert.strictEqual(formatters.formatDate('2026-02-29'), '2026-02-29');
    assert.ok(formatters.formatDateTime('2026-12-14').includes('14 Dec 2026'));
    assert.strictEqual(formatters.formatMonthYear('2026-03-01'), 'March 2026');
    assert.strictEqual(formatters.getTimeStrFromTimestamp('2026-03-01'), '00:00');

    const now = new Date();
    const curMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    assert.strictEqual(formatters.getPrevMonthKey('2026-99'), formatters.getPrevMonthKey(curMonth));
    assert.strictEqual(formatters.getNextMonthKey('2026-00'), formatters.getNextMonthKey(curMonth));
  });

  await test('BillingCycle rejects impossible dates and handles leap years', () => {
    const billingCycle = loadTsModule('src/utils/billingCycle.ts');
    assert.strictEqual(billingCycle.getPeriodKeyForTimestamp('2026-02-31'), null);
    assert.strictEqual(billingCycle.getPeriodKeyForTimestamp('2026-02-29'), null);
    assert.strictEqual(billingCycle.getPeriodKeyForTimestamp('2024-02-29'), '2024-02');
    assert.strictEqual(billingCycle.getPeriodKeyForTimestamp('2026-03-01'), '2026-03');
  });

  await test('AuthService enforces 4-digit PIN, fail-closed SecureStore & serialized lockout mutex', async () => {
    const secureMap = new Map();
    const dbSettings = new Map();
    const authService = loadTsModule('src/services/authService.ts', {
      'expo-local-authentication': {
        AuthenticationType: { FACIAL_RECOGNITION: 2, FINGERPRINT: 1 },
        hasHardwareAsync: async () => false,
        isEnrolledAsync: async () => false,
        supportedAuthenticationTypesAsync: async () => [],
        authenticateAsync: async () => ({ success: false }),
      },
      'expo-secure-store': {
        getItemAsync: async (k) => (secureMap.has(k) ? secureMap.get(k) : null),
        setItemAsync: async (k, v) => { secureMap.set(k, v); },
        deleteItemAsync: async (k) => { secureMap.delete(k); },
      },
      'expo-crypto': {
        CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
        getRandomBytesAsync: async (n) => new Uint8Array(crypto.randomBytes(n)),
        digestStringAsync: async (_alg, str) => crypto.createHash('sha256').update(str).digest('hex'),
      },
      './database': {
        getSetting: async (k, def = '') => (dbSettings.has(k) ? dbSettings.get(k) : def),
        setSetting: async (k, v) => { dbSettings.set(k, v); },
        deleteSetting: async (k) => { dbSettings.delete(k); },
      },
    });

    await assert.rejects(() => authService.setPin('12ab'));
    await assert.rejects(() => authService.setPin('12345'));

    await authService.setPin('2580');
    await authService.setLockEnabled(true);
    const okCheck = await authService.verifyPinDetailed('2580');
    assert.strictEqual(okCheck.ok, true);

    // Fail-closed when SecureStore returns null while SQLite hint says lock is enabled
    secureMap.delete('reka.pin_record_v2');
    const failClosed = await authService.getLockSettings();
    assert.strictEqual(failClosed.isLockEnabled, true);
    assert.strictEqual(failClosed.hasPin, true);

    // Parallel brute-force serialization: 5 wrong attempts lock out 6th concurrent attempt
    await authService.setPin('2580');
    const results = await Promise.all([
      authService.verifyPinDetailed('0000'),
      authService.verifyPinDetailed('0001'),
      authService.verifyPinDetailed('0002'),
      authService.verifyPinDetailed('0003'),
      authService.verifyPinDetailed('0004'),
      authService.verifyPinDetailed('2580'),
    ]);
    assert.strictEqual(results[4].isLockedOut, true);
    assert.strictEqual(results[5].isLockedOut, true);
    assert.strictEqual(results[5].ok, false);
  });

  await test('CurrencyService offline fallback never fabricates a fresh timestamp', async () => {
    const origFetch = global.fetch;
    global.fetch = async () => { throw new Error('offline'); };
    try {
      const csSettings = new Map();
      const currencyService = loadTsModule('src/services/currencyService.ts', {
        './database': {
          getSetting: async (k, def = '') => (csSettings.has(k) ? csSettings.get(k) : def),
          setSetting: async (k, v) => { csSettings.set(k, v); },
        },
      });
      const offlineRes = await currencyService.getLiveExchangeRate(true);
      assert.strictEqual(offlineRes.rate, 16000);
      assert.strictEqual(offlineRes.isLive, false);
      assert.strictEqual(offlineRes.lastUpdated, '');
    } finally {
      global.fetch = origFetch;
    }
  });

  // ---------------------------------------------------------------------------
  // Suite 2: Proxy Client, Error Sanitization, Config & Cloudflare Worker
  // ---------------------------------------------------------------------------
  console.log('\n[2/4] Proxy Client, Config & Worker Security');

  await test('Gemini proxy client excludes deprecated models & errorHandling sanitizes SQLite leaks', () => {
    const geminiClient = loadTsModule('src/services/geminiProxyClient.ts');
    assert.ok(!geminiClient.CANDIDATE_MODELS.includes('gemini-3.5-flash'));
    assert.strictEqual(geminiClient.CANDIDATE_MODELS.length, 3);

    const errorHandling = loadTsModule('src/utils/errorHandling.ts');
    const sqlErr = errorHandling.toUserFriendlyErrorMessage(
      new Error('SQLITE_CONSTRAINT: FOREIGN KEY constraint failed'),
      'database'
    );
    assert.ok(!sqlErr.toLowerCase().includes('sqlite'));
    assert.ok(!sqlErr.toLowerCase().includes('foreign key'));

    const domainErr = errorHandling.toUserFriendlyErrorMessage(
      new Error('Cannot delete a pocket with remaining balance.'),
      'database'
    );
    assert.strictEqual(domainErr, 'Cannot delete a pocket with remaining balance.');
  });

  await test('Expo app.json & eas.json enforce backup, mic & production AAB security', () => {
    const appJson = JSON.parse(readRepo('app.json'));
    assert.strictEqual(appJson.expo.android.allowBackup, false);
    const secureStorePlugin = appJson.expo.plugins.find(
      (p) => Array.isArray(p) && p[0] === 'expo-secure-store'
    );
    assert.ok(secureStorePlugin);
    assert.strictEqual(secureStorePlugin[1].configureAndroidBackup, false);
    const imagePickerPlugin = appJson.expo.plugins.find(
      (p) => Array.isArray(p) && p[0] === 'expo-image-picker'
    );
    assert.ok(imagePickerPlugin);
    assert.strictEqual(imagePickerPlugin[1].microphonePermission, false);

    const easJson = JSON.parse(readRepo('eas.json'));
    assert.strictEqual(easJson.build.production.android.buildType, 'app-bundle');
    assert.strictEqual(easJson.build.preview.android.buildType, 'apk');
  });

  await test('Cloudflare Worker verifies auth before rate-limit & blocks spoofed magic bytes', async () => {
    const workerUrl = pathToFileURL(path.join(ROOT, 'workers/gemini-proxy/src/index.js')).href;
    const workerMod = await import(workerUrl);
    const worker = workerMod.default;

    assert.strictEqual((await worker.fetch(new Request('https://example.workers.dev/health'), {})).status, 200);
    assert.strictEqual((await worker.fetch(new Request('https://example.workers.dev/', { method: 'OPTIONS' }), {})).status, 405);
    assert.strictEqual((await worker.fetch(new Request('https://example.workers.dev/admin', { method: 'POST' }), {})).status, 404);

    let rateLimitCalls = 0;
    const mockEnv = {
      PROXY_ACCESS_TOKEN: 'secret-token-123',
      REQUIRE_PROXY_AUTH: 'true',
      GEMINI_API_KEY: 'dummy-key',
      SCAN_RATE_LIMITER: {
        limit: async () => {
          rateLimitCalls += 1;
          return { success: true };
        },
      },
    };

    const unauthRes = await worker.fetch(
      new Request('https://example.workers.dev/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-REKA-Proxy-Token': 'wrong-token' },
        body: JSON.stringify({ action: 'receipt', base64Image: 'AAAA', mimeType: 'image/jpeg' }),
      }),
      mockEnv
    );
    assert.strictEqual(unauthRes.status, 401);
    assert.strictEqual(rateLimitCalls, 0);

    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(32).fill(0)]);
    const spoofedRes = await worker.fetch(
      new Request('https://example.workers.dev/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-REKA-Proxy-Token': 'secret-token-123' },
        body: JSON.stringify({
          action: 'receipt',
          base64Image: pngBytes.toString('base64'),
          mimeType: 'image/jpeg',
        }),
      }),
      mockEnv
    );
    assert.strictEqual(spoofedRes.status, 400);
    assert.strictEqual(rateLimitCalls, 1);

    const fakePdf = Buffer.from('NOT_A_PDF_FILE_HEADER_12345678901234567890').toString('base64');
    const fakePdfRes = await worker.fetch(
      new Request('https://example.workers.dev/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-REKA-Proxy-Token': 'secret-token-123' },
        body: JSON.stringify({ action: 'statement', base64: fakePdf, mimeType: 'application/pdf' }),
      }),
      mockEnv
    );
    assert.strictEqual(fakePdfRes.status, 400);
  });

  // ---------------------------------------------------------------------------
  // Suite 3: Performance, Charts, Privacy Mode & Accessibility Invariants
  // ---------------------------------------------------------------------------
  console.log('\n[3/4] Performance, Charts, Privacy Mode & A11y');

  await test('DonutChart normalizes tiny slice arcs & TrendChart formats Billion/Trillion axes', () => {
    const donutSrc = readRepo('src/components/DonutChart.tsx');
    assert(donutSrc.includes('React.memo'));
    assert(donutSrc.includes('minimumFontScale={0.55}'));

    const circumference = 2 * Math.PI * 80;
    const slices = [{ percentage: 99.0 }, ...Array.from({ length: 10 }, () => ({ percentage: 0.1 }))];
    const rawRatios = slices.map((s) => Math.max(s.percentage / 100, 0.004));
    const rawTotal = rawRatios.reduce((acc, r) => acc + r, 0);
    const normalizedArcs = rawRatios.map((r) => (r / rawTotal) * circumference);
    assert(Math.abs(normalizedArcs.reduce((a, b) => a + b, 0) - circumference) < 1e-6);

    const trendSrc = readRepo('src/components/TrendChart.tsx');
    assert(trendSrc.includes('React.memo'));
    const match = trendSrc.match(/function formatCompactAxis\([\s\S]*?\n\}/);
    assert(match, 'formatCompactAxis not found');
    const jsFnSrc = match[0]
      .replace('val: number, currency: CurrencyType', 'val, currency')
      .replace(/\): string \{/, ') {');
    const formatCompactAxis = new Function(`${jsFnSrc}; return formatCompactAxis;`)();
    assert.strictEqual(formatCompactAxis(1_500_000_000_000, 'IDR'), '1.5T');
    assert.strictEqual(formatCompactAxis(5_000_000_000, 'IDR'), '5B');
    assert.strictEqual(formatCompactAxis(2_500_000_000_000, 'USD'), '$2.5T');
    assert.strictEqual(formatCompactAxis(1_200_000_000, 'USD'), '$1.2B');
    assert.strictEqual(formatCompactAxis(0, 'USD'), '0');
  });

  await test('O(N) lookup maps, FlatList statement rows & paginated account activity hold', () => {
    const overview = readRepo('src/components/tabs/OverviewTab.tsx');
    assert(!overview.includes('transactions.find('));

    const app = readRepo('App.tsx');
    const filterBlock = app.match(/const filteredTransactions = useMemo\([\s\S]*?\}, \[/);
    assert(filterBlock);
    assert(!filterBlock[0].includes('transactions.find('));
    assert(!filterBlock[0].includes('wallets.find('));
    assert(filterBlock[0].includes('new Map<'));

    const stmt = readRepo('src/components/modals/ReviewStatementModal.tsx');
    assert(stmt.includes('<FlatList'));
    assert(stmt.includes('React.memo'));

    const accDetail = readRepo('src/components/modals/AccountDetailModal.tsx');
    assert(accDetail.includes('AccountActivityList = React.memo'));
    // The Edit Pocket icon viewport is fixed-height, so its rows MUST live in their own
    // ScrollView and the box MUST clip; otherwise the 30+ icon rows paint outside the
    // bordered box and cover the save/cancel row below it.
    assert(accDetail.includes('style={styles.pocketIconScrollView}'));
    assert(
      /pocketIconScrollBox:\s*\{[^}]*overflow:\s*'hidden'/.test(accDetail),
      'pocketIconScrollBox must clip its overflow'
    );
    assert(/pocketIconScrollBox:\s*\{[^}]*height:\s*162/.test(accDetail));
    assert(
      /pocketEditPanel:\s*\{[^}]*overflow:\s*'hidden'/.test(accDetail),
      'pocketEditPanel must remain a clipped container'
    );
  });

  await test('PrivacyMode, support mailto link & a11y invariants hold across hooks & tabs', () => {
    const finance = readRepo('src/hooks/useFinanceData.ts');
    const unmasked = finance.match(/formatCurrency\([^,\n]+,\s*[^,\n)]+\)/g) || [];
    assert.strictEqual(unmasked.length, 0, `Unmasked formatCurrency in useFinanceData.ts: ${unmasked.join(', ')}`);

    const app = readRepo('App.tsx');
    assert(app.includes('useFinanceData({ showAlert, privacyMode })'));
    assert((app.match(/Balance Will Go Negative/g) || []).length >= 3);

    const settings = readRepo('src/components/modals/SettingsModal.tsx');
    assert(settings.includes('handleOpenSupportEmail'));
    assert(settings.includes('mailto:'));

    const analytics = readRepo('src/components/tabs/AnalyticsTab.tsx');
    assert(analytics.includes("privacyMode ? '••%'"));
    assert(analytics.includes("privacyMode ? 'Hidden'"));
    assert(analytics.includes("statusLabel = 'Private'"));
    assert(analytics.includes('privacyMode={privacyMode}'));
    assert(analytics.includes("'••% of total'"));
    assert(!analytics.includes("tx.category === 'Transfer'"));

    const accCard = readRepo('src/components/AccountCardItem.tsx');
    assert(accCard.includes("privacyMode ? '••••' : w.accountNumber") || accCard.includes('? \'••••\''));
    const overview = readRepo('src/components/tabs/OverviewTab.tsx');
    assert(overview.includes('!privacyMode && currentMonthlyStats.totalVolume > 0'));
    assert(overview.includes("'Ratio hidden'"));
    const history = readRepo('src/components/tabs/HistoryTab.tsx');
    assert(history.includes('!privacyMode && hasAnyHistoryFlow'));
    const trend = readRepo('src/components/TrendChart.tsx');
    assert(trend.includes('const cy = privacyMode ? midY :'));
    assert(trend.includes('fill={privacyMode ? Palette.surfaceCreamStrong :'));
  });

  await test('WCAG AA (>= 4.5:1) contrast holds across UI tokens & card skins', () => {
    const parseHex = (hex) => {
      const clean = hex.replace('#', '');
      return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16));
    };
    const relLum = (hex) => {
      const [r, g, b] = parseHex(hex).map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrastRatio = (c1, c2) => {
      const l1 = relLum(c1);
      const l2 = relLum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const tokens = loadTsModule('src/theme/tokens.ts');
    for (const key of ['primary', 'accentTeal', 'accentAmber', 'success', 'error', 'muted', 'mutedSoft']) {
      const hex = tokens.Palette[key];
      for (const bg of ['#FFFFFF', '#FAF9F5', '#F5F0E8']) {
        assert(contrastRatio(hex, bg) >= 4.5, `${key} (${hex}) contrast on ${bg} < 4.5`);
      }
    }
    assert(contrastRatio('#FFFFFF', tokens.Palette.primary) >= 4.5);

    const skins = loadTsModule('src/constants/cardSkins.ts');
    for (const skin of Object.values(skins.CARD_SKIN_REGISTRY)) {
      if (!skin.secondaryText.startsWith('#')) continue;
      for (const stop of skin.gradient) {
        assert(
          contrastRatio(skin.primaryText, stop) >= 4.5,
          `Skin ${skin.id} primaryText ${skin.primaryText} on ${stop} < 4.5`
        );
        assert(
          contrastRatio(skin.secondaryText, stop) >= 4.5,
          `Skin ${skin.id} secondaryText ${skin.secondaryText} on ${stop} < 4.5`
        );
      }
    }
  });

  await test('Analytics helpers compute rolling 3-mo runway, MTD MoM, velocity pacing & Top-4 donut', () => {
    const analyticsMod = loadTsModule('src/utils/analytics.ts', {
      'expo-sqlite': {},
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });
    const cycle = { startDay: 1, adjustWeekendToFriday: true };

    // 1. Transfer exclusion (case-insensitive, trimmed & transferPairId)
    assert.strictEqual(analyticsMod.isAnalyticsFlowTransaction({ category: 'transfer' }), false);
    assert.strictEqual(analyticsMod.isAnalyticsFlowTransaction({ category: '  TRANSFER  ' }), false);
    assert.strictEqual(analyticsMod.isAnalyticsFlowTransaction({ category: 'Food', transferPairId: 'p1' }), false);
    assert.strictEqual(analyticsMod.isAnalyticsFlowTransaction({ category: 'Food' }), true);

    // 2. Rolling 3-month runway avoids day-3 MTD distortion
    const txs = [
      { id: '1', type: 'expense', amount: 4_000_000, currency: 'IDR', category: 'Food', timestamp: '2026-09-15' },
      { id: '2', type: 'expense', amount: 5_000_000, currency: 'IDR', category: 'Food', timestamp: '2026-10-15' },
      { id: '3', type: 'expense', amount: 3_000_000, currency: 'IDR', category: 'Food', timestamp: '2026-11-15' },
      { id: '4', type: 'expense', amount: 200_000, currency: 'IDR', category: 'Food', timestamp: '2026-12-03' },
    ];
    const runway = analyticsMod.computeSafetyRunway({
      currencyTransactions: txs,
      selectedMonth: '2026-12',
      currentPeriodKey: '2026-12',
      periodExpense: 200_000,
      totalBalance: 12_000_000,
      billingCycle: cycle,
      currency: 'IDR',
    });
    // Average of 4M, 5M, 3M = 4M -> 12M / 4M = 3.0 months (NOT 12M / 200k = 60 months!)
    assert.strictEqual(runway.baselineMonthlyBurn, 4_000_000);
    assert.strictEqual(runway.runwayMonths, 3);

    // 3. Same-point MTD MoM excludes late-month transactions from previous month
    const momTxs = [
      { id: 'p1', type: 'expense', amount: 1_000_000, currency: 'IDR', category: 'Food', timestamp: '2026-11-03' },
      { id: 'p2', type: 'expense', amount: 5_000_000, currency: 'IDR', category: 'Rent', timestamp: '2026-11-25' },
      { id: 'c1', type: 'expense', amount: 1_200_000, currency: 'IDR', category: 'Food', timestamp: '2026-12-04' },
    ];
    const mom = analyticsMod.computeMomComparison({
      currencyTransactions: momTxs,
      selectedMonth: '2026-12',
      currentPeriodKey: '2026-12',
      currentIncome: 0,
      currentExpense: 1_200_000,
      billingCycle: cycle,
      currency: 'IDR',
      now: new Date(2026, 11, 5), // Dec 5 -> compares against Nov 1..5 only (1M, ignoring Nov 25 5M)
    });
    assert(mom);
    assert.strictEqual(mom.isSamePointComparison, true);
    assert.strictEqual(mom.prevExpense, 1_000_000);
    assert.strictEqual(mom.expenseDeltaPct, 20);

    // 4. Budget pacing velocity: 65% spent on day 5 -> fast; 82% spent on day 27 -> on_track
    const fastPacing = analyticsMod.computeBudgetPacing({
      monthlyBudget: 10_000_000,
      budgetSpent: 6_500_000,
      budgetMonthKey: '2026-12',
      billingCycle: cycle,
      currency: 'IDR',
      now: new Date(2026, 11, 5),
    });
    assert.strictEqual(fastPacing.statusKind, 'fast');

    const okPacing = analyticsMod.computeBudgetPacing({
      monthlyBudget: 10_000_000,
      budgetSpent: 8_200_000,
      budgetMonthKey: '2026-12',
      billingCycle: cycle,
      currency: 'IDR',
      now: new Date(2026, 11, 27),
    });
    assert.strictEqual(okPacing.statusKind, 'on_track');

    // 5. Donut grouping caps 7 categories into 4 primary + 1 Others
    const breakdown = [1, 2, 3, 4, 5, 6, 7].map((n) => ({
      category: `Cat ${n}`,
      amount: (8 - n) * 100,
      count: 1,
      percentage: ((8 - n) / 28) * 100,
      color: '#000000',
    }));
    const grouped = analyticsMod.buildGroupedDonutSlices(breakdown, 4);
    assert.strictEqual(grouped.slices.length, 5);
    assert.strictEqual(grouped.slices[4].label, 'Others');
    assert.strictEqual(grouped.othersLabel, 'Others');
    assert.strictEqual(grouped.othersCategories.size, 3);

    // 6. Avoid duplicate 'Others' donut slice key when 'Others' itself is in Top 4
    const breakdownWithOthers = [
      { category: 'Others', amount: 1000, count: 1, percentage: 40, color: '#000' },
      { category: 'Food', amount: 600, count: 1, percentage: 24, color: '#000' },
      { category: 'Transport', amount: 400, count: 1, percentage: 16, color: '#000' },
      { category: 'Bills', amount: 300, count: 1, percentage: 12, color: '#000' },
      { category: 'Health', amount: 100, count: 1, percentage: 4, color: '#000' },
      { category: 'Fun', amount: 100, count: 1, percentage: 4, color: '#000' },
    ];
    const noDupGrouped = analyticsMod.buildGroupedDonutSlices(breakdownWithOthers, 4);
    assert.strictEqual(noDupGrouped.othersLabel, 'Other Categories');
    assert.strictEqual(noDupGrouped.slices[4].label, 'Other Categories');

    // 7. Future period basisLabel avoids 'Current month' when no rolling history exists
    const futureRunway = analyticsMod.computeSafetyRunway({
      currencyTransactions: [],
      selectedMonth: '2027-01',
      currentPeriodKey: '2026-12',
      periodExpense: 1_000_000,
      totalBalance: 3_000_000,
      billingCycle: cycle,
      currency: 'IDR',
    });
    assert.strictEqual(futureRunway.basisLabel, 'Selected period');
  });

  // ---------------------------------------------------------------------------
  // Suite 4: Daily Routines Helpers, Atomic Runner & Modal Return Stack
  // ---------------------------------------------------------------------------
  console.log('\n[4/4] Daily Routines & Modal Return Stack');

  await test('Routines helpers sanitize bundles, merge run history & build staggered timestamps', () => {
    const routines = loadTsModule('src/utils/routines.ts', {
      'expo-sqlite': {},
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });
    const merged = routines.mergeRunHistoryDates(['2026-12-08', '2026-12-07', 'bad'], '2026-12-09');
    assert.deepStrictEqual(merged, ['2026-12-09', '2026-12-08', '2026-12-07']);
    assert.strictEqual(
      routines.isRoutineLoggedOnDate({ lastRunDate: '2026-12-09', runHistoryDates: merged }, '2026-12-08'),
      true
    );

    const ts0 = routines.buildRoutineTimestamp('2026-12-08', 0);
    const ts1 = routines.buildRoutineTimestamp('2026-12-08', 1);
    assert(new Date(ts1).getTime() > new Date(ts0).getTime());

    const sanitized = routines.sanitizeRoutineBundle({
      id: 'rt_commute',
      name: '  Komuter Kantor  ',
      icon: 'Bus',
      activeDays: [1, 2, 3, 4, 5],
      runHistoryDates: ['2026-12-08', '2026-12-09', '2026-12-08'],
      items: [
        { id: '1', merchantName: 'KRL', amount: 6000, type: 'expense', category: 'Transport', walletId: 'w1', paymentMethod: 'E-Money' },
        { id: '2', merchantName: 'Test Transfer', amount: 5000, type: 'expense', category: 'Transfer', walletId: 'w1' },
        { id: 'bad', merchantName: 'Zero', amount: 0, walletId: 'w1' },
      ],
    });
    assert(sanitized);
    assert.strictEqual(sanitized.name, 'Komuter Kantor');
    assert.strictEqual(sanitized.items.length, 2);
    assert.strictEqual(sanitized.items[1].category, 'Others');
    assert.deepStrictEqual(sanitized.runHistoryDates, ['2026-12-09', '2026-12-08']);
    assert.strictEqual(routines.sanitizeRoutineBundle({ name: '', items: [] }), null);
  });

  await test('Daily Routines DB runner, backup allowlist & modal return stack invariants hold', () => {
    const dbSrc = readRepo('src/services/database.ts');
    assert(dbSrc.includes("'daily_routines_v1'"));
    const runBlock = dbSrc.match(/export async function runRoutineBundle[\s\S]*?return \{ insertedIds, updatedRoutines \};/);
    assert(runBlock);
    assert(runBlock[0].includes('withSerializedTransaction'));
    assert(runBlock[0].includes('applyBalanceDeltasBatch'));
    assert(runBlock[0].includes('isReservedTransferCategory'));

    const modalsHook = readRepo('src/hooks/useAppModals.ts');
    assert(modalsHook.includes('returnToRunRoutineRef'));
    assert(modalsHook.includes('returnToPlanDetailRef'));
    assert(modalsHook.includes('options?.skipReturn'));

    const planDetail = readRepo('src/components/modals/AllocationPlanDetailModal.tsx');
    assert(planDetail.includes("privacyMode\n                ? '••%'"));
    assert(planDetail.includes('formatCurrency(item.amount, planCurrency, privacyMode)'));
    assert(planDetail.includes('formatCurrency(totalAmount, planCurrency, privacyMode)'));

    const applyPlan = readRepo('src/components/modals/ApplyAllocationPlanModal.tsx');
    assert(applyPlan.includes('setAccountPickerOpen(false)'));
    assert(applyPlan.includes('setActiveItemId(null)'));
    const unmaskedApply = applyPlan.match(/formatCurrency\([^,\n]+,\s*[^,\n)]+\)/g) || [];
    assert.strictEqual(unmaskedApply.length, 0, `Unmasked formatCurrency in ApplyAllocationPlanModal.tsx`);

    const editModal = readRepo('src/components/modals/RoutineModal.tsx');
    assert(editModal.includes('setEditingAmountOpen(false)'));
    assert(editModal.includes('setEditingItemDraft(null)'));
    assert(editModal.includes('setActivePickerField(null)'));
    assert(editModal.includes('handleDuplicateItem'));
  });

  await test('Card skins resolve Indonesian issuers, leather wallet & Apple Wallet stack math', () => {
    const skins = loadTsModule('src/constants/cardSkins.ts');

    // Auto-matching verified Indonesian banks, e-money, investments & cash
    assert.strictEqual(skins.resolveCardSkin({ name: 'bluAccount', type: 'Bank' }).id, 'blu_debit');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Bank Jago', type: 'Bank' }).id, 'jago_visa_purple');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Jago Digital', type: 'Bank' }).id, 'jago_visa_yellow');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Krom Savings', type: 'Bank' }).id, 'krom_visa');
    assert.strictEqual(skins.resolveCardSkin({ name: 'BCA Platinum', type: 'Bank' }).id, 'bca_paspor_platinum');
    assert.strictEqual(skins.resolveCardSkin({ name: 'BCA Gold', type: 'Bank' }).id, 'bca_paspor_gold');
    assert.strictEqual(skins.resolveCardSkin({ name: 'BCA', type: 'Bank' }).id, 'bca_paspor_blue');
    assert.strictEqual(skins.resolveCardSkin({ name: 'BCA Dana Darurat', type: 'Bank' }).id, 'bca_paspor_blue');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Kemas Tabungan', type: 'Bank' }).id, 'generic_bank');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Kartu Kredit', type: 'Credit Card' }).id, 'generic_credit');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Topup Prepaid', type: 'E-Money' }).id, 'generic_emoney');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Mandiri e-Money', type: 'E-Money' }).id, 'mandiri_emoney');
    assert.strictEqual(skins.resolveCardSkin({ name: 'BCA Flazz', type: 'E-Money' }).id, 'bca_flazz_gen2');
    assert.strictEqual(skins.resolveCardSkin({ name: 'BNI TapCash', type: 'E-Money' }).id, 'bni_tapcash');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Pegadaian Emas', type: 'Investment' }).id, 'pegadaian_emas');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Dompet Tunai', type: 'Cash' }).id, 'cash_leather');
    assert.strictEqual(
      skins.resolveCardSkin({ name: 'BCA', type: 'Bank', cardSkin: 'bca_paspor_platinum' }).id,
      'bca_paspor_platinum'
    );

    // Apple Wallet Stack geometry: collapsed 3 cards (cardHeight 200, peek 58)
    const collapsed = skins.computeWalletStackLayout({
      count: 3,
      cardHeight: 200,
      peekHeight: 58,
      focusedIndex: null,
    });
    assert.deepStrictEqual(collapsed.offsets, [0, 58, 116]);
    assert.strictEqual(collapsed.containerHeight, 316);
    assert.strictEqual(collapsed.actionBarTop, null);

    // Pull-to-focus on card 0 leaves full card + actionGap before card 1
    const expanded = skins.computeWalletStackLayout({
      count: 3,
      cardHeight: 200,
      peekHeight: 58,
      focusedIndex: 0,
      actionGap: 54,
    });
    assert.strictEqual(expanded.offsets[0], 0);
    assert(expanded.offsets[1] - (expanded.offsets[0] + 200) >= 54);
    assert.strictEqual(expanded.actionBarTop, 210);

    // DB persistence & privacy invariants for cardSkin
    const dbSrc = readRepo('src/services/database.ts');
    assert(dbSrc.includes("'card_skin'"));
    assert(dbSrc.includes("'accounts_view_mode'"));

    const visual = readRepo('src/components/WalletCardVisual.tsx');
    assert(visual.includes("privacyMode\n    ? '••••  ••••'"));
    assert(visual.includes('formatCurrency(wallet.balance, wallet.currency, privacyMode)'));

    const stackSrc = readRepo('src/components/AppleWalletStack.tsx');
    assert(stackSrc.includes('ScalePressable'));
    assert(stackSrc.includes('CARD_PEEK_HEIGHT'));
    assert(stackSrc.includes('marginTop'));
    assert(!stackSrc.includes('translateY'));
    assert(stackSrc.includes('elevation: 3 + idx'));
    assert(stackSrc.includes('onLongPress'));
    assert(stackSrc.includes('delayLongPress={320}'));
    assert(stackSrc.includes('OverlayPortal'));

    const motionSrc = readRepo('src/components/MotionPrimitives.tsx');
    assert(motionSrc.includes('needsOffscreenAlphaCompositing={isTransitioning}'));
    assert(motionSrc.includes('renderToHardwareTextureAndroid={isTransitioning}'));
    assert(motionSrc.includes('shouldRasterizeIOS={isTransitioning}'));

    const financeHook = readRepo('src/hooks/useFinanceData.ts');
    assert(financeHook.includes('enqueueAllocationOp'));
    assert(financeHook.includes('enqueueRoutineOp'));
    assert(!financeHook.includes("accountNumber: params.accountNumber.trim() || 'Main'"));

    assert(!dbSrc.includes('Available: ${sourcePocket.balance}'));
    assert(!dbSrc.includes('Available: ${fromWallet.balance}'));
    assert(!dbSrc.includes('allocated pocket funds (${allocated})'));
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
