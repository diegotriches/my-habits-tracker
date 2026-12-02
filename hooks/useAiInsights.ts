// hooks/useAiInsights.ts
import { useCallback, useEffect, useRef, useState } from 'react';
import { aiService } from '@/services/aiService';
import { applyPendingOps, completionOutbox } from '@/services/completionOutbox';
import { ensureOnline } from '@/services/network';
import { readCache, writeCache } from '@/services/offlineCache';
import { fetchAllRows, supabase } from '@/services/supabase';
import { Completion } from '@/types/database';
import { AiError, aiErrorMessage } from '@/utils/aiErrors';
import { buildInsightsPayload, insightsStartDate, InsightsResult } from '@/utils/aiInsights';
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

const CACHE_KEY = 'ai_insights';

/**
 * Análise com IA das últimas semanas (tela de estatísticas), sob demanda.
 * A última análise fica guardada no aparelho e aparece ao abrir a tela; uma
 * nova só é gerada quando o usuário pede (cada pedido consome a cota diária).
 */
export function useAiInsights() {
  const { user } = useAuth();
  const [saved, setSaved] = useState<SavedInsights | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Evita dois pedidos com toques seguidos (o estado só muda no render seguinte).
  const runningRef = useRef(false);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    void readCache<SavedInsights>(CACHE_KEY, user.id).then((cached) => {
      if (alive && cached) setSaved(cached);
    });
    return () => {
      alive = false;
    };
  }, [user]);

  const generate = useCallback(async () => {
    if (!user || runningRef.current) return;
    runningRef.current = true;
    try {
      if (!(await ensureOnline())) return;
      setLoading(true);
      setError(null);

      const now = new Date();
      const { data: habits, error: habitsError } = await supabase
        .from('habits')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_active', true)
        .is('archived_at', null);
      if (habitsError) throw habitsError;
      if (!habits || habits.length === 0) {
        setError('Crie um hábito para receber uma análise.');
        return;
      }

      const ordered = sortHabits(habits);
      const start = insightsStartDate(now).toISOString();
      const completions = await fetchAllRows<Completion>((from, to) =>
        supabase
          .from('completions')
          .select('*')
          .in(
            'habit_id',
            ordered.map((h) => h.id)
          )
          .gte('completed_at', start)
          .order('completed_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
      );
      // Marcações ainda na fila de saída também contam.
      const withPending = applyPendingOps(
        completions,
        await completionOutbox.getPendingOps(user.id)
      );

      const payload = buildInsightsPayload(ordered, withPending, now);
      const { result, remaining, provider } = await aiService.getInsights(payload);
      const entry: SavedInsights = {
        result,
        generatedAt: now.toISOString(),
        remaining,
        provider,
      };
      setSaved(entry);
      void writeCache(CACHE_KEY, user.id, entry);
    } catch (err) {
      setError(
        err instanceof AiError ? err.message : errorMessageFor(err, aiErrorMessage('unknown'))
      );
    } finally {
      runningRef.current = false;
      setLoading(false);
    }
  }, [user]);

  return { saved, loading, error, generate };
}
