// utils/reminderSchedule.ts
//
// Quando cada lembrete e notificação de progresso deve tocar — lógica pura,
// coberta por testes. Regras centrais: hábito já concluído hoje não é lembrado
// de novo hoje, e hábito com meta semanal já batida não é lembrado de novo
// nesta semana; voltam no próximo dia agendado depois disso.

import { addDays, addWeeks, format, startOfDay, startOfWeek } from 'date-fns';

type TimeParts = { hours: number; minutes: number };

/** "21:30" ou "21:30:00" → horas e minutos. */
export function parseTime(time: string): TimeParts {
  const [hours, minutes] = time.split(':').map(Number);
  return { hours: hours || 0, minutes: minutes || 0 };
}

/**
 * Próxima ocorrência de um lembrete semanal (dia da semana 0 = domingo).
 *
 * - Nunca no passado: um horário que já passou (ou é agora) vai para a
 *   próxima semana; `minLeadMs` exige essa antecedência mínima para hoje.
 * - `skipUntil` (de `reminderSkipUntil`): ocorrências antes dessa data são
 *   puladas — o alarme fica para o mesmo dia da semana seguinte.
 */
export function nextWeeklyOccurrence(
  dayOfWeek: number,
  time: string,
  now: Date,
  { minLeadMs = 0, skipUntil = null }: { minLeadMs?: number; skipUntil?: Date | null } = {}
): Date {
  const { hours, minutes } = parseTime(time);
  const result = new Date(now);
  result.setHours(hours, minutes, 0, 0);

  let daysUntil = dayOfWeek - now.getDay();
  if (daysUntil < 0) daysUntil += 7;
  if (daysUntil === 0 && result.getTime() - now.getTime() <= minLeadMs) daysUntil = 7;
  let next = addDays(result, daysUntil);
  while (skipUntil && next.getTime() < skipUntil.getTime()) next = addDays(next, 7);
  return next;
}

/** Primeiro dia (domingo) da semana — a mesma semana do resumo "Hoje" e do streak. */
export const weekStartKey = (now: Date) => localDayKey(startOfWeek(now, { weekStartsOn: 0 }));

/**
 * Até quando não lembrar o hábito (lembretes e notificações de progresso):
 *
 * - meta semanal (inclusive dias específicos) já batida nesta semana: até o
 *   início da próxima semana;
 * - feito hoje: até amanhã;
 * - senão, null (lembrar normalmente).
 *
 * `doneDays`: dias (yyyy-MM-dd) em que o hábito conta como feito; só os da
 * semana atual entram na conta.
 */
export function reminderSkipUntil(
  weeklyTarget: number | null,
  doneDays: Iterable<string>,
  now: Date
): Date | null {
  const days = new Set(doneDays);
  const week = weekStartKey(now);
  const doneThisWeek = [...days].filter((d) => weekStartKey(parseDayKey(d)) === week).length;
  if (weeklyTarget !== null && doneThisWeek >= weeklyTarget) {
    return startOfWeek(addWeeks(now, 1), { weekStartsOn: 0 });
  }
  if (days.has(localDayKey(now))) return startOfDay(addDays(now, 1));
  return null;
}

/**
 * Dias feitos desta semana depois de marcar (`done`) ou desmarcar um dia.
 * Dias de outras semanas saem: a lista é só da semana atual.
 */
export function updateDoneDays(
  doneDays: string[],
  day: string,
  done: boolean,
  now: Date
): string[] {
  const week = weekStartKey(now);
  const days = new Set(doneDays.filter((d) => weekStartKey(parseDayKey(d)) === week));
  if (done && weekStartKey(parseDayKey(day)) === week) days.add(day);
  else days.delete(day);
  return [...days].sort();
}

export interface ProgressPeriodTime {
  period: 'morning' | 'afternoon' | 'evening';
  time: string;
}

/**
 * Datas das notificações de progresso dos próximos `windowDays` dias (hoje
 * incluído), sem as que já passaram e sem as anteriores a `skipUntil` (feito
 * hoje, ou meta semanal batida — ver `reminderSkipUntil`). Elas são agendadas
 * uma a uma, e não como repetição diária, justamente para poder pular dias; o
 * app renova a janela ao abrir.
 */
export function progressWindowDates(
  periods: ProgressPeriodTime[],
  now: Date,
  skipUntil: Date | null,
  windowDays: number
): { period: ProgressPeriodTime['period']; date: Date }[] {
  const result: { period: ProgressPeriodTime['period']; date: Date }[] = [];
  for (let d = 0; d < windowDays; d++) {
    for (const { period, time } of periods) {
      const { hours, minutes } = parseTime(time);
      const date = addDays(new Date(now), d);
      date.setHours(hours, minutes, 0, 0);
      if (date.getTime() <= now.getTime()) continue;
      if (skipUntil && date.getTime() < skipUntil.getTime()) continue;
      result.push({ period, date });
    }
  }
  return result.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Hábito com meta numérica só conta como feito ao atingir o valor. */
export function countsAsDone(
  habit: { has_target: boolean; target_value: number | null },
  valueAchieved: number | null | undefined
): boolean {
  if (!habit.has_target || !habit.target_value) return true;
  return (valueAchieved ?? 0) >= habit.target_value;
}

/**
 * Dias (yyyy-MM-dd, dia local) da semana atual em que cada hábito conta como
 * feito, pela regra de `countsAsDone`. Hábitos sem nenhum ficam de fora.
 */
export function doneDaysThisWeek(
  habits: { id: string; has_target: boolean; target_value: number | null }[],
  completions: { habit_id: string; completed_at: string; value_achieved: number | null }[],
  now: Date
): Map<string, string[]> {
  const byId = new Map(habits.map((h) => [h.id, h]));
  const week = weekStartKey(now);
  const result = new Map<string, Set<string>>();
  for (const c of completions) {
    const habit = byId.get(c.habit_id);
    const day = localDayKey(new Date(c.completed_at));
    if (!habit || weekStartKey(parseDayKey(day)) !== week) continue;
    if (!countsAsDone(habit, c.value_achieved)) continue;
    if (!result.has(habit.id)) result.set(habit.id, new Set());
    result.get(habit.id)!.add(day);
  }
  return new Map([...result].map(([id, days]) => [id, [...days].sort()]));
}

/** Dia local (yyyy-MM-dd) — o mesmo formato do `day` das operações da fila. */
export const localDayKey = (date: Date) => format(date, 'yyyy-MM-dd');

/** yyyy-MM-dd → meia-noite local daquele dia (sem o deslocamento do UTC). */
function parseDayKey(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}
