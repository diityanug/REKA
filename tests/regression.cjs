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
    fileName: fullPath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: fullPath.endsWith('.tsx') ? ts.JsxEmit.React : undefined,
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

  await test('Category breakdown renders all categories in DonutChart with distinct WCAG-AA colors & 5-row expand', () => {
    const colorsMod = loadTsModule('src/utils/colors.ts');
    assert(colorsMod.DISTINCT_CATEGORY_PALETTE.length >= 18);

    const parseRgb = (hex) => {
      const clean = hex.replace('#', '');
      return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16));
    };
    const relLumRgb = ([r, g, b]) => {
      const [lr, lg, lb] = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
    };
    const contrastRgb = (rgb1, rgb2) => {
      const l1 = relLumRgb(rgb1);
      const l2 = relLumRgb(rgb2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const mixOverWhite = (rgb, alphaByte) => {
      const alpha = alphaByte / 255;
      return rgb.map((v) => Math.round(v * alpha + 255 * (1 - alpha)));
    };
    const toLab = (rgb) => {
      const [lr, lg, lb] = rgb.map((v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      let x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
      let y = (lr * 0.2126 + lg * 0.7152 + lb * 0.0722) / 1.0;
      let z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
      [x, y, z] = [x, y, z].map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116));
      return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
    };

    const generated = Array.from({ length: 28 }, (_, i) => colorsMod.getDistinctCategoryColor(i));
    assert.strictEqual(new Set(generated).size, 28, 'Category colors must be strictly unique');

    const labs = generated.map((hex) => toLab(parseRgb(hex)));
    for (let i = 0; i < generated.length; i++) {
      const rgb = parseRgb(generated[i]);
      assert(contrastRgb(rgb, [255, 255, 255]) >= 4.5, `Color ${i} (${generated[i]}) contrast on white < 4.5`);
      assert(contrastRgb(rgb, mixOverWhite(rgb, 0x16)) >= 4.5, `Color ${i} (${generated[i]}) sharePill contrast < 4.5`);
      assert(contrastRgb(rgb, mixOverWhite(rgb, 0x18)) >= 4.5, `Color ${i} (${generated[i]}) iconBox contrast < 4.5`);
      for (let j = i + 1; j < generated.length; j++) {
        const dE76 = Math.hypot(
          labs[i][0] - labs[j][0],
          labs[i][1] - labs[j][1],
          labs[i][2] - labs[j][2]
        );
        assert(dE76 >= 18.5, `Close category colors ${i}(${generated[i]}) & ${j}(${generated[j]}): dE76=${dE76.toFixed(1)}`);
      }
    }

    // Verify AnalyticsTab passes all categories directly into DonutChart & keeps 5-row Show all list
    const analyticsTabSrc = readRepo('src/components/tabs/AnalyticsTab.tsx');
    assert(!analyticsTabSrc.includes('buildGroupedDonutSlices'));
    assert(analyticsTabSrc.includes('data={donutSlices}'));
    assert(analyticsTabSrc.includes('categoryBreakdown.slice(0, 5)'));
    assert(analyticsTabSrc.includes('Show all ${categoryBreakdown.length} categories'));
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
    assert.strictEqual(skins.resolveCardSkin({ name: 'BCA Credit Card', type: 'Credit Card' }).id, 'generic_credit');
    assert.strictEqual(skins.resolveCardSkin({ name: 'BRI BRIZZI', type: 'E-Money' }).id, 'bri_brizzi');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Topup Prepaid', type: 'E-Money' }).id, 'generic_emoney');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Mandiri e-Money', type: 'E-Money' }).id, 'mandiri_emoney');
    assert.strictEqual(skins.resolveCardSkin({ name: 'BCA Flazz', type: 'E-Money' }).id, 'bca_flazz_gen2');
    assert.strictEqual(skins.resolveCardSkin({ name: 'BNI TapCash', type: 'E-Money' }).id, 'bni_tapcash');
    assert.strictEqual(skins.resolveCardSkin({ name: 'SeaBank', type: 'Bank' }).id, 'seabank_id');
    assert.strictEqual(skins.resolveCardSkin({ name: 'neobank', type: 'Bank' }).id, 'neobank_bnc');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Bank Saqu', type: 'Bank' }).id, 'bank_saqu');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Jenius SMBC', type: 'Bank' }).id, 'jenius_smbc');
    assert.strictEqual(skins.resolveCardSkin({ name: 'Superbank', type: 'Bank' }).id, 'superbank_id');
    assert.strictEqual(skins.resolveCardSkin({ name: 'BSI Syariah', type: 'Bank' }).id, 'bsi_bank');
    assert.strictEqual(skins.resolveCardSkin({ name: 'LinkAja', type: 'E-Wallet' }).id, 'ewallet_linkaja');
    assert.strictEqual(skins.resolveCardSkin({ name: 'KMT Commuter', type: 'E-Money' }).id, 'kmt_commuter');
    assert.strictEqual(skins.resolveCardSkin({ name: 'JakLingko', type: 'E-Money' }).id, 'jaklingko_card');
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
    assert(visual.includes('CardBrandArtwork'));

    const artworkSrc = readRepo('src/components/CardBrandArtwork.tsx');
    for (const id of [
      'krom_visa',
      'seabank_id',
      'blu_debit',
      'jago_visa_yellow',
      'bni_bank',
      'pegadaian_emas',
      'bca_flazz_gen2',
      'bni_tapcash',
      'mandiri_emoney',
    ]) {
      assert(artworkSrc.includes(`case '${id}':`), `Missing bespoke artwork handler for ${id}`);
    }
    assert.strictEqual(
      (artworkSrc.match(/<Defs>/g) || []).length,
      1,
      'CardBrandArtwork must keep a single root <Defs> so react-native-svg Android resolves all gradients'
    );
    assert.strictEqual(skins.CARD_SKIN_REGISTRY.bni_bank.scheme, 'visa');
    assert.strictEqual(skins.CARD_SKIN_REGISTRY.seabank_id.scheme, 'mastercard');
    assert.strictEqual(skins.CARD_SKIN_REGISTRY.blu_debit.gradient[0], '#1E2024');
    assert.strictEqual(skins.CARD_SKIN_REGISTRY.jago_visa_yellow.gradient[0], '#FFAA00');
    assert.strictEqual(skins.CARD_SKIN_REGISTRY.pegadaian_emas.label, 'Pegadaian Gold Savings');
    assert(visual.includes('GOLD SAVINGS'));

    const stackSrc = readRepo('src/components/AppleWalletStack.tsx');
    assert(stackSrc.includes('ScalePressable'));
    assert(stackSrc.includes('CARD_PEEK_HEIGHT'));
    assert(stackSrc.includes('marginTop'));
    assert(!stackSrc.includes('translateY'));
    assert(!stackSrc.includes('horizontalInset'));
    assert(stackSrc.includes('width={cardWidth}'));
    assert(stackSrc.includes('elevation: 3 + idx'));
    assert(stackSrc.includes('isFrontCard'));
    assert(stackSrc.includes('openPreviewDetails'));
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

  await test('Batch A: Account palette AA contrast, sheen AA, History income headers, icons & tab guards hold', () => {
    const colorsMod = loadTsModule('src/utils/colors.ts');
    assert.strictEqual(colorsMod.DISTINCT_ACCOUNT_COLORS.length, 20);
    assert.strictEqual(colorsMod.getDistinctCategoryColor(NaN), colorsMod.DISTINCT_CATEGORY_PALETTE[0]);
    assert.strictEqual(colorsMod.getDistinctCategoryColor(Infinity), colorsMod.DISTINCT_CATEGORY_PALETTE[0]);

    const parseRgb = (str, bgRgb = [255, 255, 255]) => {
      if (str.startsWith('#')) {
        const clean = str.replace('#', '');
        return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16));
      }
      const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      const [, r, g, b, a = '1'] = m;
      const alpha = parseFloat(a);
      return [Number(r), Number(g), Number(b)].map((c, idx) =>
        Math.round(c * alpha + bgRgb[idx] * (1 - alpha))
      );
    };
    const relLumRgb = ([r, g, b]) => {
      const [lr, lg, lb] = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
    };
    const contrastRgb = (rgb1, rgb2) => {
      const l1 = relLumRgb(rgb1);
      const l2 = relLumRgb(rgb2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const toLab = (rgb) => {
      const [lr, lg, lb] = rgb.map((v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      let x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
      let y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
      let z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
      [x, y, z] = [x, y, z].map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116));
      return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
    };

    const accLabs = colorsMod.DISTINCT_ACCOUNT_COLORS.map((hex) => toLab(parseRgb(hex)));
    const surfSoft = parseRgb('#F5F0E8');
    for (let i = 0; i < colorsMod.DISTINCT_ACCOUNT_COLORS.length; i++) {
      const rgb = parseRgb(colorsMod.DISTINCT_ACCOUNT_COLORS[i]);
      assert(contrastRgb(rgb, surfSoft) >= 4.5, `Account color ${i} fails 4.5:1 on surfaceSoft`);
      for (let j = i + 1; j < colorsMod.DISTINCT_ACCOUNT_COLORS.length; j++) {
        const dE = Math.hypot(
          accLabs[i][0] - accLabs[j][0],
          accLabs[i][1] - accLabs[j][1],
          accLabs[i][2] - accLabs[j][2]
        );
        assert(dE >= 19, `Account colors ${i} & ${j} too close: dE76=${dE.toFixed(1)}`);
      }
    }
    // Least-used cycling avoids repeating twice-used colors when all 20 are taken once
    const usedPool = [...colorsMod.DISTINCT_ACCOUNT_COLORS, colorsMod.DISTINCT_ACCOUNT_COLORS[0]];
    assert.strictEqual(
      colorsMod.getUniqueEntityColor(usedPool),
      colorsMod.DISTINCT_ACCOUNT_COLORS[1]
    );
    const usedPoolTwiceAt01 = [...usedPool, colorsMod.DISTINCT_ACCOUNT_COLORS[1]];
    assert.strictEqual(
      colorsMod.getUniqueEntityColor(usedPoolTwiceAt01),
      colorsMod.DISTINCT_ACCOUNT_COLORS[2]
    );

    // Every card skin passes >= 4.5:1 for badge icon and primary/secondary text behind card sheen
    const skins = loadTsModule('src/constants/cardSkins.ts');
    for (const skin of Object.values(skins.CARD_SKIN_REGISTRY)) {
      const g0 = parseRgb(skin.gradient[0]);
      const badgeIcon = parseRgb(skin.isDarkBackground ? '#FFFFFF' : skin.primaryText);
      assert(contrastRgb(badgeIcon, g0) >= 4.5, `Badge icon contrast fail on ${skin.id}`);
      const sheenAlpha = skin.isDarkBackground ? 0.08 : 0.18;
      const g0Sheen = g0.map((c) => Math.round(255 * sheenAlpha + c * (1 - sheenAlpha)));
      assert(
        contrastRgb(parseRgb(skin.primaryText, g0Sheen), g0Sheen) >= 4.5,
        `Primary text under sheen fail on ${skin.id}`
      );
      assert(
        contrastRgb(parseRgb(skin.secondaryText, g0Sheen), g0Sheen) >= 4.5,
        `Secondary text under sheen fail on ${skin.id}`
      );
    }

    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': {},
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });
    assert.strictEqual(dbMod.isTransferTransaction({ category: '  transfer ' }), true);
    assert.strictEqual(dbMod.isTransferTransaction({ paymentMethod: 'Transfer' }), true);
    assert.strictEqual(dbMod.isTransferTransaction({ transferPairId: 'pair_1' }), true);
    assert.strictEqual(dbMod.isTransferTransaction({ category: 'Food', paymentMethod: 'QRIS' }), false);

    const historySrc = readRepo('src/components/tabs/HistoryTab.tsx');
    assert(historySrc.includes('totalIncome: g.totalIncome'));
    assert(historySrc.includes('totalUsdIncome: g.totalUsdIncome'));
    assert(historySrc.includes('historyFlowStats.incomePct > 0'));
    assert(historySrc.includes('allTransactions ?? transactions'));
    assert(historySrc.includes('styles.monthHeaderRow'));
    assert(historySrc.includes('styles.monthAmountsCol'));
    assert(historySrc.includes('section.totalIncome + section.totalExpense'));

    const cardItemSrc = readRepo('src/components/AccountCardItem.tsx');
    assert(cardItemSrc.includes('resolvedSkin.isDarkBackground ? Palette.white : resolvedSkin.primaryText'));

    const motionSrc = readRepo('src/components/MotionPrimitives.tsx');
    assert(motionSrc.includes('setTransitionDir(direction)'));
    assert(motionSrc.includes('[active, transitionDir, progress, slideOffset]'));
    assert(motionSrc.includes('resetPressVisuals'));

    const pmIconSrc = readRepo('src/components/PaymentMethodIcon.tsx');
    assert(pmIconSrc.includes('brizzi'));
    assert(pmIconSrc.includes('tapcash'));
    assert(pmIconSrc.includes('shopee'));
    assert(pmIconSrc.includes("'dots-horizontal-circle-outline'"));
  });

  await test('Batch B: Formatter calendar/negative checks, modal FX conversion, privacyMode masking & modal resets hold', () => {
    const formatters = loadTsModule('src/utils/formatters.ts');
    assert.strictEqual(formatters.formatDateTime(undefined), '');
    assert.strictEqual(formatters.formatDateTime('2026-02-31'), '2026-02-31');
    assert.notStrictEqual(formatters.getDateStrFromTimestamp('2026-02-31'), '2026-02-31');
    assert.strictEqual(formatters.parseAmount('Rp 250.000,00-', 'IDR'), -250000);
    assert.strictEqual(formatters.parseAmount('-Rp 50.000', 'IDR'), -50000);

    // FX rate wired cleanly across currency-switching modals
    for (const file of [
      'src/components/modals/NewAccountModal.tsx',
      'src/components/modals/AllocationPlanModal.tsx',
      'src/components/modals/RoutineModal.tsx',
    ]) {
      const src = readRepo(file);
      assert(src.includes('convertAmountInputForCurrency('), `${file} missing convertAmountInputForCurrency`);
      assert(src.includes('exchangeRate'), `${file} missing exchangeRate prop`);
    }

    // Privacy mode masks modal amounts, progress percentages, signs, counterparty & counts
    for (const file of [
      'src/components/modals/RecordLentRepaymentModal.tsx',
      'src/components/modals/AdjustPocketModal.tsx',
      'src/components/modals/ManualTxModal.tsx',
      'src/components/modals/RoutineModal.tsx',
      'src/components/modals/TransferModal.tsx',
    ]) {
      const src = readRepo(file);
      assert(src.includes('privacyMode &&'), `${file} missing masked amount field`);
    }
    const accDetail = readRepo('src/components/modals/AccountDetailModal.tsx');
    assert(accDetail.includes('percentage={privacyMode ? 0 : allocatedPct}'));
    assert(accDetail.includes('percentage={privacyMode ? 0 : goalWidth}'));
    assert(accDetail.includes("'Target goal set'"));
    const txDetail = readRepo('src/components/modals/TxDetailModal.tsx');
    assert(txDetail.includes("privacyMode ? '••% settled'"));
    const runRoutine = readRepo('src/components/modals/RunRoutineModal.tsx');
    assert(runRoutine.includes("privacyMode ? '' : isIncome ? '+ ' : '- '"));
    const txRow = readRepo('src/components/TransactionItemRow.tsx');
    assert(txRow.includes("privacyMode ? '' : tx.lentTo?.trim()"));
    const analytics = readRepo('src/components/tabs/AnalyticsTab.tsx');
    assert(analytics.includes('disabled={privacyMode}'));
    assert(analytics.includes('!privacyMode && unbudgetedSpent > 0'));
    assert(analytics.includes("'•• categories'"));

    // Sheet maxHeight guard, TransferModal fresh reset, midnight guards & SettingsModal alert placement
    const sheetSrc = readRepo('src/components/BottomSheetModal.tsx');
    assert(sheetSrc.includes("maxHeight: '90%'"));
    const transferSrc = readRepo('src/components/modals/TransferModal.tsx');
    assert(transferSrc.includes('Fresh create session: reset From/To accounts'));
    const planSrc = readRepo('src/components/modals/AllocationPlanModal.tsx');
    assert(planSrc.includes('!saving && !duplicating && !deleting'));
    const settingsSrc = readRepo('src/components/modals/SettingsModal.tsx');
    assert(settingsSrc.includes('exportingPDF'));
    assert(settingsSrc.includes('</BottomSheetModal>\n\n      <CustomAlertModal'));
    const datePickerSrc = readRepo('src/components/modals/DatePickerModal.tsx');
    assert(datePickerSrc.includes('useSyncOnChange([visible, selectedDate],'));
    const monthPickerSrc = readRepo('src/components/modals/MonthPickerModal.tsx');
    assert(monthPickerSrc.includes('useSyncOnChange([visible, selectedMonth],'));
  });

  await test('Batch C: AI parser hardens EU/ID USD decimals, strict dates, foreign currency & signed overdrafts', async () => {
    const geminiClient = loadTsModule('src/services/geminiProxyClient.ts');
    assert.strictEqual(geminiClient.parseSafeAmount('1.250,50', 'USD'), 1250.5);
    assert.strictEqual(geminiClient.parseSafeAmount('12,50', 'USD'), 12.5);
    assert.strictEqual(geminiClient.parseSafeAmount('1,250.50', 'USD'), 1250.5);
    assert.strictEqual(geminiClient.parseSafeAmount('-125.50', 'USD', true), -125.5);
    assert.strictEqual(geminiClient.parseSafeAmount('(50.000)', 'IDR', true), -50000);
    assert.strictEqual(geminiClient.parseSafeAmount('-125.50', 'USD', false), 125.5);

    const sgd = geminiClient.normalizeAiCurrency('SGD');
    assert.strictEqual(sgd.currency, 'IDR');
    assert.strictEqual(sgd.detectedForeignCurrency, 'SGD');
    const sDollar = geminiClient.normalizeAiCurrency('S$');
    assert.strictEqual(sDollar.currency, 'IDR');
    assert.strictEqual(sDollar.detectedForeignCurrency, 'SGD');
    const usd = geminiClient.normalizeAiCurrency('USD ($)');
    assert.strictEqual(usd.currency, 'USD');
    assert.strictEqual(usd.detectedForeignCurrency, undefined);

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    assert.strictEqual(geminiClient.sanitizeAiDateStr('2026-02-30'), todayStr);
    assert.strictEqual(geminiClient.sanitizeAiDateStr('2099-01-01'), todayStr);
    assert.strictEqual(geminiClient.sanitizeAiDateStr('2026-10-15'), '2026-10-15');

    const receiptScanner = loadTsModule('src/services/receiptScanner.ts', {
      '@google/genai': { GoogleGenAI: function () {}, Type: {} },
    });
    const receiptNorm = receiptScanner.normalizeReceiptResult({
      merchantName: 'FairPrice',
      currency: 'S$',
      transactionDate: '2026-02-30',
      totalAmount: 18500,
      items: [{ name: ' Salmon ', quantity: 0.5, unitPrice: 20000, totalPrice: 10000 }],
    });
    assert.strictEqual(receiptNorm.detectedForeignCurrency, 'SGD');
    assert.strictEqual(receiptNorm.transactionDate, todayStr);
    assert.strictEqual(receiptNorm.items[0].quantity, 0.5);

    const statementScanner = loadTsModule('src/services/statementScanner.ts', {
      '@google/genai': { GoogleGenAI: function () {}, Type: {} },
      'react-native': { Platform: { OS: 'android' } },
      'expo-file-system/legacy': {},
      'expo-document-picker': {},
      './database': {},
    });
    const stmtNorm = statementScanner.normalizeStatementResult({
      bankName: 'DBS',
      currency: 'SGD',
      openingBalance: -120.5,
      closingBalance: 0,
      transactions: [
        {
          merchantName: 'Grab',
          transactionDate: '2099-12-31',
          type: 'expense',
          amount: '15,50',
          category: 'Transport',
        },
      ],
    });
    assert.strictEqual(stmtNorm.detectedForeignCurrency, 'SGD');
    assert.strictEqual(stmtNorm.openingBalance, -120);
    assert.strictEqual(stmtNorm.closingBalance, 0);
    assert.strictEqual(stmtNorm.transactions[0].transactionDate, todayStr);
  });

  await test('Batch C: errorHandling blocks secret leaks and avoids misclassifying context errors', async () => {
    const errorHandling = loadTsModule('src/utils/errorHandling.ts');
    const apiMsg = errorHandling.toUserFriendlyErrorMessage(
      new Error('Request failed: API Key AIzaSyD98765secret is invalid'),
      'receipt'
    );
    assert.ok(!apiMsg.includes('AIzaSyD') && !apiMsg.includes('API Key'));

    const secMsg = errorHandling.toUserFriendlyErrorMessage(
      new Error('Security check failed'),
      'general'
    );
    assert.ok(!secMsg.toLowerCase().includes('password-protected'));

    const fmtMsg = errorHandling.toUserFriendlyErrorMessage(
      new Error('Invalid date format'),
      'general'
    );
    assert.strictEqual(fmtMsg, 'Invalid date format');

    const diskQuotaMsg = errorHandling.toUserFriendlyErrorMessage(
      new Error('Disk quota exceeded'),
      'database'
    );
    assert.ok(!diskQuotaMsg.toLowerCase().includes('scanning service'));
  });

  await test('Batch C: database guards prototype pollution, invalid budgets & pocket/pair restore links', async () => {
    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': {},
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });
    const payload = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":500,"Food & Dining":150000,"Transfer":90000}'
    );
    const cleaned = dbMod.sanitizeCategoryBudgetsMap(payload, 'IDR');
    assert.strictEqual(({}).polluted, undefined);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(cleaned, 'constructor'), false);
    assert.strictEqual(cleaned['Food & Dining'], 150000);
    assert.strictEqual(cleaned.Transfer, undefined);

    assert.strictEqual(dbMod.sanitizeBudgetNumber(-5000, 'IDR'), 0);
    assert.strictEqual(dbMod.sanitizeBudgetNumber(Infinity, 'USD'), 0);
    assert.strictEqual(dbMod.validateImportedSettingValue('monthly_budget_2026-10_USD', '-100'), null);
    assert.strictEqual(dbMod.validateImportedSettingValue('daily_routines_v1', '{bad json'), null);
    assert.strictEqual(
      dbMod.validateImportedSettingValue('allocation_plans_IDR', '[{"id":"__proto__","title":"x","items":[]}]'),
      '[]'
    );

    const dbSrc = readRepo('src/services/database.ts');
    assert.ok(dbSrc.includes('export async function clearAndSetMonthlyBudget('));
    assert.ok(dbSrc.includes('pocketWalletMap.get(rawTxPocketId) === cleanTxWalletId'));
    assert.ok(dbSrc.includes('cleanPairId && cleanPairId !== cleanTxId && txIds.has(cleanPairId)'));
  });

  await test('Batch C: Worker proxy rejects binary disguised as CSV and oversized base64 text statements', async () => {
    const workerUrl = pathToFileURL(path.join(ROOT, 'workers/gemini-proxy/src/index.js')).href;
    const workerMod = await import(workerUrl);

    // Binary PNG header bytes (>= 32 base64 chars) sent as text/csv must fail with 400
    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const binRes = await workerMod.default.fetch(
      new Request('https://proxy.example/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'statement', mimeType: 'text/csv', base64: pngBase64 }),
      }),
      { GEMINI_API_KEY: 'dummy' }
    );
    assert.strictEqual(binRes.status, 400);

    // Oversized text CSV sent via base64 (> 120,000 decoded chars) must fail with 413
    const hugeCsvBase64 = Buffer.from('2026-10-01,Test,10000\n'.repeat(6500), 'utf8').toString('base64');
    const sizeRes = await workerMod.default.fetch(
      new Request('https://proxy.example/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'statement', mimeType: 'text/csv', base64: hugeCsvBase64 }),
      }),
      { GEMINI_API_KEY: 'dummy' }
    );
    assert.strictEqual(sizeRes.status, 413);
  });

  await test('Batch C: authService serializes biometric reset and async/fileStorage guards are wired', async () => {
    const authSrc = readRepo('src/services/authService.ts');
    assert.ok(authSrc.includes('runSerializedPinCheck(() => resetPinLockout())'));

    const appSrc = readRepo('App.tsx');
    assert.ok(appSrc.includes('importingStatementRef'));
    assert.ok(appSrc.includes('savingReceiptRef'));
    assert.ok(appSrc.includes('deleteReceiptImageIfLocal(persistedImageUri)'));
    assert.ok(appSrc.includes('accessibilityElementsHidden={isAppLocked}'));
    assert.ok(appSrc.includes('Math.max(Number(it.quantity) || 1, 0.01)'));
    assert.ok(appSrc.includes('Transaction Type Locked'));

    const hookSrc = readRepo('src/hooks/useFinanceData.ts');
    assert.ok(hookSrc.includes('loadSeqRef'));
    assert.ok(hookSrc.includes('clearAndSetMonthlyBudget'));

    const fileSrc = readRepo('src/utils/fileStorage.ts');
    assert.ok(fileSrc.includes('byteLength > MAX_BACKUP_FILE_BYTES'));

    for (const rel of [
      'src/components/modals/RunRoutineModal.tsx',
      'src/components/modals/PinSetupModal.tsx',
      'src/components/modals/ReviewReceiptModal.tsx',
      'src/components/modals/ReviewStatementModal.tsx',
      'src/components/AppLockScreen.tsx',
    ]) {
      const content = readRepo(rel);
      assert.ok(
        content.includes('Ref.current'),
        `${rel} missing synchronous useRef submit guard`
      );
    }
  });

  await test('CategoryIcon groups, bills/transport variants & ROUTINE_ICONS resolve without duplicates or missing glyphs', async () => {
    const iconMod = loadTsModule('src/components/CategoryIcon.tsx', {
      react: { default: { createElement: () => null }, createElement: () => null },
      '@expo/vector-icons': { MaterialCommunityIcons: function () {} },
      'lucide-react-native': new Proxy({}, { get: (_t, prop) => String(prop) }),
    });
    const routinesMod = loadTsModule('src/utils/routines.ts', {
      '../services/database': {},
      '../types': { isReservedTransferCategory: (n) => (n || '').trim().toLowerCase() === 'transfer' },
    });
    const mciGlyphs = require(path.join(
      ROOT,
      'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/MaterialCommunityIcons.json'
    ));

    assert(iconMod.AVAILABLE_ICONS.length >= 160, 'Expected rich catalog of category icons');
    assert.strictEqual(
      new Set(iconMod.AVAILABLE_ICONS).size,
      iconMod.AVAILABLE_ICONS.length,
      'AVAILABLE_ICONS contains duplicate keys'
    );

    const utilsGroup = iconMod.CATEGORY_ICON_GROUPS.find((g) => g.key === 'utilities');
    const trafficGroup = iconMod.CATEGORY_ICON_GROUPS.find((g) => g.key === 'traffic');
    assert(utilsGroup && utilsGroup.icons.length >= 30, 'Bills & Utilities should include rich variants');
    assert(trafficGroup && trafficGroup.icons.length >= 30, 'Transport & Travel should include rich variants');

    for (const grp of [...iconMod.CATEGORY_ICON_GROUPS, ...iconMod.POCKET_ICON_GROUPS]) {
      assert.strictEqual(
        new Set(grp.icons).size,
        grp.icons.length,
        `Group "${grp.key}" contains duplicate icons`
      );
      for (const ic of grp.icons) {
        if (ic.startsWith('mci:')) {
          const entry = iconMod.MCI_ICON_MAP[ic];
          assert(entry, `Missing MCI_ICON_MAP entry for ${ic}`);
          assert(mciGlyphs[entry.glyph] !== undefined, `Invalid MaterialCommunityIcons glyph "${entry.glyph}"`);
        } else {
          assert(iconMod.ICON_MAP[ic], `Missing ICON_MAP entry for ${ic}`);
        }
      }
    }

    const pocketBills = iconMod.POCKET_ICON_GROUPS.find((g) => g.key === 'bills');
    const pocketTravel = iconMod.POCKET_ICON_GROUPS.find((g) => g.key === 'travel');
    assert(pocketBills && pocketBills.icons.length >= 40, 'Pocket Bills group must include utilities & living icons');
    assert(pocketTravel && pocketTravel.icons.length >= 30, 'Pocket Travel group must include expanded transit icons');

    assert(
      routinesMod.ROUTINE_EXPENSE_ICONS.length > 0 && routinesMod.ROUTINE_INCOME_ICONS.length > 0,
      'ROUTINE_EXPENSE_ICONS and ROUTINE_INCOME_ICONS must both be non-empty'
    );
    assert.strictEqual(
      new Set(routinesMod.ROUTINE_ICONS).size,
      routinesMod.ROUTINE_ICONS.length,
      'ROUTINE_ICONS contains duplicate keys across Expense and Income groups'
    );
    for (const ic of routinesMod.ROUTINE_ICONS) {
      if (ic.startsWith('mci:')) {
        const entry = iconMod.MCI_ICON_MAP[ic];
        assert(entry, `Routine icon missing in MCI_ICON_MAP: ${ic}`);
        assert(mciGlyphs[entry.glyph] !== undefined, `Invalid MaterialCommunityIcons glyph "${entry.glyph}"`);
      } else {
        assert(iconMod.ICON_MAP[ic], `Routine icon missing in ICON_MAP: ${ic}`);
      }
    }

    const dbSrc = readRepo('src/services/database.ts');
    const dummySrc = readRepo('src/utils/devDummyData.ts');
    const hookSrc = readRepo('src/hooks/useFinanceData.ts');
    const appSrc = readRepo('App.tsx');
    const catModalSrc = readRepo('src/components/modals/CategoryManagerModal.tsx');
    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': {},
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });

    assert.strictEqual(typeof dbMod.updateCategory, 'function', 'database.ts must export updateCategory');
    assert(
      /\{\s*name:\s*'Transport',\s*type:\s*'expense',\s*icon:\s*'Route'/.test(dbSrc),
      'Default Transport category must use neutral Route icon instead of Car'
    );
    assert(
      /name:\s*'Transport',\s*type:\s*'expense',\s*icon:\s*'Route'/.test(dummySrc),
      'devDummyData Transport category must use neutral Route icon'
    );
    assert(dbSrc.includes("'transport_icon_neutral_v1'"), 'Missing transport_icon_neutral_v1 migration flag');
    assert(hookSrc.includes("transport: 'Route'"), 'SEMANTIC_CATEGORY_ICON_FALLBACKS should map transport to Route');
    assert(hookSrc.includes('handleUpdateCategory'), 'useFinanceData must expose handleUpdateCategory');
    assert(appSrc.includes('onUpdateCategory={finance.handleUpdateCategory}'), 'App.tsx must wire onUpdateCategory');
    assert(
      catModalSrc.includes('onUpdateCategory') && catModalSrc.includes('<Pencil'),
      'CategoryManagerModal must support inline icon/category editing via Pencil action'
    );
  });

  await test('Smart contextual transaction icons resolve per-item mode without cross-domain leaks', async () => {
    const iconMod = loadTsModule('src/components/CategoryIcon.tsx', {
      react: { default: { createElement: () => null }, createElement: () => null },
      '@expo/vector-icons': { MaterialCommunityIcons: function () {} },
      'lucide-react-native': new Proxy({}, { get: (_t, prop) => String(prop) }),
    });
    const matchMod = loadTsModule('src/utils/categoryIconMatch.ts', {});
    const resolveIcon = matchMod.resolveContextualCategoryIcon;

    // 1. Every icon referenced by smart matcher must resolve in ICON_MAP or MCI_ICON_MAP
    for (const ic of matchMod.getAllContextualIconNames()) {
      if (ic.startsWith('mci:')) {
        assert(iconMod.MCI_ICON_MAP[ic], `Smart contextual icon missing in MCI_ICON_MAP: ${ic}`);
      } else {
        assert(iconMod.ICON_MAP[ic], `Smart contextual icon missing in ICON_MAP: ${ic}`);
      }
    }

    // 2. Transport modes disambiguate cleanly (KRL, MRT, Bus, Motorbike, Car, Parking, Fuel)
    assert.strictEqual(resolveIcon('Transport', 'expense', { merchantName: 'KRL Commuter Line' }), 'mci:train');
    assert.strictEqual(resolveIcon('Transport', 'expense', { merchantName: 'Stasiun MRT Blok M' }), 'mci:subway-variant');
    assert.strictEqual(resolveIcon('Transport', 'expense', { merchantName: 'LRT Jabodebek' }), 'mci:tram');
    assert.strictEqual(resolveIcon('Transport', 'expense', { merchantName: 'TransJakarta' }), 'mci:bus-side');
    assert.strictEqual(resolveIcon('Transport', 'expense', { merchantName: 'GoRide' }), 'mci:motorbike');
    assert.strictEqual(resolveIcon('Transport', 'expense', { merchantName: 'GoCar' }), 'Car');
    assert.strictEqual(resolveIcon('Transport', 'expense', { merchantName: 'Parkir Motor Stasiun' }), 'CircleParking');
    assert.strictEqual(resolveIcon('Transport', 'expense', { merchantName: 'Bensin Motor Pertamina' }), 'Fuel');

    // 3. Word-boundary & precedence guards
    assert.strictEqual(resolveIcon('Transport', 'expense', { merchantName: 'Pakai Mobil' }), 'Car');
    assert.strictEqual(
      resolveIcon('Transport', 'expense', { merchantName: 'GoRide', notes: 'naik KRL setelahnya' }),
      'mci:motorbike'
    );
    assert.strictEqual(
      resolveIcon('Transport', 'expense', { merchantName: 'Tap Kartu', notes: 'Naik MRT Jakarta' }),
      'mci:subway-variant'
    );

    // 4. Cross-domain & neutral fallback guards
    assert.strictEqual(
      resolveIcon('Coffee & Snacks', 'expense', { merchantName: 'Kopi Kenangan', notes: 'dekat stasiun KRL' }),
      'Coffee'
    );
    assert.strictEqual(
      resolveIcon('Others', 'expense', { merchantName: 'KRL Commuter Line' }),
      null
    );
    assert.strictEqual(
      resolveIcon('Transport', 'expense', { merchantName: 'Ongkos Harian' }),
      null
    );
    assert.strictEqual(
      resolveIcon('Transport', 'expense', null),
      null
    );

    // 5. All transaction card consumers pass merchant/notes context cleanly
    const historySrc = readRepo('src/components/tabs/HistoryTab.tsx');
    const overviewSrc = readRepo('src/components/tabs/OverviewTab.tsx');
    const detailModalSrc = readRepo('src/components/modals/AccountDetailModal.tsx');
    const routineSrc = readRepo('src/components/modals/RoutineModal.tsx');
    const runRoutineSrc = readRepo('src/components/modals/RunRoutineModal.tsx');
    const statementSrc = readRepo('src/components/modals/ReviewStatementModal.tsx');
    const hookSrc = readRepo('src/hooks/useFinanceData.ts');
    const appSrc = readRepo('App.tsx');

    assert(hookSrc.includes('resolveContextualCategoryIcon'));
    assert(historySrc.includes('merchantName: item.merchantName'));
    assert(overviewSrc.includes('merchantName: tx.merchantName'));
    assert(detailModalSrc.includes('merchantName: tx.merchantName'));
    assert(routineSrc.includes('merchantName: item.merchantName'));
    assert(runRoutineSrc.includes('merchantName: item.merchantName'));
    assert(statementSrc.includes('merchantName: item.merchantName'));
    assert(appSrc.includes('merchantName: latestSelectedTx.merchantName'));
  });

  await test('Dev dummy showcase includes 1:1 accounts across Bank/E-Wallet/E-Money/Investment & valid invariants', async () => {
    const skins = loadTsModule('src/constants/cardSkins.ts');
    const dummyMod = loadTsModule('src/utils/devDummyData.ts', {});
    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': {},
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });

    const parsed = JSON.parse(dummyMod.buildDevDummyBackupJson());
    assert.strictEqual(parsed.wallets.length, 16, 'Expected 16 showcase wallets');

    const walletIds = new Set();
    const skinIds = new Set();
    for (const w of parsed.wallets) {
      assert(!walletIds.has(w.id), `Duplicate dummy wallet id ${w.id}`);
      walletIds.add(w.id);
      assert(skins.CARD_SKIN_REGISTRY[w.cardSkin], `Invalid cardSkin ${w.cardSkin}`);
      skinIds.add(w.cardSkin);
      assert(Number.isFinite(w.balance) && w.balance > 0, `Invalid balance on ${w.id}`);
    }

    // All 5 flagship 1:1 skins + Bank, E-Wallet, E-Money, Investment & Cash must be showcased
    for (const expectedSkin of [
      'krom_visa',
      'seabank_id',
      'blu_debit',
      'jago_visa_yellow',
      'bni_bank',
      'bca_paspor_blue',
      'mandiri_bank',
      'ewallet_gopay',
      'ewallet_ovo',
      'ewallet_dana',
      'bca_flazz_gen2',
      'mandiri_emoney',
      'bni_tapcash',
      'pegadaian_emas',
      'cash_leather',
    ]) {
      assert(skinIds.has(expectedSkin), `Missing showcase skin ${expectedSkin}`);
    }

    // Pocket allocations never exceed their parent wallet balance
    const pocketTotalsByWallet = new Map();
    for (const p of parsed.pockets) {
      assert(walletIds.has(p.walletId), `Orphan dummy pocket walletId ${p.walletId}`);
      pocketTotalsByWallet.set(
        p.walletId,
        (pocketTotalsByWallet.get(p.walletId) || 0) + p.balance
      );
    }
    for (const [wId, total] of pocketTotalsByWallet.entries()) {
      const parent = parsed.wallets.find((w) => w.id === wId);
      assert(total <= parent.balance, `Pockets exceed balance on ${wId}`);
    }

    // Every transaction references an active dummy wallet or explicit archived deleted wallet
    for (const tx of parsed.transactions) {
      assert(
        walletIds.has(tx.walletId) || String(tx.walletId).startsWith('w_dummy_deleted_'),
        `Transaction ${tx.id} references unknown walletId ${tx.walletId}`
      );
    }

    // Validate seeded routines via database allowlist validator
    const validatedRoutines = dbMod.validateImportedSettingValue(
      'daily_routines_v1',
      parsed.settings.daily_routines_v1
    );
    assert(validatedRoutines, 'daily_routines_v1 failed database import validation');
    const routines = JSON.parse(validatedRoutines);
    assert.strictEqual(routines.length, 1);
    assert.strictEqual(routines[0].items.length, 3);
  });

  await test('Routine item IDs never collide on duplicate/remount & legacy duplicate IDs auto-heal', () => {
    const dbMocks = {
      'expo-sqlite': {},
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    };
    const routinesMod = loadTsModule('src/utils/routines.ts', dbMocks);
    const dbMod = loadTsModule('src/services/database.ts', dbMocks);

    // 1. Unique generator avoids existing IDs and never collides across rapid calls
    const generated = new Set(['ritem_dup_2', 'ritem_add_2']);
    for (let i = 0; i < 40; i++) {
      const nextId = routinesMod.createUniqueRoutineItemId(generated, 'ritem_dup');
      assert.ok(nextId.startsWith('ritem_dup_'));
      assert.ok(!generated.has(nextId), `Colliding ID generated: ${nextId}`);
      generated.add(nextId);
    }

    // 2. sanitizeRoutineBundle auto-heals previously persisted colliding item IDs
    const rawCollidedBundle = {
      id: 'routine_commute',
      name: 'Work Commute',
      icon: 'Bus',
      activeDays: [],
      items: [
        { id: 'ritem_dup_2', merchantName: 'KRL Pergi', amount: 6000, type: 'expense', category: 'Transport', walletId: 'w_1', paymentMethod: 'E-Money' },
        { id: 'ritem_dup_2', merchantName: 'KRL Pulang', amount: 8000, type: 'expense', category: 'Transport', walletId: 'w_1', paymentMethod: 'E-Money' },
        { id: 'ritem_dup_2', merchantName: 'Parkir', amount: 10000, type: 'expense', category: 'Transport', walletId: 'w_1', paymentMethod: 'QRIS' },
      ],
    };
    const sanitizedBundle = routinesMod.sanitizeRoutineBundle(rawCollidedBundle, 0);
    assert(sanitizedBundle, 'sanitizeRoutineBundle returned null');
    assert.strictEqual(sanitizedBundle.items.length, 3);
    const bundleIds = sanitizedBundle.items.map((it) => it.id);
    assert.strictEqual(new Set(bundleIds).size, 3, `Expected 3 unique IDs, got ${bundleIds.join(', ')}`);
    assert.strictEqual(bundleIds[0], 'ritem_dup_2');
    assert.strictEqual(bundleIds[1], 'ritem_dup_2__2');
    assert.strictEqual(bundleIds[2], 'ritem_dup_2__3');

    // 3. database.sanitizeDailyRoutines also deduplicates persisted colliding item IDs deterministically
    const dbSanitized = dbMod.sanitizeDailyRoutines([rawCollidedBundle]);
    assert.strictEqual(dbSanitized.length, 1);
    assert.deepStrictEqual(
      dbSanitized[0].items.map((it) => it.id),
      ['ritem_dup_2', 'ritem_dup_2__2', 'ritem_dup_2__3']
    );

    // 4. RoutineModal must not regress to a resetting counter ref for item IDs
    const routineModalSrc = readRepo('src/components/modals/RoutineModal.tsx');
    assert(!routineModalSrc.includes('itemSeqRef'), 'RoutineModal must not use resetting itemSeqRef');
    assert(routineModalSrc.includes('createUniqueRoutineItemId'));
    assert(routineModalSrc.includes('resolveUniqueRoutineItemId'));
  });

  await test('reconcileWalletBalance computes main/total modes atomically & logs non-transfer adjustment tx', async () => {
    const dbState = {
      wallet: { balance: 721243, currency: 'IDR', type: 'Bank' },
      allocated: 500000,
      inserted: [],
      updates: [],
    };
    const fakeDb = {
      execAsync: async () => {},
      getAllAsync: async () => [],
      withTransactionAsync: async (fn) => fn(),
      withExclusiveTransactionAsync: async (fn) => fn(),
      getFirstAsync: async (sql) => {
        if (sql.includes('FROM wallets')) return { ...dbState.wallet };
        if (sql.includes('FROM pockets')) return { total: dbState.allocated };
        if (sql.includes('FROM app_settings')) return { value: '1' };
        if (sql.includes('COUNT(*)')) return { count: 1 };
        return null;
      },
      runAsync: async (sql, ...args) => {
        if (sql.includes('UPDATE wallets SET balance')) {
          dbState.wallet.balance = args[0];
          dbState.updates.push({ sql, args });
        } else if (sql.includes('INSERT INTO transactions')) {
          dbState.inserted.push({ sql, args });
        }
      },
    };
    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': { openDatabaseAsync: async () => fakeDb },
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });

    // 1. Main mode: bank unallocated 231.321 vs current 221.243 (with 500.000 in pockets)
    const resInc = await dbMod.reconcileWalletBalance('w_1', 231321, 'main', {
      logTransaction: true,
    });
    assert.strictEqual(resInc.allocated, 500000);
    assert.strictEqual(resInc.oldMain, 221243);
    assert.strictEqual(resInc.newMain, 231321);
    assert.strictEqual(resInc.newTotal, 731321);
    assert.strictEqual(resInc.delta, 10078);
    assert.strictEqual(dbState.wallet.balance, 731321);
    assert(resInc.loggedTxId && dbState.inserted.length === 1);
    const incArgs = dbState.inserted[0].args;
    assert.strictEqual(incArgs[2], 'Balance Adjustment'); // merchant_name
    assert.strictEqual(incArgs[3], 'Others'); // category (not Transfer)
    assert.strictEqual(incArgs[4], 'income'); // type
    assert.strictEqual(incArgs[5], 10078); // amount
    assert.strictEqual(incArgs[8], 'Bank Transfer'); // payment_method (not exact 'Transfer')
    assert(!incArgs[9].includes('231321') && !incArgs[9].includes('731321'), 'Notes must stay privacy-safe');

    // 2. Main mode decrease with logTransaction: true logs expense
    const resExp = await dbMod.reconcileWalletBalance('w_1', 200000, 'main', {
      logTransaction: true,
    });
    assert.strictEqual(resExp.delta, -31321);
    assert.strictEqual(dbState.wallet.balance, 700000);
    assert.strictEqual(dbState.inserted.length, 2);
    const expArgs = dbState.inserted[1].args;
    assert.strictEqual(expArgs[4], 'expense');
    assert.strictEqual(expArgs[5], 31321);

    // 3. Main mode with logTransaction: false updates wallet only
    const resNoLog = await dbMod.reconcileWalletBalance('w_1', 250000, 'main', {
      logTransaction: false,
    });
    assert.strictEqual(resNoLog.newTotal, 750000);
    assert.strictEqual(resNoLog.loggedTxId, undefined);
    assert.strictEqual(dbState.inserted.length, 2);

    // 4. Total mode still blocks going below allocated pocket funds
    await assert.rejects(
      () => dbMod.reconcileWalletBalance('w_1', 400000, 'total'),
      /allocated pocket funds/
    );

    // 5. No-op delta with logTransaction: true does not insert a zero-amount tx
    const resZero = await dbMod.reconcileWalletBalance('w_1', 250000, 'main', {
      logTransaction: true,
    });
    assert.strictEqual(resZero.delta, 0);
    assert.strictEqual(resZero.loggedTxId, undefined);
    assert.strictEqual(dbState.inserted.length, 2);
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
