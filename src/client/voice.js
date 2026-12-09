/**
 * Browser Web Speech API voice intake and optional speech synthesis readback.
 * Handles unsupported browsers, permission denials, live interim transcript, and cleanup.
 */

export function createVoiceController({ onTranscript, onStatus, onListeningChange }) {
  const SpeechRecognitionImpl =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  let recognition = null;
  let listening = false;
  let language = 'en-IN';
  let speakReplies = false;
  let basePrefix = '';

  const isSupported = () => Boolean(SpeechRecognitionImpl);
  const isSynthesisSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

  function setStatus(message, tone = 'neutral') {
    onStatus?.(message, tone);
  }

  function setListening(active) {
    listening = active;
    onListeningChange?.(active);
  }

  function stop() {
    if (recognition && listening) {
      try {
        recognition.stop();
      } catch {
        setListening(false);
      }
    }
  }

  function cleanup() {
    if (recognition) {
      try {
        recognition.onstart = null;
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        recognition.abort();
      } catch {
        // Ignore teardown errors
      }
      recognition = null;
    }
    setListening(false);
    stopSpeaking();
  }

  function stopSpeaking() {
    if (isSynthesisSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  function speak(text) {
    if (!speakReplies || !isSynthesisSupported() || !text) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = language;
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // Non-fatal
    }
  }

  function start(existingText = '') {
    if (!SpeechRecognitionImpl) {
      setStatus(
        'Voice input is not supported in this browser. Type or edit the event fields directly.',
        'warn'
      );
      return false;
    }

    if (listening) {
      stop();
      return false;
    }

    stopSpeaking();
    basePrefix = existingText.trim();

    try {
      recognition = new SpeechRecognitionImpl();
      recognition.lang = language;
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setListening(true);
        setStatus(
          'Listening… speak your event details, then press Stop or pause to finish.',
          'active'
        );
      };

      recognition.onresult = (event) => {
        let finalSeg = '';
        let interimSeg = '';
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || '';
          if (res.isFinal) finalSeg += text + ' ';
          else interimSeg += text + ' ';
        }
        const combined = [basePrefix, finalSeg.trim(), interimSeg.trim()].filter(Boolean).join(' ');
        onTranscript?.(combined, { interim: interimSeg.trim(), final: finalSeg.trim() });
      };

      recognition.onerror = (event) => {
        const code = event?.error || 'unknown';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setStatus(
            'Microphone permission was denied. Enable microphone access in browser settings or type your details.',
            'error'
          );
        } else if (code === 'no-speech') {
          setStatus('No speech detected. Try again closer to the mic or type below.', 'warn');
        } else if (code === 'audio-capture') {
          setStatus('No microphone device detected. Type your event details below.', 'error');
        } else if (code === 'network') {
          setStatus(
            'Browser speech service could not be reached. Type your details below.',
            'error'
          );
        } else if (code !== 'aborted') {
          setStatus(`Voice input stopped (${code}). You can edit text or type instead.`, 'warn');
        }
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
        setStatus(
          'Voice capture ended. Review or edit the transcript, then press Send.',
          'neutral'
        );
      };

      recognition.start();
      return true;
    } catch {
      setListening(false);
      setStatus(
        'Unable to start microphone capture in this context. Type your event details instead.',
        'error'
      );
      return false;
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', cleanup);
    window.addEventListener('beforeunload', cleanup);
  }

  return {
    isSupported,
    isSynthesisSupported,
    isListening: () => listening,
    setLanguage(next) {
      language = next || 'en-IN';
    },
    setSpeakReplies(enabled) {
      speakReplies = Boolean(enabled);
      if (!speakReplies) stopSpeaking();
    },
    start,
    stop,
    cleanup,
    speak,
    stopSpeaking,
  };
}
