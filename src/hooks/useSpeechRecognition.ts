import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function useSpeechRecognition(options: {
  onNext: () => void;
  onBack: () => void;
}) {
  const ctor = getSpeechRecognitionCtor();
  const supported = Boolean(ctor);
  const [listening, setListening] = useState(false);
  const [lastCommand, setLastCommand] = useState<string | null>(null);
  const [heardText, setHeardText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const shouldListenRef = useRef(false);
  const handledIndexesRef = useRef<Set<number>>(new Set());
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const stop = useCallback(() => {
    shouldListenRef.current = false;
    setListening(false);
    handledIndexesRef.current.clear();
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop errors
    }
    recognitionRef.current = null;
  }, []);

  const start = useCallback(() => {
    const Recognition = getSpeechRecognitionCtor();
    if (!Recognition) {
      setError('Voice recognition unsupported in this browser (try Chrome or Edge).');
      return;
    }

    try {
      const recognition = new Recognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        handledIndexesRef.current.clear();
      };

      recognition.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const spoken = result[0]?.transcript?.trim().toLowerCase() || '';
          if (!spoken) continue;

          setHeardText(spoken);

          if (handledIndexesRef.current.has(i)) {
            continue;
          }

          const isNext =
            /\b(next|count|plus|add)\b/.test(spoken) ||
            spoken === 'next' ||
            spoken === 'count';
          const isBack =
            /\b(back|previous|minus|undo)\b/.test(spoken) ||
            spoken === 'back' ||
            spoken === 'previous';

          if (isNext) {
            handledIndexesRef.current.add(i);
            setLastCommand('Next (+1)');
            setError(null);
            callbacksRef.current.onNext();
          } else if (isBack) {
            handledIndexesRef.current.add(i);
            setLastCommand('Back (-1)');
            setError(null);
            callbacksRef.current.onBack();
          }
        }
      };

      recognition.onerror = (evt) => {
        if (evt.error === 'no-speech' || evt.error === 'aborted') {
          return;
        }
        if (evt.error === 'not-allowed' || evt.error === 'service-not-allowed') {
          setError('Microphone permission blocked. Allow mic access or open this app in a full browser tab.');
          shouldListenRef.current = false;
          setListening(false);
          return;
        }
        if (evt.error === 'audio-capture') {
          setError('No working microphone found. Check your device mic settings.');
          shouldListenRef.current = false;
          setListening(false);
          return;
        }
        if (evt.error === 'network') {
          setError('Browser speech service could not connect (try Chrome/Edge in a standalone tab).');
          shouldListenRef.current = false;
          setListening(false);
          return;
        }
        setError(`Microphone error: ${evt.error}`);
      };

      recognition.onend = () => {
        handledIndexesRef.current.clear();
        if (shouldListenRef.current) {
          try {
            recognition.start();
          } catch {
            shouldListenRef.current = false;
            setListening(false);
          }
        } else {
          setListening(false);
        }
      };

      shouldListenRef.current = true;
      handledIndexesRef.current.clear();
      setHeardText(null);
      setLastCommand(null);
      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
      setError(null);
    } catch {
      setError('Unable to start voice recognition.');
      shouldListenRef.current = false;
      setListening(false);
    }
  }, []);

  const toggle = useCallback(() => {
    if (listening) {
      stop();
    } else {
      start();
    }
  }, [listening, start, stop]);

  useEffect(() => {
    return () => {
      shouldListenRef.current = false;
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  return {
    supported,
    listening,
    lastCommand,
    heardText,
    error,
    toggle,
  };
}
