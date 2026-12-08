/**
 * Bilingual & Phonetic (English <-> Bengali) Search Utility
 * Allows searching Bengali records (books, parties, employees, expenses, etc.)
 * using either Bengali script or English/Banglish phonetic spelling.
 */

const BENGALI_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

const normalizeDigitsAndLower = (text: string): string => {
  return text
    .normalize('NFC')
    .replace(/[০-৯]/g, (ch) => BENGALI_DIGIT_MAP[ch] || ch)
    .toLowerCase();
};

// Multi-character Bengali sequences checked before single chars (including Unicode NFC nukta forms)
const BENGALI_MULTI_MAP: Array<[string, string]> = [
  ['ক্ষ', 'kh'],
  ['জ্ঞ', 'g'],
  ['ওয়', 'w'],
  ['ওয়', 'w'],
  ['ওয\u09BC', 'w'],
  ['ইয়', 'y'],
  ['ইয়', 'y'],
  ['ইয\u09BC', 'y'],
  ['এয়', 'y'],
  ['এয়', 'y'],
  ['এয\u09BC', 'y'],
  ['য\u09BC', 'y'],
  ['ড\u09BC', 'r'],
  ['ঢ\u09BC', 'r'],
  ['্য', 'y'],
  ['্র', 'r'],
  ['্ব', 'w'],
];

const BENGALI_CHAR_MAP: Record<string, string> = {
  // Independent vowels
  অ: 'o',
  আ: 'a',
  ই: 'i',
  ঈ: 'i',
  উ: 'u',
  ঊ: 'u',
  ঋ: 'ri',
  এ: 'e',
  ঐ: 'oi',
  ও: 'o',
  ঔ: 'ou',
  // Vowel signs (kars)
  'া': 'a',
  'ি': 'i',
  'ী': 'i',
  'ু': 'u',
  'ূ': 'u',
  'ৃ': 'ri',
  'ে': 'e',
  'ৈ': 'oi',
  'ো': 'o',
  'ৌ': 'ou',
  // Modifiers
  'ং': 'ng',
  'ঃ': 'h',
  'ঁ': '',
  '্': '',
  '়': '',
  'ৎ': 't',
  // Consonants
  ক: 'k',
  খ: 'kh',
  গ: 'g',
  ঘ: 'gh',
  ঙ: 'ng',
  চ: 'ch',
  ছ: 'ch',
  জ: 'j',
  ঝ: 'jh',
  ঞ: 'n',
  ট: 't',
  ঠ: 'th',
  ড: 'd',
  ঢ: 'dh',
  ণ: 'n',
  ত: 't',
  থ: 'th',
  দ: 'd',
  ধ: 'dh',
  ন: 'n',
  প: 'p',
  ফ: 'f',
  ব: 'b',
  ভ: 'v',
  ম: 'm',
  য: 'j',
  র: 'r',
  ল: 'l',
  শ: 's',
  ষ: 's',
  স: 's',
  হ: 'h',
  ড়: 'r',
  ঢ়: 'r',
  য়: 'y',
  ড়: 'r',
  ঢ়: 'r',
  য়: 'y',
};

const isBengaliConsonantChar = (ch: string): boolean => {
  return /[\u0995-\u09B9\u09DC\u09DD\u09DF]/.test(ch);
};

const isBengaliVowelSignOrVirama = (ch: string): boolean => {
  return /[\u09BE-\u09CC\u09CD\u09D7]/.test(ch);
};

/**
 * Transliterates a Bengali (or mixed) word into basic Latin Banglish,
 * inserting an implicit 'o' between bare consonants so "সহজ" -> "sohoj"
 * rather than merging "স+হ" into "sh".
 */
const transliterateBengaliToLatin = (input: string): string => {
  const s = normalizeDigitsAndLower(input);
  let out = '';
  let i = 0;

  while (i < s.length) {
    let matchedMulti = false;
    for (const [seq, rep] of BENGALI_MULTI_MAP) {
      if (s.startsWith(seq, i)) {
        out += rep;
        const endIdx = i + seq.length;
        const lastSeqChar = seq[seq.length - 1];
        if (
          (isBengaliConsonantChar(lastSeqChar) || lastSeqChar === '\u09BC') &&
          endIdx < s.length &&
          !isBengaliVowelSignOrVirama(s[endIdx]) &&
          isBengaliConsonantChar(s[endIdx])
        ) {
          out += 'o';
        }
        i = endIdx;
        matchedMulti = true;
        break;
      }
    }
    if (matchedMulti) continue;

    const ch = s[i];
    if (ch in BENGALI_CHAR_MAP) {
      out += BENGALI_CHAR_MAP[ch];
      if (
        isBengaliConsonantChar(ch) &&
        i + 1 < s.length &&
        !isBengaliVowelSignOrVirama(s[i + 1]) &&
        s[i + 1] !== '\u09BC' &&
        isBengaliConsonantChar(s[i + 1])
      ) {
        out += 'o';
      }
    } else {
      out += ch;
    }
    i++;
  }

  return out;
};

/**
 * Normalizes a Latin/Banglish word so common English spelling differences align
 * (e.g. "noorani" == "nurani", "phorma" == "forma", "quran" == "kuran", "kagoz" == "kagoj").
 */
const normalizeBanglishWord = (word: string): string => {
  let w = normalizeDigitsAndLower(word);
  // Handle contextual 'c': ck -> k, ch -> temp token, ce/ci/cy -> s, remaining c -> k, then restore ch token as 'c'
  w = w
    .replace(/ck/g, 'k')
    .replace(/ch+/g, '\u0001')
    .replace(/c([eiy])/g, 's$1')
    .replace(/c/g, 'k')
    .replace(/\u0001/g, 'c')
    .replace(/q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'v')
    .replace(/sh/g, 's')
    .replace(/z/g, 'j')
    .replace(/([aeo])h\b/g, '$1')
    .replace(/oo+/g, 'u')
    .replace(/uu+/g, 'u')
    .replace(/ee+/g, 'i')
    .replace(/ii+/g, 'i')
    .replace(/aa+/g, 'a');

  // Collapse consecutive duplicate letters (e.g., "ll" -> "l", "ss" -> "s")
  w = w.replace(/([a-z])\1+/g, '$1');
  return w;
};

/**
 * Builds a vowel-agnostic consonant skeleton preserving word-initial vowel class
 * (so "alam" != "ilm", while "koran"/"quran" == "কোরআন", "sohoj"/"shohoj" == "সহজ").
 */
const toPhoneticSkeleton = (latinWord: string): string => {
  let w = normalizeBanglishWord(latinWord);
  if (!w) return '';

  // Remove optional aspiration 'h' after consonants for forgiving spelling match
  w = w.replace(/([kgtdj])h/g, '$1');

  // Preserve rough initial vowel group if word starts with a vowel
  let prefix = '';
  const first = w[0];
  if (first === 'a' || first === 'o') {
    prefix = 'A';
  } else if (first === 'i' || first === 'e') {
    prefix = 'I';
  } else if (first === 'u') {
    prefix = 'U';
  }

  // Strip vowels and non-initial semi-vowels ('y', 'w') that vary in spelling
  const rest = w
    .slice(prefix ? 1 : 0)
    .replace(/[aeiou]/g, '')
    .replace(/(?!^)([yw])/g, '');

  const combined = (prefix + rest).replace(/([a-z])\1+/g, '$1');
  return combined;
};

const hasBengaliChars = (str: string): boolean => /[\u0980-\u09FF]/.test(str);
const hasLatinChars = (str: string): boolean => /[a-zA-Z]/.test(str);

const tokenMatchesWord = (targetWord: string, queryWord: string): boolean => {
  const normTarget = normalizeDigitsAndLower(targetWord);
  const normQuery = normalizeDigitsAndLower(queryWord);
  if (!normQuery) return true;
  if (normTarget.includes(normQuery)) return true;

  // Only run phonetic matching when query uses Latin letters
  if (!hasLatinChars(normQuery)) return false;

  const translitTarget = normalizeBanglishWord(
    hasBengaliChars(normTarget) ? transliterateBengaliToLatin(normTarget) : normTarget
  );
  const normLatinQuery = normalizeBanglishWord(normQuery);

  if (!normLatinQuery) return false;
  if (translitTarget.includes(normLatinQuery)) return true;

  // For queries >= 2 characters, allow consonant-skeleton phonetic match
  const cleanQueryLen = normLatinQuery.replace(/[^a-z0-9]/g, '').length;
  if (cleanQueryLen >= 2) {
    const qSkel = toPhoneticSkeleton(normLatinQuery);
    const tSkel = toPhoneticSkeleton(translitTarget);
    if (qSkel.length >= 2 && tSkel.includes(qSkel)) {
      return true;
    }
  }

  return false;
};

/**
 * Checks if `target` matches `query` either directly (case-insensitive, digit-normalized)
 * or phonetically (English/Banglish query matching Bengali text).
 * Multi-word queries require all words to match somewhere in `target`.
 */
export const matchesBilingualSearch = (
  target: string | number | undefined | null,
  query: string
): boolean => {
  const q = (query || '').trim();
  if (!q) return true;
  if (target === undefined || target === null) return false;

  const targetStr = String(target);
  if (!targetStr) return false;

  const normTarget = normalizeDigitsAndLower(targetStr);
  const normQuery = normalizeDigitsAndLower(q);

  if (normTarget.includes(normQuery)) return true;

  const queryTokens = q.split(/\s+/).filter(Boolean);
  if (queryTokens.length === 0) return true;

  // Split target into words (plus a collapsed no-space form for multi-word Banglish queries)
  const targetWords = targetStr
    .split(/[\s,.\-_/|()]+/)
    .filter(Boolean);

  const collapsedTargetLatin = normalizeBanglishWord(transliterateBengaliToLatin(targetStr));
  const collapsedTargetSkel = toPhoneticSkeleton(collapsedTargetLatin);

  return queryTokens.every((qToken) => {
    if (targetWords.some((tWord) => tokenMatchesWord(tWord, qToken))) {
      return true;
    }

    // Fallback: match against collapsed full string (handles "nuraniqayda" -> "নূরানী কায়দা")
    if (hasLatinChars(qToken)) {
      const normQ = normalizeBanglishWord(qToken);
      if (normQ.length >= 3 && collapsedTargetLatin.replace(/\s+/g, '').includes(normQ)) {
        return true;
      }
      const qSkel = toPhoneticSkeleton(normQ);
      if (qSkel.length >= 3 && collapsedTargetSkel.includes(qSkel)) {
        return true;
      }
    }

    return false;
  });
};

/**
 * Returns true if `query` matches ANY of the provided fields (or combinations of fields
 * for multi-word queries spanning fields, e.g., "party book").
 */
export const matchesAnyField = (
  fields: Array<string | number | undefined | null>,
  query: string
): boolean => {
  const q = (query || '').trim();
  if (!q) return true;

  const nonEmpty = fields
    .filter((f): f is string | number => f !== undefined && f !== null && String(f).trim() !== '')
    .map((f) => String(f));

  if (nonEmpty.length === 0) return false;
  if (nonEmpty.some((f) => matchesBilingualSearch(f, q))) return true;

  // Also allow multi-word queries that span across fields
  const combined = nonEmpty.join(' ');
  return matchesBilingualSearch(combined, q);
};
