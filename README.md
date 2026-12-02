# My Habits Tracker

App de rastreamento de hábitos para Android/iOS, construído com React Native (Expo) e Supabase.

## Stack

- **React Native** 0.88 + **Expo SDK 58** (managed workflow, New Architecture, EAS Build)
- **Expo Router** 58 (roteamento baseado em arquivos, `typedRoutes` habilitado)
- **Supabase** — PostgreSQL + Row Level Security + Auth + Storage (avatares)
- **TypeScript**
- **Notificações**: `expo-notifications` para permissões/canal, mas o agendamento em si roda sobre **`AlarmManager` nativo (módulo Java custom)** — ver [Sistema de notificações](#sistema-de-notificações) abaixo
- **EAS Build / EAS Update** para builds e distribuição OTA

## Estrutura de pastas

```
app/                    # Telas (Expo Router — cada arquivo é uma rota)
  (auth)/               # Login, cadastro e retorno do OAuth do Google
  (tabs)/               # Home e perfil
  habits/               # Detalhes, edição e criação de hábito
  settings/             # Configurações (perfil, notificações, privacidade, arquivados)
  stats/                # Estatísticas do ano (mapa de calor)
  debug/                # Diagnóstico de notificações (só em desenvolvimento)
components/
  habits/               # Componentes específicos de hábitos
  stats/                # Mapa de calor do ano
  account/              # Backup/importação e exclusão de conta
  auth/                 # Botão de login com o Google
  notifications/        # NotificationHandler (permissões, filas, ressincronização)
  ui/                   # Componentes genéricos reutilizáveis (BottomSheetModal, Icon, etc.)
  profile/, skeletons/
hooks/                  # Toda a lógica de negócio (ver "Padrão de arquitetura" abaixo)
services/               # Chamadas ao Supabase e serviços de domínio
  completionOutbox.ts   # fila de saída das marcações (funciona offline)
  pendingCompletionService.ts # envia a fila do botão "Feito" da notificação
  habitOrderService.ts  # envia a ordem dos hábitos (funciona offline)
  streakService.ts      # cálculo de streak
  reminderSyncService.ts, todayReminderService.ts # alarmes a partir do banco; pular o dia já feito e a semana com a meta batida
  notificationService.ts, exactAlarmService.ts
utils/                  # Lógica pura e testada (streak, resumo do dia, mapa de calor, backup...)
  __tests__/            # Testes (Jest)
constants/              # Ícones, cores, constantes de formulário compartilhadas
contexts/               # ThemeContext (claro/escuro/automático), AuthContext
types/supabase.ts       # Tipos gerados do schema do Supabase (não editar; ver CLAUDE.md)
types/database.ts       # Aliases do app sobre os tipos gerados (Habit, Completion, ...)
supabase/migrations/    # Migrations SQL do banco, executadas no SQL Editor
supabase/functions/     # Edge Functions (Deno): delete-account, ai-assistant
plugins/                # Config plugin do Expo para o módulo nativo de alarmes
  withExactAlarm.js
  java/                 # AlarmReceiver, AlarmStorage, BootReceiver, ExactAlarmModule/Package, PendingCompletionStorage
assets/images/          # Ícones, splash, favicon
assets/sounds/          # Sons dos lembretes (um canal Android por som)
docs/                   # Roteiro de testes manuais (manual-testing.md) e de melhorias (roadmap.md)
```

`android/` é gerado via `expo prebuild` e **não é commitado** — qualquer mudança em `plugins/` ou `app.json` que afete o nativo exige `npx expo prebuild --clean` antes do próximo build.

## Pré-requisitos

- Node 24+
- Java JDK (o Android Studio já traz um embutido em `Android Studio/jbr`)
- Android Studio com Android SDK instalado
- Conta Expo + acesso ao projeto no EAS (`eas login`)
- Acesso ao projeto Supabase (URL + anon key)

⚠️ **Evite espaços no caminho da pasta do projeto** (ex: `C:\...\My Habits Tracker`). Isso já causou falhas de resolução de dependências no Gradle/autolinking do React Native (`No matching variant... No variants exist`). Use algo como `my-habits-tracker`, sem espaço.

⚠️ **No Windows, o caminho também precisa ser curto** — no máximo ~17 caracteres, como `C:\dev\habits`. A compilação C++ do React Native (New Architecture) gera arquivos cujo caminho relativo embute o caminho completo do projeto, e o `ninja` do Android SDK falha acima de 260 caracteres (`Filename longer than 260 characters`). Mapear a pasta com `subst` não resolve: o autolinking do Expo não encontra o `package.json` quando o projeto fica na raiz de um drive, e mapeando a pasta pai o caminho ainda passa do limite. Builds no EAS (Linux) não têm essa limitação.

Se a build local falhar com `OutOfMemoryError: Metaspace`, aumente a memória do Gradle em `android/gradle.properties` (ex.: `org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m`). Esse arquivo é regenerado pelo `expo prebuild --clean`, então o ajuste precisa ser refeito a cada prebuild.

O Java da build local é o que vem com o Android Studio (`JAVA_HOME` apontando para `...\Android Studio\jbr`). Para desinstalar o Android Studio, instale antes um JDK 17 avulso e aponte o `JAVA_HOME` para ele; o Android SDK (`%LOCALAPPDATA%\Android\Sdk`, de onde vem o `adb`) fica numa pasta separada e deve ser mantido.

**Espaço em disco**: cada build local compila o C++ de pacotes nativos dentro do próprio `node_modules` (`<pacote>/android/build` e `.cxx`) — chegou a 10,7 GB, com `react-native-reanimated` e `react-native-worklets` à frente —, e o Gradle guarda mais alguns GB em `%USERPROFILE%\.gradle\caches`. Nada disso se apaga sozinho, e tudo é regenerado quando preciso: para limpar, apague o `node_modules` (e rode `npm install`), o `android/` (o `prebuild --clean` recria) e o `.gradle\caches`. No Windows, alguns caminhos passam de 260 caracteres e o `Remove-Item` falha; o `robocopy <pasta-vazia> <alvo> /MIR` apaga mesmo assim. Builds no EAS não usam nada disso.

## Configuração do ambiente

1. Instale as dependências:

   ```bash
   npm install
   ```

2. Copie o `.env.example` para `.env.local` e preencha com a URL e a chave `anon` do Supabase (Project Settings → API). O arquivo explica cada variável. Nunca use a chave `service_role` no app: tudo o que começa com `EXPO_PUBLIC_` vai embutido no APK.

3. **Builds do EAS não leem o `.env.local`** (ele fica de fora do upload, como tudo no `.gitignore`). Cadastre as mesmas variáveis em expo.dev → projeto → **Environment variables**, marcando os três ambientes (`development`, `preview` e `production`) — cada perfil do `eas.json` usa o ambiente de mesmo nome. Sem elas, a build abre e fecha na hora. Visibilidade "Plain text" ou "Sensitive" basta: "Secret" não protege nada, porque o valor vai embutido no app.

4. O `google-services.json` (Firebase, referenciado no `app.json`) já está commitado na raiz; troque-o só se mudar o projeto do Firebase.

5. Variáveis de sistema (Windows), se for buildar localmente com `expo run:android`:
   - `JAVA_HOME` → pasta `jbr` (ou `jre`) dentro da instalação do Android Studio
   - `ANDROID_HOME` → pasta do Android SDK (geralmente `%LOCALAPPDATA%\Android\Sdk`)
   - Adicione `%JAVA_HOME%\bin` e `%ANDROID_HOME%\platform-tools` ao `Path`
   - Feche e reabra o terminal (e o VS Code, se estiver usando o terminal integrado) depois de configurar

## Rodando o projeto

Se já existe uma build de desenvolvedor instalada no celular/emulador:

```bash
npx expo start --dev-client
```

Se precisar gerar/instalar a build de desenvolvedor pela primeira vez (ou depois de mudanças nativas):

```bash
npx expo run:android
```

## Testes e qualidade de código

```bash
npm test               # testes (Jest)
npm run typecheck      # tipos
npm run lint           # ESLint (regras do Expo)
npm run format         # Prettier (format:check só confere)
npm run check:functions  # tipos das Edge Functions (exige o Deno instalado)
npm run test:functions   # testes das Edge Functions (Deno)
```

O **CI** (GitHub Actions, `.github/workflows/ci.yml`) roda tipos, lint, formatação e testes a cada push e pull request, e, num job à parte, os tipos e os testes das Edge Functions com o Deno — elas ficam fora do `tsc`, do lint e do Jest do app, e sem esse job um erro nelas só apareceria no deploy. Avisos do lint aparecem, mas não falham o CI.

Jest com o preset `jest-expo`. Os testes ficam em `__tests__/` (`*.test.ts`) e cobrem a lógica pura: cálculo de streak (`utils/streak.ts`), operações da fila offline (`utils/completionOps.ts`), formato do backup e CSV (`utils/backupFormat.ts`), resumo e respostas da IA e helpers de agenda e texto. Os serviços que guardam estado no aparelho — a fila de saída (`services/completionOutbox.ts`) e a ordem pendente dos hábitos (`services/habitOrderService.ts`) — têm testes em `services/__tests__/`, com o mock oficial do AsyncStorage e um Supabase falso em memória (`services/__tests__/fakeSupabase.ts`), incluindo os casos de corrida (marcações seguidas, arrastar durante um envio). As Edge Functions têm testes Deno ao lado do código (`supabase/functions/ai-assistant/*.test.ts`: validação do pedido, escolha do provedor e leitura das respostas do Gemini e da OpenAI, sem rede). Rodam no fuso `America/Sao_Paulo` (`jest.global-setup.js`), já que o app agrupa conclusões pelo dia local. O comportamento no aparelho (notificações, alarmes, offline) é validado pelo roteiro manual em [docs/manual-testing.md](docs/manual-testing.md).

## Build e distribuição

O projeto usa três profiles no `eas.json`:

| Profile       | Uso                                                                                      |
| ------------- | ---------------------------------------------------------------------------------------- |
| `development` | Build com dev client embutido, para desenvolvimento local com hot reload                 |
| `preview`     | Build de teste (APK), canal `preview` — use este para validar mudanças antes de produção |
| `production`  | Build final, canal `production`, incrementa `versionCode` automaticamente                |

```bash
eas build --platform android --profile preview
```

Para mudanças **só em JS/TSX** (sem tocar em `plugins/`, `app.json` nativo, ou dependências nativas), não é preciso gerar build novo — publique via OTA:

```bash
eas update --branch preview --environment preview --platform android --message "descrição da mudança"
```

> Use sempre `--platform android` — o export da versão Web está atualmente quebrado (ver [Problemas conhecidos](#problemas-conhecidos)). O `--environment` (variáveis do EAS daquele ambiente) é obrigatório desde a SDK 55; use o mesmo nome da branch (`preview` ou `production`).

> O `runtimeVersion` usa a política **`fingerprint`**: o Expo calcula a versão a partir do código nativo, e um OTA só chega às builds com o mesmo nativo. Depois de qualquer mudança nativa, **gere e distribua a build nova antes de publicar OTAs** — eles não chegam às builds antigas (que quebrariam ao carregar um JS que importa módulos nativos que elas não têm). O `android/` local não entra no cálculo (o `@expo/fingerprint` o trata como gerado, por estar no `.gitignore`); para conferir a versão: `npx expo-updates runtimeversion:resolve --platform android`.

## Padrão de arquitetura

Cada tela grande segue o padrão: **hook(s) para lógica + componentes memoizados para UI**, mantendo o arquivo de tela como orquestrador fino. Exemplos:

- `app/habits/[id].tsx` → `useHabitDetails`, `useHabitCalendarActions`, `useHabitProgressNotifications`, `useDeleteHabitConfirm`, `useArchiveHabitActions`, `useActionsMenu`
- `app/settings/archived.tsx` → `useArchivedHabits`, `useArchiveHabitActions`
- `app/stats/index.tsx` → `useYearStats` + `computeYearHeatmap` (`utils/yearHeatmap.ts`)
- `app/habits/edit/[id].tsx` → `useEditHabitForm`
- `app/habits/create.tsx` → `useCreateHabitForm` (os dois sobre o `useHabitFormState`, com o estado comum; validação e conversão para as colunas de `habits` em `utils/habitForm.ts`)
- `app/(tabs)/index.tsx` → `useHabitCompletionActions`

Componentes extraídos de UI repetida ou pesada usam `React.memo`. Evite definir componentes (ex: modais) dentro do corpo de outro componente de tela — isso faz o React recriá-los a cada render, causando remount desnecessário da subárvore.

### UI otimista e marcações offline

Marcar/desmarcar um dia (no card semanal da home, hoje ou dias passados, e no calendário de detalhes) **não espera a rede**: o estado local é atualizado na hora e a operação vai para a **fila de saída** (`services/completionOutbox.ts`), persistida no aparelho. Com conexão, ela é enviada em seguida; sem conexão, fica guardada e é reenviada ao abrir o app, ao voltar para ele ou na próxima marcação. A UI só reverte em erro definitivo (ex.: hábito excluído) — nunca por falta de rede. A fila guarda uma operação por hábito + dia (vale a última), e metas numéricas guardam o valor final, então reenviar nunca duplica.

Como consequência, **não há refetch completo após cada sucesso individual** — o estado local se autocorrige na próxima atualização natural (pull-to-refresh, reabrir a tela, voltar para o app).

**Ao voltar para o app** (`hooks/useForegroundRefresh.ts`, regra em `utils/foregroundRefresh.ts`, com testes): depois de 5 min em segundo plano, ou se o dia mudou nesse meio-tempo, a home busca de novo, em silêncio (sem indicador de carregamento e sem virar erro se estiver offline), os hábitos, as marcações da semana e os streaks — o que mudou em outro aparelho aparece sem puxar para atualizar. Num dia novo, refaz também a conferência dos streaks vencidos (`checkExpiredStreaks(habits, { force: true })`), que de outro jeito só roda uma vez por sessão.

Na home, as mutações passam por `applyOptimistic(op)` do `useWeeklyCompletions`, que devolve um `settle(ok)` a ser chamado quando a fila resolver a operação. Enquanto um refetch puder ter lido o banco antes da gravação, a mutação é reaplicada sobre a resposta — assim, marcar dias e logo em seguida trocar de semana ou puxar para atualizar não "desmarca" nada na tela. Respostas de buscas antigas (fora de ordem) são descartadas. Na tela de detalhes, que só busca ao abrir, o `useHabitDetails` expõe setters simples (`addOptimisticCompletion` / `removeCompletionById` / `removeCompletionForDate`).

O app também **abre sem conexão**: hábitos, streaks, perfil, as últimas 8 semanas da home e os detalhes já vistos ficam num cache de leitura (`services/offlineCache.ts`, por usuário e com versão — suba `CACHE_VERSION` ao mudar o formato dos dados), mostrado na hora e atualizado a cada busca. A fila é aplicada por cima do cache. Com o token expirado e sem rede, o `AuthContext` entra com a sessão salva no aparelho (`readStoredSession`) em vez de mandar para o login; ela é renovada quando a conexão volta. Criar/editar/excluir hábitos continuam exigindo conexão.

A conexão é acompanhada pelo `@react-native-community/netinfo` (`services/network.ts`): quando ela volta, o `NotificationHandler` envia as pendências na hora e refaz a ressincronização dos lembretes se ela falhou. Uma faixa discreta na home (`OfflineStatusBanner`) mostra "Sem conexão · N alterações aguardando envio". Ações que exigem internet (hábitos, lembretes, perfil, avatar, notificações de progresso, exclusão de conta) chamam `ensureOnline()` e avisam antes de tentar.

Limites conhecidos do modo offline: os detalhes de um hábito nunca aberto online não têm cache; streaks vencidos só zeram na próxima sessão online; caches de hábitos excluídos ficam no aparelho até o logout; conflito entre dois aparelhos offline resolve por "vale a última alteração" de cada hábito/dia.

### Sistema de notificações

`expo-notifications` cuida só de permissões e do canal Android. O agendamento em si usa um módulo nativo Java (`ExactAlarmModule` + `AlarmReceiver`) sobre `AlarmManager`, porque o agendamento via JS puro não sobrevivia de forma confiável em background. Pontos importantes:

- **`AlarmStorage.java`** persiste os dados de cada alarme em `SharedPreferences`
- **`BootReceiver.java`** escuta `BOOT_COMPLETED` e `MY_PACKAGE_REPLACED` e reagenda tudo — sem isso, o `AlarmManager` perde todos os alarmes pendentes num reboot ou atualização do app, e a corrente de lembretes semanais morre para sempre
- **Ids dos alarmes**: `${reminderId}_${diaDaSemana}`, salvos em `reminders.notification_ids` — um por lembrete, para que vários lembretes do mesmo hábito não se sobrescrevam
- **Cancelamento**: sempre via `notificationService` (`cancelNotifications`, `cancelHabitNotifications`, `cancelAllNotifications`). O `expo-notifications` não enxerga os alarmes nativos; esses métodos cancelam os dois. Excluir um hábito cancela os alarmes e desativa seus lembretes
- **Adiar (snooze)**: alarme único de 10 min (`${habitId}_snooze`), que não é reagendado nem sobrevive a reboot
- **Próxima ocorrência**: depois de cada disparo (e no reboot), o horário é recalculado a partir do dia da semana e do horário do lembrete (`AlarmReceiver.nextWeeklyTrigger`), não "agora + 7 dias" — assim atrasos de Doze não se acumulam semana a semana
- **Botão "Feito" com o app fechado**: o `AlarmReceiver` não tem acesso ao Supabase (o React Native não está rodando), então grava a conclusão, com o horário do toque e o do lembrete, numa fila local (`PendingCompletionStorage.java`). **A conclusão é do dia do lembrete**, não do toque: a notificação de ontem, deixada na tela e tocada hoje, marca ontem (`notificationCompletionTime`, `utils/completionOps.ts`, com testes); o "Adiar" repassa o horário do lembrete original. Itens de versões antigas, sem o horário do lembrete, usam o do toque. Antes de mostrar um lembrete, o `AlarmReceiver` confere a fila (`PendingCompletionStorage.hasCompletionOnDay`): se o hábito já teve "Feito" nesse dia — ex.: no lembrete das 7h, com o app fechado —, o das 21h não aparece (só é reagendado para a semana seguinte). O JS a envia ao banco em `services/pendingCompletionService.ts` — ao abrir o app, ao voltar para o primeiro plano ou na hora, se o app estiver aberto (evento `PendingCompletionsChanged`) — e recalcula o streak. O envio é idempotente (não duplica se o dia já estiver concluído) e itens com falha de rede ficam para a próxima tentativa. Hábitos com meta numérica mostram "Registrar" em vez de "Feito": abre `habittracker://habits/<id>?action=register`, e a tela de detalhes já abre o modal de progresso de hoje (`hooks/useRegisterProgressAction.ts`)
- **Tocar na notificação** abre os detalhes do hábito pelo deep link `habittracker://habits/<id>`, roteado pelo Expo Router. O intent usa `FLAG_ACTIVITY_CLEAR_TASK`: com o processo do app morto mas a tarefa ainda nos recentes, o Android só traz a tarefa antiga para frente e descarta o link (`SINGLE_TOP` e `CLEAR_TOP` não resolvem). O custo é recriar a interface quando o app já está aberto
- **Sons**: no Android 8+ o som pertence ao canal, e um canal não muda de som depois de criado — por isso há um canal por som (`habits`, `habits-water`, `habits-bell`, `habits-chime`, `habits-silent`), criados pelo JS (`services/notificationService.ts`, também usados no preview) e, se ainda não existirem, pelo `AlarmReceiver`. Os `.wav` ficam em `assets/sounds/` e entram na build pelo `sounds` do plugin `expo-notifications` no `app.json`
- **Ressincronização ao abrir o app** (`services/reminderSyncService.ts`, chamado pelo `NotificationHandler` após a permissão): os alarmes vivem só no aparelho e se perdem ao reinstalar o app, limpar os dados ou trocar de celular, enquanto os lembretes continuam ativos no banco. A cada login/abertura, o app cancela os alarmes persistidos e reagenda os lembretes ativos dos hábitos ativos — o que também limpa órfãos (lembretes excluídos em outro aparelho, ids legados). Se a busca no banco falhar (ex.: offline), nada é alterado. Também roda depois de salvar a edição de um hábito, já que o nome e a meta numérica ("Feito" x "Registrar") vão gravados no alarme. Os alarmes nativos são só do Android; em todas as plataformas, a mesma rodada cancela no `expo-notifications` o que sobrou de hábitos fora de uso (`utils/orphanNotifications.ts`) — ex.: notificações de progresso de um hábito excluído que voltaram com o **backup automático do Android** (`allowBackup`, ligado), que restaura os agendamentos do `expo-notifications` ao reinstalar o app — e, no Android, lembretes legados do `expo-notifications` de antes dos alarmes nativos
- **Hábito já feito hoje não é lembrado de novo hoje, nem hábito com a meta semanal batida no resto da semana** (`services/todayReminderService.ts`, regras em `utils/reminderSchedule.ts`, `reminderSkipUntil`): feito hoje, o alarme de hoje vai para o mesmo dia da semana seguinte e as notificações de progresso de hoje saem; com a meta semanal batida (ex.: "3x por semana", ou "seg e qua" feito na segunda e na terça), o mesmo vale para todos os dias que faltam da semana (domingo a sábado). Desmarcar devolve o que ainda está por vir. Meta numérica só conta ao atingir o valor. Toda marcação (de qualquer dia da semana atual) passa pela fila de saída, que chama `onOpEnqueued`; o "Feito" da notificação, ao ser enviado, também conta. Funciona offline: cada ressincronização grava no aparelho um plano com os lembretes, as configurações de progresso, a meta semanal e os dias feitos na semana, e qualquer mudança neles (ou na lista de hábitos) chama `reminderSyncService.syncCurrentUser()` para o plano não ficar velho. A ressincronização também aplica as duas regras (banco + fila de saída). Limitação: com o app fechado, o "Feito" da notificação só pula os lembretes daquele dia; a meta semanal batida por ele passa a valer quando o app abre.
- **Notificações de progresso** (`progressNotificationScheduler.ts`): agendadas uma a uma para os próximos 7 dias (`PROGRESS_WINDOW_DAYS`), e não como repetição diária, para poder pular o dia concluído. A janela é renovada a cada abertura do app; sem abrir o app por uma semana, elas param. São canceladas pelo que está agendado no aparelho (`habitId` + `type: 'progress_check'`), não pelos ids do banco

Se mexer em qualquer coisa relacionada a alarmes/lembretes, teste os dois gatilhos (reboot real e reinstalação do app), não só o agendamento inicial.

### Criar hábitos na home

Não há botão flutuante: depois de montar a lista, criar hábito é raro, e o botão cobria o último card. A criação fica em dois lugares:

- **"Novo hábito" como última linha da lista** (`AddHabitRow`, rodapé do `DraggableHabitList`, fora do arrastar). No primeiro uso, com a lista vazia, a mesma linha aparece em destaque e no mesmo lugar, para o usuário aprender onde fica.
- **"+" no cabeçalho**, ao lado das estatísticas, como atalho quando a lista é longa (só aparece com algum hábito criado).

### Ordem dos hábitos

Segurar um card na home e arrastar muda a ordem (`components/habits/DraggableHabitList.tsx`, contas em `utils/dragOrder.ts`, com testes):

- **O arrasto roda na thread de UI** (Reanimated): o card acompanha o dedo sem passar pelo React a cada quadro, os outros deslizam para abrir espaço onde ele vai cair e a lista rola sozinha perto do topo/fundo. O React só é avisado no começo (trava a rolagem manual), a cada troca de posição (vibração) e no fim (grava a ordem). As posições saem do topo da lista + alturas dos cards na ordem desenhada, e não do `y` medido de cada card, que pode chegar atrasado depois de uma reordenação.
- **Um gesto só por card**: `Gesture.Pan().activateAfterLongPress(350)` — o mesmo toque que segurou já arrasta. Mexer o dedo antes disso cancela o gesto e deixa a lista rolar ou a semana trocar (deslize horizontal).
- **TalkBack**: o leitor de tela não arrasta, então o card tem as ações "Mover para cima" / "Mover para baixo" (anunciando a posição nova).
- **Dica única** (`ReorderHint`, `useReorderHint`): com dois hábitos ou mais, um aviso "Segure um hábito e arraste para mudar a ordem" aparece até ser dispensado ou até a primeira reordenação.
- A lista é um `ScrollView` (não `FlatList`): com poucas dezenas de hábitos, virtualizar não compensa, e todos os cards precisam estar medidos para as contas do arrasto.

A ordem fica no banco (`habits.sort_order`, menor = mais acima), então acompanha a conta em outro aparelho, sobrevive à reinstalação e entra no backup.

- As regras ficam em `utils/habitOrder.ts` (com testes): hábitos sem `sort_order` vêm depois dos ordenados, do mais antigo para o mais novo; hábito novo entra no fim, junto do "Novo hábito". O `useHabits` já entrega a lista nessa ordem, para todas as telas.
- A ordem é gravada inteira numa chamada só (função `set_habit_order` no banco, que numera os ids de 1 em diante). Funciona offline: `services/habitOrderService.ts` guarda a ordem arrastada no aparelho até enviá-la (ao abrir o app, ao voltar para o primeiro plano e ao reconectar), e as buscas a aplicam por cima do banco enquanto ela estiver pendente.
- Versões antigas guardavam a ordem só no aparelho (chave `habit_order`). Na primeira busca, se nenhum hábito tem ordem no banco, essa ordem local é enviada uma vez e a chave é apagada.

### Frequência dos hábitos

Um hábito é diário, tem uma meta ("3x por semana", "10x por mês", "2x a cada 5 dias") ou tem dias específicos (ex.: segunda e quarta). **Dias específicos contam como meta semanal**: "segunda e quarta" é "2x por semana", e fazer na quinta e na sexta cumpre a semana igual. Os dias escolhidos são a sugestão: destaque no card da home, dias dos lembretes e das notificações de progresso, e quando o hábito aparece como pendente no resumo "Hoje".

- A regra fica num lugar só, `getFrequencyGoal` / `getWeeklyTarget` (`utils/habitHelpers.ts`, com testes), usada pelo heatmap do ano, pelo resumo "Hoje", pelo streak (o de meta semanal: dias feitos em semanas seguidas que bateram a meta) e pelas estatísticas e o calendário dos detalhes. Use essas funções em vez de olhar `frequency_days` ou `frequency_goal_*` direto.
- `shouldHabitAppearOnDate` diz só se o dia é um dos sugeridos (visual e agenda), não se o hábito "conta" naquele dia.

### Estatísticas do ano

O ícone de gráfico no cabeçalho da home abre `app/stats`: o ano em 12 mini-calendários (cabem na tela sem rolagem lateral), com a cor de cada dia indicando quanto dos hábitos programados foi feito, um filtro por hábito (inclusive arquivados), os totais do ano (conclusões, dias completos, aproveitamento) e o detalhe do dia tocado.

- As regras ficam em `computeYearHeatmap` (`utils/yearHeatmap.ts`, com testes): o hábito conta a partir do dia em que foi criado e até a véspera do arquivamento, todo dia nos diários; meta semanal ("3x por semana", ou dias específicos — ver "Frequência dos hábitos") conta só nos dias feitos, já que pode ser feita em qualquer dia; meta numérica só conta como feita ao atingir o valor. Hábitos excluídos ficam de fora.
- `useYearStats` busca o ano com `fetchAllRows`, guarda no cache offline (`year:<ano>`) e aplica por cima as marcações ainda na fila de saída.

### Funções de IA

Três funções usam IA, sempre sob demanda:

- **Análise com IA** (card no fim de `app/stats`): observações e sugestões sobre as últimas 8 semanas dos hábitos em uso. A última análise fica guardada no aparelho (cache offline, `ai_insights`) e aparece ao abrir a tela.
- **Análise com IA de um hábito** (card na tela de detalhes, fora dos arquivados): o mesmo, para um hábito só, com 12 semanas e a sequência atual e a melhor (`buildHabitInsightsPayload`, `useHabitAiInsights`). A última fica guardada por hábito (`ai_habit_insights:<id>`).
- **Descrever com IA** (no topo do formulário de criação): o usuário escreve o hábito com as próprias palavras ("ler 10 páginas toda noite, lembrete às 22h") e a IA preenche nome, tipo, frequência, meta numérica e lembretes. Nada é salvo antes de ele revisar e tocar em Salvar.

Como funciona:

- **A chave nunca vai para o app.** As chamadas passam pela Edge Function `supabase/functions/ai-assistant`, que identifica o usuário pelo token da sessão, chama o provedor de IA com um JSON schema (saídas estruturadas) e devolve a resposta e o nome do provedor (mostrado em "Gerada por ...").
- **Três provedores, escolhidos no servidor** (`supabase/functions/ai-assistant/providers.ts`), pelo segredo `AI_PROVIDER`:

  | `AI_PROVIDER`     | Chave               | Modelo padrão       | Observação                                                                                                                        |
  | ----------------- | ------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
  | `gemini` (padrão) | `GEMINI_API_KEY`    | `gemini-4-hydrogen` | Nível gratuito; nele o Google pode usar o conteúdo para melhorar os produtos. Limite do projeto, dividido entre todos os usuários |
  | `claude`          | `ANTHROPIC_API_KEY` | `claude-opus-5-5`   | Pago; com o fallback do servidor ligado (se recusar por engano, outro modelo responde na mesma chamada)                           |
  | `openai`          | `OPENAI_API_KEY`    | `gpt-6.2-astra`     | Pago (a API não tem nível gratuito); a conversa não fica guardada (`store: false`)                                                |

  O segredo opcional `AI_MODEL` troca o modelo do provedor. Trocar de provedor é só mudar os segredos: o app não muda (os avisos do app falam em "serviço de IA externo, por padrão o Google Gemini"). Se mudar o padrão, atualize esses avisos e a tela de Dados e Privacidade.

- **Cota diária por usuário**: 5 análises gerais, 10 por hábito e 20 preenchimentos por dia (fuso de São Paulo), na tabela `ai_usage` (migrations `20261202120000_ai_usage.sql` e `20261202180000_ai_habit_insights.sql`, que acrescenta `habit_insights` ao enum `ai_feature` — cada função nova precisa de um valor nele, antes do deploy). Só a função escreve nela (as funções SQL `consume_ai_quota` / `refund_ai_quota` só aceitam a chave de serviço); falha da IA devolve a vez. Os limites ficam em `DAILY_LIMITS`, na função.
- **A IA não recebe o histórico bruto**: `buildInsightsPayload` / `buildHabitInsightsPayload` (`utils/aiInsights.ts`, com testes) resume cada hábito por semana com as regras do app (meta semanal, meta numérica só conta ao atingir o valor, semana de domingo a sábado), e a IA só interpreta. Vão só nomes, tipos, frequências e números: nada de e-mail, nome do usuário ou ids.
- **O que volta é validado no app**: `parseInsightsResult` (mesmo arquivo, para as duas análises, que usam o mesmo formato de resposta) descarta itens malformados, e `normalizeHabitDraft` (`utils/aiHabitDraft.ts`, com testes) põe o rascunho dentro das regras do formulário (limites de tamanho, unidades conhecidas, horários válidos, até 5 lembretes). Os erros da função (`quota_exceeded`, `refused`, ...) viram mensagens em `utils/aiErrors.ts`.
- Exige conexão (`ensureOnline()` antes de chamar). A tela de Dados e Privacidade e os próprios cards avisam que os dados vão para um serviço de IA externo.

Configuração (uma vez): crie uma chave gratuita no Google AI Studio, cadastre-a no Supabase e suba a função:

```bash
npx supabase secrets set GEMINI_API_KEY=<chave> --project-ref <ref>
npx supabase functions deploy ai-assistant --project-ref <ref> --use-api
```

Para usar o Claude ou o GPT: `npx supabase secrets set AI_PROVIDER=claude ANTHROPIC_API_KEY=<chave> --project-ref <ref>` (ou `AI_PROVIDER=openai OPENAI_API_KEY=<chave>`); para voltar ao Gemini, `npx supabase secrets unset AI_PROVIDER --project-ref <ref>`. Sem a chave do provedor escolhido, a função responde `not_configured` e o app avisa que a IA não está configurada.

### Arquivar hábitos

No menu ⋯ dos detalhes, **Arquivar** tira o hábito da home e para os lembretes sem apagar nada; **Perfil → Hábitos arquivados** lista os arquivados, que abrem os detalhes (histórico completo, marcações permitidas) e podem ser restaurados. É diferente de **Excluir**, que desativa o hábito (`is_active = false`) e não tem volta pelo app.

- Coluna `habits.archived_at` (migration `20261112164950_habit_archiving.sql`). Hábito "em uso" = `is_active and archived_at is null`.
- Arquivar (`services/habitArchiveService.ts`) cancela os alarmes e as notificações de progresso, mas deixa os lembretes ativos no banco: a ressincronização ignora hábitos arquivados e, ao restaurar, reagenda tudo como estava. Restaurar também recalcula o streak (enquanto arquivado, os dias perdidos não o zeram).
- O backup leva o `archived_at`: um hábito arquivado continua arquivado ao ser importado (backups antigos, sem o campo, vêm não arquivados).
- `HABITS_CHANGED_EVENT` (`services/habitEvents.ts`) avisa as outras instâncias do `useHabits` quando a lista muda — antes, a home só mostrava um hábito novo, excluído ou arquivado depois de puxar para atualizar.

### Backup e exportação

Em Dados e Privacidade (`DataTransferCard`, `services/dataTransferService.ts`):

- **Exportar backup** gera um JSON (`format: "my-habits-tracker/backup"`, `version`) com hábitos ativos (inclusive arquivados), conclusões e lembretes — **sem ids do banco**, para poder ser importado em qualquer conta. Ao mudar o formato, suba `BACKUP_VERSION` e mantenha a leitura das versões anteriores em `parseBackup`.
- **Exportar histórico** gera um CSV (`;`, com BOM, para o Excel em pt-BR) com uma linha por conclusão. Não é reimportável.
- **Importar** valida o arquivo (hábitos inválidos são pulados e contados), mostra um resumo e **mescla por nome**: hábito com o mesmo nome de um existente recebe só os dias que faltam e os lembretes de horários que ainda não tem (até 5). Depois recalcula streaks e ressincroniza os alarmes. É idempotente: importar o mesmo arquivo de novo — inclusive para completar uma importação que falhou no meio — não duplica nada.
- Arquivos: `expo-file-system` (grava no cache), `expo-sharing` (compartilhar) e `expo-document-picker` (escolher o arquivo). As consultas são paginadas (limite de 1000 linhas do Supabase).

### Exclusão de conta

A exclusão roda na Edge Function `supabase/functions/delete-account` — remover o usuário do Supabase Auth exige a chave de serviço, que não pode ir para o app. Ela identifica o usuário pelo token da sessão, apaga os dados de todas as tabelas, o avatar (`avatars/<id>/`) e, por último, o usuário do Auth (se algo falhar no meio, dá para tentar de novo). Só depois que ela confirma, o app (`services/accountDeletionService.ts`) cancela os alarmes do aparelho, limpa o AsyncStorage e descarta a sessão.

Ao criar uma tabela nova com dados do usuário, inclua-a na função (a `ai_usage` já está). Deploy (fica fora do `tsc` do app, que não entende os imports do Deno):

```bash
npx supabase functions deploy delete-account --project-ref <ref> --use-api
```

## Problemas conhecidos

- **Export Web quebrado**: `eas update` sem `--platform android` falha, porque o cliente Supabase acessa `AsyncStorage`/`window` durante a renderização estática (SSR) do `expo-router`, e `window` não existe em Node. Não afeta Android/iOS.
- **Ícone de notificação precisa ser monocromático**: silhueta branca sobre transparente — o Android ignora cor em ícones de notificação e usa o alpha channel para desenhar. Um ícone colorido vira um quadrado genérico na barra de status. O `AlarmReceiver` usa o drawable `notification_icon`, gerado pelo plugin do `expo-notifications` a partir de `assets/images/notification-icon.png`.
- **Otimização de bateria de fabricante** (Samsung, Xiaomi, Huawei...) pode encerrar o app e atrasar ou cancelar alarmes mesmo com o `BootReceiver` funcionando, e não tem API para o app verificar. A seção "Lembretes confiáveis" em Configurações → Notificações (`ReminderReliabilityCard`, `services/reminderReliabilityService.ts`) mostra se o app está fora da otimização de bateria do Android e se tem a permissão de alarmes exatos, abre as telas do sistema e dá o caminho específico do fabricante; um aviso único aparece depois do primeiro lembrete criado. De propósito, o app **não** usa `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`: ele exige a permissão `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, restrita pela Play Store.

## Pendências conhecidas

- **Validação manual no aparelho** das seções pendentes do [docs/manual-testing.md](docs/manual-testing.md) — em especial as de 19 a 29/11/2026 (seções 21–29), que dependem da build de produção de 27/11 (mudanças nativas do "Feito"): até ela estar instalada, nenhum `eas update` posterior chega ao aparelho
- **Roteiro de melhorias** — próximas melhorias (não lembrar com a meta semanal batida, análise com IA por hábito) e as que ainda estão em decisão (monitoramento de erros, testes com Maestro, widget, disparo manual do CI, regras do React Compiler no lint): ver [docs/roadmap.md](docs/roadmap.md)

## Antes de publicar na Play Store

O app hoje é um projeto de portfólio, sem publicação prevista. Se isso mudar, resolva antes:

- **`USE_EXACT_ALARM`** (declarada no `app.json`): a Play Store restringe essa permissão a apps de despertador/agenda e pode recusar a publicação. Remova-a e mantenha só a `SCHEDULE_EXACT_ALARM` (a seção "Lembretes confiáveis" já trata o caso de o usuário revogá-la).
- **Permissões que vêm de dependências** e o app não usa: `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`. Descubra a origem no manifesto gerado e bloqueie-as (`android.blockedPermissions` no `app.json`), justificando na "Segurança dos dados" o que ficar.
- **Link web para pedido de exclusão de conta**: o Play Console exige uma página onde o usuário peça a exclusão sem o app (a exclusão pelo app já existe — ver "Exclusão de conta").
- **Política de privacidade** publicada e o formulário de "Segurança dos dados" preenchido (dados coletados: e-mail, nome, avatar, hábitos).
- **Rodar o roteiro de [docs/manual-testing.md](docs/manual-testing.md)** numa build de produção.

## Contribuindo

- Branches: `refactor/`, `fix/`, `feat/` como prefixo (ex: `refactor/habit-details-screen`)
- Commits seguem o padrão `tipo: descrição curta` (`feat`, `fix`, `refactor`, `chore`) com corpo explicando o _porquê_, não só o _o quê_ — especialmente quando a mudança corrige um bug real, não só reorganiza código
- Antes de abrir PR com mudanças nativas (`plugins/`, `app.json`), rode `npx expo prebuild --clean` e confirme que builda
