import { useCallback, useEffect, useState } from 'react';
import { Alert, Keyboard } from 'react-native';
import { router } from 'expo-router';
import { useHabits } from '@/hooks/useHabits';
import { useAuth } from '@/hooks/useAuth';
import { useHabitFormState } from '@/hooks/useHabitFormState';
import { hapticFeedback } from '@/utils/haptics';
import { formValuesFromHabit, habitFieldsFromForm } from '@/utils/habitForm';
import { errorMessageFor } from '@/utils/networkErrors';
import { ensureOnline } from '@/services/network';
import { reminderSyncService } from '@/services/reminderSyncService';

export function useEditHabitForm(habitId: string) {
  const { user } = useAuth();
  const { getHabit, updateHabit } = useHabits();
  const form = useHabitFormState();
  const { values, setValues, validateForm } = form;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadHabit = useCallback(async () => {
    const { data, error } = await getHabit(habitId);

    if (error || !data) {
      Alert.alert('Erro', 'Não foi possível carregar o hábito');
      router.back();
      return;
    }

    setValues(formValuesFromHabit(data));
    setLoading(false);
    // `getHabit` é recriado a cada render do useHabits; o hábito só é
    // carregado ao abrir a tela (ou se o id mudar).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [habitId, setValues]);

  useEffect(() => {
    loadHabit();
  }, [loadHabit]);

  const handleSubmit = useCallback(async () => {
    Keyboard.dismiss();
    const validationError = validateForm();
    if (validationError) {
      hapticFeedback.error();
      Alert.alert('Erro', validationError);
      return;
    }

    if (!user?.id) {
      Alert.alert('Erro', 'Usuário não autenticado');
      return;
    }

    hapticFeedback.medium();
    setSaving(true);

    try {
      if (!(await ensureOnline())) {
        setSaving(false);
        return;
      }

      const { error: habitError } = await updateHabit(habitId, habitFieldsFromForm(values));

      if (habitError) {
        setSaving(false);
        Alert.alert('Erro', errorMessageFor(habitError, habitError));
        return;
      }

      // Nome e meta numérica vão gravados nos alarmes ("Feito" x
      // "Registrar"): reagenda em segundo plano para refletir a edição já
      // na próxima notificação.
      reminderSyncService.syncReminders(user.id);

      setSaving(false);
      hapticFeedback.success();
      Alert.alert('Sucesso!', 'Hábito atualizado com sucesso!', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch {
      setSaving(false);
      Alert.alert('Erro', 'Ocorreu um erro ao salvar o hábito');
    }
  }, [validateForm, user?.id, values, habitId, updateHabit]);

  return {
    ...form,
    loading,
    saving,
    handleSubmit,
  };
}
