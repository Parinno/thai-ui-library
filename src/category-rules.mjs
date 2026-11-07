// Assigns one of the 12 categories (#10) from free signals only:
// the hand-edited override file, the domain suffix, and keywords in the domain, page title and meta tags.
// 'excluded' means the origin is not a Product we want (gambling, adult, piracy) and is dropped.

export const CATEGORIES = [
  'Fintech/Investment', 'Banking', 'E-commerce/Marketplace', 'Government/State', 'Telecom', 'Travel/Transport',
  'Food/Delivery', 'Health', 'Education', 'Media/News', 'Utilities/Billing', 'Other',
];
export const EXCLUDED = 'excluded';

const SUFFIX_RULES = [
  ['.go.th', 'Government/State'],
  ['.mi.th', 'Government/State'],
  ['.ac.th', 'Education'],
];

// English keywords match whole words in page text and whole labels in the domain (split on '.' and '-'), so
// 'bus' does not match 'business'. Thai keywords match anywhere in the text
// (Thai has no spaces between words). On a tie the category listed first wins.
const KEYWORDS = {
  [EXCLUDED]: ['slot', 'casino', 'baccarat', 'ufa', 'betflix', 'porn', 'xxx', 'jav', 'hentai', 'sexy',
    'สล็อต', 'บาคาร่า', 'คาสิโน', 'แทงบอล', 'พนัน', 'หนังโป๊', 'คลิปหลุด', 'ดูหนังออนไลน์', 'หนังฟรี',
    'manga', 'doujin', 'anime', 'huay', 'มังงะ', 'โดจิน', 'ดูซีรี่ย์', 'หวยออนไลน์'],
  'Banking': ['bank', 'banking', 'ธนาคาร'],
  'Fintech/Investment': ['invest', 'investment', 'fund', 'funds', 'stock', 'stocks', 'securities', 'asset', 'wealth',
    'crypto', 'insurance', 'loan', 'wallet', 'ลงทุน', 'กองทุน', 'หุ้น', 'ประกัน', 'สินเชื่อ', 'คริปโต'],
  'Utilities/Billing': ['electricity', 'electric', 'waterworks', 'utility', 'bill', 'billing', 'ไฟฟ้า', 'ประปา', 'ชำระค่า'],
  'Telecom': ['telecom', 'sim', '5g', 'broadband', 'fiber', 'โทรคมนาคม', 'ซิม', 'อินเทอร์เน็ตบ้าน', 'เบอร์มงคล'],
  'Health': ['hospital', 'health', 'clinic', 'pharmacy', 'medical', 'โรงพยาบาล', 'สุขภาพ', 'คลินิก', 'ร้านยา', 'การแพทย์'],
  'Education': ['school', 'university', 'academy', 'course', 'courses', 'tutor', 'learning', 'edu',
    'โรงเรียน', 'มหาวิทยาลัย', 'การศึกษา', 'คอร์ส', 'กวดวิชา'],
  'Government/State': ['government', 'ministry', 'กระทรวง', 'สำนักงาน', 'ราชการ', 'รัฐบาล', 'ตำรวจ'],
  'Travel/Transport': ['travel', 'hotel', 'hotels', 'tour', 'tours', 'flight', 'flights', 'airline', 'airlines',
    'airways', 'booking', 'railway', 'bus', 'taxi', 'ท่องเที่ยว', 'โรงแรม', 'ตั๋ว', 'เที่ยวบิน', 'รถไฟ', 'ที่พัก'],
  'Food/Delivery': ['food', 'delivery', 'restaurant', 'recipe', 'recipes', 'pizza', 'cafe', 'coffee',
    'อาหาร', 'ร้านอาหาร', 'เดลิเวอรี่', 'สูตร', 'เมนู'],
  'E-commerce/Marketplace': ['shop', 'shopping', 'store', 'mall', 'market', 'marketplace', 'sale',
    'ร้านค้า', 'ช้อป', 'สินค้า', 'ซื้อ', 'ขาย', 'ราคาถูก'],
  'Media/News': ['news', 'tv', 'radio', 'media', 'magazine', 'blog', 'ข่าว', 'บทความ', 'นิตยสาร', 'วิทยุ'],
};

// Thai gambling sites cluster on these TLDs and on names ending in lucky numbers (fox888, heng2525).
const GAMBLING_DOMAIN = /\.(vip|bet|casino|pub|win|cool)$|^[a-z-]+\d{3,}\.[a-z]+$/;

// Compound junk names (ufabet168, slotxo, bigslot88) have no '.' or '-' to split on, so these fragments match
// anywhere in the hostname, never in page text. Short ones like ufa (manufacture), bet (alphabet) and
// slot (timeslot) also occur in normal words, so only longer, distinctive fragments belong here.
const GAMBLING_AND_ADULT_HOSTNAME_FRAGMENTS = ['ufabet', 'betflik', 'betflix', 'slotxo', 'pgslot', 'bigslot', 'slotgame',
  'slot88', 'casino', 'baccarat', 'pornhub', 'xvideos', 'xnxx', 'hentai'];

const THAI = /\p{Script=Thai}/u;
const wordsIn = (value) => value.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function hits(word, domainLabels, textWords, text) {
  if (THAI.test(word)) return text.includes(word);
  return domainLabels.includes(word) || textWords.includes(word);
}

// page: { domain, title?, keywords?, description?, siteName? }; overrides: { domain: category }
export function assignCategory(page, overrides = {}) {
  const domain = page.domain.toLowerCase();
  if (overrides[domain]) return overrides[domain];

  const domainLabels = domain.split(/[.-]/);
  const text = [page.title, page.keywords, page.description, page.siteName].filter(Boolean).join(' ').toLowerCase();
  const textWords = wordsIn(text);
  const excluded = KEYWORDS[EXCLUDED].some((word) => hits(word, domainLabels, textWords, text)) || GAMBLING_DOMAIN.test(domain)
    || GAMBLING_AND_ADULT_HOSTNAME_FRAGMENTS.some((fragment) => domain.includes(fragment));
  if (excluded) return EXCLUDED;

  for (const [suffix, category] of SUFFIX_RULES) if (domain.endsWith(suffix)) return category;

  let best = 'Other';
  let bestScore = 0;
  for (const [category, words] of Object.entries(KEYWORDS)) {
    if (category === EXCLUDED) continue;
    const score = words.filter((word) => hits(word, domainLabels, textWords, text)).length;
    if (score > bestScore) [best, bestScore] = [category, score];
  }
  return best;
}
