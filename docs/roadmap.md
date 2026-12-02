# Roteiro de melhorias

Melhorias sugeridas em 02/12/2026, depois das funções de IA. Os itens 1 (testes das Edge Functions no CI) e 2 (testes dos serviços com estado no aparelho) já foram feitos. Ao concluir um item, mova-o para "Concluídos" com a data; ao descartar, mova-o para "Descartados" com o motivo.

## Em andamento (nesta ordem)

Nada: os quatro itens combinados (4, 5, 7 e 8) foram feitos. Próximo passo: revisar a lista abaixo.

## A decidir

Revisar depois dos itens acima: fazer ou descartar.

- **Monitoramento de erros** (item 3, ex.: Sentry): registrar travamentos e erros de JS no aparelho, que hoje só vão para o `console`. Dependência nativa (build nova) e conta no serviço; os eventos não podem levar e-mail, nome nem conteúdo dos hábitos.
- **Testes ponta a ponta com Maestro** (item 6): roteiros automáticos de login, criação de hábito e marcações, cobrindo parte do [manual-testing.md](manual-testing.md).
- **Widget na tela inicial do Android** (item 9), para marcar sem abrir o app: já tinha ficado de fora do roteiro de 12/11/2026. É nativo (build nova, não sai por OTA) e precisaria gravar na mesma fila local do botão "Feito" (`PendingCompletionStorage`). É o item mais trabalhoso.
- **Regras do React Compiler no lint**: a SDK 58 trouxe para o recomendado do `eslint-plugin-react-hooks` as regras do React Compiler (`refs`, `set-state-in-effect`, `immutability`, `purity`, `preserve-manual-memoization`), que acusaram 79 pontos em 25 arquivos. Ficaram desligadas no `eslint.config.js`: o app não usa o compilador, e várias acusam padrões adotados de propósito (callback de prop num ref). Adotar exige revisar cada caso e, se valer, ligar o React Compiler.
- **Disparo manual do CI** (`workflow_dispatch` em `.github/workflows/ci.yml`): botão "Run workflow" na aba Actions, para rodar o CI quando um push não o dispara (aconteceu com o commit `0a436c7`).

## Concluídos

- 02/12/2026 — Análise com IA por hábito (item 8): card na tela de detalhes, feature `habit_insights` na `ai-assistant` (10 por dia), migration `20261202180000_ai_habit_insights.sql`; mesmo formato de resposta da análise geral. Precisa da migration aplicada e do deploy da função.
- 02/12/2026 — Não lembrar com a meta semanal batida (item 7): `reminderSkipUntil` (`utils/reminderSchedule.ts`), aplicado pela ressincronização e a cada marcação da semana pelo plano do `todayReminderService`; com testes. Só JS, mas depende da build da SDK 58 para chegar ao aparelho. Limitação: o "Feito" com o app fechado só pula o dia; a semana passa a valer ao abrir o app.
- 02/12/2026 — Expo SDK 54 → 58 (item 5): React Native 0.88, React 19.3, TypeScript 6. O `npm audit` caiu de 25 alertas (5 altos) para 20 moderados, todos em ferramentas de desenvolvimento (Jest, `@expo/fingerprint`); o do parse de deep links saiu. Exige build nova; falta validar no aparelho (seção 33 do [manual-testing.md](manual-testing.md)).
- 02/12/2026 — Tipar os formulários de hábito (item 4): estado comum em `hooks/useHabitFormState.ts`, regras em `utils/habitForm.ts` (com testes), `createHabit`/`updateHabit` tipados pelo schema; sem `any` nos formulários.
- 02/12/2026 — Testes das Edge Functions (Deno) no CI.
- 02/12/2026 — Testes dos serviços com estado no aparelho (`completionOutbox`, `habitOrderService`), que acharam e corrigiram a corrida das marcações seguidas.

## Descartados

(nenhum ainda)
