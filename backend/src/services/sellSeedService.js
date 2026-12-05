const SellDevice = require('../models/SellDevice');
const SellQuestion = require('../models/SellQuestion');

const DEFAULT_SELL_DEVICES = [
  {
    model: 'iPhone 6',
    displayName: 'Apple iPhone 6',
    slug: 'iphone-6',
    soldCount: 8900,
    variants: [
      { storageLabel: '16 GB', approxPrice: 2200 },
      { storageLabel: '64 GB', approxPrice: 2800 },
      { storageLabel: '128 GB', approxPrice: 3200 },
    ],
  },
  {
    model: 'iPhone 6s',
    displayName: 'Apple iPhone 6s',
    slug: 'iphone-6s',
    soldCount: 7800,
    variants: [
      { storageLabel: '32 GB', approxPrice: 3100 },
      { storageLabel: '64 GB', approxPrice: 3600 },
      { storageLabel: '128 GB', approxPrice: 4200 },
    ],
  },
  {
    model: 'iPhone 7',
    displayName: 'Apple iPhone 7',
    slug: 'iphone-7',
    soldCount: 9200,
    variants: [
      { storageLabel: '32 GB', approxPrice: 4500 },
      { storageLabel: '128 GB', approxPrice: 5200 },
      { storageLabel: '256 GB', approxPrice: 5800 },
    ],
  },
  {
    model: 'iPhone 7 Plus',
    displayName: 'Apple iPhone 7 Plus',
    slug: 'iphone-7-plus',
    soldCount: 6500,
    variants: [
      { storageLabel: '32 GB', approxPrice: 5800 },
      { storageLabel: '128 GB', approxPrice: 6500 },
      { storageLabel: '256 GB', approxPrice: 7200 },
    ],
  },
  {
    model: 'iPhone 8',
    displayName: 'Apple iPhone 8',
    slug: 'iphone-8',
    soldCount: 8100,
    variants: [
      { storageLabel: '64 GB', approxPrice: 6200, badge: 'Popular' },
      { storageLabel: '128 GB', approxPrice: 6900 },
      { storageLabel: '256 GB', approxPrice: 7600 },
    ],
  },
  {
    model: 'iPhone 8 Plus',
    displayName: 'Apple iPhone 8 Plus',
    slug: 'iphone-8-plus',
    soldCount: 7200,
    variants: [
      { storageLabel: '64 GB', approxPrice: 7800 },
      { storageLabel: '128 GB', approxPrice: 8500 },
      { storageLabel: '256 GB', approxPrice: 9200 },
    ],
  },
  {
    model: 'iPhone X',
    displayName: 'Apple iPhone X',
    slug: 'iphone-x',
    soldCount: 8750,
    variants: [
      { storageLabel: '64 GB', approxPrice: 10200, badge: 'Most traded' },
      { storageLabel: '256 GB', approxPrice: 11770 },
    ],
  },
  {
    model: 'iPhone XR',
    displayName: 'Apple iPhone XR',
    slug: 'iphone-xr',
    soldCount: 9120,
    variants: [
      { storageLabel: '64 GB', approxPrice: 12200 },
      { storageLabel: '128 GB', approxPrice: 13100 },
      { storageLabel: '256 GB', approxPrice: 14200 },
    ],
  },
  {
    model: 'iPhone XS',
    displayName: 'Apple iPhone XS',
    slug: 'iphone-xs',
    soldCount: 6800,
    variants: [
      { storageLabel: '64 GB', approxPrice: 13800 },
      { storageLabel: '256 GB', approxPrice: 15200 },
      { storageLabel: '512 GB', approxPrice: 16800 },
    ],
  },
  {
    model: 'iPhone XS Max',
    displayName: 'Apple iPhone XS Max',
    slug: 'iphone-xs-max',
    soldCount: 5900,
    variants: [
      { storageLabel: '64 GB', approxPrice: 15200 },
      { storageLabel: '256 GB', approxPrice: 16900 },
      { storageLabel: '512 GB', approxPrice: 18500 },
    ],
  },
  {
    model: 'iPhone 11',
    displayName: 'Apple iPhone 11',
    slug: 'iphone-11',
    soldCount: 11380,
    variants: [
      { storageLabel: '64 GB', approxPrice: 18800, badge: 'Hot seller' },
      { storageLabel: '128 GB', approxPrice: 20200 },
      { storageLabel: '256 GB', approxPrice: 22400 },
    ],
  },
  {
    model: 'iPhone 11 Pro',
    displayName: 'Apple iPhone 11 Pro',
    slug: 'iphone-11-pro',
    soldCount: 7200,
    variants: [
      { storageLabel: '64 GB', approxPrice: 24800 },
      { storageLabel: '256 GB', approxPrice: 27200 },
      { storageLabel: '512 GB', approxPrice: 29800 },
    ],
  },
  {
    model: 'iPhone 11 Pro Max',
    displayName: 'Apple iPhone 11 Pro Max',
    slug: 'iphone-11-pro-max',
    soldCount: 6400,
    variants: [
      { storageLabel: '64 GB', approxPrice: 27200 },
      { storageLabel: '256 GB', approxPrice: 29800 },
      { storageLabel: '512 GB', approxPrice: 32500 },
    ],
  },
  {
    model: 'iPhone 12',
    displayName: 'Apple iPhone 12',
    slug: 'iphone-12',
    soldCount: 9890,
    variants: [
      { storageLabel: '64 GB', approxPrice: 28800 },
      { storageLabel: '128 GB', approxPrice: 31400 },
      { storageLabel: '256 GB', approxPrice: 34200 },
    ],
  },
  {
    model: 'iPhone 12 Mini',
    displayName: 'Apple iPhone 12 Mini',
    slug: 'iphone-12-mini',
    soldCount: 5200,
    variants: [
      { storageLabel: '64 GB', approxPrice: 25800 },
      { storageLabel: '128 GB', approxPrice: 28200 },
      { storageLabel: '256 GB', approxPrice: 30800 },
    ],
  },
  {
    model: 'iPhone 12 Pro',
    displayName: 'Apple iPhone 12 Pro',
    slug: 'iphone-12-pro',
    soldCount: 7800,
    variants: [
      { storageLabel: '128 GB', approxPrice: 38200 },
      { storageLabel: '256 GB', approxPrice: 41800 },
      { storageLabel: '512 GB', approxPrice: 45200 },
    ],
  },
  {
    model: 'iPhone 12 Pro Max',
    displayName: 'Apple iPhone 12 Pro Max',
    slug: 'iphone-12-pro-max',
    soldCount: 6900,
    variants: [
      { storageLabel: '128 GB', approxPrice: 42200 },
      { storageLabel: '256 GB', approxPrice: 45800 },
      { storageLabel: '512 GB', approxPrice: 49500 },
    ],
  },
  {
    model: 'iPhone 13',
    displayName: 'Apple iPhone 13',
    slug: 'iphone-13',
    soldCount: 8820,
    variants: [
      { storageLabel: '128 GB', approxPrice: 42200 },
      { storageLabel: '256 GB', approxPrice: 46800 },
      { storageLabel: '512 GB', approxPrice: 51200 },
    ],
  },
  {
    model: 'iPhone 13 Mini',
    displayName: 'Apple iPhone 13 Mini',
    slug: 'iphone-13-mini',
    soldCount: 4800,
    variants: [
      { storageLabel: '128 GB', approxPrice: 38200 },
      { storageLabel: '256 GB', approxPrice: 42800 },
      { storageLabel: '512 GB', approxPrice: 47200 },
    ],
  },
  {
    model: 'iPhone 13 Pro',
    displayName: 'Apple iPhone 13 Pro',
    slug: 'iphone-13-pro',
    soldCount: 7100,
    variants: [
      { storageLabel: '128 GB', approxPrice: 52200 },
      { storageLabel: '256 GB', approxPrice: 56800 },
      { storageLabel: '512 GB', approxPrice: 61500 },
      { storageLabel: '1 TB', approxPrice: 66200 },
    ],
  },
  {
    model: 'iPhone 13 Pro Max',
    displayName: 'Apple iPhone 13 Pro Max',
    slug: 'iphone-13-pro-max',
    soldCount: 6400,
    variants: [
      { storageLabel: '128 GB', approxPrice: 56200 },
      { storageLabel: '256 GB', approxPrice: 60800 },
      { storageLabel: '512 GB', approxPrice: 65500 },
      { storageLabel: '1 TB', approxPrice: 70200 },
    ],
  },
  {
    model: 'iPhone 14',
    displayName: 'Apple iPhone 14',
    slug: 'iphone-14',
    soldCount: 7940,
    variants: [
      { storageLabel: '128 GB', approxPrice: 52200 },
      { storageLabel: '256 GB', approxPrice: 57200 },
      { storageLabel: '512 GB', approxPrice: 62200 },
    ],
  },
  {
    model: 'iPhone 14 Plus',
    displayName: 'Apple iPhone 14 Plus',
    slug: 'iphone-14-plus',
    soldCount: 5800,
    variants: [
      { storageLabel: '128 GB', approxPrice: 58200 },
      { storageLabel: '256 GB', approxPrice: 63200 },
      { storageLabel: '512 GB', approxPrice: 68200 },
    ],
  },
  {
    model: 'iPhone 14 Pro',
    displayName: 'Apple iPhone 14 Pro',
    slug: 'iphone-14-pro',
    soldCount: 6200,
    variants: [
      { storageLabel: '128 GB', approxPrice: 68200 },
      { storageLabel: '256 GB', approxPrice: 74200 },
      { storageLabel: '512 GB', approxPrice: 80200 },
      { storageLabel: '1 TB', approxPrice: 86200 },
    ],
  },
  {
    model: 'iPhone 14 Pro Max',
    displayName: 'Apple iPhone 14 Pro Max',
    slug: 'iphone-14-pro-max',
    soldCount: 5600,
    variants: [
      { storageLabel: '128 GB', approxPrice: 74200 },
      { storageLabel: '256 GB', approxPrice: 80200 },
      { storageLabel: '512 GB', approxPrice: 86200 },
      { storageLabel: '1 TB', approxPrice: 92200 },
    ],
  },
  {
    model: 'iPhone 15',
    displayName: 'Apple iPhone 15',
    slug: 'iphone-15',
    soldCount: 4200,
    variants: [
      { storageLabel: '128 GB', approxPrice: 62200, badge: 'New' },
      { storageLabel: '256 GB', approxPrice: 68200 },
      { storageLabel: '512 GB', approxPrice: 74200 },
    ],
  },
  {
    model: 'iPhone 15 Plus',
    displayName: 'Apple iPhone 15 Plus',
    slug: 'iphone-15-plus',
    soldCount: 3800,
    variants: [
      { storageLabel: '128 GB', approxPrice: 68200 },
      { storageLabel: '256 GB', approxPrice: 74200 },
      { storageLabel: '512 GB', approxPrice: 80200 },
    ],
  },
  {
    model: 'iPhone 15 Pro',
    displayName: 'Apple iPhone 15 Pro',
    slug: 'iphone-15-pro',
    soldCount: 3200,
    variants: [
      { storageLabel: '128 GB', approxPrice: 82200, badge: 'Premium' },
      { storageLabel: '256 GB', approxPrice: 89200 },
      { storageLabel: '512 GB', approxPrice: 96200 },
      { storageLabel: '1 TB', approxPrice: 103200 },
    ],
  },
  {
    model: 'iPhone 15 Pro Max',
    displayName: 'Apple iPhone 15 Pro Max',
    slug: 'iphone-15-pro-max',
    soldCount: 2900,
    variants: [
      { storageLabel: '256 GB', approxPrice: 98200 },
      { storageLabel: '512 GB', approxPrice: 106200 },
      { storageLabel: '1 TB', approxPrice: 114200 },
    ],
  },
  {
    model: 'iPhone 16',
    displayName: 'Apple iPhone 16',
    slug: 'iphone-16',
    soldCount: 1800,
    variants: [
      { storageLabel: '128 GB', approxPrice: 72200, badge: 'Latest' },
      { storageLabel: '256 GB', approxPrice: 78200 },
      { storageLabel: '512 GB', approxPrice: 84200 },
    ],
  },
  {
    model: 'iPhone 16 Pro',
    displayName: 'Apple iPhone 16 Pro',
    slug: 'iphone-16-pro',
    soldCount: 1400,
    variants: [
      { storageLabel: '128 GB', approxPrice: 92200, badge: 'Pro' },
      { storageLabel: '256 GB', approxPrice: 99200 },
      { storageLabel: '512 GB', approxPrice: 106200 },
      { storageLabel: '1 TB', approxPrice: 113200 },
    ],
  },
  {
    model: 'iPhone 16 Pro Max',
    displayName: 'Apple iPhone 16 Pro Max',
    slug: 'iphone-16-pro-max',
    soldCount: 1200,
    variants: [
      { storageLabel: '256 GB', approxPrice: 108200 },
      { storageLabel: '512 GB', approxPrice: 116200 },
      { storageLabel: '1 TB', approxPrice: 124200 },
    ],
  },
  {
    model: 'iPhone 17',
    displayName: 'Apple iPhone 17',
    slug: 'iphone-17',
    soldCount: 800,
    variants: [
      { storageLabel: '128 GB', approxPrice: 82200, badge: 'Newest' },
      { storageLabel: '256 GB', approxPrice: 88200 },
      { storageLabel: '512 GB', approxPrice: 94200 },
    ],
  },
  {
    model: 'iPhone 17 Pro',
    displayName: 'Apple iPhone 17 Pro',
    slug: 'iphone-17-pro',
    soldCount: 600,
    variants: [
      { storageLabel: '128 GB', approxPrice: 102200, badge: 'Latest Pro' },
      { storageLabel: '256 GB', approxPrice: 109200 },
      { storageLabel: '512 GB', approxPrice: 116200 },
      { storageLabel: '1 TB', approxPrice: 123200 },
    ],
  },
  {
    model: 'iPhone 17 Pro Max',
    displayName: 'Apple iPhone 17 Pro Max',
    slug: 'iphone-17-pro-max',
    soldCount: 500,
    variants: [
      { storageLabel: '256 GB', approxPrice: 118200 },
      { storageLabel: '512 GB', approxPrice: 126200 },
      { storageLabel: '1 TB', approxPrice: 134200 },
    ],
  },
];

const DEFAULT_SELL_QUESTIONS = [
  {
    key: 'connectivity',
    title: 'Tell us about your device basics',
    description: 'Answer a few quick questions so we can understand the health of your phone.',
    sortOrder: 1,
    multiSelect: false,
    options: [
      { key: 'all-good', label: 'Everything works perfectly', description: 'No issues with calls or network.', penaltyValue: 0 },
      { key: 'call-issues', label: 'Unable to make/receive calls', description: 'Signal or SIM related issues.', penaltyType: 'flat', penaltyValue: 1200 },
      { key: 'wifi-issues', label: 'Wi-Fi/Bluetooth issues', description: 'Connectivity modules faulty.', penaltyType: 'flat', penaltyValue: 900 },
    ],
  },
  {
    key: 'screen-condition',
    title: 'Screen & touch condition',
    description: 'Be honest about cracks, replacements, or touch issues.',
    sortOrder: 2,
    multiSelect: true,
    options: [
      { key: 'mint-screen', label: 'Original screen - no issues', penaltyValue: 0 },
      { key: 'touch-issues', label: 'Touch not working properly', penaltyType: 'percent', penaltyValue: 22 },
      { key: 'screen-replaced', label: 'Screen replaced / non-original', penaltyType: 'percent', penaltyValue: 12 },
      { key: 'glass-broken', label: 'Glass cracked or broken', penaltyType: 'flat', penaltyValue: 2500 },
      { key: 'scratches', label: 'Scratches / discoloration', penaltyType: 'flat', penaltyValue: 900 },
    ],
  },
  {
    key: 'body-condition',
    title: 'Body & frame defects',
    description: 'Share dents, bends, or panel gaps.',
    sortOrder: 3,
    multiSelect: true,
    options: [
      { key: 'body-pristine', label: 'Looks brand new', penaltyValue: 0 },
      { key: 'minor-dents', label: 'Minor dents / paint wear', penaltyType: 'flat', penaltyValue: 700 },
      { key: 'major-dents', label: 'Heavy dents / frame bent', penaltyType: 'flat', penaltyValue: 2000 },
      { key: 'back-cracked', label: 'Back glass cracked', penaltyType: 'flat', penaltyValue: 1800 },
    ],
  },
  {
    key: 'functional-issues',
    title: 'Functional or physical problems',
    description: 'Select the condition of your device.',
    sortOrder: 4,
    multiSelect: false, // Changed to single select
    options: [
      { key: 'everything-ok', label: 'Everything is OK', penaltyValue: 0 },
      { key: 'battery-low', label: 'Battery health below 80%', penaltyType: 'percent', penaltyValue: 10 },
    ],
  },
  {
    key: 'device-age',
    title: 'Device age',
    description: 'How old is your device? This affects depreciation.',
    sortOrder: 5,
    multiSelect: false,
    options: [
      { key: 'less-6months', label: 'Less than 6 months', penaltyValue: 0 },
      { key: '6-12months', label: '6-12 months', penaltyType: 'percent', penaltyValue: 5 },
      { key: 'more-12months', label: 'More than 12 months', penaltyType: 'percent', penaltyValue: 12 },
    ],
  },
  {
    key: 'accessories',
    title: 'Accessories & box',
    description: 'Original accessories help us improve the quote.',
    sortOrder: 6,
    multiSelect: true,
    options: [
      { key: 'has-box', label: 'Original box present', penaltyValue: 0 },
      { key: 'has-charger', label: 'Original charger present', penaltyValue: 0 },
      { key: 'missing-box', label: 'Missing box', penaltyType: 'flat', penaltyValue: 200 },
      { key: 'missing-charger', label: 'Missing charger', penaltyType: 'flat', penaltyValue: 350 },
    ],
  },
];

let seedPromise = null;
let seeded = false;

async function ensureSellSeedData() {
  // If already seeded in this process, skip
  if (seeded) {
    return;
  }

  // If there's already a seed operation in progress, wait for it
  if (seedPromise) {
    return seedPromise;
  }

  seedPromise = (async () => {
    try {
      const [deviceCount, questionCount] = await Promise.all([
        SellDevice.countDocuments(),
        SellQuestion.countDocuments(),
      ]);

      if (deviceCount === 0) {
        console.log('📱 Seeding sell devices...');
        await SellDevice.insertMany(DEFAULT_SELL_DEVICES);
        console.log('✅ Sell devices seeded');
      }

      if (questionCount === 0) {
        console.log('❓ Seeding sell questions...');
        await SellQuestion.insertMany(DEFAULT_SELL_QUESTIONS);
        console.log('✅ Sell questions seeded');
      }

      seeded = true;
    } catch (error) {
      console.error('Failed to seed sell data:', error);
      throw error;
    } finally {
      seedPromise = null;
    }
  })();

  return seedPromise;
}

module.exports = {
  ensureSellSeedData,
  DEFAULT_SELL_DEVICES,
  DEFAULT_SELL_QUESTIONS,
};
