# Roteiro de melhorias

Melhorias sugeridas em 02/12/2026, depois das funções de IA. Os itens 1 (testes das Edge Functions no CI) e 2 (testes dos serviços com estado no aparelho) já foram feitos. Ao concluir um item, mova-o para "Concluídos" com a data; ao descartar, mova-o para "Descartados" com o motivo.

## Em andamento (nesta ordem)

1. **Tipar os formulários de hábito** (item 4): tirar o `habitData: any` de `hooks/useCreateHabitForm.ts` e o `updates: any` de `hooks/useEditHabitForm.ts`, tipando pelo `Database` (`TablesInsert`/`TablesUpdate` de `habits`), e reaproveitar a montagem dos dados que se repete entre criar e editar. Só JS: sai por OTA.
2. **Atualizar o Expo SDK** (item 5; hoje 54): o `npm audit` aponta alertas que só saem com um SDK novo — quase todos em ferramentas de desenvolvimento; no app, só o parse de deep links do `expo-router` (`query-string`/`decode-uri-component`, negação de serviço com link malformado). Não use `npm audit fix --force`: ele troca o `expo` pela versão 52. Exige build nova e o roteiro de [manual-testing.md](manual-testing.md) completo, principalmente o módulo nativo de alarmes (`plugins/java/`).
3. **Não lembrar quando a meta semanal já foi batida** (item 7): em hábitos com meta semanal (inclusive dias específicos), pular os lembretes do resto da semana depois que a meta for atingida. Hoje só o lembrete do dia em que o hábito foi feito é pulado (`todayReminderService`).
4. **Análise com IA por hábito** (item 8): um resumo específico na tela de detalhes de cada hábito, além da análise geral das estatísticas. Reaproveita a Edge Function `ai-assistant` (nova `feature`, com limite próprio em `DAILY_LIMITS` e valor novo no enum `ai_feature`) e a cota diária.

## A decidir

Revisar depois dos itens acima: fazer ou descartar.

- **Monitoramento de erros** (item 3, ex.: Sentry): registrar travamentos e erros de JS no aparelho, que hoje só vão para o `console`. Dependência nativa (build nova) e conta no serviço; os eventos não podem levar e-mail, nome nem conteúdo dos hábitos.
- **Testes ponta a ponta com Maestro** (item 6): roteiros automáticos de login, criação de hábito e marcações, cobrindo parte do [manual-testing.md](manual-testing.md).
- **Widget na tela inicial do Android** (item 9), para marcar sem abrir o app: já tinha ficado de fora do roteiro de 12/11/2026. É nativo (build nova, não sai por OTA) e precisaria gravar na mesma fila local do botão "Feito" (`PendingCompletionStorage`). É o item mais trabalhoso.
- **Disparo manual do CI** (`workflow_dispatch` em `.github/workflows/ci.yml`): botão "Run workflow" na aba Actions, para rodar o CI quando um push não o dispara (aconteceu com o commit `0a436c7`).

## Concluídos

- 02/12/2026 — Testes das Edge Functions (Deno) no CI.
- 02/12/2026 — Testes dos serviços com estado no aparelho (`completionOutbox`, `habitOrderService`), que acharam e corrigiram a corrida das marcações seguidas.

## Descartados

(nenhum ainda)
