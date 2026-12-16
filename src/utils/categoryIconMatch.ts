import type { TransactionType } from '../services/database';

export interface CategoryIconContext {
  merchantName?: string | null;
  notes?: string | null;
}

interface IconKeywordRule {
  icon: string;
  regex: RegExp;
}

type DomainKey =
  | 'transport'
  | 'utilities'
  | 'food'
  | 'entertainment'
  | 'health';

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildBoundaryRegex(keywords: string[]): RegExp {
  const sorted = [...keywords].sort((a, b) => b.length - a.length);
  const pattern = sorted.map(escapeRegExp).join('|');
  return new RegExp(`(?:^|[^a-z0-9])(?:${pattern})(?:$|[^a-z0-9])`, 'i');
}

function rule(icon: string, keywords: string[]): IconKeywordRule {
  return { icon, regex: buildBoundaryRegex(keywords) };
}

/**
 * Ordered priority matters:
 * - Parking & toll roads match before train stations / vehicles (e.g. "Parkir Stasiun" -> Parking).
 * - MRT / LRT match before generic "stasiun" (e.g. "Stasiun MRT" -> Subway, not KRL).
 * - Specific 4-wheel / delivery services (GoCar, GrabCar, GoSend) match before generic Gojek / Grab.
 * - Fuel / car wash / service match before generic vehicle names (e.g. "Bensin Motor" -> Fuel).
 */
const DOMAIN_ICON_RULES: Record<DomainKey, IconKeywordRule[]> = {
  transport: [
    rule('CircleParking', ['parkir', 'parking', 'secure parking', 'centrepark', 'centre park', 'valet']),
    rule('mci:highway', ['tol', 'e-toll', 'etoll', 'jasa marga', 'jasamarga', 'gerbang tol', 'highway']),
    rule('mci:subway-variant', ['mrt', 'subway', 'monorail']),
    rule('mci:tram', ['lrt', 'tram', 'skytrain']),
    rule('TrainFront', ['whoosh', 'kcic']),
    rule('mci:train', [
      'krl',
      'commuter line',
      'commuterline',
      'kai commuter',
      'kai',
      'kereta',
      'stasiun',
      'train',
      'railink',
      'prameks',
    ]),
    rule('mci:bus-side', ['transjakarta', 'trans jakarta', 'busway', 'tj', 'damri', 'bus', 'bis']),
    rule('mci:van-passenger', ['jaklingko', 'mikrotrans', 'angkot', 'shuttle', 'elf']),
    rule('Plane', [
      'pesawat',
      'flight',
      'bandara',
      'airport',
      'soetta',
      'soekarno hatta',
      'halim',
      'garuda',
      'citilink',
      'batik air',
      'lion air',
      'airasia',
      'super air jet',
      'pelita air',
    ]),
    rule('mci:ferry', ['ferry', 'kapal', 'pelni', 'speedboat']),
    rule('Fuel', ['bensin', 'bbm', 'spbu', 'pertamina', 'pertamax', 'pertalite', 'solar', 'dex', 'shell', 'vivo', 'fuel']),
    rule('mci:ev-station', ['spklu', 'ev charge', 'ev charging']),
    rule('mci:truck-delivery-outline', [
      'gosend',
      'go-send',
      'grabexpress',
      'grab express',
      'lalamove',
      'jne',
      'jnt',
      'j&t',
      'sicepat',
      'anteraja',
      'paxel',
      'kurir',
      'ongkir',
      'delivery',
    ]),
    rule('Car', [
      'gocar',
      'go-car',
      'grabcar',
      'grab car',
      'indrive car',
      'maxim car',
      'bluebird',
      'blue bird',
      'silverbird',
      'taksi',
      'taxi',
    ]),
    rule('mci:car-wash', ['cuci mobil', 'car wash', 'salon mobil']),
    rule('mci:tire', ['tambal ban', 'spooring', 'balancing', 'tire']),
    rule('mci:car-wrench', ['bengkel', 'servis', 'service', 'ganti oli', 'tune up']),
    rule('mci:motorbike', [
      'goride',
      'go-ride',
      'gojek',
      'grabbike',
      'grab bike',
      'ojol',
      'ojek',
      'motor',
      'motorbike',
      'vespa',
      'nmax',
      'pcx',
      'vario',
      'aerox',
      'scoopy',
      'beat',
    ]),
    rule('mci:taxi', ['grab', 'maxim', 'indrive']),
    rule('mci:scooter', ['skuter', 'scooter', 'beam']),
    rule('Bike', ['sepeda', 'gowes', 'bicycle', 'bike']),
    rule('Car', ['mobil', 'car', 'rental mobil', 'sewa mobil']),
    rule('mci:credit-card-wireless-outline', ['e-money', 'emoney', 'flazz', 'brizzi', 'tapcash', 'jakcard', 'kmt']),
  ],

  utilities: [
    rule('mci:meter-electric-outline', ['token listrik', 'token pln']),
    rule('Zap', ['pln', 'listrik', 'electricity']),
    rule('mci:water-outline', ['pdam', 'air bersih', 'pam jaya']),
    rule('Wifi', [
      'wifi',
      'wi-fi',
      'indihome',
      'biznet',
      'myrepublic',
      'firstmedia',
      'first media',
      'iconnet',
      'oxygen',
      'cbn',
      'internet',
      'fiber',
    ]),
    rule('Smartphone', [
      'pulsa',
      'kuota',
      'paket data',
      'telkomsel',
      'indosat',
      'im3',
      'xl',
      'axis',
      'tri',
      'smartfren',
      'by.u',
      'byu',
      'roaming',
    ]),
    rule('mci:gas-cylinder', ['pgn', 'lpg', 'elpiji', 'bright gas', 'gas']),
    rule('mci:home-group', ['ipl', 'iuran', 'sampah', 'keamanan']),
    rule('mci:washing-machine', ['laundry', 'setrika', 'dry clean']),
    rule('mci:air-conditioner', ['cuci ac', 'servis ac']),
  ],

  food: [
    rule('Coffee', [
      'kopi',
      'coffee',
      'starbucks',
      'sbux',
      'kenangan',
      'fore',
      'janji jiwa',
      'tuku',
      'tomoro',
      'flash coffee',
      'point coffee',
      'espresso',
      'latte',
      'americano',
      'cappuccino',
    ]),
    rule('mci:tea-outline', ['tea', 'teh', 'boba', 'chatime', 'mixue', 'koi', 'gong cha', 'haus', 'matcha']),
    rule('mci:noodles', ['bakmi', 'mie', 'ramen', 'udon', 'noodle', 'noodles', 'soto', 'bakso', 'pho']),
    rule('mci:rice', ['nasi', 'warteg', 'padang', 'pecel', 'sate', 'rice']),
    rule('Pizza', ['pizza', 'phd', 'domino', 'dominos']),
    rule('Sandwich', ['burger', 'mcd', 'kfc', 'wendys', 'burger king', 'subway', 'sandwich']),
    rule('Croissant', ['roti', 'bakery', 'breadtalk', 'holland bakery', 'mako', 'croissant']),
    rule('Donut', ['donut', 'donat', 'jco', 'krispy kreme']),
    rule('Cake', ['cake', 'kue', 'pastry']),
    rule('IceCream', ['ice cream', 'es krim', 'gelato', 'baskin']),
    rule('Wine', ['beer', 'bir', 'wine', 'bar']),
    rule('mci:storefront-outline', ['indomaret', 'alfamart', 'alfamidi', 'lawson', 'familymart', 'circle k', 'supermarket', 'mart']),
  ],

  entertainment: [
    rule('Music2', ['spotify', 'apple music', 'youtube music', 'joox', 'tidal', 'music', 'konser']),
    rule('Gamepad2', ['steam', 'playstation', 'psn', 'nintendo', 'xbox', 'valorant', 'mobile legends', 'mlbb', 'genshin', 'game']),
    rule('Ticket', ['xxi', 'cgv', 'cinepolis', 'bioskop', 'cinema', 'tiket']),
    rule('Cloud', ['icloud', 'google one', 'dropbox', 'chatgpt', 'openai', 'claude', 'gemini', 'notion', 'canva', 'adobe', 'microsoft']),
    rule('Film', ['netflix', 'disney', 'vidio', 'viu', 'hbo', 'prime video', 'youtube']),
  ],

  health: [
    rule('mci:tooth-outline', ['gigi', 'dentist', 'dental']),
    rule('Glasses', ['optik', 'kacamata', 'seis', 'melawai', 'lensa', 'softlens']),
    rule('Pill', ['apotek', 'kimia farma', 'century', 'k24', 'guardian', 'watsons', 'halodoc', 'obat', 'vitamin', 'pharmacy']),
    rule('Hospital', ['rumah sakit', 'klinik', 'dokter', 'puskesmas', 'prodia', 'lab', 'hospital', 'rs']),
    rule('mci:run', ['lari', 'run', 'marathon', 'strava']),
    rule('mci:badminton', ['badminton', 'bulutangkis']),
    rule('mci:soccer', ['futsal', 'bola', 'soccer']),
    rule('mci:swim', ['renang', 'swim', 'kolam']),
    rule('Dumbbell', ['gym', 'fitness', 'f45', 'pilates', 'yoga']),
  ],
};

function resolveCategoryDomain(categoryName: string, type?: TransactionType): DomainKey | null {
  if (type === 'income') return null;
  const lower = (categoryName || '').trim().toLowerCase();
  if (!lower || lower === 'transfer' || lower === 'others') return null;

  if (
    lower === 'transport' ||
    lower === 'transportation' ||
    lower === 'vehicle & fuel' ||
    lower === 'travel' ||
    lower.includes('transport') ||
    lower.includes('commut')
  ) {
    return 'transport';
  }
  if (lower === 'bills & utilities' || lower === 'bills' || lower === 'utilities') {
    return 'utilities';
  }
  if (lower === 'food & dining' || lower === 'coffee & snacks' || lower === 'food' || lower === 'snacks') {
    return 'food';
  }
  if (lower === 'subscriptions' || lower === 'entertainment') {
    return 'entertainment';
  }
  if (lower === 'health & medical' || lower === 'fitness & gym' || lower === 'health' || lower === 'medical') {
    return 'health';
  }
  return null;
}

function matchRules(rules: IconKeywordRule[], text: string): string | null {
  const cleaned = text.trim();
  if (!cleaned) return null;
  for (const r of rules) {
    if (r.regex.test(cleaned)) {
      return r.icon;
    }
  }
  return null;
}

/**
 * Resolves a transaction-specific icon when the category represents a broad bucket
 * (e.g. `Transport` displaying Train/KRL, MRT, Motorbike, Bus, or Parking based on merchant or note)
 * without changing how Analytics or Budgets aggregate by parent category.
 */
export function resolveContextualCategoryIcon(
  categoryName: string,
  type?: TransactionType,
  context?: CategoryIconContext | null
): string | null {
  if (!context) return null;
  const domain = resolveCategoryDomain(categoryName, type);
  if (!domain) return null;

  const rules = DOMAIN_ICON_RULES[domain];
  if (context.merchantName) {
    const byMerchant = matchRules(rules, context.merchantName);
    if (byMerchant) return byMerchant;
  }
  if (context.notes) {
    const byNotes = matchRules(rules, context.notes);
    if (byNotes) return byNotes;
  }
  return null;
}

export function getAllContextualIconNames(): string[] {
  const names = new Set<string>();
  for (const rules of Object.values(DOMAIN_ICON_RULES)) {
    for (const r of rules) {
      names.add(r.icon);
    }
  }
  return Array.from(names);
}
