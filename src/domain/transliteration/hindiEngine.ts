/**
 * NJMS Indic Hindi Phonetic Transliteration Engine
 * Converts English phonetic transliteration (ITRANS / standard Indian phonetic typing)
 * to Devanagari script for Customer Names, Ornaments, and Sarafa Ledger entries.
 * Zero external API dependencies — 100% client & server safe.
 */

// Common Sarafa Terms and Proper Names Dictionary for 100% exact fidelity
const SARAFA_EXACT_MAP: Record<string, string> = {
  // Common Ornaments
  anguthi: 'अंगूठी',
  ring: 'अंगूठी',
  haar: 'हार',
  choker: 'चोकर हार',
  necklace: 'हार',
  chain: 'चेन',
  bangle: 'चूड़ी',
  kangan: 'कंगन',
  kada: 'कड़ा',
  payal: 'पायल',
  pajeb: 'पाजेब',
  jhumka: 'झुमका',
  earring: 'झुमकी',
  tops: 'टॉप्स',
  bali: 'बाली',
  nath: 'नथ',
  mangtika: 'मांगटीका',
  borla: 'बोरला',
  mangalsutra: 'मंगलसूत्र',
  tagdi: 'तगड़ी',
  kamarband: 'कमरबंद',
  bichhiya: 'बिछिया',
  sikka: 'सिक्का',
  coin: 'सिक्का',
  bartan: 'बर्तन',
  murti: 'मूर्ति',

  // Common Sarafa Castes & Names
  narayan: 'नारायण',
  ramesh: 'रमेश',
  suresh: 'सुरेश',
  mahesh: 'महेश',
  dinesh: 'दिनेश',
  rajesh: 'राजेश',
  mukesh: 'मुकेश',
  sunil: 'सुनील',
  anil: 'अनिल',
  vijay: 'विजय',
  ajay: 'अजय',
  sanjay: 'संजय',
  rakesh: 'राकेश',
  sharma: 'शर्मा',
  verma: 'वर्मा',
  gupta: 'गुप्ता',
  agarwal: 'अग्रवाल',
  agrawal: 'अग्रवाल',
  jain: 'जैन',
  soni: 'सोनी',
  swarnakar: 'स्वर्णकार',
  singh: 'सिंह',
  kumar: 'कुमार',
  devi: 'देवी',
  lal: 'लाल',
  prasad: 'प्रसाद',
  meena: 'मीणा',
  yadav: 'यादव',
  tiwari: 'तिवारी',
  pandey: 'पांडेय',
  mishra: 'मिश्रा',
  shukla: 'शुक्ला',
  patel: 'पटेल',
  shah: 'शाह',
  mehta: 'मेहता',

  // Sarafa Financial Terms
  girvi: 'गिरवी',
  gahna: 'गहना',
  byaj: 'ब्याज',
  mool: 'मूल',
  tunch: 'टंच',
  khad: 'खाद',
  bhao: 'भाव',
  katna: 'काटना',
  jangad: 'जांगड़',
  rokad: 'रोकड़',
  jamabandi: 'जमाबंदी',
  udhar: 'उधार',
  khata: 'खाता',
  karigar: 'कारीगर',
};

// Vowels mapping
const INDEPENDENT_VOWELS: Record<string, string> = {
  aa: 'आ',
  a: 'अ',
  ii: 'ई',
  ee: 'ई',
  i: 'इ',
  uu: 'ऊ',
  oo: 'ऊ',
  u: 'उ',
  ri: 'ऋ',
  ai: 'ऐ',
  e: 'ए',
  au: 'औ',
  ou: 'औ',
  o: 'ओ',
};

// Matras (dependent vowels)
const MATRAS: Record<string, string> = {
  aa: 'ा',
  a: '', // Inherent vowel
  ii: 'ी',
  ee: 'ी',
  i: 'ि',
  uu: 'ू',
  oo: 'ू',
  u: 'ु',
  ai: 'ै',
  e: 'े',
  au: 'ौ',
  ou: 'ौ',
  o: 'ो',
};

// Consonants mapping
const CONSONANTS: Record<string, string> = {
  kh: 'ख',
  k: 'क',
  gh: 'घ',
  g: 'ग',
  chh: 'छ',
  ch: 'च',
  jh: 'झ',
  j: 'ज',
  thh: 'ठ',
  th: 'थ',
  t: 'त',
  dhh: 'ढ',
  dh: 'ध',
  d: 'द',
  ph: 'फ',
  p: 'प',
  bh: 'भ',
  b: 'ब',
  m: 'म',
  y: 'य',
  r: 'र',
  l: 'ल',
  v: 'व',
  w: 'व',
  sh: 'श',
  shh: 'ष',
  s: 'स',
  h: 'ह',
  n: 'न',
  ng: 'ं',
};

/**
 * Phonetically transliterates a single English word into Hindi Devanagari.
 */
export function transliterateWord(input: string): string {
  if (!input) return '';
  const word = input.trim().toLowerCase();

  // Check exact dictionary match first
  if (SARAFA_EXACT_MAP[word]) {
    return SARAFA_EXACT_MAP[word];
  }

  let result = '';
  let i = 0;
  const n = word.length;

  while (i < n) {
    // Try matching multi-char consonant
    let matchedConsonant = '';
    let consLen = 0;

    for (const len of [3, 2, 1]) {
      const sub = word.substr(i, len);
      if (CONSONANTS[sub]) {
        matchedConsonant = CONSONANTS[sub];
        consLen = len;
        break;
      }
    }

    if (matchedConsonant) {
      i += consLen;
      // Look ahead for vowel
      let matchedVowel = '';
      let vowelLen = 0;

      for (const vlen of [2, 1]) {
        const vsub = word.substr(i, vlen);
        if (MATRAS[vsub] !== undefined) {
          matchedVowel = MATRAS[vsub];
          vowelLen = vlen;
          break;
        }
      }

      if (vowelLen > 0) {
        result += matchedConsonant + matchedVowel;
        i += vowelLen;
      } else {
        // End of word or consonant cluster: in Hindi last consonant drops inherent 'a'
        if (i >= n) {
          result += matchedConsonant;
        } else {
          // Halant between consonants
          result += matchedConsonant + '्';
        }
      }
    } else {
      // Independent vowel or unknown char
      let matchedVowel = '';
      let vowelLen = 0;

      for (const vlen of [2, 1]) {
        const vsub = word.substr(i, vlen);
        if (INDEPENDENT_VOWELS[vsub]) {
          matchedVowel = INDEPENDENT_VOWELS[vsub];
          vowelLen = vlen;
          break;
        }
      }

      if (vowelLen > 0) {
        result += matchedVowel;
        i += vowelLen;
      } else {
        result += word[i];
        i++;
      }
    }
  }

  return result;
}

/**
 * Transliterates a full sentence / phrase into Hindi.
 */
export function transliterateToHindi(text: string): string {
  if (!text) return '';
  return text
    .split(/\s+/)
    .map((w) => transliterateWord(w))
    .join(' ');
}
