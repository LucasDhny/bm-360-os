interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionConstructorLike = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructorLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructorLike;
    webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isVoiceInputSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export interface VoiceSessionCallbacks {
  onTranscript: (finalText: string, interimText: string) => void;
  onError?: (errorMessage: string) => void;
  onEnd?: () => void;
}

export interface VoiceSessionController {
  stop: () => void;
}

/**
 * Lance une session de dictée vocale française (Web Speech API native navigateur).
 * Aucun enregistrement audio n'est stocké par BM-360 OS.
 */
export function startFrenchVoiceDictation(
  callbacks: VoiceSessionCallbacks,
): VoiceSessionController {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    callbacks.onError?.(
      'La dictée vocale Web Speech API n’est pas supportée par ce navigateur. Utilisez la saisie texte.',
    );
    callbacks.onEnd?.();
    return { stop: () => {} };
  }

  const recognition = new Ctor();
  recognition.lang = 'fr-FR';
  recognition.continuous = true;
  recognition.interimResults = true;

  let accumulatedFinal = '';

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const text = result[0]?.transcript ?? '';
      if (result.isFinal) {
        accumulatedFinal = `${accumulatedFinal} ${text}`.trim();
      } else {
        interim = `${interim} ${text}`.trim();
      }
    }
    callbacks.onTranscript(accumulatedFinal, interim);
  };

  recognition.onerror = (event) => {
    const map: Record<string, string> = {
      'not-allowed': 'Accès au microphone refusé par le navigateur.',
      'no-speech': 'Aucune parole détectée.',
      network: 'Erreur réseau du moteur de reconnaissance vocale.',
      'audio-capture': 'Aucun microphone détecté sur ce poste.',
    };
    callbacks.onError?.(map[event.error] ?? `Erreur dictée vocale (${event.error}).`);
  };

  recognition.onend = () => {
    callbacks.onEnd?.();
  };

  recognition.start();

  return {
    stop: () => {
      try {
        recognition.stop();
      } catch {
        // Ignore si déjà arrêté
      }
    },
  };
}
