# Roteiro de testes manuais pendentes

Testes que ainda precisam ser feitos no aparelho (não há testes automatizados de interface, notificações nem código nativo). As seções 1–20 são das correções de 11–12/11/2026; as 21–29, das mudanças de 19 a 27/11/2026, e precisam da build de produção de 27/11 (as seções 27 e 28 são nativas; as outras chegam por `eas update`, mas só a essa build); a 30, das funções de IA (02/12/2026); a 31, da correção da fila de marcações, e a 32, da refatoração dos formulários de hábito (ambas de 02/12/2026); a 33, da atualização para a SDK 58, que exige build nova, a 34, dos lembretes pulados com a meta semanal batida, e a 35, da análise com IA por hábito (ambas só chegam a essa build). Marque cada item ao concluir e remova a seção quando estiver toda validada.

Já validado no Galaxy S23 nessa época: alarmes (desativar/editar/excluir lembrete, vários lembretes por hábito, frequência, "Adiar"), ressincronização ao reinstalar/offline/lembrete iminente, ícone, toque na notificação, "Feito" com o app fechado e aberto, "Registrar", sons Sino e Gota d'água, horário sem deriva, reboot e nome atualizado após editar.

## Preparação

- Teste a partir de uma build da `main` (`npx expo run:android --variant release --no-bundler` ou `eas build --profile preview`) — ver o README sobre build local no Windows.
- Para a exclusão de conta, use uma **conta descartável** (ex.: outra conta Google). Nunca a sua.

## 1. Versão publicada contra o banco novo — prioritário

A migration `20261111202805_tighten_schema_and_cleanup.sql` já está aplicada em produção. Confirme na **versão atualmente publicada** do app (antes da build nova):

- [ ] Criar hábito sem meta, com meta numérica e com meta semanal (ex.: 3x por semana)
- [ ] Editar um hábito (frequência, meta, cor)
- [ ] Marcar e desmarcar dias na home e nos detalhes
- [ ] Configurar notificações de progresso de um hábito com meta
- [ ] Editar o perfil (nome e avatar)

Repita os mesmos itens na build nova.

## 2. Exclusão de conta (conta descartável)

- [ ] Na conta de teste, criar: hábito com meta, lembrete, algumas conclusões, notificações de progresso e avatar
- [ ] Configurações → Privacidade → excluir a conta: aparece "Conta Excluída" e volta ao login
- [ ] No painel do Supabase: o usuário sumiu de **Authentication → Users** e a pasta dele sumiu de **Storage → avatars**
- [ ] Nenhum lembrete da conta de teste dispara depois
- [ ] Entrar de novo com a mesma conta: começa do zero, sem hábitos
- [ ] Sem internet, tentar excluir: aparece erro e nada é apagado (a conta continua funcionando)

## 3. Notificações

- [ ] **"Feito" offline**: com o app fechado e em modo avião, tocar em "Feito"; ao abrir o app ainda offline, o hábito **não** aparece concluído; desativar o modo avião e voltar ao app → aparece concluído
- [ ] Sons **Carrilhão** e **Silencioso** (celular no modo com som; o silencioso não toca nada)
- [ ] Preview do som nas configurações toca o som escolhido

## 4. Home e conclusões (correções só de JS, nunca validadas no aparelho)

- [ ] Marcar 3–4 dias passados bem rápido e logo em seguida marcar hoje: nenhum dia pisca ou some
- [ ] Marcar um dia passado e puxar para atualizar na hora: continua marcado
- [ ] Trocar de semana várias vezes rápido: a semana exibida bate com o cabeçalho
- [ ] Desmarcar um dia passado, trocar de semana e voltar: continua desmarcado
- [ ] Sem internet, marcar e desmarcar um dia passado: a UI reverte e mostra erro
- [ ] Sem internet, editar o valor de um dia com meta no calendário dos detalhes: o valor antigo volta
- [ ] Virada do dia com o app aberto (ou mudando o horário do celular): o hábito de ontem deixa de aparecer como feito hoje, e tocar marca o dia novo
- [ ] Virada de sábado para domingo com a home aberta na semana atual: passa para a semana nova

## 5. Detalhes do hábito

- [ ] Marcar um hábito depois das 21h: aparece no dia certo no calendário, nas estatísticas e nos gráficos dos detalhes (igual à home)
- [ ] Gráfico de consistência: conclusões de domingo contam na semana certa

## 6. Atualização para quem já usa o app (build de produção)

Instale a build nova **por cima** da versão publicada (sem desinstalar), num aparelho com lembretes já configurados:

- [ ] Os lembretes continuam disparando sem abrir o app
- [ ] Depois de abrir o app uma vez, os lembretes tocam com o som escolhido e mostram "Feito"/"Registrar" conforme o hábito

## 7. Perfil

- [ ] Upload de avatar e edição de perfil de ponta a ponta

## 8. Card semanal e recorde de streak

- [ ] Hábito com meta semanal (ex.: "3x por semana"): o card da home mostra **x/3** e a barra fica verde ao chegar a 3; com 4 conclusões mostra **4/3** e a barra não passa da borda
- [ ] Hábitos sem meta continuam **x/7** (diários) e **x/(nº de dias)** (dias específicos)
- [ ] Recorde: num hábito diário, marcar dias seguidos até passar o recorde (confira nos detalhes) e desmarcar o último → o recorde volta ao valor anterior
- [ ] Recorde de um hábito com meta semanal continua correto (não cai para zero)
- [ ] Recordes podem cair uma vez para o valor real ao abrir a home (os antigos podiam estar inflados) — confira se os valores fazem sentido
- [ ] Detalhes de um hábito com dias específicos: os dias aparecem em ordem (Seg, Qua, Sex) e a edição mostra os mesmos dias marcados

## 9. Lembretes confiáveis (bateria e alarmes exatos)

- [ ] Configurações → Notificações mostra a seção "Lembretes confiáveis" com o estado de "Otimização de bateria" e "Alarmes e lembretes"
- [ ] Com o app otimizado, "Ajustar" da bateria abre a tela do sistema; ao marcar "Não otimizar"/"Sem restrições" e voltar, a linha fica verde sem reabrir a tela
- [ ] Revogar "Alarmes e lembretes" do app nas configurações do Android: a linha fica amarela, e "Ajustar" abre direto a página do app
- [ ] Em Samsung/Xiaomi, aparece a dica com o caminho do fabricante
- [ ] Com algo a ajustar, criar o primeiro lembrete (pelo modal e pela criação de hábito) mostra o aviso "Garanta seus lembretes" uma única vez; "Ajustar" leva à seção
- [ ] Com tudo liberado, o aviso não aparece

## 10. Marcações offline (fila de saída)

- [ ] Online: marcar/desmarcar hoje e dias passados (home e detalhes) continua instantâneo e persiste ao reabrir o app
- [ ] Hábito com meta: registrar valor hoje (somar e substituir) e num dia passado; o modal mostra o valor **do dia escolhido**
- [ ] Com o app aberto, ativar o modo avião e marcar/desmarcar alguns dias: nada reverte nem mostra erro
- [ ] Ainda offline, marcar e desmarcar o mesmo dia: ao reconectar, o dia fica desmarcado (só a última vale)
- [ ] Desativar o modo avião e voltar ao app (sair e entrar): as marcações aparecem no banco (puxar para atualizar / reabrir) e os streaks se atualizam
- [ ] Marcar offline, **fechar o app** (recentes), religar a rede e abrir: a home se atualiza sozinha com as marcações enviadas
- [ ] Marcar hoje offline às 23:5x e enviar depois da meia-noite: a conclusão fica no dia em que foi marcada
- [ ] Excluir um hábito em outro aparelho com uma marcação dele pendente: ao enviar, a marcação é descartada sem travar as demais

## 11. Abrir o app offline (cache de leitura)

- [ ] Com o app usado online antes, fechar o app, ativar o modo avião e abrir: entra direto na home (sem ir para o login), com hábitos, semana atual, streaks, nome e avatar
- [ ] Mesmo teste mais de 1 hora depois do último uso online (token expirado): continua entrando sem login
- [ ] Offline, abrir os detalhes de um hábito já visto: abre com calendário e estatísticas; um hábito nunca aberto mostra a tela de erro
- [ ] Offline, marcar/desmarcar dias, fechar e reabrir o app ainda offline: as marcações continuam na tela
- [ ] Religar a rede e voltar ao app: as marcações vão para o banco e a tela se atualiza
- [ ] Offline, tentar criar, editar e excluir um hábito: aparece "Sem conexão. Esta ação precisa de internet..."
- [ ] Sair da conta e entrar com outra: nada da conta anterior aparece

## 12. Reconexão, indicador e ações que exigem internet (build nova: NetInfo é nativo)

- [ ] Modo avião: a faixa "Sem conexão · suas marcações ficam salvas no aparelho" aparece na home; ao marcar, vira "Sem conexão · 1 alteração aguardando envio" (o número acompanha)
- [ ] Desativar o modo avião **com o app aberto**: a faixa mostra "Enviando..." e some sozinha, sem sair do app; as marcações chegam ao banco
- [ ] Abrir o app offline e depois reconectar: os lembretes são ressincronizados (log `Lembretes ressincronizados` após `Conexao restabelecida`)
- [ ] Offline, tentar: criar/editar/excluir hábito, criar/editar/ativar/excluir lembrete, editar nome, trocar avatar, mudar notificações de progresso e excluir conta → em todos aparece "Sem conexão" antes de qualquer outra coisa, e nada muda
- [ ] Wi-Fi conectado mas sem internet (ex.: roteador sem link): o app também se considera offline

## 13. Backup e exportação (build nova: módulos de arquivo são nativos)

- [ ] Dados e Privacidade → Exportar backup: abre o compartilhamento com `habitos-backup-AAAA-MM-DD.json`; salvar no Drive/Arquivos funciona
- [ ] Exportar histórico: o CSV abre no Excel/Sheets com colunas separadas e acentos corretos
- [ ] Importar o backup na **mesma conta**: o resumo mostra 0 novos e N já existentes; ao confirmar, nada é duplicado (0 conclusões adicionadas)
- [ ] Importar numa **conta descartável** vazia: hábitos, conclusões e lembretes aparecem; os lembretes tocam no horário; os streaks estão corretos
- [ ] Importar um arquivo qualquer (não-backup): aparece "Arquivo inválido" e nada muda
- [ ] Offline, tocar em exportar/importar: aparece "Sem conexão"
- [ ] Histórico grande (mais de 1000 conclusões no total): exporta tudo (confira a contagem de linhas do CSV)
- [ ] Depois de importar, a home já mostra os hábitos novos sem precisar puxar para atualizar

## 14. Correções rápidas da revisão

- [ ] Home: a data aparece como "Quarta-feira, 11 de novembro" (só a primeira letra maiúscula) e o navegador de semanas como "8 - 14 de nov" / "29 nov - 5 dez"
- [ ] Home carrega a semana normalmente (a consulta foi enxugada), inclusive aberta offline pelo cache
- [ ] Detalhes e streaks de um hábito continuam corretos (agora paginados)
- [ ] Em build de produção, abrir `habittracker://debug/notifications` (ex.: `adb shell am start -a android.intent.action.VIEW -d "habittracker://debug/notifications"`) leva à home, não à tela de debug

## 15. Limpeza do template e lint

- [ ] Abrir um link inexistente (ex.: `adb shell am start -a android.intent.action.VIEW -d "habittracker://nao-existe"`): aparece "Página não encontrada" em português, no tema do app, e "Voltar para o início" leva à home
- [ ] Arrastar hábitos para reordenar na home continua funcionando (houve limpeza no `DraggableHabitList`)
- [ ] Confete ao concluir um hábito continua aparecendo (houve limpeza no `Confetti`)

## 16. Revisão das dependências de efeitos (hooks)

- [ ] A home, os detalhes, o perfil e as configurações de notificação carregam normalmente; puxar para atualizar funciona
- [ ] Abrir o app offline e reconectar: a home se atualiza sozinha (a busca depende da renovação do token)
- [ ] Os toasts ("Completado!", "Hábito desmarcado", erros) somem sozinhos depois de ~3 s, inclusive marcando outros dias enquanto um toast está na tela
- [ ] Confete: as peças caem sem "pular" de posição, mesmo com o toast aparecendo junto
- [ ] Modal de progresso (meta numérica): abre com o valor atual; enquanto digita, o valor não é apagado (ex.: com marcações offline sendo enviadas ao reconectar)
- [ ] Modal de progresso: o teclado abre sozinho e o primeiro dígito digitado fica no campo (sem valor ainda, digitar "25" mostra 25); com valor já registrado, ele vem selecionado e digitar substitui; na home e nos detalhes
- [ ] Tema "Automático": trocar o tema do sistema muda o app na hora
- [ ] Reordenar hábitos, criar um hábito novo e reabrir o app: a ordem é mantida e o novo aparece no fim
- [ ] Login com Google e logout/login com e-mail continuam funcionando (o redirecionamento do layout ganhou o `router` nas dependências)

## 17. Resumo do dia e celebração

- [ ] Home na semana atual: aparece "X de Y hoje" com barra; marcar um hábito avança na hora (inclusive offline)
- [ ] Hábito de dias específicos fora do dia não entra na conta; hábito "3x por semana" sai da conta depois de bater a meta da semana (e volta na semana seguinte)
- [ ] Hábito com meta numérica só conta como feito ao atingir o valor
- [ ] Ao concluir o último hábito do dia: "Tudo feito hoje!" e confete; marcar os outros hábitos **não** solta confete
- [ ] Abrir o app com o dia já completo: mostra "Tudo feito hoje!" sem confete
- [ ] Navegar para outra semana: o resumo some; voltar para a atual: reaparece
- [ ] Marcar hoje um hábito diário feito ontem: toast "Completado! · N dias seguidos" com N = streak anterior + 1 (também offline); sem ontem, só "Completado!"
- [ ] Hábito de dias específicos (ex.: seg/qua/sex) feito no dia programado anterior: o toast soma o streak
- [ ] Meta numérica: o "N dias seguidos" só aparece no registro que atinge a meta; hábito "3x por semana" não mostra
- [ ] Ao alcançar 7 dias seguidos (ex.: hábito com 6 dias, marcar hoje): confete mesmo sem o dia completo

## 18. Hábitos negativos e acessibilidade

- [ ] Hábito negativo na home: etiqueta "EVITAR" ao lado do nome; dia marcado fica **verde** com escudo; marcar hoje mostra "Evitado hoje!"
- [ ] Criação de hábito: a opção "Negativo" explica "Marque os dias em que evitou"; o indicador do tipo explica que cada dia evitado conta no streak
- [ ] Com o **TalkBack** ligado (Configurações → Acessibilidade), na home: tocar num dia anuncia, por exemplo, "hoje, quarta-feira, 11 de novembro, não feito, toque para marcar"; num hábito com meta, "60% da meta"; num negativo, "evitado"
- [ ] Com o TalkBack, o nome do hábito anuncia "X de Y nesta semana, N dias seguidos" e o resumo do dia "3 de 5 hábitos feitos hoje"
- [ ] Com o TalkBack, no calendário dos detalhes os dias também são anunciados com o estado

## 19. Arquivar hábitos

Pré-requisito: migration `20261112164950_habit_archiving.sql` aplicada.

- [ ] Criar um hábito: ele aparece na home ao voltar, **sem** puxar para atualizar; excluir um hábito: some da home ao voltar
- [ ] Detalhes → ⋯ → **Arquivar**: confirmação explica que o histórico fica guardado; ao confirmar, volta para a home e o hábito sumiu (e saiu do "X de Y hoje")
- [ ] Hábito arquivado com lembrete: o lembrete **não** toca; abrir o app de novo (ressincronização) também não o reagenda
- [ ] Perfil → **Hábitos arquivados**: o hábito aparece com a data; sem arquivados, aparece a explicação de como arquivar
- [ ] Tocar no arquivado abre os detalhes com a faixa "Arquivado em ..." e o botão Restaurar; sem o botão de Notificações; o menu ⋯ mostra Restaurar e Excluir (sem Editar)
- [ ] **Restaurar** (na lista ou nos detalhes): toast, o hábito volta à home, o lembrete volta a tocar no horário e o streak considera os dias perdidos enquanto estava arquivado
- [ ] Hábito com meta numérica e notificações de progresso: param ao arquivar e voltam ao restaurar
- [ ] Sem internet: arquivar e restaurar avisam que precisam de conexão
- [ ] Exportar backup com um hábito arquivado e importar em outra conta: ele chega arquivado
- [ ] Notificação de um hábito já na tela antes de arquivar: tocar em "Feito" não registra nada

## 20. Estatísticas do ano

- [ ] Home: o ícone de gráfico ao lado do avatar abre "Estatísticas"; voltar retorna à home
- [ ] O ano atual aparece em 12 mini-calendários alinhados pelo dia da semana; hoje tem contorno; dias futuros ficam apagados; nada de rolagem lateral (testar também com fonte grande)
- [ ] A cor dos dias acompanha o que foi feito (verde cheio = tudo feito); dias antes da criação do hábito ficam cinza
- [ ] Tocar num dia mostra "quarta-feira, 11 de novembro: 2 de 3 hábitos"; tocar de novo desmarca
- [ ] Filtro por hábito: o mapa e os totais passam a ser só daquele hábito ("dias feitos"); hábitos arquivados aparecem com "(arquivado)"
- [ ] Hábito "3x por semana" não deixa os dias sem ele com cara de falha; hábito com meta numérica só pinta o dia ao atingir a meta
- [ ] Setas do ano: não passa do ano atual nem de antes do primeiro hábito
- [ ] Marcar algo offline e abrir as estatísticas: a marcação já aparece; abrir offline depois de ter aberto online mostra o último estado (sem erro)
- [ ] Tema escuro: as cores do mapa continuam legíveis
- [ ] Com o TalkBack: cada mês anuncia o aproveitamento e os dias completos ("novembro: 75% feito, 5 dias completos")

## 21. Notificações de hábitos excluídos

- [ ] Com a build nova instalada, abrir o app conectado: a notificação de progresso da "Água" excluída (8h, 15h e 21h) **não** dispara mais
- [ ] Excluir um hábito com meta numérica e notificações de progresso: nenhuma delas dispara depois, inclusive após fechar e abrir o app
- [ ] Hábito ativo com notificações de progresso: continuam disparando normalmente depois de abrir o app (a limpeza não as remove)
- [ ] Criar um hábito com notificações de progresso logo depois de abrir o app: elas continuam agendadas
- [ ] Desinstalar e reinstalar o app (o backup do Android restaura os agendamentos): ao entrar, só tocam lembretes e notificações de hábitos ativos

## 22. Criar hábitos na home

- [ ] Conta sem hábitos (ou excluir/arquivar todos): a home mostra "Comece pelo primeiro hábito" e o botão "Criar primeiro hábito" em destaque; sem "+" no cabeçalho
- [ ] Depois do primeiro hábito: o botão vira a linha tracejada "Novo hábito" logo abaixo dele, e o "+" aparece no cabeçalho
- [ ] Não há mais botão flutuante cobrindo o último card
- [ ] Com muitos hábitos, a linha "Novo hábito" fica no fim da lista (rolar até o fim) e o "+" do cabeçalho abre a criação
- [ ] Arrastar para reordenar continua funcionando; a linha "Novo hábito" não se move nem pode ser arrastada
- [ ] Cabeçalho em tela estreita e com fonte grande: o título, os dois ícones e o avatar cabem sem sobrepor
- [ ] Tema escuro: a borda tracejada continua visível
- [ ] Com o TalkBack: "Novo hábito, botão" (e "Criar o primeiro hábito, botão" na lista vazia)

## 23. Hábito já feito não é lembrado de novo no dia

Use um hábito com lembrete daqui a alguns minutos (ex.: daqui a 5 min). Com o aparelho conectado, dá para conferir o horário agendado pelo `adb shell dumpsys alarm`.

- [ ] Marcar o hábito hoje (home) antes do horário: o lembrete **não** toca hoje; no mesmo dia da semana seguinte, continua agendado
- [ ] Desmarcar antes do horário: o lembrete volta a tocar hoje
- [ ] Marcar pelos detalhes (calendário, dia de hoje): mesmo comportamento
- [ ] Offline (modo avião): marcar hoje também pula o lembrete de hoje
- [ ] Hábito com meta numérica: registrar um valor abaixo da meta **não** pula; atingir a meta pula o lembrete e as notificações de progresso do resto do dia
- [ ] Notificações de progresso (8h/15h/21h): depois de atingir a meta, as de hoje não chegam; amanhã voltam normalmente
- [ ] Dois lembretes no mesmo dia (ex.: 2 horários): tocar "Feito" no primeiro, com o app **aberto, em segundo plano ou fechado**: o segundo não toca (com o app fechado, isso exige a build com a seção 28)
- [ ] Marcar hoje e reiniciar o aparelho: o lembrete de hoje continua pulado
- [ ] Marcar hoje em outro aparelho (ou no banco) e abrir o app: o lembrete de hoje é pulado na ressincronização
- [ ] Ficar alguns dias sem marcar: lembretes e notificações de progresso continuam tocando todo dia
- [ ] Criar/editar/excluir um lembrete e depois marcar o hábito: só o lembrete atual é afetado (nenhum lembrete apagado volta)

## 24. Ordem dos hábitos no banco

Antes de testar, rode a migration `20261119120000_habit_sort_order.sql` no Supabase.

- [ ] Primeira abertura depois da atualização: a ordem que já estava no aparelho é mantida (e passa a valer no banco: a coluna `sort_order` dos hábitos fica preenchida)
- [ ] Reordenar e puxar para atualizar: a ordem não volta para a anterior
- [ ] Reordenar e abrir as estatísticas/detalhes e voltar: a ordem continua
- [ ] Criar um hábito novo: ele aparece no fim da lista, logo acima de "Novo hábito"
- [ ] Offline (modo avião): reordenar, fechar e reabrir o app ainda offline — a ordem nova continua; ao reconectar, ela chega ao banco
- [ ] Reordenar duas vezes seguidas, rápido: vale a última ordem (no app e no banco)
- [ ] Arquivar e restaurar um hábito: ele volta para uma posição coerente (a que tinha, ou o fim)
- [ ] Exportar o backup, importar em outra conta vazia: os hábitos vêm na mesma ordem
- [ ] Sair e entrar com outra conta no mesmo aparelho: a ordem de uma conta não afeta a outra

## 25. Arrastar para reordenar

Teste com pelo menos uns 8 hábitos (para a lista passar da altura da tela).

- [ ] Segurar um card (~0,4 s): vibra, o card "levanta" e já acompanha o dedo, **sem soltar e tocar de novo**
- [ ] Ao arrastar, os outros cards deslizam para abrir espaço; cada troca de posição vibra de leve
- [ ] Soltar: o card desliza até o lugar e a ordem fica (sem "piscar" nem pular para a posição antiga)
- [ ] Soltar no mesmo lugar: volta suave, nada muda
- [ ] Várias reordenações seguidas (o mesmo card e cards diferentes, para cima e para baixo, inclusive logo depois de soltar o anterior): cada card fica exatamente onde foi solto, e a ordem continua igual depois de puxar para atualizar e de reabrir o app
- [ ] Levar o card até perto do fundo (ou do topo) da tela: a lista rola sozinha, mais rápido quanto mais perto da borda; dá para levar o primeiro hábito até o último lugar
- [ ] O arrasto é fluido mesmo com a lista cheia (sem engasgos)
- [ ] Rolar a lista normalmente, tocar num dia, tocar no nome (abre os detalhes) e deslizar a semana para os lados continuam funcionando — nenhum deles começa um arrasto
- [ ] Puxar para atualizar continua funcionando (fora do arrasto)
- [ ] "Novo hábito" e o cabeçalho (data, resumo do dia, semana) não se movem nem podem ser arrastados
- [ ] Tema escuro: o card arrastado continua legível
- [ ] TalkBack: no nome de um hábito, o menu de ações (deslizar para cima e depois para a direita, ou toque com três dedos) tem "Mover para cima" / "Mover para baixo"; ao usar, anuncia "… movido para a posição N de M". O primeiro não tem "Mover para cima"; o último não tem "Mover para baixo"
- [ ] Dica: com 2 hábitos ou mais aparece "Segure um hábito e arraste para mudar a ordem"; some ao tocar "Entendi" ou ao reordenar, e não volta ao reabrir o app. Com 1 hábito não aparece

## 26. Dias específicos contam como meta semanal

Use um hábito com dias específicos, ex.: segunda e quarta (= 2x por semana).

- [ ] Detalhes: a frequência aparece como "Seg, Qua · 2x por semana"; no formulário, a prévia diz "2 vezes por semana, de preferência nos dias escolhidos (feito em outro dia também conta)"
- [ ] Marcar na quinta e na sexta (dias passados, pela home ou pelo calendário): o card mostra 2/2, e a semana conta como cumprida
- [ ] Estatísticas do ano: quinta e sexta aparecem como feitas; segunda e quarta não feitas não aparecem como falha
- [ ] Calendário dos detalhes: quinta e sexta aparecem marcadas (antes, conclusão fora dos dias escolhidos nem aparecia); "x/y vezes" do mês conta essas conclusões
- [ ] Streak: semanas seguidas com 2 conclusões, em quaisquer dias, mantêm a sequência; uma semana com só 1 quebra
- [ ] Resumo "Hoje": numa segunda sem nada feito na semana, o hábito conta como pendente; numa terça (fora dos dias), não conta — mas se marcar hoje, conta como feito; com 2 conclusões na semana, não cobra mais na quarta
- [ ] O card continua destacado só nos dias escolhidos, e os lembretes continuam tocando só neles
- [ ] Hábito diário e hábito "3x por semana" continuam como antes

## 27. "Feito" marca o dia do lembrete

Mudança nativa: só vale numa build nova (não chega por `eas update`). Use um hábito sem meta numérica, com lembrete.

- [ ] Lembrete de hoje, tocar "Feito" hoje (app fechado): marca hoje, com a hora do toque
- [ ] Deixar o lembrete na tela e tocar "Feito" **no dia seguinte** (app fechado): marca o dia do lembrete (ontem), e **não** hoje; o lembrete de hoje continua tocando normalmente
- [ ] Mesmo teste com o app aberto ou em segundo plano
- [ ] Tocar "Adiar" perto da meia-noite (ex.: 23:55) e "Feito" na notificação adiada depois da meia-noite: marca o dia do lembrete original
- [ ] Se o dia do lembrete já estava marcado, o "Feito" não cria uma segunda conclusão
- [ ] Atualizando de uma build antiga com um "Feito" ainda na fila: ele é enviado no dia do toque (o item antigo não tem o horário do lembrete)

## 28. Lembrete pulado depois de um "Feito" com o app fechado

Mudança nativa: só vale numa build nova. Use um hábito sem meta numérica com dois lembretes no mesmo dia, ex.: daqui a 3 e daqui a 8 minutos.

- [ ] Feche o app (tire dos recentes). Quando o primeiro tocar, toque "Feito" **sem abrir o app**: o segundo **não** aparece
- [ ] Na semana seguinte (ou conferindo pelo `adb shell dumpsys alarm`), o segundo lembrete continua agendado
- [ ] Sem "Feito" no primeiro (ignorar ou dispensar a notificação): o segundo toca normalmente
- [ ] "Feito" na notificação de ontem tocado hoje (seção 27): **não** silencia os lembretes de hoje
- [ ] "Adiar" no primeiro e "Feito" na notificação adiada: o segundo não aparece
- [ ] Outro hábito com lembrete no mesmo horário não é afetado

## 29. Atualização ao voltar para o app

- [ ] Com o app em segundo plano, marque um hábito em outro aparelho (ou no banco). Volte ao app **depois de 5 min**: a marcação aparece sozinha, sem puxar para atualizar e sem indicador de carregamento
- [ ] Voltar ao app **antes de 5 min**: nada é buscado (a tela fica como estava)
- [ ] Deixar o app em segundo plano de um dia para o outro, com um hábito diário não feito no dia anterior: ao voltar, o streak dele zera e o "hoje" é o dia novo
- [ ] Offline (modo avião), voltar depois de 5 min: a tela continua com os dados, sem mensagem de erro; marcações feitas offline continuam marcadas
- [ ] Marcar um dia e, logo depois, sair e voltar ao app (após 5 min): a marcação não "some"

## 30. Funções de IA

Antes: migration `20261202120000_ai_usage.sql` aplicada, segredo `GEMINI_API_KEY` cadastrado e funções `ai-assistant` e `delete-account` com deploy feito. Só JS no app: chega por `eas update`.

**Análise com IA (Estatísticas)**

- [ ] O card "Análise com IA" aparece no fim da tela, com o aviso de que os dados vão para um serviço de IA externo
- [ ] "Analisar meus hábitos": mostra "Analisando...", e em até ~1 min aparecem o resumo e de 2 a 5 observações em português, com os nomes certos dos hábitos e números que batem com o heatmap
- [ ] Hábito negativo marcado (evitado) aparece como coisa boa, nunca como falha
- [ ] Hábito criado nesta semana não é criticado por falta de histórico
- [ ] Sair e voltar à tela: a última análise continua lá, com "Gerada por Google Gemini", a data e "restam N análises hoje"
- [ ] Gerar 5 análises no mesmo dia: a 6ª mostra a mensagem de limite diário (e no dia seguinte volta a funcionar)
- [ ] Offline: aparece o aviso "Sem conexão" e nada é consumido; a análise salva continua visível
- [ ] Tocar duas vezes rápido no botão: só um pedido é feito
- [ ] TalkBack: o botão diz o estado ("Analisando seus hábitos") e cada observação é lida inteira

**Descrever com IA (criar hábito)**

- [ ] No topo do formulário, "Descrever com IA" vem recolhido; tocar abre o campo
- [ ] "beber 2 litros de água todo dia, lembrete às 9h e às 15h": nome "Beber água", meta 2 litros, diário, lembretes 09:00 e 15:00
- [ ] "correr segunda, quarta e sexta às 7h": dias específicos Seg, Qua, Sex e lembrete 07:00
- [ ] "meditar 3 vezes por semana": meta "3x por semana"
- [ ] "parar de fumar": hábito negativo "Não fumar"
- [ ] Texto sem sentido ("qual a capital da França?"): mensagem de que não encontrou um hábito, formulário intacto
- [ ] Depois de preencher, mudar qualquer campo à mão e salvar: o hábito é criado com os valores revisados, e os lembretes tocam
- [ ] Nada é salvo antes de tocar em Salvar (cancelar descarta, com a confirmação de sempre)
- [ ] Offline: aviso "Sem conexão"

**Conta e privacidade**

- [ ] Dados e Privacidade menciona o envio ao serviço de IA (Gemini por padrão, e o uso do conteúdo pelo Google no plano gratuito)
- [ ] Excluir uma conta que usou a IA: a exclusão conclui sem erro (a `ai_usage` também é apagada)

**Outros provedores** (opcional; Claude e OpenAI são pagos)

- [ ] Com `AI_PROVIDER=claude` e `ANTHROPIC_API_KEY`: análise e preenchimento funcionam, e a análise mostra "Gerada por Anthropic Claude"
- [ ] Com `AI_PROVIDER=openai` e `OPENAI_API_KEY`: idem, com "Gerada por OpenAI"
- [ ] Com `AI_PROVIDER` apontando para um provedor sem chave cadastrada: o app mostra "A IA ainda não está configurada no servidor" e nada da cota é consumido
- [ ] Voltando ao Gemini (`secrets unset AI_PROVIDER`): funciona de novo, sem update do app

## 31. Marcações rápidas seguidas

Correção na fila de saída: duas marcações mais rápidas que a gravação no aparelho podiam se apagar (a segunda sumia sem erro). Só JS: chega por `eas update`.

- [ ] Na home, marque rapidamente o dia de hoje em 3 ou 4 hábitos seguidos; puxe para atualizar (ou feche e abra o app): todas continuam marcadas
- [ ] Mesmo teste no modo avião; depois reconecte: todas são enviadas e continuam marcadas
- [ ] Marque e desmarque o mesmo dia várias vezes, rápido: o estado final (marcado ou não) é o que fica depois de atualizar

## 32. Formulários de criar e editar hábito

Refatoração (02/12/2026): os dois formulários passaram a usar o mesmo estado e as mesmas regras (`useHabitFormState`, `utils/habitForm.ts`). Nada deveria mudar na tela. Só JS: chega por `eas update`.

**Criar**

- [ ] Hábito diário simples: criado com nome, cor e tipo escolhidos; aparece no fim da lista da home
- [ ] Hábito negativo: ícone de "evitar" e marcação em verde
- [ ] Meta numérica (ex.: 2 litros): o resumo mostra "2 litros/dia"; valor vazio, zero ou sem unidade mostra o erro de sempre
- [ ] Dias específicos (ex.: seg e qua): o resumo mostra "Seg, Qua"; sem nenhum dia, erro "Selecione pelo menos um dia da semana"
- [ ] Meta de frequência (3x por semana; e 10x em 15 dias): resumo certo; 8x por semana é recusado
- [ ] Abrir o modal de frequência, mudar e **cancelar**: volta ao que estava; mudar e confirmar: vale o novo
- [ ] "Descrever com IA" ainda preenche todos os campos (inclusive meta e lembretes), sem trocar a cor escolhida
- [ ] Com lembretes: o hábito é criado e o lembrete toca no horário

**Editar**

- [ ] Abrir um hábito com meta numérica e meta de frequência: todos os campos vêm preenchidos; a seção da meta começa recolhida
- [ ] Salvar sem mudar nada: o hábito continua igual (detalhes, streak e lembretes)
- [ ] Desligar a meta numérica e salvar: o hábito volta a ter "Feito" (não "Registrar") na notificação
- [ ] Trocar de meta de frequência para todos os dias e salvar: a meta some dos detalhes
- [ ] Apagar a descrição e salvar: a descrição some

## 33. Atualização para o Expo SDK 58

Expo SDK 54 → 58 (React Native 0.81 → 0.88). Mudança nativa: só vale numa build nova, e nenhum `eas update` feito depois dela chega às builds antigas (nem o contrário). O R8 passou a minificar o código nativo na build de release, então teste numa build de **produção** ou **preview**, não só no dev client. O app inteiro mudou por baixo: se der tempo, refaça o roteiro todo; no mínimo, o que está abaixo.

**Abertura e navegação**

- [ ] O app abre sem tela branca; a splash verde aparece com o ícone
- [ ] Login com e-mail e com Google (o retorno do OAuth pelo `habittracker://auth/callback` ainda entra)
- [ ] Barra de status e de navegação do Android sem sobrepor conteúdo (edge-to-edge) em todas as telas, inclusive modais
- [ ] Voltar pelo gesto/botão do sistema em todas as telas

**Home**

- [ ] Arrastar para reordenar hábitos (Reanimated 4.7 e Gesture Handler 3): o arrasto acompanha o dedo, a ordem fica depois de soltar e depois de reabrir
- [ ] Marcar/desmarcar, inclusive dias passados e metas numéricas; confete ao concluir o dia
- [ ] Offline: marcar, reabrir o app sem rede, reconectar e conferir o envio

**Notificações e alarmes (nativo)**

- [ ] Criar lembrete para daqui a 2 minutos: a notificação chega na hora, com o som escolhido
- [ ] "Feito" com o app fechado marca o hábito (ao abrir, aparece marcado)
- [ ] "Registrar" (meta numérica) abre os detalhes já com o modal de progresso de hoje (agora sem o `InteractionManager`: confira que o modal aparece, e não some na animação de entrada)
- [ ] "Adiar" reagenda
- [ ] Reiniciar o aparelho: os lembretes continuam tocando
- [ ] Atualizar por cima da build antiga (instalar a nova sem desinstalar): os lembretes continuam
- [ ] Notificações de progresso (manhã/tarde/noite) chegam
- [ ] "Lembretes confiáveis" abre as telas do sistema

**Outros**

- [ ] Exportar backup e CSV: o arquivo compartilhado tem conteúdo (a gravação do arquivo ficou assíncrona)
- [ ] Importar um backup
- [ ] Trocar o avatar (galeria)
- [ ] Estatísticas e heatmap do ano; Análise com IA
- [ ] Tema claro/escuro
- [ ] Atualização OTA: depois de instalada a build nova, publique um `eas update` (com `--environment`) e confira que ela chega

## 34. Lembretes param quando a meta semanal é batida

Hábito com meta semanal (ex.: "3x por semana", ou dias específicos) não é mais lembrado no resto da semana (domingo a sábado) depois que a meta é batida. Só JS, mas depende da build da SDK 58 (seção 33). Para testar sem esperar dias, use lembretes com horário próximo e marque dias anteriores da semana pela home.

- [ ] Hábito "2x por semana" com lembrete todos os dias, daqui a 2 minutos: marque ontem e anteontem (dias desta semana) na home; o lembrete de hoje **não** toca
- [ ] Desmarque um desses dias: o lembrete de hoje volta a tocar (crie outro horário próximo se o primeiro já passou)
- [ ] Dias específicos (ex.: hoje e amanhã): marque um dia anterior desta semana e hoje; o lembrete de amanhã não toca (confira amanhã, ou com o app de depuração de alarmes)
- [ ] Meta batida e sem abrir o app até domingo: no domingo, o lembrete volta a tocar normalmente
- [ ] Hábito diário: marcar hoje continua pulando só hoje (amanhã toca)
- [ ] Notificações de progresso de um hábito com meta semanal batida também param até domingo
- [ ] Offline: marque o dia que bate a meta sem rede; o lembrete do dia seguinte não toca
- [ ] Fechar e abrir o app depois de bater a meta (ressincronização): os lembretes continuam pulados até domingo
- [ ] Limitação conhecida: com o app fechado, "Feito" pela notificação no dia que bate a meta pula só o dia; os outros dias da semana passam a ser pulados ao abrir o app

## 35. Análise com IA por hábito

Antes: migration `20261202180000_ai_habit_insights.sql` aplicada e deploy da função `ai-assistant` feito (nessa ordem). Só JS no app, mas depende da build da SDK 58 (seção 33).

- [ ] Nos detalhes de um hábito com algumas semanas de histórico, o card "Análise com IA" aparece depois do calendário; "Analisar este hábito" gera resumo e 2 a 4 observações sobre ele, sem repetir o nome do hábito em cada item
- [ ] Com a análise gerada (texto longo), nada se sobrepõe: o botão "Notificações" e as estatísticas gerais ficam abaixo do card, e a tela rola até o fim; o resto da tela de detalhes (gráfico, calendário) continua com as mesmas margens
- [ ] Os números citados batem com o hábito (dias feitos, dia da semana mais forte/fraco, sequência)
- [ ] Hábito negativo: marcar aparece como algo bom ("evitou"), nunca como falha
- [ ] Hábito com meta numérica e hábito com meta semanal: a análise respeita a meta
- [ ] Hábito criado há poucos dias: a análise diz que ainda há pouco histórico
- [ ] Fechar e abrir os detalhes: a última análise daquele hábito aparece (e a de outro hábito não se mistura)
- [ ] "Restam N análises hoje": começa em 9 depois da primeira e é separado da análise das estatísticas (5 por dia) — gerar uma não gasta a outra
- [ ] Na 11ª no mesmo dia: mensagem de limite diário
- [ ] Hábito arquivado: o card não aparece
- [ ] Offline: aviso "Sem conexão"
- [ ] Dados e Privacidade menciona a análise nos detalhes de um hábito
