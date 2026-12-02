// hooks/useAiHabitDraft.ts
import { useCallback, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { aiService } from '@/services/aiService';
import { ensureOnline } from '@/services/network';
import { AiError, aiErrorMessage } from '@/utils/aiErrors';
import type { HabitFormDraft } from '@/utils/aiHabitDraft';
import { hapticFeedback } from '@/utils/haptics';
import { errorMessageFor } from '@/utils/networkErrors';

export interface AiDraftMessage {
  kind: 'success' | 'error';
  text: string;
}

/**
 * "Descrever com IA" na criação de hábito: envia o texto e entrega o
 * rascunho a `onDraft`, que preenche o formulário para revisão.
 */
export function useAiHabitDraft(onDraft: (draft: HabitFormDraft) => void) {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<AiDraftMessage | null>(null);
  const onDraftRef = useRef(onDraft);
  onDraftRef.current = onDraft;
  const runningRef = useRef(false);

  const changeText = useCallback((value: string) => {
    setText(value);
    setMessage(null);
  }, []);

  const submit = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed || runningRef.current) return;
    runningRef.current = true;
    Keyboard.dismiss();
    try {
      if (!(await ensureOnline())) return;
      setLoading(true);
      setMessage(null);
      const { draft } = await aiService.draftHabit(trimmed);
      if (!draft) {
        hapticFeedback.warning();
        setMessage({
          kind: 'error',
          text: 'Não encontrei um hábito nesse texto. Tente algo como "ler 10 páginas toda noite, lembrete às 22h".',
        });
        return;
      }
      onDraftRef.current(draft);
      hapticFeedback.success();
      setMessage({ kind: 'success', text: 'Pronto! Revise os campos abaixo e toque em Salvar.' });
    } catch (err) {
      hapticFeedback.error();
      setMessage({
        kind: 'error',
        text:
          err instanceof AiError ? err.message : errorMessageFor(err, aiErrorMessage('unknown')),
      });
    } finally {
      runningRef.current = false;
      setLoading(false);
    }
  }, [text]);

  return { text, changeText, loading, message, submit };
}
