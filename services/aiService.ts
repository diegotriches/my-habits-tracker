// services/aiService.ts
//
// Chamadas às funções de IA (Edge Function `ai-assistant`). O provedor de IA
// (Gemini, Claude ou OpenAI), as chaves e a cota diária ficam no servidor; aqui só se envia o pedido e se
// traduzem os erros (utils/aiErrors.ts).

import { FunctionsHttpError } from '@supabase/supabase-js';
import { getAllTargetUnits } from '@/constants/HabitForm';
import { AiError, toAiErrorCode } from '@/utils/aiErrors';
import { HabitFormDraft, normalizeHabitDraft } from '@/utils/aiHabitDraft';
import {
  HabitInsightsPayload,
  InsightsPayload,
  InsightsResult,
  parseInsightsResult,
} from '@/utils/aiInsights';
import { isNetworkError } from '@/utils/networkErrors';
import { supabase } from './supabase';

interface AiResponse {
  result: unknown;
  /** Pedidos que ainda restam hoje para esta função. */
  remaining: number;
  /** Provedor que respondeu (ex.: "Google Gemini"). */
  provider?: string;
}

async function invokeAi(body: Record<string, unknown>): Promise<AiResponse> {
  const { data, error } = await supabase.functions.invoke<AiResponse>('ai-assistant', {
    method: 'POST',
    body,
  });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      let code: unknown;
      try {
        code = ((await error.context.json()) as { code?: unknown }).code;
      } catch {
        // Corpo sem JSON (ex.: erro do gateway): fica 'unknown'.
      }
      throw new AiError(toAiErrorCode(code));
    }
    throw new AiError(isNetworkError(error) ? 'offline' : 'unknown');
  }
  if (!data) throw new AiError('unknown');
  return data;
}

export const aiService = {
  /** Observações sobre as últimas semanas (tela de estatísticas). */
  async getInsights(
    payload: InsightsPayload
  ): Promise<{ result: InsightsResult; remaining: number; provider: string | null }> {
    const { result, remaining, provider } = await invokeAi({ feature: 'insights', payload });
    const parsed = parseInsightsResult(result);
    if (!parsed) throw new AiError('ai_unavailable');
    return { result: parsed, remaining, provider: provider ?? null };
  },

  /** Análise de um hábito só (tela de detalhes). */
  async getHabitInsights(
    payload: HabitInsightsPayload
  ): Promise<{ result: InsightsResult; remaining: number; provider: string | null }> {
    const { result, remaining, provider } = await invokeAi({ feature: 'habit_insights', payload });
    const parsed = parseInsightsResult(result);
    if (!parsed) throw new AiError('ai_unavailable');
    return { result: parsed, remaining, provider: provider ?? null };
  },

  /**
   * Campos do formulário de criação a partir de uma descrição em texto livre.
   * `draft` é null quando o texto não descrevia um hábito.
   */
  async draftHabit(text: string): Promise<{ draft: HabitFormDraft | null; remaining: number }> {
    const units = getAllTargetUnits();
    const { result, remaining } = await invokeAi({ feature: 'habit_draft', text, units });
    return { draft: normalizeHabitDraft(result, units), remaining };
  },
};
