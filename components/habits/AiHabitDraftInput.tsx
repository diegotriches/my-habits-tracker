// components/habits/AiHabitDraftInput.tsx
import { Icon } from '@/components/ui/Icon';
import { useTheme } from '@/contexts/ThemeContext';
import type { AiDraftMessage } from '@/hooks/useAiHabitDraft';
import { MAX_DRAFT_TEXT_LENGTH } from '@/utils/aiHabitDraft';
import { hapticFeedback } from '@/utils/haptics';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

interface AiHabitDraftInputProps {
  text: string;
  onChangeText: (text: string) => void;
  loading: boolean;
  message: AiDraftMessage | null;
  onSubmit: () => void;
}

/** "Descrever com IA": recolhido por padrão, para não pesar no formulário. */
export const AiHabitDraftInput = React.memo(function AiHabitDraftInput({
  text,
  onChangeText,
  loading,
  message,
  onSubmit,
}: AiHabitDraftInputProps) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const canSubmit = text.trim().length > 0 && !loading;

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => {
          hapticFeedback.light();
          setExpanded((v) => !v);
        }}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel="Descrever com IA"
        accessibilityHint="Escreva o hábito com suas palavras e a IA preenche o formulário"
      >
        <View style={[styles.iconCircle, { backgroundColor: colors.primaryLight }]}>
          <Icon name="sparkles" size={18} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>Descrever com IA</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Escreva o hábito e a IA preenche os campos
          </Text>
        </View>
        <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={18} color={colors.textTertiary} />
      </TouchableOpacity>

      {expanded && (
        <View style={styles.body}>
          <TextInput
            style={[
              styles.input,
              {
                color: colors.textPrimary,
                borderColor: colors.border,
                backgroundColor: colors.background,
              },
            ]}
            placeholder="Ex.: beber 2 litros de água todo dia, com lembrete às 9h e às 15h"
            placeholderTextColor={colors.textTertiary}
            value={text}
            onChangeText={onChangeText}
            multiline
            maxLength={MAX_DRAFT_TEXT_LENGTH}
            editable={!loading}
            accessibilityLabel="Descrição do hábito para a IA"
          />
          <TouchableOpacity
            style={[styles.button, { backgroundColor: canSubmit ? colors.primary : colors.border }]}
            onPress={onSubmit}
            disabled={!canSubmit}
            accessibilityRole="button"
            accessibilityState={{ busy: loading, disabled: !canSubmit }}
            accessibilityLabel={loading ? 'Preenchendo o formulário' : 'Preencher com IA'}
          >
            {loading ? (
              <>
                <ActivityIndicator size="small" color={colors.textPrimary} />
                <Text style={[styles.buttonText, { color: colors.textPrimary }]}>
                  Preenchendo...
                </Text>
              </>
            ) : (
              <Text
                style={[
                  styles.buttonText,
                  { color: canSubmit ? colors.textInverse : colors.textDisabled },
                ]}
              >
                Preencher com IA
              </Text>
            )}
          </TouchableOpacity>

          {message && (
            <Text
              style={[
                styles.message,
                { color: message.kind === 'success' ? colors.success : colors.danger },
              ]}
              accessibilityLiveRegion="polite"
            >
              {message.text}
            </Text>
          )}

          <Text style={[styles.privacy, { color: colors.textTertiary }]}>
            O texto é enviado a um serviço de IA externo (por padrão, o Google Gemini). Revise os
            campos antes de salvar.
          </Text>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, marginBottom: 20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 15, fontWeight: '600' },
  subtitle: { fontSize: 13, marginTop: 2 },
  body: { paddingHorizontal: 14, paddingBottom: 14 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    minHeight: 80,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  button: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingVertical: 12,
    marginTop: 10,
  },
  buttonText: { fontSize: 15, fontWeight: '600' },
  message: { fontSize: 14, marginTop: 10 },
  privacy: { fontSize: 12, marginTop: 8 },
});
