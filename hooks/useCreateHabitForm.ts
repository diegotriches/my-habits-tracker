import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Platform } from 'react-native';
import { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { useHabits } from '@/hooks/useHabits';
import { useAuth } from '@/hooks/useAuth';
import { useHabitFormState } from '@/hooks/useHabitFormState';
import { notificationService } from '@/services/notificationService';
import { progressNotificationScheduler } from '@/services/progressNotificationScheduler';
import { supabase } from '@/services/supabase';
import { getScheduledWeekDays } from '@/utils/habitHelpers';
import { MAX_REMINDERS } from '@/constants/HabitForm';
import { ProgressNotificationConfig } from '@/components/habits/ProgressNotificationSettings';
import { hapticFeedback } from '@/utils/haptics';
import type { HabitFormDraft } from '@/utils/aiHabitDraft';
import { habitFieldsFromForm } from '@/utils/habitForm';
import { errorMessageFor } from '@/utils/networkErrors';
import { ensureOnline } from '@/services/network';
import { maybePromptAfterFirstReminder } from '@/services/reminderReliabilityService';
import { reminderSyncService } from '@/services/reminderSyncService';

const remindersTable = () => supabase.from('reminders');

// Reexportado: componentes ainda importam daqui.
export { MAX_REMINDERS };

interface ReminderItem {
  id: string;
  time: Date;
}

interface RemindersSnapshot {
  reminders: ReminderItem[];
  progressNotificationConfig: ProgressNotificationConfig;
}

const DEFAULT_PROGRESS_CONFIG: ProgressNotificationConfig = {
  enabled: false,
  morningEnabled: true,
  morningTime: '08:00:00',
  afternoonEnabled: true,
  afternoonTime: '15:00:00',
  eveningEnabled: true,
  eveningTime: '21:00:00',
};

export function useCreateHabitForm() {
  const { user } = useAuth();
  const { createHabit } = useHabits();

  const [loading, setLoading] = useState(false);
  const form = useHabitFormState();
  const { values, setValues, validateForm, setShowTargetInline, name, description } = form;

  // Lembretes
  const [hasPermission, setHasPermission] = useState(false);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  // Notificações de progresso
  const [progressNotificationConfig, setProgressNotificationConfig] =
    useState<ProgressNotificationConfig>(DEFAULT_PROGRESS_CONFIG);

  // Modal de lembretes (o de frequência fica no useHabitFormState)
  const [showRemindersModal, setShowRemindersModal] = useState(false);

  const remindersSnapshot = useRef<RemindersSnapshot | null>(null);

  // Dialogs & toasts
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [showErrorToast, setShowErrorToast] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const checkNotificationPermission = useCallback(async () => {
    const permission = await notificationService.hasPermission();
    setHasPermission(permission);
  }, []);

  useEffect(() => {
    checkNotificationPermission();
  }, [checkNotificationPermission]);

  const requestNotificationPermission = useCallback(async () => {
    const granted = await notificationService.requestPermissions();
    setHasPermission(granted);
    if (!granted) {
      setErrorMessage('Permissão de notificações negada. Ative nas configurações do dispositivo.');
      setShowErrorToast(true);
    }
  }, []);

  const formatTime = useCallback((date: Date) => {
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  }, []);

  // ===== SUMMARIES =====

  const getRemindersSummary = useCallback((): string => {
    const parts: string[] = [];
    if (reminders.length > 0)
      parts.push(`${reminders.length} ${reminders.length === 1 ? 'lembrete' : 'lembretes'}`);
    if (progressNotificationConfig.enabled) parts.push('progresso ativo');
    return parts.length > 0 ? parts.join(' · ') : 'Nenhum configurado';
  }, [reminders, progressNotificationConfig]);

  // ===== MODAL HANDLERS =====

  const openRemindersModal = useCallback(() => {
    remindersSnapshot.current = {
      reminders: reminders.map((r) => ({ ...r })),
      progressNotificationConfig: { ...progressNotificationConfig },
    };
    hapticFeedback.light();
    setShowRemindersModal(true);
  }, [reminders, progressNotificationConfig]);

  const cancelRemindersModal = useCallback(() => {
    if (remindersSnapshot.current) {
      const s = remindersSnapshot.current;
      setReminders(s.reminders);
      setProgressNotificationConfig(s.progressNotificationConfig);
    }
    setShowTimePicker(false);
    setShowRemindersModal(false);
  }, []);

  const confirmRemindersModal = useCallback(() => {
    remindersSnapshot.current = null;
    setShowTimePicker(false);
    setShowRemindersModal(false);
  }, []);

  const handleAddReminder = useCallback(() => {
    if (reminders.length >= MAX_REMINDERS) {
      hapticFeedback.error();
      setErrorMessage(`Você pode ter no máximo ${MAX_REMINDERS} lembretes por hábito`);
      setShowErrorToast(true);
      return;
    }
    const timeString = formatTime(currentTime);
    const exists = reminders.some((r) => formatTime(r.time) === timeString);
    if (exists) {
      hapticFeedback.warning();
      setErrorMessage('Já existe um lembrete neste horário');
      setShowErrorToast(true);
      return;
    }
    const t = new Date();
    t.setHours(currentTime.getHours());
    t.setMinutes(currentTime.getMinutes());
    t.setSeconds(0);
    t.setMilliseconds(0);
    hapticFeedback.success();
    setReminders((prev) => [...prev, { id: Math.random().toString(), time: t }]);
    setShowTimePicker(false);
    setCurrentTime(new Date());
  }, [reminders, currentTime, formatTime]);

  const handleRemoveReminder = useCallback((id: string) => {
    hapticFeedback.medium();
    setReminders((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const onTimeChange = useCallback(
    (event: DateTimePickerEvent, date?: Date) => {
      if (Platform.OS === 'android') {
        setShowTimePicker(false);
        if (event.type === 'set' && date) {
          setCurrentTime(date);
          setTimeout(() => {
            const timeString = formatTime(date);
            setReminders((prev) => {
              const exists = prev.some((r) => formatTime(r.time) === timeString);
              if (exists) {
                hapticFeedback.warning();
                setErrorMessage('Já existe um lembrete neste horário');
                setShowErrorToast(true);
                return prev;
              }
              if (prev.length >= MAX_REMINDERS) {
                hapticFeedback.error();
                setErrorMessage(`Máximo ${MAX_REMINDERS} lembretes`);
                setShowErrorToast(true);
                return prev;
              }
              const t = new Date();
              t.setHours(date.getHours());
              t.setMinutes(date.getMinutes());
              t.setSeconds(0);
              t.setMilliseconds(0);
              hapticFeedback.success();
              return [...prev, { id: Math.random().toString(), time: t }];
            });
            setCurrentTime(new Date());
          }, 100);
        } else {
          hapticFeedback.light();
        }
      } else {
        if (date) setCurrentTime(date);
      }
    },
    [formatTime]
  );

  // ===== SUBMIT =====

  const handleSubmit = useCallback(async () => {
    Keyboard.dismiss();
    const validationError = validateForm();
    if (validationError) {
      hapticFeedback.error();
      setErrorMessage(validationError);
      setShowErrorToast(true);
      return;
    }

    if (!user?.id) {
      setErrorMessage('Usuário não autenticado');
      setShowErrorToast(true);
      return;
    }

    hapticFeedback.medium();
    setLoading(true);

    const habitData = {
      ...habitFieldsFromForm(values),
      type: values.type,
      icon: values.type === 'negative' ? 'xCircle' : 'star',
    };

    // Criar hábito exige conexão (o modo offline só cobre marcações).
    if (!(await ensureOnline())) {
      setLoading(false);
      return;
    }

    const { data: habit, error } = await createHabit(habitData);

    if (error || !habit) {
      setLoading(false);
      hapticFeedback.error();
      setErrorMessage(errorMessageFor(error, 'Não foi possível criar o hábito. Tente novamente.'));
      setShowErrorToast(true);
      return;
    }

    if (reminders.length > 0) {
      const daysOfWeek = getScheduledWeekDays(habit);
      for (const reminder of reminders) {
        const timeString = formatTime(reminder.time);
        try {
          // Grava primeiro para agendar com o id real do lembrete — ele
          // compõe o id do alarme nativo e precisa ser único por lembrete.
          const { data: created, error: insertError } = await remindersTable()
            .insert({
              habit_id: habit.id,
              time: timeString,
              days_of_week: daysOfWeek,
              is_active: true,
            })
            .select('id')
            .single();
          if (insertError) throw insertError;

          const reminderId = created.id;
          const notificationIds = await notificationService.scheduleWeeklyReminder(
            habit.id,
            habit.name,
            timeString,
            daysOfWeek,
            reminderId,
            'default',
            { hasTarget: habit.has_target }
          );
          if (notificationIds.length > 0) {
            await remindersTable()
              .update({ notification_ids: notificationIds })
              .eq('id', reminderId);
          }
        } catch (e) {
          console.error('Erro ao criar lembrete:', e);
        }
      }
    }

    if (progressNotificationConfig.enabled) {
      try {
        await supabase.from('habit_progress_notifications').insert({
          habit_id: habit.id,
          user_id: user.id,
          enabled: true,
          morning_enabled: progressNotificationConfig.morningEnabled,
          morning_time: progressNotificationConfig.morningTime,
          afternoon_enabled: progressNotificationConfig.afternoonEnabled,
          afternoon_time: progressNotificationConfig.afternoonTime,
          evening_enabled: progressNotificationConfig.eveningEnabled,
          evening_time: progressNotificationConfig.eveningTime,
        });
        await progressNotificationScheduler.scheduleProgressNotifications(habit.id, user.id);
      } catch (e) {
        console.warn('Erro ao criar notificações de progresso:', e);
      }
    } else {
      try {
        await progressNotificationScheduler.createDefaultSettings(habit.id, user.id);
      } catch (e) {
        console.warn('Erro ao criar configuração padrão:', e);
      }
    }

    // Inclui o hábito novo no plano salvo (usado ao marcar hoje).
    reminderSyncService.syncCurrentUser();

    setLoading(false);
    hapticFeedback.success();
    setShowSuccessToast(true);
    const createdReminders = reminders.length > 0;
    setTimeout(() => {
      router.back();
      // Depois de sair do formulário, para o aviso não cobrir a tela.
      if (createdReminders) void maybePromptAfterFirstReminder();
    }, 1500);
  }, [
    validateForm,
    user?.id,
    values,
    createHabit,
    reminders,
    formatTime,
    progressNotificationConfig,
  ]);

  const handleCancel = useCallback(() => {
    hapticFeedback.light();
    if (name.trim() || description.trim() || reminders.length > 0) {
      setShowCancelConfirm(true);
    } else {
      router.back();
    }
  }, [name, description, reminders]);

  const confirmDiscard = useCallback(() => {
    setShowCancelConfirm(false);
    router.back();
  }, []);

  const dismissDiscardConfirm = useCallback(() => {
    setShowCancelConfirm(false);
  }, []);

  /**
   * Preenche o formulário com o rascunho da IA ("Descrever com IA"). Substitui
   * o que estava preenchido; nada é salvo até o usuário tocar em Salvar.
   */
  const applyDraft = useCallback(
    (draft: HabitFormDraft) => {
      const goal = draft.frequencyGoal;
      setValues({
        ...values,
        name: draft.name,
        description: draft.description,
        type: draft.type,
        hasTarget: draft.target !== null,
        targetValue: draft.target?.value ?? '',
        targetUnit: draft.target?.unit ?? '',
        frequencyType: draft.frequencyType,
        frequencyDays: draft.frequencyDays,
        hasFrequencyGoal: goal !== null,
        frequencyGoalValue: goal?.value ?? 0,
        frequencyGoalPeriod: goal?.period ?? 'week',
        frequencyGoalCustomDays: 0,
      });
      setShowTargetInline(draft.target !== null);
      setReminders(
        draft.reminders.map((time) => {
          const [hours, minutes] = time.split(':').map(Number);
          const t = new Date();
          t.setHours(hours, minutes, 0, 0);
          return { id: `ai-${time}`, time: t };
        })
      );
    },
    [values, setValues, setShowTargetInline]
  );

  return {
    ...form,
    loading,
    hasPermission,
    requestNotificationPermission,
    reminders,
    showTimePicker,
    setShowTimePicker,
    currentTime,
    setCurrentTime,
    progressNotificationConfig,
    setProgressNotificationConfig,
    showRemindersModal,
    openRemindersModal,
    cancelRemindersModal,
    confirmRemindersModal,
    handleAddReminder,
    handleRemoveReminder,
    onTimeChange,
    formatTime,
    getRemindersSummary,
    applyDraft,
    handleSubmit,
    handleCancel,
    showCancelConfirm,
    confirmDiscard,
    dismissDiscardConfirm,
    showSuccessToast,
    setShowSuccessToast,
    showErrorToast,
    setShowErrorToast,
    errorMessage,
  };
}
