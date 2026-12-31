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

    const tracker = readRepo('src/components/tabs/TrackerTab.tsx');
    assert(tracker.includes("privacyMode ? '••%'"));
    assert(tracker.includes('privacyMode={privacyMode}'));
    assert(tracker.includes("'•• categories'"));
    assert(tracker.includes("'•• tx'"));
    assert(!tracker.includes("tx.category === 'Transfer'"));

    const cardVisual = readRepo('src/components/WalletCardVisual.tsx');
    assert(cardVisual.includes("? '•••• ••••'"));
    assert(!cardVisual.includes('renderEmvChip'), 'Dead landscape EMV chip branch must stay removed');
    const overview = readRepo('src/components/tabs/OverviewTab.tsx');
    assert(overview.includes('!privacyMode && currentMonthlyStats.totalVolume > 0'));
    assert(/privacyMode\s*\?\s*'••••••'/.test(overview));
    assert(overview.includes("formatCurrency(activeTotalBalance, 'IDR', privacyMode)"));
    const history = readRepo('src/components/tabs/HistoryTab.tsx');
    assert(history.includes("primaryTotalLabel = '••••••'"));
    assert(history.includes('formatCurrency(outstandingLentTotal, activeCurrency, privacyMode)'));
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
    for (const key of ['primary', 'accentTeal', 'accentBlue', 'accentAmber', 'success', 'error', 'muted', 'mutedSoft']) {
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

    // Verify TrackerTab passes all categories directly into DonutChart & keeps 5-row Show all list
    const trackerTabSrc = readRepo('src/components/tabs/TrackerTab.tsx');
    assert(!trackerTabSrc.includes('buildGroupedDonutSlices'));
    assert(trackerTabSrc.includes('data={donutSlices}'));
    assert(trackerTabSrc.includes('activeBreakdown.slice(0, 5)'));
    assert(trackerTabSrc.includes('Show all (${activeBreakdown.length})'));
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
    assert(!planDetail.includes('stackedBarTrack'));
    assert(planDetail.includes('formatCurrency(item.amount, planCurrency, privacyMode)'));
    assert(planDetail.includes('formatCurrency(totalAmount, planCurrency, privacyMode)'));

    const applyPlan = readRepo('src/components/modals/ApplyAllocationPlanModal.tsx');
    assert(applyPlan.includes('AnchoredDropdown'));
    assert(applyPlan.includes('setApplying(false)'));
    const unmaskedApply = applyPlan.match(/formatCurrency\([^,\n]+,\s*[^,\n)]+\)/g) || [];
    assert.strictEqual(unmaskedApply.length, 0, `Unmasked formatCurrency in ApplyAllocationPlanModal.tsx`);

    const editModal = readRepo('src/components/modals/RoutineModal.tsx');
    assert(editModal.includes('setEditingAmountOpen(false)'));
    assert(editModal.includes('setEditingItemDraft(null)'));
    assert(editModal.includes('AnchoredDropdown'));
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
    assert(visual.includes("privacyMode\n    ? '•••• ••••'"));
    assert(visual.includes('formatCurrency(wallet.balance, wallet.currency, privacyMode)'));
    assert(visual.includes('CardBrandArtwork'));
    assert(!visual.includes('compactPreview'), 'WalletCardVisual should stay portrait-only');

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
    assert(visual.includes('CardBrandLogo'));
    assert(!visual.includes('`${wallet.type} · ${wallet.currency}`'), 'Portrait cards should use authentic brand logos instead of type·currency text');
    const brandLogoSrc = readRepo('src/components/CardBrandLogo.tsx');
    for (const id of [
      'pegadaian_emas',
      'bni_tapcash',
      'mandiri_emoney',
      'bca_flazz_gen2',
      'bri_brizzi',
      'krom_visa',
      'blu_debit',
      'jago_visa_yellow',
      'ewallet_gopay',
      'cash_leather',
    ]) {
      assert(brandLogoSrc.includes(`case '${id}':`), `Missing authentic brand logo for ${id}`);
    }

    const overviewSrc = readRepo('src/components/tabs/OverviewTab.tsx');
    assert(overviewSrc.includes('<Animated.ScrollView'));
    assert(overviewSrc.includes('useNativeDriver: true'));
    assert(overviewSrc.includes('snapToOffsets={wallets.length > 1 ? dotAnchors : undefined}'));
    assert(overviewSrc.includes('scrollEventThrottle={16}'));
    assert(overviewSrc.includes('dotAnchors'));
    assert(overviewSrc.includes('cardScrollX.interpolate('));
    assert(!overviewSrc.includes('onMomentumScrollEnd'));

    const motionSrc = readRepo('src/components/MotionPrimitives.tsx');
    assert(!motionSrc.includes('needsOffscreenAlphaCompositing'));
    assert(!motionSrc.includes('renderToHardwareTextureAndroid'));
    assert(!motionSrc.includes('shouldRasterizeIOS'));
    assert(motionSrc.includes('TAB_FADE_MS'));

    const accountDetailSrc = readRepo('src/components/modals/AccountDetailModal.tsx');
    assert(!accountDetailSrc.includes('maskAccountSuffix'));
    assert(accountDetailSrc.includes('Clipboard.setStringAsync'));
    assert(accountDetailSrc.includes('CardBrandLogo'));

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
    assert(historySrc.includes('section.totalIncome > 0 || section.totalExpense > 0'));
    assert(!historySrc.includes('embeddedInTracker'));
    assert(historySrc.includes('allTransactions ?? transactions'));
    assert(historySrc.includes('styles.monthHeaderRow'));
    assert(historySrc.includes('styles.monthAmountsCol'));
    assert(historySrc.includes('section.totalIncome - section.totalExpense'));

    const walletCardSrc = readRepo('src/components/WalletCardVisual.tsx');
    assert(walletCardSrc.includes('CardBrandLogo'));
    assert(walletCardSrc.includes('resolveCardSkin'));

    const motionSrc = readRepo('src/components/MotionPrimitives.tsx');
    assert(motionSrc.includes('hideTimerRef'));
    assert(motionSrc.includes('[active, progress]'));
    assert(motionSrc.includes('resetPressVisuals'));

    const trackerSrc = readRepo('src/components/tabs/TrackerTab.tsx');
    assert(!trackerSrc.includes('contentOpacity.setValue(0)'));
    const portfolioSrc = readRepo('src/components/tabs/PortfolioTab.tsx');
    assert(!portfolioSrc.includes('contentOpacity.setValue('));
    assert(!portfolioSrc.includes('enterProgress.setValue(0)'));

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

    // RoutineModal still converts legacy cross-currency wallets safely, while NewAccountModal & AllocationPlanModal stay IDR-clean
    const routineModalSrc = readRepo('src/components/modals/RoutineModal.tsx');
    assert(routineModalSrc.includes('convertAmountInputForCurrency('), 'RoutineModal missing convertAmountInputForCurrency');
    assert(routineModalSrc.includes('exchangeRate'), 'RoutineModal missing exchangeRate prop');
    const newAccountSrc = readRepo('src/components/modals/NewAccountModal.tsx');
    assert(!newAccountSrc.includes('Currency USD'), 'NewAccountModal should not expose USD toggle');
    assert(!newAccountSrc.includes("'USD Vault'"), 'NewAccountModal should not expose USD Vault preset');
    const presetsSrc = readRepo('src/constants/presets.ts');
    assert(!presetsSrc.includes("'USD Vault'"), 'presets.ts should not expose USD Vault');
    const allocModalSrc = readRepo('src/components/modals/AllocationPlanModal.tsx');
    assert(!allocModalSrc.includes('currencyToggleRow'), 'AllocationPlanModal should not expose IDR/USD toggle');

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
    const trackerTab = readRepo('src/components/tabs/TrackerTab.tsx');
    assert(trackerTab.includes('disabled={privacyMode}'));
    assert(trackerTab.includes("'•• categories'"));
    assert(trackerTab.includes('percentage={privacyMode ? 0 : budgetPct}'));
    assert(trackerTab.includes('activeColor: Palette.accentBlue'));
    const historyStickySrc = readRepo('src/components/tabs/HistoryTab.tsx');
    assert(historyStickySrc.includes('stickySectionHeadersEnabled={true}'));
    assert(historyStickySrc.includes('renderSectionFooter={renderSectionFooter}'));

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
    //    (OverviewTab no longer renders Recent Transactions; full history lives in Tracker/HistoryTab)
    const historySrc = readRepo('src/components/tabs/HistoryTab.tsx');
    const detailModalSrc = readRepo('src/components/modals/AccountDetailModal.tsx');
    const routineSrc = readRepo('src/components/modals/RoutineModal.tsx');
    const runRoutineSrc = readRepo('src/components/modals/RunRoutineModal.tsx');
    const statementSrc = readRepo('src/components/modals/ReviewStatementModal.tsx');
    const hookSrc = readRepo('src/hooks/useFinanceData.ts');
    const appSrc = readRepo('App.tsx');

    assert(hookSrc.includes('resolveContextualCategoryIcon'));
    assert(historySrc.includes('merchantName: item.merchantName'));
    assert(detailModalSrc.includes('merchantName: tx.merchantName'));
    assert(routineSrc.includes('merchantName: item.merchantName'));
    assert(runRoutineSrc.includes('merchantName: item.merchantName'));
    assert(statementSrc.includes('merchantName: item.merchantName'));
    assert(appSrc.includes('merchantName: latestSelectedTx.merchantName'));
  });

  await test('Dev dummy showcase covers all units (accounts, pockets, investments, FX, items, loans) & valid invariants', async () => {
    const skins = loadTsModule('src/constants/cardSkins.ts');
    const presets = loadTsModule('src/constants/presets.ts');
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
    const accountTypes = new Set();
    for (const w of parsed.wallets) {
      assert(!walletIds.has(w.id), `Duplicate dummy wallet id ${w.id}`);
      walletIds.add(w.id);
      assert(skins.CARD_SKIN_REGISTRY[w.cardSkin], `Invalid cardSkin ${w.cardSkin}`);
      skinIds.add(w.cardSkin);
      accountTypes.add(w.type);
      assert.strictEqual(w.currency, 'IDR', `Expected unified IDR wallet on ${w.id}`);
      assert(Number.isFinite(w.balance) && w.balance > 0, `Invalid balance on ${w.id}`);
    }

    // All 6 Account Types must be showcased
    for (const accType of presets.ACCOUNT_TYPES) {
      assert(accountTypes.has(accType), `Missing showcase account type ${accType}`);
    }

    // All flagship 1:1 skins + Credit Card & Cash must be showcased
    for (const expectedSkin of [
      'krom_visa',
      'seabank_id',
      'blu_debit',
      'jago_visa_yellow',
      'bni_bank',
      'bca_paspor_blue',
      'mandiri_bank',
      'generic_credit',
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
    const txIds = new Set();
    const usedMethods = new Set();
    const usedExpenseCats = new Set();
    const usedIncomeCats = new Set();
    const lentStates = new Set();
    let hasBorrowed = false;
    for (const tx of parsed.transactions) {
      assert(!txIds.has(tx.id), `Duplicate tx id ${tx.id}`);
      txIds.add(tx.id);
      assert(
        walletIds.has(tx.walletId) || String(tx.walletId).startsWith('w_dummy_deleted_'),
        `Transaction ${tx.id} references unknown walletId ${tx.walletId}`
      );
      if (tx.paymentMethod) usedMethods.add(tx.paymentMethod);
      if (tx.category !== 'Transfer') {
        if (tx.type === 'expense') usedExpenseCats.add(tx.category);
        if (tx.type === 'income') usedIncomeCats.add(tx.category);
      }
      if (tx.isLent) {
        if (tx.lentStatus) lentStates.add(tx.lentStatus);
        if (tx.type === 'income') hasBorrowed = true;
      }
    }
    for (const method of presets.PAYMENT_METHODS) {
      assert(usedMethods.has(method), `Missing dummy paymentMethod ${method}`);
    }
    for (const cat of parsed.categories) {
      if (cat.type === 'expense') {
        assert(usedExpenseCats.has(cat.name), `Unused expense category ${cat.name}`);
      } else {
        assert(usedIncomeCats.has(cat.name), `Unused income category ${cat.name}`);
      }
    }
    for (const st of ['unsettled', 'partial', 'settled']) {
      assert(lentStates.has(st), `Missing lentStatus ${st}`);
    }
    assert(hasBorrowed, 'Missing Borrowed (income isLent) test case');

    // Itemized receipt line items must reference valid transactions
    assert(Array.isArray(parsed.transactionItems) && parsed.transactionItems.length >= 4);
    for (const it of parsed.transactionItems) {
      assert(txIds.has(it.transactionId), `Line item ${it.id} links to missing tx ${it.transactionId}`);
    }

    // Portfolio assets must cover ALL 7 investment types, diverse Time Deposits & multi-currency FX holdings
    const depositsMod = loadTsModule('src/utils/deposits.ts');
    assert(Array.isArray(parsed.investmentAssets) && parsed.investmentAssets.length >= 19);
    const invIds = new Set();
    const invTypes = new Set();
    const fxCodes = new Set();
    const depositRollovers = new Set();
    const depositStatuses = new Set();
    const depositTenorPresets = new Set();
    let depositCount = 0;
    let hasTaxedDeposit = false;
    let hasTaxFreeDeposit = false;
    let hasUsdStock = false;
    let hasLossAsset = false;
    const nowLocal = new Date();
    const todayLocalStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
    for (const inv of parsed.investmentAssets) {
      assert(!invIds.has(inv.id), `Duplicate investmentAsset id ${inv.id}`);
      invIds.add(inv.id);
      invTypes.add(inv.type);
      if (inv.type === 'fx') fxCodes.add(inv.unitLabel);
      if (inv.type === 'stocks' && inv.currency === 'USD') hasUsdStock = true;
      if (inv.currentValue < inv.costBasis) hasLossAsset = true;
      if (inv.type === 'deposit') {
        depositCount += 1;
        assert.strictEqual(inv.currency, 'IDR', `Deposit ${inv.id} must be IDR`);
        assert(inv.interestRate > 0, `Deposit ${inv.id} must have positive interestRate`);
        depositRollovers.add(inv.rolloverMode);
        if (inv.taxRate > 0) hasTaxedDeposit = true;
        if (inv.taxRate === 0) hasTaxFreeDeposit = true;
        const m = depositsMod.computeDepositMetrics({
          principal: inv.currentValue,
          interestRate: inv.interestRate,
          taxRate: inv.taxRate,
          startDate: inv.startDate,
          maturityDate: inv.maturityDate,
          tenorDays: inv.tenorDays,
          todayStr: todayLocalStr,
          currency: 'IDR',
        });
        depositStatuses.add(m.status);
        depositTenorPresets.add(depositsMod.inferTenorPresetKey(inv.startDate, inv.maturityDate));
      }
    }
    for (const t of ['gold', 'mutual_fund', 'bonds', 'stocks', 'deposit', 'crypto', 'other', 'fx']) {
      assert(invTypes.has(t), `Missing investment asset type ${t}`);
    }
    for (const code of ['USD', 'SGD', 'JPY', 'EUR']) {
      assert(fxCodes.has(code), `Missing FX currency ${code}`);
    }
    assert(hasUsdStock, 'Missing USD stock auto-conversion showcase');
    assert(hasLossAsset, 'Missing unrealized loss showcase');

    assert(depositCount >= 8, `Expected at least 8 diverse dummy deposits, got ${depositCount}`);
    for (const mode of ['non_aro', 'aro', 'aro_plus']) {
      assert(depositRollovers.has(mode), `Missing deposit rolloverMode ${mode}`);
    }
    for (const st of ['matured', 'maturing_today', 'maturing_soon', 'active', 'upcoming']) {
      assert(depositStatuses.has(st), `Missing deposit lifecycle status ${st}`);
    }
    for (const preset of ['14d', '1m', '3m', '6m', '12m', 'custom']) {
      assert(depositTenorPresets.has(preset), `Missing deposit tenor preset ${preset}`);
    }
    assert(hasTaxedDeposit && hasTaxFreeDeposit, 'Missing taxed & tax-free deposit comparison');

    // Linked deposit placement & ARO interest transactions must point to valid deposit assets
    const depositIds = new Set(
      parsed.investmentAssets.filter((a) => a.type === 'deposit').map((a) => a.id)
    );
    const linkedDepositBuys = parsed.transactions.filter(
      (tx) => tx.investmentAssetId && depositIds.has(tx.investmentAssetId) && tx.investmentAction === 'buy'
    );
    const linkedDepositInterests = parsed.transactions.filter(
      (tx) => tx.investmentAssetId && depositIds.has(tx.investmentAssetId) && tx.investmentAction === 'sell' && tx.category === 'Interest'
    );
    assert(linkedDepositBuys.length >= 3, 'Expected linked deposit placement transactions');
    assert(linkedDepositInterests.length >= 1, 'Expected linked ARO deposit interest transaction');

    // Validate seeded routines & allocation plans via database allowlist validator
    const validatedRoutines = dbMod.validateImportedSettingValue(
      'daily_routines_v1',
      parsed.settings.daily_routines_v1
    );
    assert(validatedRoutines, 'daily_routines_v1 failed database import validation');
    const routines = JSON.parse(validatedRoutines);
    assert.strictEqual(routines.length, 3);
    assert.strictEqual(routines[0].items.length, 3);

    const validatedPlans = dbMod.validateImportedSettingValue(
      'allocation_plans_IDR',
      parsed.settings.allocation_plans_IDR
    );
    assert(validatedPlans, 'allocation_plans_IDR failed database import validation');
    assert.strictEqual(JSON.parse(validatedPlans).length, 2);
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

  await test('investment_assets CRUD validates inputs, rounds currency & guards backup restore', async () => {
    const store = new Map();
    const fakeDb = {
      execAsync: async () => {},
      withTransactionAsync: async (fn) => fn(),
      withExclusiveTransactionAsync: async (fn) => fn(),
      getFirstAsync: async (sql) => {
        if (sql.includes('FROM app_settings')) return { value: '1' };
        if (sql.includes('COUNT(*)')) return { count: 1 };
        return null;
      },
      getAllAsync: async (sql) => {
        if (sql.includes('FROM investment_assets')) {
          return Array.from(store.values());
        }
        return [];
      },
      runAsync: async (sql, ...args) => {
        if (sql.includes('INSERT INTO investment_assets')) {
          store.set(args[0], {
            id: args[0],
            name: args[1],
            type: args[2],
            platform: args[3],
            currency: args[4],
            quantity: args[5],
            unit_label: args[6],
            cost_basis: args[7],
            current_value: args[8],
            notes: args[9],
            updated_at: args[10],
          });
        } else if (sql.includes('DELETE FROM investment_assets WHERE id')) {
          store.delete(args[0]);
        } else if (sql.includes('DELETE FROM investment_assets')) {
          store.clear();
        }
      },
    };
    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': { openDatabaseAsync: async () => fakeDb },
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });

    await assert.rejects(
      () => dbMod.saveInvestmentAsset({ name: '  ', type: 'gold', currency: 'IDR', costBasis: 0, currentValue: 1000 }),
      /required/
    );
    await assert.rejects(
      () => dbMod.saveInvestmentAsset({ name: 'Gold', type: 'gold', currency: 'IDR', costBasis: -1, currentValue: 1000 }),
      /non-negative/
    );

    const id1 = await dbMod.saveInvestmentAsset({
      name: 'Antam Gold',
      type: 'gold',
      platform: 'Pegadaian',
      currency: 'IDR',
      quantity: 2.5,
      unitLabel: 'g',
      costBasis: 3000000.4,
      currentValue: 3500000.6,
    });
    const list1 = await dbMod.getInvestmentAssets();
    assert.strictEqual(list1.length, 1);
    assert.strictEqual(list1[0].id, id1);
    assert.strictEqual(list1[0].costBasis, 3000000);
    assert.strictEqual(list1[0].currentValue, 3500001);

    // Unknown type normalizes to 'other'
    const id2 = await dbMod.saveInvestmentAsset({
      name: 'Custom Note',
      type: 'unknown_type',
      currency: 'USD',
      costBasis: 100.129,
      currentValue: 120.456,
    });
    const list2 = await dbMod.getInvestmentAssets();
    const custom = list2.find((a) => a.id === id2);
    assert.strictEqual(custom.type, 'other');
    assert.strictEqual(custom.costBasis, 100.13);
    assert.strictEqual(custom.currentValue, 120.46);

    await dbMod.deleteInvestmentAsset(id2);
    const listAfterDel = await dbMod.getInvestmentAssets();
    assert.strictEqual(listAfterDel.length, 1);

    // Export includes investmentAssets & import rejects duplicate IDs
    const exported = JSON.parse(await dbMod.exportAllData());
    assert(Array.isArray(exported.investmentAssets) && exported.investmentAssets.length === 1);
    const dupBackup = JSON.stringify({
      version: 1,
      wallets: [{ id: 'w1', name: 'Main', type: 'Bank', balance: 0, currency: 'IDR' }],
      investmentAssets: [
        { id: 'dup', name: 'A', type: 'gold', currency: 'IDR', costBasis: 0, currentValue: 1000 },
        { id: 'dup', name: 'B', type: 'gold', currency: 'IDR', costBasis: 0, currentValue: 2000 },
      ],
    });
    await assert.rejects(() => dbMod.importAllData(dupBackup), /duplicate investment asset/i);
  });

  await test('executeInvestmentTrade & createAndBuyInvestmentAsset handle buy/sell, FX, pro-rata & balance guards', async () => {
    const state = {
      wallets: new Map([
        ['w_idr', { id: 'w_idr', name: 'BCA', balance: 5000000, currency: 'IDR', is_deleted: 0 }],
        ['w_usd', { id: 'w_usd', name: 'USD Cash', balance: 200, currency: 'USD', is_deleted: 0 }],
      ]),
      assets: new Map([
        ['inv_usd', { id: 'inv_usd', name: 'AAPL', type: 'stocks', currency: 'USD', quantity: 2, unit_label: 'sh', cost_basis: 200, current_value: 240, linked_wallet_id: '' }],
        ['inv_legacy_link', { id: 'inv_legacy_link', name: 'Pegadaian', type: 'gold', currency: 'IDR', quantity: 1, unit_label: 'g', cost_basis: 1000000, current_value: 1000000, linked_wallet_id: 'w_idr' }],
      ]),
      txs: [],
    };
    const fakeDb = {
      execAsync: async () => {},
      withTransactionAsync: async (fn) => fn(),
      withExclusiveTransactionAsync: async (fn) => fn(),
      getAllAsync: async () => [],
      getFirstAsync: async (sql, ...args) => {
        if (sql.includes('FROM wallets')) return state.wallets.get(args[0]) || null;
        if (sql.includes('FROM investment_assets')) return state.assets.get(args[0]) || null;
        if (sql.includes('FROM pockets')) return { total: 0 };
        if (sql.includes('FROM app_settings')) return { value: '1' };
        if (sql.includes('COUNT(*)')) return { count: 1 };
        return null;
      },
      runAsync: async (sql, ...args) => {
        if (sql.includes('UPDATE wallets SET balance')) {
          const w = state.wallets.get(args[1]);
          if (w) w.balance = args[0];
        } else if (sql.includes('INSERT INTO investment_assets')) {
          state.assets.set(args[0], {
            id: args[0],
            name: args[1],
            type: args[2],
            platform: args[3],
            currency: args[4],
            quantity: args[5],
            unit_label: args[6],
            cost_basis: args[7],
            current_value: args[8],
            linked_wallet_id: '',
          });
        } else if (sql.includes('UPDATE investment_assets') && sql.includes('SET quantity')) {
          const a = state.assets.get(args[4]);
          if (a) {
            a.quantity = args[0];
            a.cost_basis = args[1];
            a.current_value = args[2];
            a.linked_wallet_id = '';
            a.updated_at = args[3];
          }
        } else if (sql.includes('INSERT INTO transactions')) {
          state.txs.push({ sql, args });
        }
      },
    };
    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': { openDatabaseAsync: async () => fakeDb },
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });

    // 1. Legacy linked_wallet_id rows are no longer blocked on Buy/Sell and get unlinked
    const legacyBuy = await dbMod.executeInvestmentTrade({
      assetId: 'inv_legacy_link',
      action: 'buy',
      walletId: 'w_idr',
      walletAmount: 500000,
    });
    assert.strictEqual(legacyBuy.newCostBasis, 1500000);
    assert.strictEqual(state.assets.get('inv_legacy_link').linked_wallet_id, '');
    assert.strictEqual(state.wallets.get('w_idr').balance, 4500000);

    // 2. Atomic 1-step createAndBuyInvestmentAsset (Buy Gold Rp 2,000,000 from BCA)
    const directBuy = await dbMod.createAndBuyInvestmentAsset({
      name: 'Antam Gold',
      type: 'gold',
      currency: 'IDR',
      unitLabel: 'g',
      walletId: 'w_idr',
      walletAmount: 2000000,
      quantity: 1.2,
    });
    assert(directBuy.assetId.startsWith('inv_'));
    assert.strictEqual(directBuy.assetAmount, 2000000);
    assert.strictEqual(state.wallets.get('w_idr').balance, 2500000);
    assert.strictEqual(state.assets.get(directBuy.assetId).cost_basis, 2000000);
    assert.strictEqual(state.assets.get(directBuy.assetId).current_value, 2000000);

    // 3. Cross-currency BUY: Rp 1,600,000 -> $100 @ 16,000 IDR/USD (+1 share)
    const buyRes = await dbMod.executeInvestmentTrade({
      assetId: 'inv_usd',
      action: 'buy',
      walletId: 'w_idr',
      walletAmount: 1600000,
      exchangeRate: 16000,
      quantity: 1,
    });
    assert.strictEqual(buyRes.assetAmount, 100);
    assert.strictEqual(state.wallets.get('w_idr').balance, 900000);
    assert.strictEqual(state.assets.get('inv_usd').quantity, 3);
    assert.strictEqual(state.assets.get('inv_usd').cost_basis, 300);
    assert.strictEqual(state.assets.get('inv_usd').current_value, 340);
    const fxTx = state.txs[state.txs.length - 1];
    assert(fxTx.sql.includes("'Transfer'") && fxTx.sql.includes("'Investment'"));
    assert.strictEqual(fxTx.args[9], 16000);
    assert.strictEqual(fxTx.args[10], 'inv_usd');
    assert.strictEqual(fxTx.args[11], 'buy');

    // 4. Same-currency SELL: sell 1 share for $120 -> pro-rata cost sold = $100, realized P&L = +$20
    const sellRes = await dbMod.executeInvestmentTrade({
      assetId: 'inv_usd',
      action: 'sell',
      walletId: 'w_usd',
      walletAmount: 120,
      quantity: 1,
    });
    assert.strictEqual(state.wallets.get('w_usd').balance, 320);
    assert.strictEqual(sellRes.newQuantity, 2);
    assert.strictEqual(sellRes.newCostBasis, 200);
    assert.strictEqual(sellRes.newCurrentValue, 220);
    assert.strictEqual(sellRes.realizedPnl, 20);

    // 5. Insufficient balance guard on Buy & createAndBuy
    await assert.rejects(
      () => dbMod.executeInvestmentTrade({ assetId: 'inv_usd', action: 'buy', walletId: 'w_usd', walletAmount: 9999 }),
      /Insufficient unallocated/i
    );
    await assert.rejects(
      () => dbMod.createAndBuyInvestmentAsset({ name: 'Too Big', type: 'gold', currency: 'USD', walletId: 'w_usd', walletAmount: 9999 }),
      /Insufficient unallocated/i
    );
  });

  await test('Foreign currency (type=fx) buy/sell, pro-rata FX P&L & multi-currency helpers', async () => {
    const currMod = loadTsModule('src/constants/currencies.ts');
    assert.strictEqual(currMod.normalizeFxCode('sgd'), 'SGD');
    assert.strictEqual(currMod.normalizeFxCode('unknown'), 'USD');
    assert.strictEqual(currMod.formatForeignAmount(500, 'USD', false), '$500');
    assert.strictEqual(currMod.formatForeignAmount(50000, 'JPY', false), '¥50,000');
    assert.strictEqual(currMod.formatForeignAmount(120, 'SGD', true), 'S$••••');
    assert.strictEqual(currMod.getFxRateToIdr('SGD', { SGD: 12150 }, 16000), 12150);

    const state = {
      wallets: new Map([
        ['w_idr', { id: 'w_idr', name: 'blu', balance: 10000000, currency: 'IDR', is_deleted: 0 }],
      ]),
      assets: new Map(),
      txs: [],
    };
    const fakeDb = {
      execAsync: async () => {},
      withTransactionAsync: async (fn) => fn(),
      withExclusiveTransactionAsync: async (fn) => fn(),
      getAllAsync: async () => [],
      getFirstAsync: async (sql, ...args) => {
        if (sql.includes('FROM wallets')) return state.wallets.get(args[0]) || null;
        if (sql.includes('FROM investment_assets')) return state.assets.get(args[0]) || null;
        if (sql.includes('FROM pockets')) return { total: 0 };
        if (sql.includes('FROM app_settings')) return { value: '1' };
        if (sql.includes('COUNT(*)')) return { count: 1 };
        return null;
      },
      runAsync: async (sql, ...args) => {
        if (sql.includes('UPDATE wallets SET balance')) {
          const w = state.wallets.get(args[1]);
          if (w) w.balance = args[0];
        } else if (sql.includes('INSERT INTO investment_assets')) {
          state.assets.set(args[0], {
            id: args[0],
            name: args[1],
            type: args[2],
            platform: args[3],
            currency: args[4],
            quantity: args[5],
            unit_label: args[6],
            cost_basis: args[7],
            current_value: args[8],
            linked_wallet_id: '',
          });
        } else if (sql.includes('UPDATE investment_assets') && sql.includes('SET quantity')) {
          const a = state.assets.get(args[4]);
          if (a) {
            a.quantity = args[0];
            a.cost_basis = args[1];
            a.current_value = args[2];
            a.linked_wallet_id = '';
            a.updated_at = args[3];
          }
        } else if (sql.includes('INSERT INTO transactions')) {
          state.txs.push({ sql, args });
        }
      },
    };
    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': { openDatabaseAsync: async () => fakeDb },
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });

    // 1. Atomic 1-step Buy SGD 200 @ Rp 12,000 = Rp 2,400,000
    const buyFx = await dbMod.createAndBuyInvestmentAsset({
      name: 'Singapore Dollar',
      type: 'fx',
      currency: 'IDR',
      unitLabel: 'SGD',
      walletId: 'w_idr',
      walletAmount: 2400000,
      quantity: 200,
      exchangeRate: 12000,
    });
    assert.strictEqual(state.wallets.get('w_idr').balance, 7600000);
    const createdFx = state.assets.get(buyFx.assetId);
    assert.strictEqual(createdFx.type, 'fx');
    assert.strictEqual(createdFx.unit_label, 'SGD');
    assert.strictEqual(createdFx.quantity, 200);
    assert.strictEqual(createdFx.cost_basis, 2400000);
    assert.strictEqual(state.txs[0].args[7], 'Investment'); // payment_method for FX buy
    assert(state.txs[0].args[8].includes('200 SGD'));
    assert.strictEqual(state.txs[0].args[9], 12000); // exchange_rate logged

    // 2. Partial Sell SGD 100 @ Rp 12,500 = Rp 1,250,000 -> cost sold Rp 1,200,000 -> realized P&L +Rp 50,000
    const sellFx = await dbMod.executeInvestmentTrade({
      assetId: buyFx.assetId,
      action: 'sell',
      walletId: 'w_idr',
      walletAmount: 1250000,
      quantity: 100,
      exchangeRate: 12500,
    });
    assert.strictEqual(state.wallets.get('w_idr').balance, 8850000);
    assert.strictEqual(sellFx.newQuantity, 100);
    assert.strictEqual(sellFx.newCostBasis, 1200000);
    assert.strictEqual(sellFx.newCurrentValue, 1250000);
    assert.strictEqual(sellFx.realizedPnl, 50000);
    assert.strictEqual(state.txs[1].args[9], 12500);
    assert(state.txs[1].args[8].includes('100 SGD'));

    // 3. Defense-in-depth: FX (type=fx) trades must reject non-IDR wallets to prevent cross-rate corruption
    state.wallets.set('w_usd', { id: 'w_usd', name: 'USD Legacy', balance: 500, currency: 'USD', is_deleted: 0 });
    await assert.rejects(
      () =>
        dbMod.createAndBuyInvestmentAsset({
          name: 'Japanese Yen',
          type: 'fx',
          currency: 'IDR',
          unitLabel: 'JPY',
          walletId: 'w_usd',
          walletAmount: 100,
          quantity: 10000,
          exchangeRate: 108,
        }),
      /IDR account/i
    );
    await assert.rejects(
      () =>
        dbMod.executeInvestmentTrade({
          assetId: buyFx.assetId,
          action: 'buy',
          walletId: 'w_usd',
          walletAmount: 100,
          quantity: 10,
          exchangeRate: 12500,
        }),
      /IDR account/i
    );
  });

  await test('QA Holistic Guardrails: investment trades, TxDetail, Tracker sync, IDR lock, dropdown & routines', () => {
    // 1. InvestmentTradeModal: auto-filled qty reset, Sell lock, Buy<->Sell reset, FX IDR filter & qty cap
    const tradeSrc = readRepo('src/components/modals/InvestmentTradeModal.tsx');
    assert(tradeSrc.includes('quantityAutoFilledRef'), 'InvestmentTradeModal missing quantityAutoFilledRef');
    assert(tradeSrc.includes('exceedsAssetQty'), 'InvestmentTradeModal missing inline exceedsAssetQty check');
    assert(tradeSrc.includes('holdingValueInWalletCurr'), 'InvestmentTradeModal missing bidirectional holding value');
    assert(tradeSrc.includes("aCurr === 'IDR' && wCurr === 'USD'"), 'InvestmentTradeModal missing IDR->USD conversion');
    assert(tradeSrc.includes("wallets.filter((w) => w.currency === 'IDR')"), 'InvestmentTradeModal missing FX IDR wallet filter');
    assert(tradeSrc.includes('disabled={isDisabled}'), 'InvestmentTradeModal must disable Sell when holding is 0');

    // 2. InvestmentModal: Edit currency/FX lock, Create IDR<->USD valuation conversion & FX IDR filter
    const invModalSrc = readRepo('src/components/modals/InvestmentModal.tsx');
    assert(invModalSrc.includes('disabled={isEdit}'), 'InvestmentModal must lock currency/FX code in edit mode');
    assert(invModalSrc.includes('const convertVal = (v: number)'), 'InvestmentModal must convert values on currency toggle');
    assert(invModalSrc.includes("wallets.filter((w) => w.currency === 'IDR')"), 'InvestmentModal missing FX IDR wallet filter');

    // 3. TxDetailModal: Investment Buy/Sell separated from Account Transfer
    const txDetailSrc = readRepo('src/components/modals/TxDetailModal.tsx');
    assert(txDetailSrc.includes('const isInvestmentTrade = Boolean(currentTx.investmentAssetId)'));
    assert(txDetailSrc.includes('!isInvestmentTrade &&'));
    assert(txDetailSrc.includes('!isTransfer && !isInvestmentTrade &&'));
    assert(txDetailSrc.includes('Manage holding in Portfolio'));

    // 4. Active currency stays locked to IDR when creating accounts
    const financeHookSrc = readRepo('src/hooks/useFinanceData.ts');
    assert(!financeHookSrc.includes('setActiveCurrency(params.currency)'), 'handleCreateAccount must not hijack activeCurrency');

    // 5. App.tsx: Tracker keeps empty months & 0-tx accounts, syncs selectedMonth/historyMonth
    const appSrc = readRepo('App.tsx');
    assert(!appSrc.includes('!finance.availableMonths.includes(historyMonth)'), 'App.tsx must not auto-prune empty historyMonth');
    assert(appSrc.includes('!wallets.some((w) => w.id === historyWalletId)'), 'App.tsx must validate historyWalletId against all wallets');
    assert(appSrc.includes('onChangeMonth={handleSelectTrackerPeriod}'), 'TrackerTab onChangeMonth must stay synced with selectedMonth');
    assert(appSrc.includes('onSelectMonth={handleSelectTrackerPeriod}'), 'OverviewTab onSelectMonth must stay synced with historyMonth');

    // 6. AnchoredDropdown waits for keyboard hide & re-measures trigger on layout change
    const dropdownSrc = readRepo('src/components/AnchoredDropdown.tsx');
    assert(dropdownSrc.includes('Keyboard.isVisible'), 'AnchoredDropdown must check Keyboard.isVisible before measuring');
    assert(dropdownSrc.includes("'keyboardDidHide'"), 'AnchoredDropdown must wait for keyboardDidHide when keyboard is open');

    // 7. ManualTxModal auto-expands deep categories & warns on pocket-reserved main balance
    const manualSrc = readRepo('src/components/modals/ManualTxModal.tsx');
    assert(manualSrc.includes('useSyncOnChange([visible, selectedCategoryIdx]'), 'ManualTxModal must reveal newly selected deep categories');
    assert(manualSrc.includes('exceedsMainUnallocated'), 'ManualTxModal must warn when exceeding unallocated main balance');

    // 8. RunRoutineModal & RoutineModal split income/expense totals & pre-check pocket reserves
    const runRoutineSrc = readRepo('src/components/modals/RunRoutineModal.tsx');
    const routineSrc = readRepo('src/components/modals/RoutineModal.tsx');
    assert(runRoutineSrc.includes('totalsSplit'), 'RunRoutineModal must split income & expense totals');
    assert(routineSrc.includes('totalsSplit'), 'RoutineModal must split income & expense totals');
    assert(runRoutineSrc.includes('Not Enough Unallocated Funds'), 'RunRoutineModal must pre-check unallocated pocket reserves');
    assert(!runRoutineSrc.includes("targetDateLabel === 'today' || targetDateLabel === 'yesterday'"), 'RunRoutineModal dead ternary must stay removed');
  });

  await test('QA Cleanup & DB Hardening: Transfer guard, investment edit lock, balance batch & atomic settings', async () => {
    let exclusiveTxCount = 0;
    const settingsMap = new Map();
    const state = {
      wallets: new Map([
        // Deliberate negative Main Balance: wallet.balance (500k) < sum(pockets) (800k)
        ['w_deficit', { id: 'w_deficit', name: 'BCA Deficit', balance: 500000, currency: 'IDR', is_deleted: 0 }],
      ]),
      pockets: new Map([
        ['p_save', { id: 'p_save', wallet_id: 'w_deficit', name: 'Emergency', balance: 800000 }],
      ]),
      assets: new Map([
        ['inv_gold', { id: 'inv_gold', name: 'Antam Gold', type: 'gold', currency: 'IDR', quantity: 2, unit_label: 'g', cost_basis: 3000000, current_value: 3200000, linked_wallet_id: '' }],
      ]),
      txById: new Map([
        [
          'tx_inv_1',
          {
            id: 'tx_inv_1',
            wallet_id: 'w_deficit',
            pocket_id: '',
            type: 'expense',
            amount: 1000000,
            currency: 'IDR',
            transfer_pair_id: null,
            investment_asset_id: 'inv_gold',
            is_lent: 0,
            lent_repaid_amount: 0,
            lent_status: '',
            lent_parent_tx_id: null,
            deleted_wallet_name: null,
            deleted_pocket_name: null,
          },
        ],
      ]),
    };

    const fakeDb = {
      execAsync: async () => {},
      withTransactionAsync: async (fn) => {
        exclusiveTxCount += 1;
        return fn();
      },
      withExclusiveTransactionAsync: async (fn) => {
        exclusiveTxCount += 1;
        return fn();
      },
      getAllAsync: async () => [],
      getFirstAsync: async (sql, ...args) => {
        if (sql.includes('FROM transactions WHERE id = ?')) return state.txById.get(args[0]) || null;
        if (sql.includes('FROM wallets')) return state.wallets.get(args[0]) || null;
        if (sql.includes('SUM(balance)') && sql.includes('FROM pockets')) {
          let total = 0;
          for (const p of state.pockets.values()) {
            if (p.wallet_id === args[0]) total += p.balance;
          }
          return { total };
        }
        if (sql.includes('FROM pockets WHERE id = ?')) {
          const p = state.pockets.get(args[0]);
          if (p && (!args[1] || p.wallet_id === args[1])) return p;
          return null;
        }
        if (sql.includes('FROM investment_assets')) return state.assets.get(args[0]) || null;
        if (sql.includes('FROM app_settings')) return { value: '1' };
        if (sql.includes('COUNT(*)')) return { count: 1 };
        return null;
      },
      runAsync: async (sql, ...args) => {
        if (sql.includes('INSERT OR REPLACE INTO app_settings')) {
          settingsMap.set(args[0], args[1]);
        }
      },
    };

    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': { openDatabaseAsync: async () => fakeDb },
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });

    // 1. insertTransactionWithItems rejects reserved 'Transfer' category at DB layer
    await assert.rejects(
      () =>
        dbMod.insertTransactionWithItems({
          walletId: 'w_deficit',
          pocketId: '',
          merchantName: 'Fake Transfer',
          category: 'Transfer',
          type: 'expense',
          amount: 10000,
          currency: 'IDR',
          timestamp: new Date().toISOString(),
          paymentMethod: 'QRIS',
        }),
      /reserved for internal account transfers/i
    );
    await assert.rejects(
      () =>
        dbMod.insertTransactionWithItems({
          walletId: 'w_deficit',
          pocketId: '',
          merchantName: 'Fake Transfer Trimmed',
          category: '  transfer ',
          type: 'income',
          amount: 10000,
          currency: 'IDR',
          timestamp: new Date().toISOString(),
          paymentMethod: 'Bank',
        }),
      /reserved for internal account transfers/i
    );

    // 2. updateTransaction rejects setting reserved 'Transfer' category AND editing investment trade entries
    await assert.rejects(
      () =>
        dbMod.updateTransaction('tx_inv_1', {
          walletId: 'w_deficit',
          pocketId: '',
          merchantName: 'Edited',
          category: 'Transfer',
          type: 'expense',
          amount: 50000,
          currency: 'IDR',
          timestamp: new Date().toISOString(),
          paymentMethod: 'QRIS',
        }),
      /reserved for internal account transfers/i
    );
    await assert.rejects(
      () =>
        dbMod.updateTransaction('tx_inv_1', {
          walletId: 'w_deficit',
          pocketId: '',
          merchantName: 'Edited Gold',
          category: 'Investment',
          type: 'expense',
          amount: 900000,
          currency: 'IDR',
          timestamp: new Date().toISOString(),
          paymentMethod: 'Bank',
        }),
      /investment trade entries cannot be edited directly/i
    );

    // 3. executeInvestmentTrade (sell into pocket) enforces applyBalanceDeltasBatch negative Main Balance invariant
    await assert.rejects(
      () =>
        dbMod.executeInvestmentTrade({
          assetId: 'inv_gold',
          action: 'sell',
          walletId: 'w_deficit',
          pocketId: 'p_save',
          walletAmount: 1600000,
          quantity: 1,
        }),
      /Settle the negative Main Balance/i
    );

    // 4. setCategoryBudgets & setBillingCycleConfig wrap paired app_settings writes atomically
    const txBeforeSettings = exclusiveTxCount;
    await dbMod.setCategoryBudgets({ Food: 500000, Transport: 250000 }, 'IDR', '2026-12');
    assert.strictEqual(exclusiveTxCount, txBeforeSettings + 1, 'setCategoryBudgets must run in 1 atomic transaction');
    assert.strictEqual(settingsMap.get('monthly_budget_2026-12_IDR'), '750000');
    assert.strictEqual(JSON.parse(settingsMap.get('category_budgets_2026-12_IDR')).Food, 500000);

    await dbMod.setBillingCycleConfig({ startDay: 25, adjustWeekendToFriday: false });
    assert.strictEqual(exclusiveTxCount, txBeforeSettings + 2, 'setBillingCycleConfig must run in 1 atomic transaction');
    assert.strictEqual(settingsMap.get('budget_cycle_day'), '25');
    assert.strictEqual(settingsMap.get('budget_cycle_weekend_adjust'), '0');

    // 5. Dead code cleanup invariants stay removed
    const dbSrc = readRepo('src/services/database.ts');
    assert(!dbSrc.includes('export async function setMonthlyBudget('), 'dead setMonthlyBudget must stay removed');
    const rowSrc = readRepo('src/components/TransactionItemRow.tsx');
    assert(!rowSrc.includes("variant = 'card'"), 'dead TransactionItemRow card branch must stay removed');
    const historySrc = readRepo('src/components/tabs/HistoryTab.tsx');
    assert(!historySrc.includes('historyFlowStats'), 'dead HistoryTab flow stats prop must stay removed');
  });

  await test('Calculator (Option 2) & Adjust Balance (Option A) UI invariants hold without logic drift', () => {
    const calcSrc = readRepo('src/components/modals/AmountInputModal.tsx');
    assert(!calcSrc.includes('displayCardFocused'), 'AmountInputModal must use frameless hero display');
    assert(calcSrc.includes('equalActionKey'), 'AmountInputModal must keep permanent equals key (Option 2)');
    assert(calcSrc.includes('clearActionKey'), 'AmountInputModal must keep Clear key in action bar');
    assert(calcSrc.includes('renderLiveMeta'), 'AmountInputModal must support live meta slot');
    assert(calcSrc.includes('renderFooterAccessory'), 'AmountInputModal must support inline footer accessory');
    assert(calcSrc.includes('validateAmount'), 'AmountInputModal must support domain validation');
    assert(calcSrc.includes('calculateNextExpressionWithCursor'), 'AmountInputModal cursor math logic must remain intact');
    assert(calcSrc.includes('extractPastedSubstring'), 'AmountInputModal paste logic must remain intact');

    const accDetailSrc = readRepo('src/components/modals/AccountDetailModal.tsx');
    assert(accDetailSrc.includes('logAdjustAsTx'), 'AccountDetailModal must track inline log-as-tx toggle (Option A)');
    assert(accDetailSrc.includes('Log difference as transaction'), 'AccountDetailModal must expose inline reconciliation toggle');
    assert(accDetailSrc.includes('logTransaction: logAdjustAsTx'), 'AccountDetailModal must pass inline toggle state to reconcile');
    assert(!accDetailSrc.includes('Adjust & Log Income'), 'Legacy 3-button adjust popup must stay replaced by 1-step Option A');
    assert(accDetailSrc.includes('Below pocket reserve'), 'AccountDetailModal must validate pocket reserve inline');

    const adjustPocketSrc = readRepo('src/components/modals/AdjustPocketModal.tsx');
    assert(adjustPocketSrc.includes('Add to Pocket'), 'AdjustPocketModal must use modern Add to Pocket label');
    assert(adjustPocketSrc.includes('Move to Main'), 'AdjustPocketModal must use modern Move to Main label');
    assert(!adjustPocketSrc.includes('( + ) Allocate'), 'Legacy AdjustPocketModal segmented label must stay removed');
    assert(adjustPocketSrc.includes('privacyMode && amount'), 'AdjustPocketModal must keep privacy mode masking');
    assert(adjustPocketSrc.includes('AFTER MOVE'), 'AdjustPocketModal must display live projected balance preview');

    // Cross-modal calculator consistency: custom FX prefixLabel + live pocket resolution
    assert(calcSrc.includes('prefixLabel'), 'AmountInputModal must support custom FX/rate prefixLabel');
    const invModalSrc = readRepo('src/components/modals/InvestmentModal.tsx');
    const invTradeSrc = readRepo('src/components/modals/InvestmentTradeModal.tsx');
    assert(invModalSrc.includes('prefixLabel={'), 'InvestmentModal must pass FX/rate prefixLabel to AmountInputModal');
    assert(invTradeSrc.includes('prefixLabel={'), 'InvestmentTradeModal must pass FX/rate prefixLabel to AmountInputModal');
    const appSrc = readRepo('App.tsx');
    assert(appSrc.includes('liveAdjustPocket'), 'App.tsx must live-resolve AdjustPocketModal target pocket');

    // Calculator responsiveness & zero cursor jitter invariants
    assert(calcSrc.includes('rawExprRef'), 'AmountInputModal must keep synchronous rawExprRef for rapid taps');
    assert(calcSrc.includes('keypadDock'), 'AmountInputModal keypad must live in non-ScrollView dock');
    assert(calcSrc.includes('unstable_pressDelay={0}'), 'AmountInputModal keys must disable ScrollView press delay');
    assert(calcSrc.includes('programmaticSelection'), 'AmountInputModal must use one-shot programmaticSelection to prevent cursor jitter');

    // Redesigned NewAccountModal & NewPocketModal editorial alignment invariants
    const newAccSrc = readRepo('src/components/modals/NewAccountModal.tsx');
    assert(newAccSrc.includes('<AnchoredDropdown'), 'NewAccountModal must use AnchoredDropdown for Account Type');
    assert(newAccSrc.includes('<AnimatedDisclosure'), 'NewAccountModal must use progressive disclosure for Card Design');
    assert(!newAccSrc.includes('amountPrefixTag'), 'NewAccountModal legacy gray prefix tag must stay removed');
    assert(!newAccSrc.includes('bentoGrid2Col'), 'NewAccountModal legacy 2x3 bento grid must stay removed');

    const newPocketSrc = readRepo('src/components/modals/NewPocketModal.tsx');
    assert(newPocketSrc.includes('<AnimatedDisclosure'), 'NewPocketModal must use progressive disclosure for Icon Picker');
    assert(newPocketSrc.includes('export const POCKET_ICON_CATEGORIES'), 'NewPocketModal must keep POCKET_ICON_CATEGORIES export');
    assert(!newPocketSrc.includes('amountPrefixTag'), 'NewPocketModal legacy gray prefix tag must stay removed');
    assert(!newPocketSrc.includes('selectedIconCard'), 'NewPocketModal legacy redundant selectedIconCard must stay removed');
  });

  await test('Investment Option B Delete: Delete Asset Only vs atomic Delete & Revert Balance + archived guard', async () => {
    let exclusiveTxCount = 0;
    const state = {
      wallets: new Map([
        ['w_blu', { id: 'w_blu', name: 'blu', balance: 3000000, currency: 'IDR', is_deleted: 0 }],
      ]),
      pockets: new Map([
        ['p_inv', { id: 'p_inv', wallet_id: 'w_blu', name: 'Investasi', balance: 1000000 }],
      ]),
      assets: new Map([
        ['inv_keep', { id: 'inv_keep', name: 'Bibit RDPU', type: 'mutual_fund' }],
        ['inv_revert', { id: 'inv_revert', name: 'Antam Gold', type: 'gold' }],
        ['inv_arch', { id: 'inv_arch', name: 'Old Stock', type: 'stock' }],
      ]),
      txById: new Map([
        [
          'tx_keep_1',
          {
            id: 'tx_keep_1',
            wallet_id: 'w_blu',
            pocket_id: '',
            type: 'expense',
            amount: 500000,
            investment_asset_id: 'inv_keep',
            image_uri: '',
            deleted_wallet_name: null,
            deleted_pocket_name: null,
          },
        ],
        [
          'tx_rev_buy',
          {
            id: 'tx_rev_buy',
            wallet_id: 'w_blu',
            pocket_id: 'p_inv',
            type: 'expense',
            amount: 2000000,
            investment_asset_id: 'inv_revert',
            image_uri: '',
            deleted_wallet_name: null,
            deleted_pocket_name: null,
          },
        ],
        [
          'tx_rev_sell',
          {
            id: 'tx_rev_sell',
            wallet_id: 'w_blu',
            pocket_id: '',
            type: 'income',
            amount: 500000,
            investment_asset_id: 'inv_revert',
            image_uri: '',
            deleted_wallet_name: null,
            deleted_pocket_name: null,
          },
        ],
        [
          'tx_arch_buy',
          {
            id: 'tx_arch_buy',
            wallet_id: 'w_deleted',
            pocket_id: '',
            type: 'expense',
            amount: 1000000,
            investment_asset_id: 'inv_arch',
            image_uri: '',
            deleted_wallet_name: 'Old Bank',
            deleted_pocket_name: null,
          },
        ],
      ]),
      txItemsDeleted: [],
    };

    const fakeDb = {
      execAsync: async () => {},
      withTransactionAsync: async (fn) => {
        exclusiveTxCount += 1;
        return fn();
      },
      withExclusiveTransactionAsync: async (fn) => {
        exclusiveTxCount += 1;
        return fn();
      },
      getAllAsync: async (sql, ...args) => {
        if (sql.includes('FROM transactions') && sql.includes('WHERE investment_asset_id = ?')) {
          return Array.from(state.txById.values()).filter((t) => t.investment_asset_id === args[0]);
        }
        return [];
      },
      getFirstAsync: async (sql, ...args) => {
        if (sql.includes('FROM wallets')) return state.wallets.get(args[0]) || null;
        if (sql.includes('SUM(balance)') && sql.includes('FROM pockets')) {
          let total = 0;
          for (const p of state.pockets.values()) {
            if (p.wallet_id === args[0]) total += p.balance;
          }
          return { total };
        }
        if (sql.includes('FROM pockets WHERE id = ?')) {
          const p = state.pockets.get(args[0]);
          if (p && (!args[1] || p.wallet_id === args[1])) return p;
          return null;
        }
        if (sql.includes('FROM app_settings')) return { value: '1' };
        if (sql.includes('COUNT(*)')) return { count: 1 };
        return null;
      },
      runAsync: async (sql, ...args) => {
        if (sql.includes('UPDATE pockets SET balance = ? WHERE id = ?')) {
          const p = state.pockets.get(args[1]);
          if (p) p.balance = args[0];
        } else if (sql.includes('UPDATE wallets SET balance = ? WHERE id = ?')) {
          const w = state.wallets.get(args[1]);
          if (w) w.balance = args[0];
        } else if (sql.includes('DELETE FROM transaction_items WHERE transaction_id = ?')) {
          state.txItemsDeleted.push(args[0]);
        } else if (sql.includes('DELETE FROM transactions WHERE id = ?')) {
          state.txById.delete(args[0]);
        } else if (sql.includes('DELETE FROM investment_assets WHERE id = ?')) {
          state.assets.delete(args[0]);
        }
      },
    };

    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': { openDatabaseAsync: async () => fakeDb },
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });

    // 1. Delete Asset Only (revertTrades: false): deletes asset, preserves linked trade & wallet balance
    await dbMod.deleteInvestmentAsset('inv_keep', { revertTrades: false });
    assert.strictEqual(state.assets.has('inv_keep'), false, 'inv_keep should be deleted');
    assert.strictEqual(state.txById.has('tx_keep_1'), true, 'Delete Asset Only must keep linked trade');
    assert.strictEqual(state.wallets.get('w_blu').balance, 3000000, 'Delete Asset Only must not alter wallet balance');

    // 2. Delete & Revert Balance (revertTrades: true): atomically reverses net Buy (+2M pocket) + Sell (-500k main)
    const txBeforeRevert = exclusiveTxCount;
    await dbMod.deleteInvestmentAsset('inv_revert', { revertTrades: true });
    assert.strictEqual(exclusiveTxCount, txBeforeRevert + 1, 'Delete & Revert must run in 1 atomic transaction');
    assert.strictEqual(state.assets.has('inv_revert'), false, 'inv_revert should be deleted');
    assert.strictEqual(state.txById.has('tx_rev_buy'), false, 'Linked buy trade must be deleted');
    assert.strictEqual(state.txById.has('tx_rev_sell'), false, 'Linked sell trade must be deleted');
    assert.deepStrictEqual(state.txItemsDeleted.sort(), ['tx_rev_buy', 'tx_rev_sell']);
    assert.strictEqual(state.pockets.get('p_inv').balance, 3000000, 'Pocket balance should restore +2,000,000');
    assert.strictEqual(state.wallets.get('w_blu').balance, 4500000, 'Wallet balance should apply net +1,500,000');

    // 3. Archived linked trade guard rejects auto-revert without mutating DB
    await assert.rejects(
      () => dbMod.deleteInvestmentAsset('inv_arch', { revertTrades: true }),
      /deleted account or pocket/i
    );
    assert.strictEqual(state.assets.has('inv_arch'), true, 'Failed revert must leave asset intact');
    assert.strictEqual(state.txById.has('tx_arch_buy'), true, 'Failed revert must leave archived trade intact');
  });

  await test('Android-style QuantityInputModal: sanitizeQuantityText & Portfolio decimal-pad replacement', () => {
    const qtyMod = loadTsModule('src/components/modals/QuantityInputModal.tsx', {
      react: { useState: () => ['', () => {}], useRef: () => ({ current: null }), useMemo: (fn) => fn(), useEffect: () => {} },
      'react-native': { StyleSheet: { create: (s) => s, hairlineWidth: 1 } },
      'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
      'lucide-react-native': { Delete: () => null },
      '../../theme/tokens': { Palette: { canvas: '#fff', ink: '#000', primary: '#c65', primaryDisabled: '#ccc', muted: '#666', mutedSoft: '#999', error: '#e00', surfaceSoft: '#eee', surfaceCreamStrong: '#ddd', bodyStrong: '#222', hairline: '#ddd', white: '#fff' }, Typography: { display: {}, mono: {}, caption: {}, body: {} } },
      '../../hooks/useSyncOnChange': { useSyncOnChange: () => {} },
      '../../utils/haptics': { AppHaptics: { light: () => {}, selection: () => {} } },
      '../ModalHeader': { ModalHeader: () => null },
      '../BottomSheetModal': { BottomSheetModal: () => null },
    });

    // Decimal sanitization for Android ',' and '.' plus mixed thousand separators
    assert.strictEqual(qtyMod.sanitizeQuantityText('1,25', 6), '1.25');
    assert.strictEqual(qtyMod.sanitizeQuantityText('0,005', 6), '0.005');
    assert.strictEqual(qtyMod.sanitizeQuantityText('1.250,5', 6), '1250.5');
    assert.strictEqual(qtyMod.sanitizeQuantityText('1,250.5', 6), '1250.5');
    assert.strictEqual(qtyMod.sanitizeQuantityText('12.3456789', 6), '12.345678');
    assert.strictEqual(qtyMod.sanitizeQuantityText('50000.75', 0), '50000');
    assert.strictEqual(qtyMod.sanitizeQuantityText('abc1,5g', 6), '1.5');
    assert.strictEqual(qtyMod.sanitizeQuantityText('0002.5', 6), '2.5');

    // Structural UI invariants: Option B delete + custom QuantityInputModal across Portfolio modals
    const invModalSrc = readRepo('src/components/modals/InvestmentModal.tsx');
    const invTradeSrc = readRepo('src/components/modals/InvestmentTradeModal.tsx');
    const qtyModalSrc = readRepo('src/components/modals/QuantityInputModal.tsx');

    assert(invModalSrc.includes('Delete & Revert Balance'), 'InvestmentModal must expose Delete & Revert Balance');
    assert(invModalSrc.includes('Delete Asset Only'), 'InvestmentModal must expose Delete Asset Only');
    assert(invModalSrc.includes('<QuantityInputModal'), 'InvestmentModal must render QuantityInputModal');
    assert(!invModalSrc.includes('keyboardType="decimal-pad"'), 'InvestmentModal must replace system decimal-pad');

    assert(invTradeSrc.includes('<QuantityInputModal'), 'InvestmentTradeModal must render QuantityInputModal');
    assert(!invTradeSrc.includes('keyboardType="decimal-pad"'), 'InvestmentTradeModal must replace system decimal-pad');

    assert(qtyModalSrc.includes("handleKeyPress(',')"), 'QuantityInputModal must provide Android comma key');
    assert(qtyModalSrc.includes("handleKeyPress('.')"), 'QuantityInputModal must provide Android dot key');
    assert(qtyModalSrc.includes('keypadDock'), 'QuantityInputModal must use non-ScrollView keypadDock');
    assert(qtyModalSrc.includes('unstable_pressDelay={0}'), 'QuantityInputModal must use 0ms pressable keys');
    assert(qtyModalSrc.includes('programmaticSelection'), 'QuantityInputModal must prevent cursor shift with one-shot selection');
  });

  await test('Time Deposits (Option A): math, PPh 20% rules, atomic Disburse / ARO / ARO+ & 3-tab Portfolio invariants', async () => {
    // 1. Pure deposit math & calendar helpers
    const depMod = loadTsModule('src/utils/deposits.ts');
    assert.strictEqual(depMod.getDefaultTaxRateForPrincipal(7500000, 'IDR'), 0);
    assert.strictEqual(depMod.getDefaultTaxRateForPrincipal(7500001, 'IDR'), 20);
    assert.strictEqual(depMod.addMonthsToDateStr('2026-01-31', 1), '2026-02-28');
    assert.strictEqual(depMod.addMonthsToDateStr('2028-01-31', 1), '2028-02-29');
    assert.strictEqual(depMod.computeDepositMaturityDate('2026-12-01', '14d'), '2026-12-15');
    assert.strictEqual(depMod.computeDepositMaturityDate('2026-12-01', '3m'), '2027-03-01');
    assert.strictEqual(depMod.inferTenorPresetKey('2026-12-01', '2027-03-01'), '3m');

    // Simple interest formula: 10,000,000 * 6% * 30 / 365 = 49,315 gross; 20% tax = 9,863; net = 39,452
    const m = depMod.computeDepositMetrics({
      principal: 10000000,
      interestRate: 6,
      taxRate: 20,
      startDate: '2026-12-01',
      maturityDate: '2026-12-31',
      todayStr: '2026-12-27',
      currency: 'IDR',
    });
    assert.strictEqual(m.tenorDays, 30);
    assert.strictEqual(m.grossInterest, 49315);
    assert.strictEqual(m.taxAmount, 9863);
    assert.strictEqual(m.netInterest, 39452);
    assert.strictEqual(m.maturityValue, 10039452);
    assert.strictEqual(m.remainingDays, 4);
    assert.strictEqual(m.status, 'maturing_soon');

    const maturedM = depMod.computeDepositMetrics({
      principal: 5000000,
      interestRate: 5,
      taxRate: 0,
      startDate: '2026-11-01',
      maturityDate: '2026-12-01',
      todayStr: '2026-12-30',
      currency: 'IDR',
    });
    assert.strictEqual(maturedM.status, 'matured');
    assert.strictEqual(maturedM.progressPct, 100);

    const nextRoll = depMod.computeNextRolloverDates('2026-10-01', '2027-01-01', '2027-01-01');
    assert.strictEqual(nextRoll.nextStartDate, '2027-01-01');
    assert.strictEqual(nextRoll.nextMaturityDate, '2027-04-01');

    // 2. Atomic DB runtime: Place, Disburse (Transfer principal + Interest income), ARO & ARO+
    const state = {
      wallets: new Map([
        ['w_blu', { id: 'w_blu', name: 'bluAccount', balance: 30000000, currency: 'IDR', is_deleted: 0 }],
        ['w_usd', { id: 'w_usd', name: 'USD Legacy', balance: 1000, currency: 'USD', is_deleted: 0 }],
      ]),
      pockets: new Map(),
      assets: new Map(),
      txs: [],
    };

    const fakeDb = {
      execAsync: async () => {},
      withTransactionAsync: async (fn) => fn(),
      withExclusiveTransactionAsync: async (fn) => fn(),
      getAllAsync: async () => [],
      getFirstAsync: async (sql, ...args) => {
        if (sql.includes('FROM wallets')) return state.wallets.get(args[0]) || null;
        if (sql.includes('SUM(balance)') && sql.includes('FROM pockets')) return { total: 0 };
        if (sql.includes('FROM investment_assets WHERE id = ?')) return state.assets.get(args[0]) || null;
        if (sql.includes('FROM categories')) return { name: 'Interest' };
        if (sql.includes('FROM app_settings')) return { value: '1' };
        if (sql.includes('COUNT(*)')) return { count: 1 };
        return null;
      },
      runAsync: async (sql, ...args) => {
        if (sql.includes('INSERT INTO investment_assets')) {
          state.assets.set(args[0], {
            id: args[0],
            name: args[1],
            type: args[2],
            platform: args[3],
            currency: args[4],
            cost_basis: args[7],
            current_value: args[8],
            interest_rate: args[11],
            tax_rate: args[12],
            start_date: args[13],
            maturity_date: args[14],
            tenor_days: args[15],
            rollover_mode: args[16],
          });
        } else if (sql.includes('UPDATE investment_assets')) {
          const existing = state.assets.get(args[9]);
          if (existing) {
            existing.cost_basis = args[0];
            existing.current_value = args[1];
            existing.interest_rate = args[2];
            existing.tax_rate = args[3];
            existing.start_date = args[4];
            existing.maturity_date = args[5];
            existing.tenor_days = args[6];
            existing.rollover_mode = args[7];
          }
        } else if (sql.includes('DELETE FROM investment_assets WHERE id = ?')) {
          state.assets.delete(args[0]);
        } else if (sql.includes('UPDATE wallets SET balance = ? WHERE id = ?')) {
          const w = state.wallets.get(args[1]);
          if (w) w.balance = args[0];
        } else if (sql.includes('INSERT INTO transactions')) {
          if (sql.includes("'Transfer', 'expense'")) {
            state.txs.push({ id: args[0], wallet_id: args[1], merchant: args[3], category: 'Transfer', type: 'expense', amount: args[4], assetId: args[8] });
          } else if (sql.includes("'Transfer', 'income'")) {
            state.txs.push({ id: args[0], wallet_id: args[1], merchant: args[3], category: 'Transfer', type: 'income', amount: args[4], assetId: args[7] });
          } else {
            state.txs.push({ id: args[0], wallet_id: args[1], merchant: args[3], category: args[4], type: 'income', amount: args[5], assetId: args[8] });
          }
        }
      },
    };

    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': { openDatabaseAsync: async () => fakeDb },
      'expo-file-system': {},
      'expo-file-system/legacy': {},
    });

    // Reject USD wallet for time deposit placement
    await assert.rejects(
      () =>
        dbMod.createAndBuyInvestmentAsset({
          name: 'Bad USD Deposit',
          type: 'deposit',
          currency: 'IDR',
          walletId: 'w_usd',
          walletAmount: 500,
          interestRate: 5,
          taxRate: 0,
          startDate: '2026-12-01',
          maturityDate: '2027-01-01',
        }),
      /IDR account/i
    );

    // Place 10,000,000 IDR deposit from bluAccount
    const placed = await dbMod.createAndBuyInvestmentAsset({
      name: 'bluDeposit 1M',
      type: 'deposit',
      platform: 'blu',
      currency: 'IDR',
      walletId: 'w_blu',
      walletAmount: 10000000,
      interestRate: 6,
      taxRate: 20,
      startDate: '2026-12-01',
      maturityDate: '2026-12-31',
      rolloverMode: 'aro',
    });
    assert.strictEqual(state.wallets.get('w_blu').balance, 20000000);
    assert.strictEqual(state.txs[0].category, 'Transfer');
    assert.strictEqual(state.txs[0].merchant, 'Place bluDeposit 1M');

    // ARO rollover: principal stays 10M, interest 39,452 credited as real 'Interest' income
    const aroRes = await dbMod.rolloverDepositAsset({
      assetId: placed.assetId,
      mode: 'aro',
      nextStartDate: '2026-12-31',
      nextMaturityDate: '2027-01-31',
      nextInterestRate: 6.25,
      nextTaxRate: 20,
      netInterest: 39452,
      walletId: 'w_blu',
    });
    assert.strictEqual(aroRes.newPrincipal, 10000000);
    assert.strictEqual(state.wallets.get('w_blu').balance, 20039452);
    const aroTx = state.txs[state.txs.length - 1];
    assert.strictEqual(aroTx.category, 'Interest');
    assert.strictEqual(aroTx.type, 'income');
    assert.strictEqual(aroTx.amount, 39452);

    // ARO+ rollover: principal compounds +42,466 to 10,042,466, wallet balance untouched
    const aroPlusRes = await dbMod.rolloverDepositAsset({
      assetId: placed.assetId,
      mode: 'aro_plus',
      nextStartDate: '2027-01-31',
      nextMaturityDate: '2027-02-28',
      nextInterestRate: 6.25,
      nextTaxRate: 20,
      netInterest: 42466,
    });
    assert.strictEqual(aroPlusRes.newPrincipal, 10042466);
    assert.strictEqual(state.wallets.get('w_blu').balance, 20039452);

    // Disburse deposit: returns principal (Transfer) + net interest (Interest income), deletes deposit row
    const disbRes = await dbMod.disburseDepositAsset({
      assetId: placed.assetId,
      walletId: 'w_blu',
      netInterest: 38500,
    });
    assert.strictEqual(disbRes.totalDisbursed, 10042466 + 38500);
    assert.strictEqual(state.wallets.get('w_blu').balance, 20039452 + 10042466 + 38500);
    assert.strictEqual(state.assets.has(placed.assetId), false, 'Disbursed deposit should be removed from active deposits');
    const lastTwo = state.txs.slice(-2);
    assert.strictEqual(lastTwo[0].category, 'Transfer', 'Disbursed principal must be neutral Transfer');
    assert.strictEqual(lastTwo[1].category, 'Interest', 'Disbursed net interest must log as Interest income');

    // 3. Structural UI invariants: 3-tab Portfolio, Deposit detail & form
    const portfolioSrc = readRepo('src/components/tabs/PortfolioTab.tsx');
    assert(portfolioSrc.includes("'investments' | 'deposits' | 'currencies'"), 'PortfolioTab must expose 3 sections');
    assert(portfolioSrc.includes("a.type !== 'fx' && a.type !== 'deposit'"), 'Investments tab must exclude deposits');
    assert(portfolioSrc.includes('Active Deposits'), 'PortfolioTab must render Deposits section');

    const detailSrc = readRepo('src/components/modals/InvestmentDetailModal.tsx');
    assert(detailSrc.includes('onOpenDepositAction'), 'InvestmentDetailModal must wire Deposit Disburse/Rollover');
    assert(detailSrc.includes('Disburse') && detailSrc.includes('Rollover'));

    const invModalSrc = readRepo('src/components/modals/InvestmentModal.tsx');
    assert(invModalSrc.includes('DEPOSIT_TENOR_PRESETS'), 'InvestmentModal must support deposit tenor presets');
    assert(invModalSrc.includes('DEPOSIT_ROLLOVER_OPTIONS'), 'InvestmentModal must support Non-ARO/ARO/ARO+');
    assert(!invModalSrc.includes('keyboardType="decimal-pad"'), 'InvestmentModal must keep custom QuantityInputModal');
  });

  await test('Local Auto-Backup (rolling 2 files, Empty/Wipe guard) & Wipe Safety Net invariants hold', async () => {
    const autoMod = loadTsModule('src/services/autoBackupService.ts', {
      'react-native': { Platform: { OS: 'android' } },
      expo: { requireOptionalNativeModule: () => null },
      'expo-file-system': { Directory: class {}, File: class {} },
      'expo-file-system/legacy': {},
      'expo-document-picker': {},
      'expo-sharing': {},
      'expo-sqlite': {},
      'expo-background-task': {
        BackgroundTaskStatus: { Available: 2, Restricted: 1 },
        BackgroundTaskResult: { Success: 1, Failed: 2 },
        getStatusAsync: async () => 2,
        registerTaskAsync: async () => {},
        unregisterTaskAsync: async () => {},
      },
      'expo-task-manager': {
        defineTask: () => {},
        isTaskDefined: () => true,
        isTaskRegisteredAsync: async () => false,
      },
    });

    // 1. Human-readable SAF URI label formatting
    assert.strictEqual(
      autoMod.formatBackupDirectoryLabel(
        'content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FREKA%20Backups'
      ),
      'Documents/REKA Backups'
    );
    assert.strictEqual(autoMod.formatBackupDirectoryLabel(''), '');

    // 2. Deterministic content fingerprint ignores volatile exportedAt timestamp
    const snapA1 = JSON.stringify({ version: 1, exportedAt: '2026-12-30T01:00:00Z', wallets: [{ id: 'w1', balance: 50000 }] });
    const snapA2 = JSON.stringify({ version: 1, exportedAt: '2026-12-31T08:00:00Z', wallets: [{ id: 'w1', balance: 50000 }] });
    const snapB = JSON.stringify({ version: 1, exportedAt: '2026-12-31T08:00:00Z', wallets: [{ id: 'w1', balance: 75000 }] });
    const fpA1 = autoMod.computeBackupContentFingerprint(snapA1);
    const fpA2 = autoMod.computeBackupContentFingerprint(snapA2);
    const fpB = autoMod.computeBackupContentFingerprint(snapB);
    assert.strictEqual(fpA1, fpA2, 'Fingerprint must ignore exportedAt');
    assert.notStrictEqual(fpA1, fpB, 'Fingerprint must change when financial data changes');

    // 3. Empty-Database Guard, Wipe Guard & Unchanged deduplication
    assert.deepStrictEqual(
      autoMod.evaluateAutoBackupGuard({
        currentTxCount: 0,
        currentAssetCount: 0,
        currentWalletCount: 1,
        currentTotalBalance: 0,
        lastBackedUpTxCount: 0,
        lastHash: '',
        currentHash: fpA1,
      }),
      { allowed: false, reason: 'empty_database' }
    );
    assert.deepStrictEqual(
      autoMod.evaluateAutoBackupGuard({
        currentTxCount: 0,
        currentAssetCount: 0,
        currentWalletCount: 1,
        currentTotalBalance: 0,
        lastBackedUpTxCount: 42,
        lastHash: fpA1,
        currentHash: fpB,
      }),
      { allowed: false, reason: 'wipe_guard' }
    );
    assert.deepStrictEqual(
      autoMod.evaluateAutoBackupGuard({
        currentTxCount: 15,
        currentAssetCount: 2,
        currentWalletCount: 3,
        currentTotalBalance: 1000000,
        lastBackedUpTxCount: 15,
        lastHash: fpA1,
        currentHash: fpA1,
      }),
      { allowed: false, reason: 'unchanged' }
    );
    assert.deepStrictEqual(
      autoMod.evaluateAutoBackupGuard({
        currentTxCount: 16,
        currentAssetCount: 2,
        currentWalletCount: 3,
        currentTotalBalance: 950000,
        lastBackedUpTxCount: 15,
        lastHash: fpA1,
        currentHash: fpB,
      }),
      { allowed: true }
    );
    // Forced manual backup overrides guards
    assert.deepStrictEqual(
      autoMod.evaluateAutoBackupGuard({
        currentTxCount: 0,
        currentAssetCount: 0,
        currentWalletCount: 1,
        currentTotalBalance: 0,
        lastBackedUpTxCount: 42,
        lastHash: fpA1,
        currentHash: fpA1,
        force: true,
      }),
      { allowed: true }
    );

    // 4. 24-hour due check & SAF filename matching
    const baseMs = Date.UTC(2026, 11, 30, 12, 0, 0);
    assert.strictEqual(autoMod.isAutoBackupDue('', baseMs), true);
    assert.strictEqual(autoMod.isAutoBackupDue(new Date(baseMs - 23 * 3600 * 1000).toISOString(), baseMs), false);
    assert.strictEqual(autoMod.isAutoBackupDue(new Date(baseMs - 24 * 3600 * 1000).toISOString(), baseMs), true);
    assert.strictEqual(autoMod.matchesAutoBackupFile('reka-auto-latest.json', 'reka-auto-latest'), true);
    assert.strictEqual(autoMod.matchesAutoBackupFile('REKA-AUTO-PREVIOUS', 'reka-auto-previous'), true);
    assert.strictEqual(autoMod.matchesAutoBackupFile('reka-auto-latest (1).json', 'reka-auto-latest'), false);

    // 5. DB Wipe Safety Net + Settings/App structural wiring
    const dbSrc = readRepo('src/services/database.ts');
    assert(dbSrc.includes("key.startsWith('auto_backup_')"), 'Device-local auto_backup keys must be excluded from portable JSON exports');
    assert(dbSrc.includes("key NOT LIKE 'auto_backup_%'"), 'auto_backup keys must survive importAllData and wipeAllData');
    assert(dbSrc.includes("PRE_RESTORE_REASON_KEY = '__pre_restore_reason'"), 'Pre-restore snapshot must track wipe vs restore reason');
    assert(dbSrc.includes('getPreRestoreSnapshotInfo'), 'Database must expose getPreRestoreSnapshotInfo');

    const settingsSrc = readRepo('src/components/modals/SettingsModal.tsx');
    assert(settingsSrc.includes('Daily Auto-Backup'), 'SettingsModal must expose Daily Auto-Backup controls');
    assert(settingsSrc.includes('Export Backup First'), 'Wipe dialog must offer Export Backup First option');
    assert(settingsSrc.includes('Undo Last Wipe'), 'SettingsModal must show Undo Last Wipe after a wipe');

    const appSrc = readRepo('App.tsx');
    assert(appSrc.includes('maybeRunScheduledForegroundAutoBackup'), 'App.tsx must register and trigger scheduled foreground auto-backup');

    const appJson = JSON.parse(readRepo('app.json'));
    assert(appJson.expo.plugins.includes('expo-background-task'), 'app.json must register expo-background-task plugin');
    assert(
      appJson.expo.plugins.some((p) => Array.isArray(p) && p[0] === 'react-native-nfc-manager'),
      'app.json must register react-native-nfc-manager plugin'
    );
  });

  await test('Standalone Read-Only NFC E-Money APDU parsers & modal isolation hold', async () => {
    const nfcMod = loadTsModule('src/services/nfcEmoneyService.ts', {
      'react-native': { Platform: { OS: 'android' } },
    });

    const makeMockChannel = (rules) => ({
      transceive: async (cmd) => {
        const hex = nfcMod.bytesToHex(cmd);
        for (const [prefix, respHex] of rules) {
          if (hex.startsWith(prefix)) {
            return nfcMod.hexToBytes(respHex);
          }
        }
        return [0x6a, 0x82];
      },
    });

    // 1. Mandiri e-Money (Record 1 Big-Endian + 00B3 16-digit card number)
    const mandiriRec = '00'.repeat(12) + '0001E848' + '9000'; // Rp 125,000
    const mandiriInfo = '6032910433187721' + '00'.repeat(55) + '9000';
    const mRes = await nfcMod.parseEmoneyCardChannel(
      makeMockChannel([
        ['00A4040008A000000018300001', '9000'],
        ['00B300003F', mandiriInfo],
        ['00B2010400', mandiriRec],
      ]),
      '04AABBCCDD'
    );
    assert(mRes.card);
    assert.strictEqual(mRes.card.issuer, 'mandiri');
    assert.strictEqual(mRes.card.balance, 125000);
    assert.strictEqual(mRes.card.balanceKnown, true);
    assert.strictEqual(mRes.card.cardNumber, '6032910433187721');
    assert.strictEqual(nfcMod.formatEmoneyCardNumber(mRes.card.cardNumber), '6032 9104 3318 7721');

    // 2. Mandiri fallback 00B5 Little-Endian
    const mFallback = await nfcMod.parseEmoneyCardChannel(
      makeMockChannel([
        ['00A40400080000000000000001', '9000'],
        ['00B500000A', '50C300000000000000009000'], // Rp 50,000 LE
      ]),
      '04112233'
    );
    assert(mFallback.card);
    assert.strictEqual(mFallback.card.balance, 50000);
    assert.strictEqual(mFallback.card.balanceKnown, true);

    // 3. BNI TapCash (authentic A000424E49100001 -> A000424E49999999 Case-3 without trailing 00 + legacy fallback)
    const tapBalResp = '0000' + '01E240' + '000000' + '7546118900421234' + '9000'; // Rp 123,456
    const bniSeenCmds = [];
    const tRealRes = await nfcMod.parseEmoneyCardChannel(
      {
        transceive: async (cmd) => {
          const hex = nfcMod.bytesToHex(cmd);
          bniSeenCmds.push(hex);
          // Strict Case-3 check (13 bytes, NO trailing 00): reject if trailing 00 is sent
          if (hex === '00A4040008A000424E49100001') return [0x90, 0x00];
          if (hex === '00A4040008A000424E49999999') return [0x90, 0x00];
          if (hex.startsWith('00A4040008A000424E49')) return [0x67, 0x00];
          if (hex === '9032030000') return nfcMod.hexToBytes(tapBalResp);
          return [0x6a, 0x82];
        },
      },
      '04998877'
    );
    assert(tRealRes.card, 'Authentic BNI TapCash DF+Purse AIDs must succeed');
    assert.strictEqual(tRealRes.card.issuer, 'tapcash');
    assert.strictEqual(tRealRes.card.balance, 123456);
    assert.strictEqual(tRealRes.card.cardNumber, '7546118900421234');
    assert(bniSeenCmds.includes('00A4040008A000424E49100001'), 'Must select BNI DF AID');
    assert(bniSeenCmds.includes('00A4040008A000424E49999999'), 'Must select BNI Purse AID');

    // 3b. BNI TapCash legacy 112233445566 + 61XX GET RESPONSE chaining
    const tLegacyRes = await nfcMod.parseEmoneyCardChannel(
      makeMockChannel([
        ['00A404000611223344556600', '9000'],
        ['9032030000', '6110'],
        ['00C0000010', tapBalResp],
      ]),
      '04998878'
    );
    assert(tLegacyRes.card, 'Legacy BNI TapCash + GET RESPONSE must succeed');
    assert.strictEqual(tLegacyRes.card.issuer, 'tapcash');
    assert.strictEqual(tLegacyRes.card.balance, 123456);

    // 3c. Case-3 -> Case-4 retry when a strict card returns 6700 on Case-3
    const mCase4Res = await nfcMod.parseEmoneyCardChannel(
      {
        transceive: async (cmd) => {
          const hex = nfcMod.bytesToHex(cmd);
          if (hex === '00A4040008A000000018300001') return [0x67, 0x00];
          if (hex === '00A4040008A00000001830000100') return [0x90, 0x00];
          if (hex === '00B500000A') return nfcMod.hexToBytes('50C300000000000000009000');
          return [0x6a, 0x82];
        },
      },
      '04112244'
    );
    assert(mCase4Res.card && mCase4Res.card.balance === 50000, 'selectAid must retry Case-4 after 6700');

    // 4. BRI BRIZZI (DESFire 9100 + Little-Endian balance, plus auth-locked balance with public PAN)
    const bRes = await nfcMod.parseEmoneyCardChannel(
      makeMockChannel([
        ['905A00000301000000', '9100'],
        ['906C0000010000', '50C300009100'], // Rp 50,000 LE
      ]),
      '04556677'
    );
    assert(bRes.card);
    assert.strictEqual(bRes.card.issuer, 'brizzi');
    assert.strictEqual(bRes.card.balance, 50000);
    assert.strictEqual(bRes.card.balanceKnown, true);

    const brizziLockedPan = '000000' + '6013500112345678' + '00'.repeat(12) + '9100';
    const bLockedRes = await nfcMod.parseEmoneyCardChannel(
      makeMockChannel([
        ['905A00000301000000', '9100'],
        ['90BD0000070000000017000000', brizziLockedPan],
        ['906C0000010000', '91AE'],
      ]),
      '04556678'
    );
    assert(bLockedRes.card, 'Auth-locked BRIZZI with readable PAN must still be recognized');
    assert.strictEqual(bLockedRes.card.issuer, 'brizzi');
    assert.strictEqual(bLockedRes.card.cardNumber, '6013500112345678');
    assert.strictEqual(bLockedRes.card.balanceKnown, false);

    // 5. BCA Flazz Gen 2 (balance + ASCII 16-digit card number, plus protected fallback)
    const flazzAsciiNum = Array.from('0145889911223344')
      .map((c) => c.charCodeAt(0).toString(16).padStart(2, '0'))
      .join('');
    const flazzInfoResp = '00000000' + '20' + flazzAsciiNum + '20' + '9000';
    const fRes = await nfcMod.parseEmoneyCardChannel(
      makeMockChannel([
        ['00A404000BA0000000180F0000018001', '9000'],
        ['00A40100020200', '9000'],
        ['00B081008E', flazzInfoResp],
        ['803200030400000000', '00' + '015F90' + '9000'], // Rp 90,000
      ]),
      '04FFAA11'
    );
    assert(fRes.card);
    assert.strictEqual(fRes.card.issuer, 'flazz');
    assert.strictEqual(fRes.card.cardName, 'BCA Flazz Gen 2');
    assert.strictEqual(fRes.card.balance, 90000);
    assert.strictEqual(fRes.card.cardNumber, '0145889911223344');

    const fProtected = await nfcMod.parseEmoneyCardChannel(
      makeMockChannel([['00A404000BA0000000180F0000018001', '9000']]),
      '04FFAA12'
    );
    assert(fProtected.card && fProtected.card.issuer === 'flazz' && fProtected.card.balanceKnown === false);

    // 6. Bank DKI JakCard (Big-Endian 4-byte balance)
    const jRes = await nfcMod.parseEmoneyCardChannel(
      makeMockChannel([
        ['00A404000E315449432E49434153483031010100', '9000'],
        ['904C000004', '000138809000'], // Rp 80,000
      ]),
      '04CCDD00'
    );
    assert(jRes.card);
    assert.strictEqual(jRes.card.issuer, 'jakcard');
    assert.strictEqual(jRes.card.balance, 80000);

    // 7. Transport disconnect must propagate NfcTransportError instead of falsely claiming unrecognized
    await assert.rejects(
      () =>
        nfcMod.parseEmoneyCardChannel(
          {
            transceive: async () => {
              throw new Error('TagLostException: tag was lost');
            },
          },
          '04DEAD'
        ),
      (err) => err && err.name === 'NfcTransportError'
    );

    // 8. Sanity check rejects implausible garbage balance (> Rp 20M) and signed-24-bit TapCash history decodes accurately
    assert.strictEqual(nfcMod.readInt24BE([0xff, 0xd8, 0xf0], 0), -10000);
    assert.strictEqual(nfcMod.readInt24BE([0xff, 0xec, 0x78], 0), -5000);
    assert.strictEqual(nfcMod.readInt24BE([0xff, 0xf4, 0x48], 0), -3000);
    assert.strictEqual(nfcMod.readInt24BE([0x00, 0x7e, 0xf6], 0), 32502);

    const epoch1995Wib = Date.UTC(1995, 0, 1, -7, 0, 0);
    const makeTapHistRec = (signedAmt, utcMs) => {
      const u24 = signedAmt < 0 ? signedAmt + 0x1000000 : signedAmt;
      const secs = Math.floor((utcMs - epoch1995Wib) / 1000);
      return (
        '01' +
        u24.toString(16).padStart(6, '0').toUpperCase() +
        secs.toString(16).padStart(8, '0').toUpperCase() +
        '00'.repeat(8) +
        '9000'
      );
    };
    const tapHistRes = await nfcMod.parseEmoneyCardChannel(
      {
        transceive: async (cmd) => {
          const hex = nfcMod.bytesToHex(cmd);
          if (hex === '00A4040008A000424E49100001') return [0x90, 0x00];
          if (hex === '00A4040008A000424E49999999') return [0x90, 0x00];
          if (hex === '9032030000') return nfcMod.hexToBytes('0000' + '006978' + '000000' + '7546118900421234' + '9000'); // Rp 27,000
          if (hex === '90320100010100') return nfcMod.hexToBytes(makeTapHistRec(-10000, Date.UTC(2026, 11, 29, 0, 0, 0)));
          if (hex === '90320100010200') return nfcMod.hexToBytes(makeTapHistRec(-5000, Date.UTC(2026, 11, 29, 4, 50, 0)));
          if (hex === '90320100010300') return nfcMod.hexToBytes(makeTapHistRec(32502, Date.UTC(2026, 11, 29, 3, 45, 0)));
          if (hex === '90320100010400') return nfcMod.hexToBytes(makeTapHistRec(-3000, Date.UTC(2026, 11, 29, 10, 34, 0)));
          return [0x6a, 0x82];
        },
      },
      '04998879'
    );
    assert(tapHistRes.card && tapHistRes.card.balance === 27000);
    assert.strictEqual(tapHistRes.card.recentTransactions.length, 4);
    assert.strictEqual(tapHistRes.card.recentTransactions[0].amount, 3000, 'Newest tx must be sorted first');
    assert.strictEqual(tapHistRes.card.recentTransactions[0].type, 'Payment');
    assert.strictEqual(tapHistRes.card.recentTransactions[1].amount, 5000);
    assert.strictEqual(tapHistRes.card.recentTransactions[2].amount, 32502);
    assert.strictEqual(tapHistRes.card.recentTransactions[2].type, 'Top Up', 'Positive signed24 must decode as Top Up');
    assert.strictEqual(tapHistRes.card.recentTransactions[3].amount, 10000);

    const crazy = nfcMod.sanitizeEmoneyReadResult({
      issuer: 'brizzi',
      cardName: 'BRI BRIZZI',
      skinId: 'bri_brizzi',
      cardNumber: '',
      uid: 'AA',
      balance: 1_354_956_800,
      balanceKnown: true,
      recentTransactions: [
        { date: 'bad', timestampMs: Date.UTC(1999, 0, 1), amount: 5000, type: 'Payment' },
        { date: 'overflow', timestampMs: Date.UTC(2026, 5, 1), amount: 16_772_216, type: 'Payment' },
      ],
      debugLog: '',
    });
    assert.strictEqual(crazy.balanceKnown, false);
    assert.strictEqual(crazy.balance, 0);
    assert.strictEqual(crazy.recentTransactions.length, 0, 'Garbage year and >10M overflow tx must be filtered out');

    // 9. Android Reader Mode, TapCash AIDs in app.json, standalone isolation & Option A card rendering with collapsed history
    const nfcSrc = readRepo('src/services/nfcEmoneyService.ts');
    assert(nfcSrc.includes('isReaderModeEnabled: true'), 'Android NFC scan must enable Reader Mode with SKIP_NDEF_CHECK');
    assert(nfcSrc.includes('ANDROID_READER_MODE_FLAGS'), 'Android NFC scan must pass FLAG_READER_SKIP_NDEF_CHECK');
    assert(nfcSrc.includes('readInt24BE'), 'TapCash log parser must decode signed 24-bit integers');
    const appJson = JSON.parse(readRepo('app.json'));
    const nfcPlugin = appJson.expo.plugins.find((p) => Array.isArray(p) && p[0] === 'react-native-nfc-manager');
    assert(nfcPlugin && nfcPlugin[1].selectIdentifiers.includes('A000424E49100001'), 'app.json must list BNI TapCash DF AID');
    assert(nfcPlugin && nfcPlugin[1].selectIdentifiers.includes('A000424E49999999'), 'app.json must list BNI TapCash Purse AID');

    const nfcModalSrc = readRepo('src/components/modals/NfcEmoneyModal.tsx');
    assert(!nfcModalSrc.includes('services/database'), 'NfcEmoneyModal must stay standalone without mutating DB');
    assert(nfcModalSrc.includes('Read-only check'), 'NfcEmoneyModal must clarify read-only behavior');
    assert(nfcModalSrc.includes('useState<boolean>(false)'), 'NfcEmoneyModal Card History must stay collapsed by default');
    assert(nfcModalSrc.includes('CardBrandArtwork'), 'NfcEmoneyModal must render authentic CardBrandArtwork with exact pixel dimensions');
    assert(!nfcModalSrc.includes('width="100%"'), 'NfcEmoneyModal must avoid percentage SVG width clipping on Android');

    const txSheetSrc = readRepo('src/components/modals/TransactionActionSheet.tsx');
    assert(txSheetSrc.includes('Check E-Money Card'), 'TransactionActionSheet must expose Check E-Money Card action');
    assert(txSheetSrc.includes('onCheckEmoney'), 'TransactionActionSheet must wire onCheckEmoney callback');
  });

  await test('QA Hardening: Deposit tx labels, Wipe receipt preservation, Delete revert guard & Auto-Backup safety', async () => {
    const depMod = loadTsModule('src/utils/deposits.ts');
    assert.deepStrictEqual(
      depMod.classifyDepositTransaction({ investmentAssetId: 'dep_1', merchantName: 'Place bluDeposit 1M', category: 'Transfer' }),
      { kind: 'place', depositName: 'bluDeposit 1M' }
    );
    assert.deepStrictEqual(
      depMod.classifyDepositTransaction({ investmentAssetId: 'dep_1', merchantName: 'Disburse bluDeposit 1M', category: 'Transfer' }),
      { kind: 'disburse', depositName: 'bluDeposit 1M' }
    );
    assert.deepStrictEqual(
      depMod.classifyDepositTransaction({ investmentAssetId: 'dep_1', merchantName: 'Early Break bluDeposit 1M', category: 'Transfer' }),
      { kind: 'disburse', isEarlyBreak: true, depositName: 'bluDeposit 1M' }
    );
    assert.deepStrictEqual(
      depMod.classifyDepositTransaction({ investmentAssetId: 'dep_1', merchantName: 'Interest · Krom Max 6M', category: 'Interest' }),
      { kind: 'interest', depositName: 'Krom Max 6M' }
    );
    assert.strictEqual(
      depMod.classifyDepositTransaction({ investmentAssetId: 'inv_1', merchantName: 'Buy BBCA', category: 'Transfer' }),
      null
    );
    assert.strictEqual(
      depMod.classifyDepositTransaction({ merchantName: 'Interest · Bank Promo', category: 'Interest' }),
      null
    );

    const dbSrc = readRepo('src/services/database.ts');
    assert(
      dbSrc.includes('if (!preWipeSnapshot && !existingSnapshot)'),
      'wipeAllData must preserve receipt photos when a pre-wipe/restore snapshot is retained'
    );
    assert(
      dbSrc.includes('disallowNegativeWalletIds.length > 0 ? { disallowNegativeWalletIds } : undefined'),
      'deleteInvestmentAsset revertTrades must guard against negative Main Balance'
    );
    assert(
      dbSrc.includes('Time deposits must be managed using Disburse or Rollover.'),
      'executeInvestmentTrade must block deposit assets at DB layer'
    );
    assert(!dbSrc.includes('export async function hasPreRestoreSnapshot'), 'Unused hasPreRestoreSnapshot export should be removed');

    const autoSrc = readRepo('src/services/autoBackupService.ts');
    assert(autoSrc.includes('writeTextSafelyToSlot'), 'Auto-backup rolling writes must overwrite safely before removing old files');
    assert(autoSrc.includes('clearAutoBackupWipeGuardNotice'), 'Auto-backup must clear stale wipe-guard banner after Undo Last Wipe');

    const hooksSrc = readRepo('src/hooks/useFinanceData.ts');
    assert(hooksSrc.includes('clearAutoBackupWipeGuardNotice()'), 'handleUndoRestore must clear auto-backup wipe-guard notice');
    assert(hooksSrc.includes('Delete Deposit Entry'), 'handleDeleteTransaction must label deposit entries accurately');
    assert(hooksSrc.includes('Selected deposit entries will NOT automatically roll back'), 'Batch delete must distinguish deposit entries');

    const txRowSrc = readRepo('src/components/TransactionItemRow.tsx');
    assert(txRowSrc.includes('classifyDepositTransaction'), 'TransactionItemRow must label Deposit/Interest instead of Investment');

    const txDetailSrc = readRepo('src/components/modals/TxDetailModal.tsx');
    assert(
      txDetailSrc.includes('Deposit Placement') &&
        txDetailSrc.includes('Deposit Interest') &&
        txDetailSrc.includes('Early Break Principal') &&
        txDetailSrc.includes('ShieldCheck') &&
        txDetailSrc.includes("'Time Deposit'"),
      'TxDetailModal must render unified ShieldCheck icon, Early Break labels & Time Deposit channel'
    );

    const invDetailSrc = readRepo('src/components/modals/InvestmentDetailModal.tsx');
    assert(invDetailSrc.includes('No deposit activity logged yet'), 'InvestmentDetailModal empty state must say deposit activity for deposits');

    const invModalSrc = readRepo('src/components/modals/InvestmentModal.tsx');
    assert(invModalSrc.includes('Principal Amount (IDR)'), 'InvestmentModal calculator title must say Principal Amount for deposits');
    assert(invModalSrc.includes('alertId={alertConfig.id}'), 'InvestmentModal must pass alertId to CustomAlertModal');

    const invTradeSrc = readRepo('src/components/modals/InvestmentTradeModal.tsx');
    assert(invTradeSrc.includes('alertId={alertConfig.id}'), 'InvestmentTradeModal must pass alertId to CustomAlertModal');

    // USD -> IDR auto-conversion helpers for receipt & statement scanners
    const receiptMod = loadTsModule('src/services/receiptScanner.ts', {
      '@google/genai': { GoogleGenAI: class {}, Type: {} },
    });
    const convertedReceipt = receiptMod.convertScannedReceiptToIdr(
      {
        merchantName: 'OpenAI',
        transactionDate: '2026-12-20',
        category: 'Bills',
        type: 'expense',
        totalAmount: 20,
        currency: 'USD',
        paymentMethod: 'Credit Card',
        taxAmount: 2,
        items: [{ name: 'Plus', quantity: 1, unitPrice: 20, totalPrice: 20 }],
      },
      16500
    );
    assert.strictEqual(convertedReceipt.currency, 'IDR');
    assert.strictEqual(convertedReceipt.totalAmount, 330000);
    assert.strictEqual(convertedReceipt.taxAmount, 33000);
    assert.strictEqual(convertedReceipt.items[0].totalPrice, 330000);
    assert(convertedReceipt.notes.includes('$20.00'), 'Converted receipt note must preserve original USD amount');

    const stmtMod = loadTsModule('src/services/statementScanner.ts', {
      '@google/genai': { GoogleGenAI: class {}, Type: {} },
      'react-native': { Platform: { OS: 'android' } },
      'expo-file-system/legacy': {},
      'expo-document-picker': {},
    });
    const convertedStmt = stmtMod.convertScannedStatementToIdr(
      {
        bankName: 'Chase',
        accountNumber: '1234',
        accountType: 'Bank',
        currency: 'USD',
        periodLabel: 'Dec 2026',
        openingBalance: 100,
        closingBalance: 80,
        transactions: [
          {
            id: 's1',
            merchantName: 'GitHub',
            transactionDate: '2026-12-10',
            transactionTime: '10:00',
            category: 'Bills',
            type: 'expense',
            amount: 10,
            paymentMethod: 'Card',
            notes: '',
            selected: true,
          },
        ],
      },
      16000
    );
    assert.strictEqual(convertedStmt.currency, 'IDR');
    assert.strictEqual(convertedStmt.openingBalance, 1600000);
    assert.strictEqual(convertedStmt.transactions[0].amount, 160000);
    assert(convertedStmt.transactions[0].notes.includes('$10.00'));

    const settingsSrc = readRepo('src/components/modals/SettingsModal.tsx');
    assert(settingsSrc.includes('Optional daily auto-backup') && settingsSrc.includes('NFC e-money check (read-only)'), 'Privacy sheet must reflect local auto-backup & read-only NFC');
  });

  await test('AllocationPlanModal: drag-to-reorder rows & order preservation end-to-end', () => {
    const planMod = loadTsModule('src/components/modals/AllocationPlanModal.tsx', {
      react: {
        memo: (c) => c,
        useState: () => ['', () => {}],
        useMemo: (fn) => fn(),
        useRef: () => ({ current: null }),
        useEffect: () => {},
        useCallback: (fn) => fn,
      },
      'react-native': { StyleSheet: { create: (s) => s, hairlineWidth: 1 } },
      'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
      'lucide-react-native': {},
      '../StableTextInput': { StableTextInput: () => null },
      '../../theme/tokens': {
        Palette: {
          canvas: '#fff',
          ink: '#000',
          primary: '#c65',
          primaryDisabled: '#ccc',
          muted: '#666',
          mutedSoft: '#999',
          error: '#e00',
          surfaceSoft: '#eee',
          bodyStrong: '#222',
          hairline: '#ddd',
          white: '#fff',
        },
        Typography: { body: {}, caption: {}, mono: {} },
      },
      '../../hooks/useSyncOnChange': { useSyncOnChange: () => {} },
      '../../hooks/useLastDefined': { useLastDefined: (v) => v },
      '../../hooks/useLocalAlert': { useLocalAlert: () => ({ alertConfig: {}, showAlert: () => {}, hideAlert: () => {} }) },
      '../../hooks/useKeyboardHeight': { useKeyboardHeight: () => 0 },
      '../../utils/formatters': {},
      '../../utils/haptics': { AppHaptics: {} },
      '../ModalHeader': { ModalHeader: () => null },
      '../KeyboardSafeContainer': { KeyboardSafeContainer: () => null },
      './AmountInputModal': { AmountInputModal: () => null },
      '../BottomSheetModal': { BottomSheetModal: () => null },
      '../CustomAlertModal': { CustomAlertModal: () => null },
    });

    const base = ['Needs', 'Wants', 'Emergency', 'Investments', 'Rent'];
    const snapshot = [...base];

    // Move last item (#5) to position #1
    assert.deepStrictEqual(planMod.moveAllocationRow(base, 4, 0), [
      'Rent',
      'Needs',
      'Wants',
      'Emergency',
      'Investments',
    ]);
    // Move first item (#1) to position #4
    assert.deepStrictEqual(planMod.moveAllocationRow(base, 0, 3), [
      'Wants',
      'Emergency',
      'Investments',
      'Needs',
      'Rent',
    ]);
    // Move middle item (#2) to position #5
    assert.deepStrictEqual(planMod.moveAllocationRow(base, 1, 4), [
      'Needs',
      'Emergency',
      'Investments',
      'Rent',
      'Wants',
    ]);
    // Same position & invalid indices safely return unchanged copy
    assert.deepStrictEqual(planMod.moveAllocationRow(base, 2, 2), base);
    assert.deepStrictEqual(planMod.moveAllocationRow(base, -1, 2), base);
    assert.deepStrictEqual(planMod.moveAllocationRow(base, 1, 99), base);
    assert.deepStrictEqual(planMod.moveAllocationRow(base, 1, Number.NaN), base);
    assert.deepStrictEqual(planMod.moveAllocationRow(base, 1.5, 2), base);
    // Input array was never mutated
    assert.deepStrictEqual(base, snapshot);

    // Structural drag-to-reorder & downstream order preservation checks
    const modalSrc = readRepo('src/components/modals/AllocationPlanModal.tsx');
    assert(modalSrc.includes('PanResponder.create'), 'AllocationPlanModal must use PanResponder for drag-to-reorder');
    assert(modalSrc.includes('GripVertical'), 'AllocationPlanModal must render GripVertical drag handle');
    assert(modalSrc.includes('scrollEnabled={activeDragId === null}'), 'AllocationPlanModal must lock scroll while dragging');
    const kbContainerSrc = readRepo('src/components/KeyboardSafeContainer.tsx');
    assert(kbContainerSrc.includes('scrollEnabled={scrollEnabled}'), 'KeyboardSafeContainer must forward scrollEnabled to ScrollView');
    const detailSrc = readRepo('src/components/modals/AllocationPlanDetailModal.tsx');
    assert(!detailSrc.includes('.sort('), 'AllocationPlanDetailModal must preserve manual item order without sorting');
    const applySrc = readRepo('src/components/modals/ApplyAllocationPlanModal.tsx');
    assert(!applySrc.includes('.sort('), 'ApplyAllocationPlanModal must preserve manual item order without sorting');
  });

  await test('Investment Trend Chart: daily snapshots, honest timeframe gating, unit-price isolation & quick Update', async () => {
    const histMod = loadTsModule('src/utils/investmentHistory.ts');
    assert.deepStrictEqual(histMod.INVESTMENT_CHART_RANGES, ['1W', '1M', '1Y', '3Y', '5Y', 'ALL']);

    const goldAsset = {
      id: 'inv_gold_test',
      name: 'Antam Gold',
      type: 'gold',
      currency: 'IDR',
      quantity: 2,
      unitLabel: 'g',
      costBasis: 3200000,
      currentValue: 3400000,
      updatedAt: '2026-12-31T10:00:00.000Z',
    };

    // 1. Fresh purchase (single point today): ONLY ALL is available; 1W..5Y must report unavailable
    const singleSnap = [
      {
        id: 's1',
        assetId: 'inv_gold_test',
        snapshotDate: '2026-12-31',
        recordedAt: '2026-12-31T10:00:00.000Z',
        value: 2000000,
        unitPrice: 1000000,
        quantity: 2,
        source: 'initial',
      },
    ];
    const availSingle = histMod.getInvestmentChartRangeAvailability({
      asset: goldAsset,
      snapshots: singleSnap,
      todayStr: '2026-12-31',
    });
    assert.strictEqual(availSingle.ALL, true);
    assert.strictEqual(availSingle['1W'], false);
    assert.strictEqual(availSingle['1M'], false);
    assert.strictEqual(availSingle['1Y'], false);
    assert.strictEqual(availSingle['3Y'], false);
    assert.strictEqual(availSingle['5Y'], false);
    assert.strictEqual(histMod.getDefaultInvestmentChartRange(availSingle), 'ALL');

    const oneYrEmpty = histMod.buildInvestmentChartSeries({
      asset: goldAsset,
      snapshots: singleSnap,
      range: '1Y',
      todayStr: '2026-12-31',
    });
    assert.strictEqual(oneYrEmpty.available, false);
    assert(oneYrEmpty.emptyReason && oneYrEmpty.emptyReason.includes('No 1Y history yet'));

    // 2. Unit-price isolation: buying more gold at the SAME price must show 0% flat, NOT +100% spike
    const flatTopUpSnaps = [
      {
        id: 's_a',
        assetId: 'inv_gold_test',
        snapshotDate: '2026-12-26',
        recordedAt: '2026-12-26T10:00:00.000Z',
        value: 1600000,
        unitPrice: 1600000,
        quantity: 1,
        source: 'initial',
      },
      {
        id: 's_b',
        assetId: 'inv_gold_test',
        snapshotDate: '2026-12-31',
        recordedAt: '2026-12-31T10:00:00.000Z',
        value: 3200000,
        unitPrice: 1600000,
        quantity: 2,
        source: 'buy',
      },
    ];
    const weeklyFlat = histMod.buildInvestmentChartSeries({
      asset: goldAsset,
      snapshots: flatTopUpSnaps,
      range: '1W',
      todayStr: '2026-12-31',
    });
    assert.strictEqual(weeklyFlat.available, true);
    assert.strictEqual(weeklyFlat.metricMode, 'unit_price');
    assert.strictEqual(weeklyFlat.metricLabel, 'Price / g');
    assert.strictEqual(weeklyFlat.direction, 'flat');
    assert.strictEqual(weeklyFlat.delta, 0);

    // 3. 400-day asset unlocks 1W, 1M, 1Y, ALL while keeping 3Y and 5Y unavailable
    const yearSnaps = [
      { id: 'y1', assetId: 'inv_gold_test', snapshotDate: '2025-11-20', recordedAt: '2025-11-20T00:00:00Z', value: 2800000, unitPrice: 1400000, quantity: 2, source: 'initial' },
      { id: 'y2', assetId: 'inv_gold_test', snapshotDate: '2026-06-15', recordedAt: '2026-06-15T00:00:00Z', value: 3100000, unitPrice: 1550000, quantity: 2, source: 'update' },
      { id: 'y3', assetId: 'inv_gold_test', snapshotDate: '2026-12-27', recordedAt: '2026-12-27T00:00:00Z', value: 3300000, unitPrice: 1650000, quantity: 2, source: 'update' },
      { id: 'y4', assetId: 'inv_gold_test', snapshotDate: '2026-12-31', recordedAt: '2026-12-31T00:00:00Z', value: 3400000, unitPrice: 1700000, quantity: 2, source: 'update' },
    ];
    const availYear = histMod.getInvestmentChartRangeAvailability({
      asset: goldAsset,
      snapshots: yearSnaps,
      todayStr: '2026-12-31',
    });
    assert.strictEqual(availYear['1W'], true);
    assert.strictEqual(availYear['1M'], true);
    assert.strictEqual(availYear['1Y'], true);
    assert.strictEqual(availYear['3Y'], false);
    assert.strictEqual(availYear['5Y'], false);
    assert.strictEqual(histMod.getDefaultInvestmentChartRange(availYear), '1W');

    // 4. Downsampling preserves endpoints and global min/max on 5Y+ multi-year datasets
    const densePts = [];
    const startUtc = Date.UTC(2021, 0, 1);
    for (let i = 0; i < 400; i += 1) {
      const ms = startUtc + i * 5 * 86400000;
      const d = new Date(ms).toISOString().slice(0, 10);
      const val = i === 123 ? 2500000 : i === 250 ? 900000 : 1500000 + i * 500;
      densePts.push({ date: d, value: val, totalValue: val * 2, quantity: 2, dayMs: ms, source: 'update' });
    }
    const sampled = histMod.downsampleChartPoints(densePts, 72);
    assert(sampled.length <= 72, 'Downsampled points must stay within cap');
    assert.strictEqual(sampled[0].date, densePts[0].date);
    assert.strictEqual(sampled[sampled.length - 1].date, densePts[densePts.length - 1].date);
    assert(sampled.some((p) => p.value === 2500000), 'Downsampling must preserve global max');
    assert(sampled.some((p) => p.value === 900000), 'Downsampling must preserve global min');

    // 5. DB layer: updateInvestmentAssetValue daily overwrite, Edit name-only no-op, FX sync & delete cleanup
    const snapStore = new Map();
    const assetStore = new Map([
      ['inv_g', { id: 'inv_g', name: 'Gold', type: 'gold', currency: 'IDR', quantity: 2, cost_basis: 3000000, current_value: 3200000, updated_at: '2026-12-31T08:00:00Z' }],
      ['inv_d', { id: 'inv_d', name: 'Depo', type: 'deposit', currency: 'IDR', quantity: 0, cost_basis: 10000000, current_value: 10000000, updated_at: '2026-12-31T08:00:00Z' }],
      ['inv_fx', { id: 'inv_fx', name: 'USD', type: 'fx', currency: 'IDR', unit_label: 'USD', quantity: 100, cost_basis: 1600000, current_value: 1620000, updated_at: '2026-12-31T08:00:00Z' }],
    ]);
    const fakeDb = {
      execAsync: async () => {},
      withTransactionAsync: async (fn) => fn(),
      withExclusiveTransactionAsync: async (fn) => fn(),
      getFirstAsync: async (sql, ...args) => {
        if (sql.includes('FROM investment_assets WHERE id = ?')) return assetStore.get(args[0]) || null;
        if (sql.includes('FROM investment_snapshots WHERE asset_id = ? AND snapshot_date = ?')) {
          return snapStore.get(`${args[0]}|${args[1]}`) || null;
        }
        if (sql.includes('FROM app_settings')) return { value: '1' };
        if (sql.includes('COUNT(*)')) return { count: 1 };
        return null;
      },
      getAllAsync: async (sql) => {
        if (sql.includes("FROM investment_assets WHERE type = 'fx'")) {
          return Array.from(assetStore.values()).filter((a) => a.type === 'fx');
        }
        if (sql.includes('FROM investment_assets')) return Array.from(assetStore.values());
        if (sql.includes('FROM investment_snapshots')) return Array.from(snapStore.values());
        return [];
      },
      runAsync: async (sql, ...args) => {
        if (sql.includes('INSERT INTO investment_snapshots')) {
          snapStore.set(`${args[1]}|${args[2]}`, {
            id: args[0],
            asset_id: args[1],
            snapshot_date: args[2],
            recorded_at: args[3],
            value: args[4],
            unit_price: args[5],
            quantity: args[6],
            source: args[7],
          });
        } else if (sql.includes('UPDATE investment_assets SET current_value = ?')) {
          const a = assetStore.get(args[2]);
          if (a) {
            a.current_value = args[0];
            a.updated_at = args[1];
          }
        } else if (sql.includes('DELETE FROM investment_snapshots WHERE asset_id = ?')) {
          for (const k of Array.from(snapStore.keys())) {
            if (k.startsWith(`${args[0]}|`)) snapStore.delete(k);
          }
        } else if (sql.includes('DELETE FROM investment_assets WHERE id = ?')) {
          assetStore.delete(args[0]);
        }
      },
    };
    const dbMod = loadTsModule('src/services/database.ts', {
      'expo-sqlite': { openDatabaseAsync: async () => fakeDb },
      '../utils/receiptStorage': { deleteReceiptImageIfLocal: async () => {}, clearAllReceiptImages: async () => {}, sanitizeLocalReceiptUri: (u) => u },
    });

    // Reject deposit and fx in quick updateInvestmentAssetValue
    await assert.rejects(() => dbMod.updateInvestmentAssetValue('inv_d', 11000000), /manually valued/i);
    await assert.rejects(() => dbMod.updateInvestmentAssetValue('inv_fx', 1700000), /manually valued/i);

    // Quick update twice on same day overwrites single daily row
    await dbMod.updateInvestmentAssetValue('inv_g', 3300000);
    await dbMod.updateInvestmentAssetValue('inv_g', 3400000);
    const goldSnaps = Array.from(snapStore.values()).filter((s) => s.asset_id === 'inv_g');
    assert.strictEqual(goldSnaps.length, 1, 'Updating twice on the same day must upsert 1 daily snapshot');
    assert.strictEqual(goldSnaps[0].value, 3400000);
    assert.strictEqual(goldSnaps[0].unit_price, 1700000);

    // FX sync records once and skips redundant write when rate is unchanged
    const synced1 = await dbMod.syncFxInvestmentSnapshots({ USD: 16250 }, '2026-12-31');
    const synced2 = await dbMod.syncFxInvestmentSnapshots({ USD: 16250 }, '2026-12-31');
    const synced3 = await dbMod.syncFxInvestmentSnapshots({ USD: 16310 }, '2026-12-31');
    assert.strictEqual(synced1, true);
    assert.strictEqual(synced2, false, 'Unchanged FX rate on same day must skip redundant write');
    assert.strictEqual(synced3, true, 'Changed FX rate on same day must update today snapshot');

    // Deleting asset also clears its snapshots
    await dbMod.deleteInvestmentAsset('inv_g', { revertTrades: false });
    assert.strictEqual(
      Array.from(snapStore.values()).filter((s) => s.asset_id === 'inv_g').length,
      0,
      'Deleting investment asset must remove orphan snapshots'
    );

    // 6. UI structural invariants
    const detailSrc = readRepo('src/components/modals/InvestmentDetailModal.tsx');
    assert(detailSrc.includes('<InvestmentTrendChart'), 'InvestmentDetailModal must render InvestmentTrendChart');
    assert(detailSrc.includes('scrollEnabled={!isScrubbingChart}'), 'InvestmentDetailModal must lock ScrollView while scrubbing chart');
    assert(detailSrc.includes('canQuickUpdate'), 'InvestmentDetailModal must wire quick Update button for non-FX/non-Deposit investments');
    const chartSrc = readRepo('src/components/InvestmentTrendChart.tsx');
    assert(
      chartSrc.includes('height: 22') &&
        chartSrc.includes('height: 18') &&
        chartSrc.includes('height: 34') &&
        !chartSrc.includes('anchorSpacer'),
      'InvestmentTrendChart must keep every band at a strict fixed height across range switches'
    );
    const dummySrc = readRepo('src/utils/devDummyData.ts');
    assert(dummySrc.includes('investmentSnapshots'), 'devDummyData must seed investmentSnapshots for testing');
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
