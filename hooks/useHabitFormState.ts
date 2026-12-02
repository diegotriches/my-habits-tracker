// hooks/useHabitFormState.ts
// Estado comum aos formulários de criar e editar hábito: campos básicos, meta
// numérica, frequência (com o modal que pode ser cancelado) e os resumos. As
// regras ficam em `utils/habitForm.ts`.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { FrequencyGoalPeriod, HabitFrequencyType, HabitType } from '@/types/database';
import { HABIT_COLORS, getAllTargetUnits } from '@/constants/HabitForm';
import { hapticFeedback } from '@/utils/haptics';
import {
  DEFAULT_FREQUENCY,
  FrequencyValues,
  HabitFormValues,
  frequencySummary,
  targetSummary,
  validateHabitForm,
} from '@/utils/habitForm';

export function useHabitFormState() {
  // Básico
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [habitType, setHabitType] = useState<HabitType>('positive');
  const [selectedColor, setSelectedColor] = useState<string>(HABIT_COLORS[0]);

  // Meta
  const [hasTarget, setHasTarget] = useState(false);
  const [targetValue, setTargetValue] = useState('');
  const [targetUnit, setTargetUnit] = useState('');
  const [showTargetInline, setShowTargetInline] = useState(false);

  // Frequência
  const [frequencyType, setFrequencyType] = useState<HabitFrequencyType>(
    DEFAULT_FREQUENCY.frequencyType
  );
  const [frequencyDays, setFrequencyDays] = useState<number[]>(DEFAULT_FREQUENCY.frequencyDays);
  const [hasFrequencyGoal, setHasFrequencyGoal] = useState(DEFAULT_FREQUENCY.hasFrequencyGoal);
  const [frequencyGoalValue, setFrequencyGoalValue] = useState(
    DEFAULT_FREQUENCY.frequencyGoalValue
  );
  const [frequencyGoalPeriod, setFrequencyGoalPeriod] = useState<FrequencyGoalPeriod>(
    DEFAULT_FREQUENCY.frequencyGoalPeriod
  );
  const [frequencyGoalCustomDays, setFrequencyGoalCustomDays] = useState(
    DEFAULT_FREQUENCY.frequencyGoalCustomDays
  );

  const [showFrequencyModal, setShowFrequencyModal] = useState(false);
  // Frequência ao abrir o modal, para restaurar se ele for cancelado.
  const frequencySnapshot = useRef<FrequencyValues | null>(null);

  const values = useMemo<HabitFormValues>(
    () => ({
      name,
      description,
      type: habitType,
      color: selectedColor,
      hasTarget,
      targetValue,
      targetUnit,
      frequencyType,
      frequencyDays,
      hasFrequencyGoal,
      frequencyGoalValue,
      frequencyGoalPeriod,
      frequencyGoalCustomDays,
    }),
    [
      name,
      description,
      habitType,
      selectedColor,
      hasTarget,
      targetValue,
      targetUnit,
      frequencyType,
      frequencyDays,
      hasFrequencyGoal,
      frequencyGoalValue,
      frequencyGoalPeriod,
      frequencyGoalCustomDays,
    ]
  );

  const setFrequency = useCallback((f: FrequencyValues) => {
    setFrequencyType(f.frequencyType);
    setFrequencyDays(f.frequencyDays);
    setHasFrequencyGoal(f.hasFrequencyGoal);
    setFrequencyGoalValue(f.frequencyGoalValue);
    setFrequencyGoalPeriod(f.frequencyGoalPeriod);
    setFrequencyGoalCustomDays(f.frequencyGoalCustomDays);
  }, []);

  /** Substitui todos os campos (hábito carregado na edição, rascunho da IA). */
  const setValues = useCallback(
    (v: HabitFormValues) => {
      setName(v.name);
      setDescription(v.description);
      setHabitType(v.type);
      setSelectedColor(v.color);
      setHasTarget(v.hasTarget);
      setTargetValue(v.targetValue);
      setTargetUnit(v.targetUnit);
      setFrequency(v);
    },
    [setFrequency]
  );

  const openFrequencyModal = useCallback(() => {
    frequencySnapshot.current = {
      frequencyType: values.frequencyType,
      frequencyDays: [...values.frequencyDays],
      hasFrequencyGoal: values.hasFrequencyGoal,
      frequencyGoalValue: values.frequencyGoalValue,
      frequencyGoalPeriod: values.frequencyGoalPeriod,
      frequencyGoalCustomDays: values.frequencyGoalCustomDays,
    };
    hapticFeedback.light();
    setShowFrequencyModal(true);
  }, [values]);

  const cancelFrequencyModal = useCallback(() => {
    if (frequencySnapshot.current) setFrequency(frequencySnapshot.current);
    setShowFrequencyModal(false);
  }, [setFrequency]);

  const confirmFrequencyModal = useCallback(() => {
    frequencySnapshot.current = null;
    setShowFrequencyModal(false);
  }, []);

  const validateForm = useCallback(() => validateHabitForm(values), [values]);
  const getFrequencySummary = useCallback(() => frequencySummary(values), [values]);
  const getTargetSummary = useCallback(() => targetSummary(values), [values]);
  const getAllUnits = useCallback(() => getAllTargetUnits(), []);

  return {
    values,
    setValues,
    validateForm,
    name,
    setName,
    description,
    setDescription,
    habitType,
    setHabitType,
    selectedColor,
    setSelectedColor,
    hasTarget,
    setHasTarget,
    targetValue,
    setTargetValue,
    targetUnit,
    setTargetUnit,
    showTargetInline,
    setShowTargetInline,
    frequencyType,
    setFrequencyType,
    frequencyDays,
    setFrequencyDays,
    hasFrequencyGoal,
    setHasFrequencyGoal,
    frequencyGoalValue,
    setFrequencyGoalValue,
    frequencyGoalPeriod,
    setFrequencyGoalPeriod,
    frequencyGoalCustomDays,
    setFrequencyGoalCustomDays,
    showFrequencyModal,
    openFrequencyModal,
    cancelFrequencyModal,
    confirmFrequencyModal,
    getFrequencySummary,
    getTargetSummary,
    getAllUnits,
  };
}
