'use client';

import { useCallback, useState, type ComponentProps } from 'react';
import {
  NEURAL_VOICES,
  READ_ALOUD_ERROR_NOTICE,
  READ_ALOUD_FALLBACK_NOTICE,
  TTS_ENGINE_STORAGE_KEY,
  type NeuralVoiceId,
} from '@/lib/ttsConstants';
import type { TtsEngine } from '@/lib/ttsTypes';
import { markdownToPlainText } from '@/lib/markdownToPlainText';
import { readStoredOneOf, writeLocal } from '@/lib/localStorageState';
import { useSpeech } from '@/hooks/useSpeech';
import { useNeuralSpeech } from '@/hooks/useNeuralSpeech';
import type { ReadAloudPanel } from '@/components/ReadAloudPanel';

const readStoredEngine = (): TtsEngine => readStoredOneOf(TTS_ENGINE_STORAGE_KEY, ['system', 'neural'] as const, 'neural');

/**
 * Read-aloud orchestration (engine choice, neural → system fallback, voices) for
 * whatever UI hosts ReadAloudPanel. The speech hooks cancel playback on unmount,
 * so the caller must live outside any popover content that unmounts on close.
 */
export function useReadAloud(getContent: () => string, title: string) {
  const system = useSpeech();
  const neural = useNeuralSpeech();
  const [engine, setEngine] = useState<TtsEngine>(readStoredEngine);
  const [notice, setNotice] = useState<string | null>(null);
  const resetNotice = useCallback(() => {
    setNotice(null);
  }, []);

  const useNeural = engine === 'neural' && neural.supported;
  const active = useNeural ? neural : system;

  const handlePlay = () => {
    setNotice(null);
    const text = markdownToPlainText(getContent(), title);
    if (useNeural) {
      neural.play(text, (kind) => {
        if (kind === 'load' && system.supported) {
          // Model/WASM couldn't load (offline, CDN) → read with the system voice
          // instead of silently doing nothing.
          setEngine('system'); // in-memory only — next session retries neural
          system.setRate(neural.rate); // carry the chosen speed over
          system.play(text);
          setNotice(READ_ALOUD_FALLBACK_NOTICE);
        } else {
          // A later chunk failed mid-note (already stopped) — or no system
          // fallback is available: just tell the user, don't restart from 0.
          setNotice(READ_ALOUD_ERROR_NOTICE);
        }
      });
      return;
    }

    active.play(text);
  };

  const handleEngineChange = (next: TtsEngine) => {
    setNotice(null);
    system.stop();
    neural.stop();
    setEngine(next);
    writeLocal(TTS_ENGINE_STORAGE_KEY, next);
  };

  const voiceOptions = useNeural
    ? NEURAL_VOICES.map((v) => ({ value: v.id, label: v.label }))
    : system.voices.map((v) => ({ value: v.voiceURI, label: v.name }));
  const voiceValue = useNeural ? neural.voiceId : (system.voiceURI ?? system.voices[0]?.voiceURI);
  const handleVoiceChange = (v: string) => {
    if (useNeural) {
      neural.setVoiceId(v as NeuralVoiceId);
    } else {
      system.setVoiceURI(v);
    }
  };

  const panelProps: ComponentProps<typeof ReadAloudPanel> = {
    state: active.state,
    rate: active.rate,
    progress: useNeural ? neural.progress : null,
    notice,
    engine,
    neuralSupported: neural.supported,
    onEngineChange: handleEngineChange,
    onPlay: handlePlay,
    onPause: active.pause,
    onResume: active.resume,
    onStop: active.stop,
    onCycleRate: active.cycleRate,
    voiceOptions,
    voiceValue,
    onVoiceChange: handleVoiceChange,
  };

  return {
    supported: system.supported || neural.supported,
    busy: active.state !== 'idle',
    panelProps,
    resetNotice,
  };
}
