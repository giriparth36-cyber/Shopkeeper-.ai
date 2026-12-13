import type {ProductRecord} from '../db/offlineDb';
import type {PosCartItem} from '../types/cart';

export interface VoiceMatchedItem {
  rawPhrase: string;
  product: ProductRecord;
  qty: number;
  displayWeight?: string;
  confidence: 'high' | 'medium';
}

export interface VoiceParseResult {
  transcript: string;
  matched: VoiceMatchedItem[];
  unmatched: string[];
}

const WORD_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  ek: 1,
  एक: 1,
  two: 2,
  do: 2,
  दो: 2,
  three: 3,
  teen: 3,
  तीन: 3,
  four: 4,
  char: 4,
  chaar: 4,
  चार: 4,
  five: 5,
  panch: 5,
  paanch: 5,
  पांच: 5,
  पाँच: 5,
  six: 6,
  chhe: 6,
  che: 6,
  छह: 6,
  seven: 7,
  saat: 7,
  sat: 7,
  सात: 7,
  eight: 8,
  aath: 8,
  ath: 8,
  आठ: 8,
  nine: 9,
  nau: 9,
  नौ: 9,
  ten: 10,
  das: 10,
  दस: 10,
  half: 0.5,
  aadha: 0.5,
  adha: 0.5,
  आधा: 0.5,
  quarter: 0.25,
  paav: 0.25,
  pav: 0.25,
  पाव: 0.25,
  dedh: 1.5,
  डेढ़: 1.5,
  dhai: 2.5,
  ढाई: 2.5,
};

type UnitKind = 'kg' | 'g' | 'l' | 'ml' | 'pack' | 'none';

const UNIT_KEYWORDS: Record<string, UnitKind> = {
  kg: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  किलो: 'kg',
  g: 'g',
  gm: 'g',
  gms: 'g',
  gram: 'g',
  grams: 'g',
  ग्राम: 'g',
  l: 'l',
  ltr: 'l',
  ltrs: 'l',
  litre: 'l',
  litres: 'l',
  liter: 'l',
  liters: 'l',
  लीटर: 'l',
  ml: 'ml',
  packet: 'pack',
  packets: 'pack',
  pkt: 'pack',
  pkts: 'pack',
  pack: 'pack',
  packs: 'pack',
  पैकेट: 'pack',
  piece: 'pack',
  pieces: 'pack',
  pcs: 'pack',
  pc: 'pack',
  bottle: 'pack',
  bottles: 'pack',
  bag: 'pack',
  bags: 'pack',
  box: 'pack',
  boxes: 'pack',
  bar: 'pack',
  bars: 'pack',
  नग: 'pack',
};

// Common Hinglish / Hindi grocery & retail synonyms -> normalized English keywords
const HINGLISH_SYNONYMS: Record<string, string[]> = {
  chini: ['sugar', 'chini', 'shakkar', 'चीनी'],
  cheeni: ['sugar', 'chini', 'चीनी'],
  shakkar: ['sugar', 'shakkar', 'शक्कर'],
  शक्कर: ['sugar', 'shakkar'],
  चीनी: ['sugar', 'chini'],
  chawal: ['rice', 'basmati', 'kolam', 'चावल'],
  चावल: ['rice', 'basmati'],
  dal: ['dal', 'toor', 'moong', 'masoor', 'दाल'],
  daal: ['dal', 'toor', 'दाल'],
  दाल: ['dal', 'toor'],
  tel: ['oil', 'mustard', 'groundnut', 'तेल'],
  तेल: ['oil', 'mustard', 'groundnut'],
  atta: ['atta', 'aashirvaad', 'chakki', 'आटा'],
  aata: ['atta', 'aashirvaad', 'आटा'],
  आटा: ['atta', 'aashirvaad'],
  namak: ['salt', 'tata', 'नमक'],
  नमक: ['salt', 'tata'],
  makkhan: ['butter', 'amul', 'बटर'],
  butter: ['butter', 'amul', 'बटर'],
  बटर: ['butter', 'amul'],
  chai: ['tea', 'red label', 'चाय'],
  chay: ['tea', 'red label', 'चाय'],
  चाय: ['tea', 'red label'],
  sabun: ['soap', 'surf', 'detergent', 'excel', 'साबुन', 'सर्फ'],
  soap: ['soap', 'surf', 'detergent', 'excel'],
  surf: ['surf', 'excel', 'detergent', 'सर्फ'],
  सर्फ: ['surf', 'excel', 'detergent'],
  साबुन: ['soap', 'surf', 'detergent'],
  biscuit: ['biscuit', 'parle', 'marie', 'बिस्किट'],
  बिस्किट: ['biscuit', 'parle'],
  doodh: ['milk', 'amul', 'दूध'],
  दूध: ['milk', 'amul'],
};

const STOP_WORDS = new Set([
  'add',
  'bill',
  'mein',
  'me',
  'daal',
  'do',
  'de',
  'dena',
  'please',
  'plz',
  'of',
  'the',
  'ka',
  'ki',
  'ke',
  'aur',
  'and',
  'और',
]);

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[₹.,;!?()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitIntoClauses(transcript: string): string[] {
  // Split on commas, "and", "aur", "और", "+", "&"
  const primary = transcript
    .replace(/\band\b|\baur\b|और|\+|&|\n/gi, ',')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  // Also split space-joined numeric commands like "2 kilo chini 1 soap"
  const expanded: string[] = [];
  for (const part of primary) {
    const subParts = part.split(/(?=\b\d+(?:\.\d+)?\s+[a-z\u0900-\u097F])/i);
    for (const sub of subParts) {
      const clean = sub.trim();
      if (clean) expanded.push(clean);
    }
  }
  return expanded;
}

function extractQtyAndUnit(clause: string): {
  rawQty: number;
  unitKind: UnitKind;
  queryTokens: string[];
} {
  const words = normalizeText(clause).split(' ').filter(Boolean);
  let rawQty = 1;
  let unitKind: UnitKind = 'none';
  let idx = 0;

  if (words.length > 0) {
    // Handle combined token like "500g", "2kg", "250ml", "1l"
    const combinedMatch = words[0].match(/^(\d+(?:\.\d+)?)([a-z\u0900-\u097F]+)$/i);
    if (combinedMatch) {
      const parsedNum = Number(combinedMatch[1]);
      const maybeUnit = UNIT_KEYWORDS[combinedMatch[2].toLowerCase()];
      if (Number.isFinite(parsedNum) && parsedNum > 0) {
        rawQty = parsedNum;
        if (maybeUnit) {
          unitKind = maybeUnit;
        }
        idx = 1;
      }
    } else if (/^\d+(?:\.\d+)?$/.test(words[0])) {
      rawQty = Number(words[0]);
      idx = 1;
    } else if (WORD_NUMBERS[words[0]] !== undefined) {
      rawQty = WORD_NUMBERS[words[0]];
      idx = 1;
    }
  }

  // Check if next token is a unit keyword
  if (idx < words.length && unitKind === 'none') {
    const maybeUnit = UNIT_KEYWORDS[words[idx]];
    if (maybeUnit) {
      unitKind = maybeUnit;
      idx += 1;
    }
  }

  // Handle patterns like "chini 2 kilo" (number at end)
  let remaining = words.slice(idx);
  if (idx === 0 && remaining.length >= 2) {
    const last = remaining[remaining.length - 1];
    const secondLast = remaining[remaining.length - 2];
    if (UNIT_KEYWORDS[last] && (/^\d+(?:\.\d+)?$/.test(secondLast) || WORD_NUMBERS[secondLast])) {
      unitKind = UNIT_KEYWORDS[last];
      rawQty = /^\d+(?:\.\d+)?$/.test(secondLast) ? Number(secondLast) : WORD_NUMBERS[secondLast];
      remaining = remaining.slice(0, -2);
    }
  }

  const queryTokens = remaining.filter((w) => !STOP_WORDS.has(w) && !UNIT_KEYWORDS[w]);
  return {rawQty: rawQty > 0 ? rawQty : 1, unitKind, queryTokens};
}

function convertQtyForProduct(
  rawQty: number,
  unitKind: UnitKind,
  product: ProductRecord,
): {qty: number; displayWeight?: string} {
  const prodUnit = product.unit.toLowerCase();

  if (unitKind === 'g' && (prodUnit === 'kg' || prodUnit === 'kilogram')) {
    const kg = Math.round((rawQty / 1000) * 1000) / 1000;
    return {
      qty: kg > 0 ? kg : 0.001,
      displayWeight: rawQty >= 1000 ? `${kg} kg` : `${Math.round(rawQty)}g`,
    };
  }

  if (unitKind === 'ml' && (prodUnit === 'litre' || prodUnit === 'liter' || prodUnit === 'l')) {
    const ltr = Math.round((rawQty / 1000) * 1000) / 1000;
    return {
      qty: ltr > 0 ? ltr : 0.001,
      displayWeight: rawQty >= 1000 ? `${ltr} L` : `${Math.round(rawQty)}ml`,
    };
  }

  if (unitKind === 'kg' && (prodUnit === 'kg' || prodUnit === 'kilogram')) {
    return {
      qty: rawQty,
      displayWeight: rawQty < 1 ? `${Math.round(rawQty * 1000)}g` : `${rawQty} kg`,
    };
  }

  if (unitKind === 'l' && (prodUnit === 'litre' || prodUnit === 'liter' || prodUnit === 'l')) {
    return {
      qty: rawQty,
      displayWeight: rawQty < 1 ? `${Math.round(rawQty * 1000)}ml` : `${rawQty} L`,
    };
  }

  return {qty: Math.round(rawQty * 1000) / 1000};
}

function scoreProductMatch(queryTokens: string[], product: ProductRecord): number {
  if (queryTokens.length === 0) return 0;

  const haystack = normalizeText(
    [
      product.name,
      product.name_hi ?? '',
      product.brand ?? '',
      product.category,
      product.sku,
    ].join(' '),
  );
  const haystackWords = haystack.split(' ').filter(Boolean);

  let score = 0;

  for (const token of queryTokens) {
    const expandedVariants = [token, ...(HINGLISH_SYNONYMS[token] ?? [])];
    let bestTokenScore = 0;

    for (const variant of expandedVariants) {
      if (haystackWords.includes(variant)) {
        bestTokenScore = Math.max(bestTokenScore, 10);
      } else if (variant.length >= 3 && haystack.includes(variant)) {
        bestTokenScore = Math.max(bestTokenScore, 7);
      } else if (
        variant.length >= 3 &&
        haystackWords.some((hw) => hw.startsWith(variant) || variant.startsWith(hw))
      ) {
        bestTokenScore = Math.max(bestTokenScore, 5);
      }
    }

    score += bestTokenScore;
  }

  // Slight boost if loose item matches a weight unit (handled by caller if needed)
  return score;
}

export function parseVoiceTranscript(
  transcript: string,
  products: ProductRecord[],
): VoiceParseResult {
  const cleanTranscript = transcript.trim();
  if (!cleanTranscript) {
    return {transcript: '', matched: [], unmatched: []};
  }

  const clauses = splitIntoClauses(cleanTranscript);
  const matched: VoiceMatchedItem[] = [];
  const unmatched: string[] = [];

  for (const clause of clauses) {
    const {rawQty, unitKind, queryTokens} = extractQtyAndUnit(clause);
    if (queryTokens.length === 0) {
      unmatched.push(clause);
      continue;
    }

    let bestProduct: ProductRecord | null = null;
    let bestScore = 0;

    for (const product of products) {
      let score = scoreProductMatch(queryTokens, product);
      if (score > 0 && (unitKind === 'kg' || unitKind === 'g' || unitKind === 'l' || unitKind === 'ml')) {
        if (product.is_loose_item) {
          score += 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestProduct = product;
      }
    }

    if (bestProduct && bestScore >= 5) {
      const converted = convertQtyForProduct(rawQty, unitKind, bestProduct);
      matched.push({
        rawPhrase: clause,
        product: bestProduct,
        qty: converted.qty,
        displayWeight: converted.displayWeight,
        confidence: bestScore >= 10 ? 'high' : 'medium',
      });
    } else {
      unmatched.push(clause);
    }
  }

  return {
    transcript: cleanTranscript,
    matched,
    unmatched,
  };
}

export function voiceMatchToCartItem(match: VoiceMatchedItem): PosCartItem {
  const isLoose = Boolean(match.product.is_loose_item || match.displayWeight);
  return {
    cart_key: isLoose
      ? `${match.product.product_id}-voice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      : match.product.product_id,
    product_id: match.product.product_id,
    name: match.product.name,
    unit: match.product.unit,
    qty: match.qty,
    unit_price: match.product.selling_price,
    gst_rate: match.product.gst_rate,
    is_loose_item: isLoose,
    display_weight: match.displayWeight,
  };
}
