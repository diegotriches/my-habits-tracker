-- Análise com IA por hábito (tela de detalhes): nova função na cota diária.
--
-- A Edge Function `ai-assistant` passa a aceitar a feature 'habit_insights',
-- com limite próprio (DAILY_LIMITS em supabase/functions/ai-assistant/request.ts),
-- contado na mesma tabela `ai_usage` pelas mesmas funções
-- (`consume_ai_quota` / `refund_ai_quota`), que recebem um `ai_feature`.
--
-- Só acrescenta um valor ao enum: nada existente muda. Rode esta migration
-- ANTES do deploy da função nova (senão os pedidos por hábito falham ao
-- consumir a cota). O Postgres do Supabase (15+) aceita `add value` dentro de
-- uma transação, desde que o valor novo não seja usado nela.

begin;

alter type public.ai_feature add value if not exists 'habit_insights';

commit;
