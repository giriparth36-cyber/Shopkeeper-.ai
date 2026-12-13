import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AlertCircle, CheckCircle2, Mic, MicOff, Plus, Sparkles, Volume2} from 'lucide-react';
import type {ProductBatchRecord, ProductRecord} from '../../db/offlineDb';
import {formatINR, type Language} from '../../i18n';
import {computeSellableStock} from '../../lib/inventoryEngine';
import {
  parseVoiceTranscript,
  voiceMatchToCartItem,
  type VoiceMatchedItem,
} from '../../lib/voiceBillingParser';
import type {PosCartItem} from '../../types/cart';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface VoiceBillingPanelProps {
  products: ProductRecord[];
  batchesByProduct: Map<string, ProductBatchRecord[]>;
  language: Language;
  onAddItemsToCart: (items: PosCartItem[]) => void;
}

const SAMPLE_PHRASES = [
  '2 kilo chini, 1 butter',
  '1 atta, 2 namak',
  '500 gram dal, 1 chai',
  '2 kilo chawal, 1 litre oil',
];

export const VoiceBillingPanel: React.FC<VoiceBillingPanelProps> = ({
  products,
  batchesByProduct,
  language,
  onAddItemsToCart,
}) => {
  const isHi = language === 'hi';
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const [speechLocale, setSpeechLocale] = useState<'en-IN' | 'hi-IN'>(isHi ? 'hi-IN' : 'en-IN');
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup stop errors
      }
    };
  }, []);

  const parsed = useMemo(
    () => parseVoiceTranscript(transcript, products),
    [transcript, products],
  );

  const startListening = () => {
    setError(null);
    setFeedback(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(
        isHi
          ? 'इस ब्राउज़र में Web Speech API उपलब्ध नहीं है। नीचे हिंदी/हिंग्लिश कमांड टाइप या टैप करें।'
          : 'Web Speech API is not supported in this browser. Type or tap a Hinglish voice command below.',
      );
      return;
    }

    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }

    const recognition = new Ctor();
    recognition.lang = speechLocale;
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setListening(true);
    };

    recognition.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i += 1) {
        combined += event.results[i][0]?.transcript ?? '';
      }
      setTranscript(combined.trim());
    };

    recognition.onerror = (event) => {
      setListening(false);
      if (event.error === 'not-allowed') {
        setError(
          isHi
            ? 'माइक्रोफ़ोन अनुमति नहीं मिली। ब्राउज़र में Mic Allow करें या नीचे टाइप करें।'
            : 'Microphone permission denied. Allow microphone access or type the voice phrase below.',
        );
      } else if (event.error !== 'aborted') {
        setError(
          isHi
            ? `वॉइस कैप्चर त्रुटि (${event.error})। दोबारा कोशिश करें या नीचे टाइप करें।`
            : `Voice recognition issue (${event.error}). Try again or type the command below.`,
        );
      }
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListening(false);
      setError(
        isHi
          ? 'माइक्रोफ़ोन शुरू नहीं हो सका। कृपया नीचे टेक्स्ट से टेस्ट करें।'
          : 'Could not start microphone. Try typing a phrase below.',
      );
    }
  };

  const stopListening = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }
    setListening(false);
  };

  const handleAddSingleMatch = (match: VoiceMatchedItem) => {
    const stock = computeSellableStock(
      match.product,
      batchesByProduct.get(match.product.product_id) ?? [],
    );
    if (stock.sellableQty <= 0) {
      setError(`${match.product.name} is out of non-expired sellable stock.`);
      return;
    }
    onAddItemsToCart([voiceMatchToCartItem(match)]);
    setFeedback(
      isHi
        ? `${match.product.name} (${match.displayWeight ?? `${match.qty} ${match.product.unit}`}) बिल में जोड़ा गया`
        : `Added ${match.product.name} (${match.displayWeight ?? `${match.qty} ${match.product.unit}`}) to bill`,
    );
    setTimeout(() => setFeedback(null), 3000);
  };

  const handleAddAllMatched = () => {
    if (parsed.matched.length === 0) return;
    setError(null);

    const addable: PosCartItem[] = [];
    const skippedOutOfStock: string[] = [];

    for (const match of parsed.matched) {
      const stock = computeSellableStock(
        match.product,
        batchesByProduct.get(match.product.product_id) ?? [],
      );
      if (stock.sellableQty <= 0) {
        skippedOutOfStock.push(match.product.name);
        continue;
      }
      addable.push(voiceMatchToCartItem(match));
    }

    if (addable.length > 0) {
      onAddItemsToCart(addable);
      setFeedback(
        isHi
          ? `${addable.length} आइटम वॉइस बिल से कार्ट में जोड़े गए`
          : `Added ${addable.length} voice-matched item(s) to bill`,
      );
      setTranscript('');
      setTimeout(() => setFeedback(null), 3500);
    }

    if (skippedOutOfStock.length > 0) {
      setError(`Skipped out-of-stock item(s): ${skippedOutOfStock.join(', ')}`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Mic Trigger & Dialect Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={listening ? stopListening : startListening}
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
              listening
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
            }`}
            aria-label={listening ? 'Stop voice listening' : 'Start voice billing'}
          >
            {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <div>
            <div className="text-sm font-bold text-[#0F172A]">
              {listening
                ? isHi
                  ? 'सुन रहा है… बोलिए (जैसे "2 किलो चीनी, 1 बटर")'
                  : 'Listening… Speak now (e.g. "2 kilo chini, 1 butter")'
                : isHi
                  ? 'हिंग्लिश / अंग्रेज़ी वॉइस बिलिंग'
                  : 'Hinglish / English Voice Billing'}
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {speechSupported
                ? isHi
                  ? 'माइक दबाएं या नीचे सीधे बोलचाल वाला वाक्यांश लिखें।'
                  : 'Tap the mic to speak, or type/tap a Hinglish command below.'
                : isHi
                  ? 'ब्राउज़र माइक अनुपलब्ध — नीचे टाइप या सैंपल टैप करें।'
                  : 'Browser Speech API unavailable — type or tap sample phrases below.'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-white p-1 border border-slate-200">
          <button
            type="button"
            onClick={() => setSpeechLocale('en-IN')}
            className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              speechLocale === 'en-IN' ? 'bg-[#0F172A] text-white' : 'text-slate-600 hover:text-[#0F172A]'
            }`}
          >
            Hinglish (EN-IN)
          </button>
          <button
            type="button"
            onClick={() => setSpeechLocale('hi-IN')}
            className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              speechLocale === 'hi-IN' ? 'bg-[#0F172A] text-white' : 'text-slate-600 hover:text-[#0F172A]'
            }`}
          >
            हिन्दी (HI-IN)
          </button>
        </div>
      </div>

      {/* Live Transcript / Manual Voice Input */}
      <div>
        <label className="block text-xs font-semibold text-slate-700">
          {isHi ? 'सुना गया टेक्स्ट / वॉइस कमांड' : 'Captured Transcript / Voice Phrase'}
        </label>
        <div className="relative mt-1">
          <Volume2 className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder='e.g. "2 kilo chini, 1 butter, 500 gram dal"'
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
          />
        </div>

        {/* Quick Sample Hinglish Commands */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500">{isHi ? 'जल्दी आज़माएं:' : 'Try speaking/tapping:'}</span>
          {SAMPLE_PHRASES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => setTranscript(phrase)}
              className="min-h-[32px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#2563EB] hover:bg-blue-50 hover:text-[#2563EB]"
            >
              “{phrase}”
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Parsed Matches Confirmation Panel */}
      {transcript.trim().length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
              <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>
                {isHi
                  ? `मिले हुए प्रोडक्ट (${parsed.matched.length})`
                  : `Matched Local Products (${parsed.matched.length})`}
              </span>
            </div>

            {parsed.matched.length > 0 && (
              <button
                type="button"
                onClick={handleAddAllMatched}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                {isHi ? 'सभी बिल में जोड़ें' : 'Add All to Bill'}
              </button>
            )}
          </div>

          {parsed.matched.length === 0 ? (
            <p className="mt-2.5 text-xs text-slate-500">
              {isHi
                ? 'इस वाक्यांश से कोई स्थानीय प्रोडक्ट मेल नहीं खाया। सुनिश्चित करें कि स्टॉक में प्रोडक्ट मौजूद हैं।'
                : 'No matching products found in your Dexie inventory. Make sure products are loaded or added in Stock.'}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {parsed.matched.map((match, idx) => {
                const stock = computeSellableStock(
                  match.product,
                  batchesByProduct.get(match.product.product_id) ?? [],
                );
                const estTotal = match.qty * match.product.selling_price;
                return (
                  <li
                    key={`${match.product.product_id}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A]">
                        {match.product.name}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        <span>“{match.rawPhrase}”</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                          {match.displayWeight ?? `${match.qty} ${match.product.unit}`}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span
                          className={
                            stock.sellableQty < match.qty ? 'font-semibold text-red-600' : 'text-[#10B981]'
                          }
                        >
                          Stock: {stock.sellableQty} {match.product.unit}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                        {formatINR(estTotal)}
                      </span>
                      <button
                        type="button"
                        disabled={stock.sellableQty <= 0}
                        onClick={() => handleAddSingleMatch(match)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#2563EB] hover:bg-blue-100 disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {isHi ? 'जोड़ें' : 'Add'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {parsed.unmatched.length > 0 && (
            <div className="mt-2.5 border-t border-slate-100 pt-2.5 text-xs text-amber-800">
              {isHi ? 'नहीं मिले शब्द:' : 'Unmatched phrase(s):'} {parsed.unmatched.join(', ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
