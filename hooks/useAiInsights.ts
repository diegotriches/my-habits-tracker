// hooks/useAiInsights.ts
import { useCallback, useEffect, useRef, useState } from 'react';
import { aiService } from '@/services/aiService';
import { applyPendingOps, completionOutbox } from '@/services/completionOutbox';
import { ensureOnline } from '@/services/network';
import { readCache, writeCache } from '@/services/offlineCache';
import { fetchAllRows, supabase } from '@/services/supabase';
import { Completion } from '@/types/database';
import { AiError, aiErrorMessage } from '@/utils/aiErrors';
import {
  buildHabitInsightsPayload,
  buildInsightsPayload,
  HABIT_INSIGHTS_WEEKS,
  insightsStartDate,
  InsightsResult,
} from '@/utils/aiInsights';
import { sortHabits } from '@/utils/habitOrder';
import { errorMessageFor } from '@/utils/networkErrors';
import { useAuth } from './useAuth';

export interface SavedInsights {
  result: InsightsResult;
  /** Quando a análise foi gerada (ISO). */
  generatedAt: string;
  /** Análises que restavam no dia em que esta foi gerada. */
  remaining: number;
  /** Provedor que gerou (ex.: "Google Gemini"); ausente em análises antigas. */
  provider?: string | null;
}

type AnalysisOutcome = Omit<SavedInsights, 'generatedAt'> | { message: string };

/** Conclusões dos hábitos desde `start`, com as marcações ainda na fila de saída. */
async function fetchCompletionsWithPending(userId: string, habitIds: string[], start: Date) {
  const completions = await fetchAllRows<Completion>((from, to) =>
    supabase
      .from('completions')
      .select('*')
      .in('habit_id', habitIds)
      .gte('completed_at', start.toISOString())
      .order('completed_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)
  );
  return applyPendingOps(completions, await completionOutbox.getPendingOps(userId));
}

/**
 * Análise com IA sob demanda: a última fica guardada no aparelho (`cacheKey`)
 * e aparece ao abrir a tela; uma nova só é gerada quando o usuário pede (cada
 * pedido consome a cota diária). `produce` monta o pedido e chama a IA; deve
 * ser estável (useCallback).
 */
function useAiAnalysis(
  cacheKey: string,
  produce: (userId: string, now: Date) => Promise<AnalysisOutcome>
) {
  const { user } = useAuth();
  const [saved, setSaved] = useState<SavedInsights | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Evita dois pedidos com toques seguidos (o estado só muda no render seguinte).
  const runningRef = useRef(false);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    setSaved(null);
    void readCache<SavedInsights>(cacheKey, user.id).then((cached) => {
      if (alive && cached) setSaved(cached);
    });
    return () => {
      alive = false;
    };
  }, [user, cacheKey]);

  const generate = useCallback(async () => {
    if (!user || runningRef.current) return;
    runningRef.current = true;
    try {
      if (!(await ensureOnline())) return;
      setLoading(true);
      setError(null);

      const now = new Date();
      const outcome = await produce(user.id, now);
      if ('message' in outcome) {
        setError(outcome.message);
        return;
      }
      const entry: SavedInsights = { ...outcome, generatedAt: now.toISOString() };
      setSaved(entry);
      void writeCache(cacheKey, user.id, entry);
    } catch (err) {
      setError(
        err instanceof AiError ? err.message : errorMessageFor(err, aiErrorMessage('unknown'))
      );
    } finally {
      runningRef.current = false;
      setLoading(false);
    }
  }, [user, cacheKey, produce]);

  return { saved, loading, error, generate };
}

/** Análise com IA das últimas semanas de todos os hábitos (tela de estatísticas). */
export function useAiInsights() {
  const produce = useCallback(async (userId: string, now: Date): Promise<AnalysisOutcome> => {
    const { data: habits, error } = await supabase
      .from('habits')
      .select('*')
      .eq('user_id', userId)
      .eq('is_active', true)
      .is('archived_at', null);
    if (error) throw error;
    if (!habits || habits.length === 0) {
      return { message: 'Crie um hábito para receber uma análise.' };
    }

    const ordered = sortHabits(habits);
    const completions = await fetchCompletionsWithPending(
      userId,
      ordered.map((h) => h.id),
      insightsStartDate(now)
    );
    return aiService.getInsights(buildInsightsPayload(ordered, completions, now));
  }, []);

  return useAiAnalysis('ai_insights', produce);
}

/** Análise com IA de um hábito (tela de detalhes). */
export function useHabitAiInsights(habitId: string) {
  const produce = useCallback(
    async (userId: string, now: Date): Promise<AnalysisOutcome> => {
      const { data: habit, error } = await supabase
        .from('habits')
        .select('*')
        .eq('id', habitId)
        .single();
      if (error) throw error;

      const completions = await fetchCompletionsWithPending(
        userId,
        [habitId],
        insightsStartDate(now, HABIT_INSIGHTS_WEEKS)
      );
      const { data: streak } = await supabase
        .from('streaks')
        .select('current_streak, best_streak')
        .eq('habit_id', habitId)
        .maybeSingle();
      const payload = buildHabitInsightsPayload(
        habit,
        completions,
        { current: streak?.current_streak ?? 0, best: streak?.best_streak ?? 0 },
        now
      );
      return aiService.getHabitInsights(payload);
    },
    [habitId]
  );

  return useAiAnalysis(`ai_habit_insights:${habitId}`, produce);
}
