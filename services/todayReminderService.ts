// services/todayReminderService.ts
//
// Hábito concluído hoje não é lembrado de novo hoje, e hábito com meta semanal
// (inclusive dias específicos) já batida não é lembrado de novo nesta semana:
// os alarmes vão para a semana seguinte e as notificações de progresso desses
// dias saem. Desmarcar devolve o que ainda está por vir.
//
// Funciona offline: a ressincronização (reminderSyncService), que lê o banco,
// grava aqui um "plano" com os lembretes, as configurações de progresso, a
// meta semanal e os dias já feitos na semana de cada hábito em uso; ao marcar
// ou desmarcar um dia da semana atual, o app atualiza esse plano e reagenda
// sem precisar de conexão. Toda marcação passa pela fila de saída
// (completionOutbox), que chama `onOpEnqueued`; o "Feito" da notificação
// chama `markDone`.
//
// Com o app fechado não há JS rodando: aí é o próprio AlarmReceiver que, antes
// de mostrar um lembrete, confere a fila nativa do "Feito"
// (PendingCompletionStorage.hasCompletionOnDay) e não mostra o lembrete de um
// hábito já feito no dia. A meta semanal batida pelo "Feito" com o app fechado
// só passa a valer ao abrir o app (o lembrete de outro dia ainda toca antes).

import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseISO } from 'date-fns';
import { Platform } from 'react-native';
import { exactAlarmService } from './exactAlarmService';
import {
  ProgressPeriodsConfig,
  progressNotificationScheduler,
} from './progressNotificationScheduler';
import type { CompletionOp } from '@/utils/completionOps';
import {
  countsAsDone,
  reminderSkipUntil,
  updateDoneDays,
  weekStartKey,
} from '@/utils/reminderSchedule';

// v2: entrou a meta semanal (weeklyTarget/doneDays/weekStart). O plano v1 é
// ignorado e substituído na próxima ressincronização (ao abrir o app).
const PLAN_KEY = 'reminder_plan_v2';
const LEGACY_PLAN_KEY = 'reminder_plan_v1';

export interface PlanHabit {
  id: string;
  name: string;
  has_target: boolean;
  target_value: number | null;
  /** Configuração das notificações de progresso (null = sem). */
  progress: ProgressPeriodsConfig | null;
  /** Vezes por semana exigidas (`getWeeklyTarget`); null = sem meta semanal. */
  weeklyTarget: number | null;
  /** Dias (yyyy-MM-dd) da semana `weekStart` em que o hábito conta como feito. */
  doneDays: string[];
}

export interface PlanReminder {
  id: string;
  habitId: string;
  time: string;
  days: number[];
  sound: string;
}

export interface ReminderPlan {
  userId: string;
  /** Domingo (yyyy-MM-dd) da semana a que se referem os `doneDays`. */
  weekStart: string;
  habits: PlanHabit[];
  reminders: PlanReminder[];
}

// Toda leitura-e-gravação do plano passa por aqui, uma de cada vez: duas
// marcações seguidas leriam o mesmo plano e a segunda apagaria a primeira.
let planLock: Promise<unknown> = Promise.resolve();

function withPlanLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = planLock.then(fn);
  planLock = run.catch(() => {});
  return run;
}

async function readPlan(userId: string): Promise<ReminderPlan | null> {
  try {
    const raw = await AsyncStorage.getItem(PLAN_KEY);
    const plan = raw ? (JSON.parse(raw) as ReminderPlan) : null;
    if (!plan || plan.userId !== userId) return null;
    // Virou a semana sem ressincronizar: os dias feitos eram da semana
    // passada. Começa do zero (no pior caso, um lembrete a mais até a próxima
    // ressincronização — nunca um a menos).
    const week = weekStartKey(new Date());
    if (plan.weekStart !== week) {
      return { ...plan, weekStart: week, habits: plan.habits.map((h) => ({ ...h, doneDays: [] })) };
    }
    return plan;
  } catch {
    return null;
  }
}

async function writePlan(plan: ReminderPlan): Promise<void> {
  try {
    await AsyncStorage.setItem(PLAN_KEY, JSON.stringify(plan));
  } catch (error) {
    console.warn('Erro ao salvar o plano de lembretes:', error);
  }
}

/** Reagenda os lembretes e as notificações de progresso de um hábito do plano. */
async function applyHabitState(plan: ReminderPlan, habit: PlanHabit): Promise<void> {
  const skipUntil = reminderSkipUntil(habit.weeklyTarget, habit.doneDays, new Date());

  if (Platform.OS === 'android') {
    for (const r of plan.reminders) {
      if (r.habitId !== habit.id || r.days.length === 0) continue;
      try {
        // Mesmos ids dos alarmes (`${reminderId}_${dia}`): substituem os atuais.
        await exactAlarmService.scheduleWeeklyReminders(
          habit.id,
          habit.name,
          r.time,
          r.days,
          r.id,
          { sound: r.sound, hasTarget: habit.has_target, minLeadMs: 0, skipUntil }
        );
      } catch (error) {
        console.warn('Erro ao reagendar o lembrete:', r.id, error);
      }
    }
  }

  if (habit.progress?.enabled) {
    await progressNotificationScheduler.scheduleWindow(
      { id: habit.id, name: habit.name, is_active: true, archived_at: null },
      habit.progress,
      skipUntil
    );
  }
}

/** Marca/desmarca um dia no plano e reagenda o hábito. */
async function setDayDone(userId: string, habitId: string, day: string, done: boolean) {
  await withPlanLock(async () => {
    const plan = await readPlan(userId);
    const habit = plan?.habits.find((h) => h.id === habitId);
    if (!plan || !habit) return; // fora de uso (excluído/arquivado) ou plano desatualizado
    if (weekStartKey(parseISO(day)) !== plan.weekStart) return; // outra semana

    const doneDays = updateDoneDays(habit.doneDays, day, done, new Date());
    const updated = { ...habit, doneDays };
    const next = { ...plan, habits: plan.habits.map((h) => (h.id === habitId ? updated : h)) };
    await writePlan(next);
    await applyHabitState(next, updated);
  });
}

export const todayReminderService = {
  /** Gravado pela ressincronização, a partir do banco. */
  async savePlan(plan: ReminderPlan): Promise<void> {
    await withPlanLock(() => writePlan(plan));
    void AsyncStorage.removeItem(LEGACY_PLAN_KEY).catch(() => {});
  },

  /** Chamado pela fila de saída a cada marcação/desmarcação. */
  async onOpEnqueued(op: Pick<CompletionOp, 'userId' | 'habitId' | 'day' | 'kind' | 'value'>) {
    // A regra de "conta como feito" (meta numérica) vem do plano.
    const plan = await readPlan(op.userId);
    const habit = plan?.habits.find((h) => h.id === op.habitId);
    if (!habit) return;
    const done = op.kind === 'complete' && countsAsDone(habit, op.value);
    await setDayDone(op.userId, op.habitId, op.day, done);
  },

  /** "Feito" da notificação, gravado ao enviar a fila nativa. */
  async markDone(userId: string, habitId: string, day: string): Promise<void> {
    await setDayDone(userId, habitId, day, true);
  },

  /** No logout: o plano é da conta que saiu. */
  async clear(): Promise<void> {
    try {
      await AsyncStorage.multiRemove([PLAN_KEY, LEGACY_PLAN_KEY]);
    } catch {
      // sem efeito: o plano de outra conta já é ignorado por readPlan
    }
  },
};
