// components/stats/AiInsightsCard.tsx
import { Icon } from '@/components/ui/Icon';
import { IconName } from '@/constants/Icons';
import { useTheme } from '@/contexts/ThemeContext';
import type { SavedInsights } from '@/hooks/useAiInsights';
import { InsightKind } from '@/utils/aiInsights';
import { format, isSameDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface AiInsightsCardProps {
  saved: SavedInsights | null;
  loading: boolean;
  error: string | null;
  onGenerate: () => void;
  /** Análise de um hábito só (tela de detalhes): outros textos, sem o nome do hábito em cada item. */
  variant?: 'overview' | 'habit';
}

const TEXTS = {
  overview: {
    subtitle: 'Padrões e sugestões das últimas 8 semanas',
    analyze: 'Analisar meus hábitos',
    analyzing: 'Analisando seus hábitos',
    privacy:
      'Os nomes e o histórico dos seus hábitos são enviados a um serviço de IA externo (por padrão, o Google Gemini) para gerar a análise. A IA pode errar.',
  },
  habit: {
    subtitle: 'Padrões e sugestões deste hábito nas últimas 12 semanas',
    analyze: 'Analisar este hábito',
    analyzing: 'Analisando o hábito',
    privacy:
      'O nome e o histórico deste hábito são enviados a um serviço de IA externo (por padrão, o Google Gemini) para gerar a análise. A IA pode errar.',
  },
} as const;

const KIND_LABEL: Record<InsightKind, string> = {
  positive: 'Indo bem',
  attention: 'Atenção',
  suggestion: 'Sugestão',
};

const KIND_ICON: Record<InsightKind, IconName> = {
  positive: 'trendingUp',
  attention: 'alertTriangle',
  suggestion: 'lightbulb',
};

export const AiInsightsCard = React.memo(function AiInsightsCard({
  saved,
  loading,
  error,
  onGenerate,
  variant = 'overview',
}: AiInsightsCardProps) {
  const { colors } = useTheme();
  const texts = TEXTS[variant];
  const showHabitName = variant === 'overview';

  const kindColor = (kind: InsightKind) =>
    kind === 'positive' ? colors.success : kind === 'attention' ? colors.warning : colors.primary;
  const kindBackground = (kind: InsightKind) =>
    kind === 'positive'
      ? colors.successLight
      : kind === 'attention'
        ? colors.warningLight
        : colors.primaryLight;

  const generatedAt = saved ? new Date(saved.generatedAt) : null;
  // A cota é do dia: o que restava numa análise de ontem não vale mais.
  const remainingToday =
    saved && generatedAt && isSameDay(generatedAt, new Date()) ? saved.remaining : null;

  return (
    <View
      style={[
        styles.card,
        variant === 'habit' && styles.cardInSection,
        { backgroundColor: colors.surface },
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.iconCircle, { backgroundColor: colors.primaryLight }]}>
          <Icon name="sparkles" size={18} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
            Análise com IA
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{texts.subtitle}</Text>
        </View>
      </View>

      {saved && (
        <View style={styles.result}>
          {saved.result.summary ? (
            <Text style={[styles.summary, { color: colors.textPrimary }]}>
              {saved.result.summary}
            </Text>
          ) : null}
          {saved.result.insights.map((insight, index) => (
            <View
              key={index}
              style={[styles.insight, { borderColor: colors.border }]}
              accessible
              accessibilityLabel={`${KIND_LABEL[insight.kind]}${
                showHabitName && insight.habit ? `, ${insight.habit}` : ''
              }: ${insight.title}. ${insight.detail}`}
            >
              <View style={[styles.insightIcon, { backgroundColor: kindBackground(insight.kind) }]}>
                <Icon name={KIND_ICON[insight.kind]} size={16} color={kindColor(insight.kind)} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.insightKind, { color: kindColor(insight.kind) }]}>
                  {KIND_LABEL[insight.kind]}
                  {showHabitName && insight.habit ? ` · ${insight.habit}` : ''}
                </Text>
                <Text style={[styles.insightTitle, { color: colors.textPrimary }]}>
                  {insight.title}
                </Text>
                <Text style={[styles.insightDetail, { color: colors.textSecondary }]}>
                  {insight.detail}
                </Text>
              </View>
            </View>
          ))}
          {generatedAt && (
            <Text style={[styles.meta, { color: colors.textTertiary }]}>
              Gerada{saved?.provider ? ` por ${saved.provider}` : ''} em{' '}
              {format(generatedAt, "d 'de' MMMM 'às' HH:mm", { locale: ptBR })}
              {remainingToday !== null
                ? ` · ${remainingToday === 1 ? 'resta 1 análise' : `restam ${remainingToday} análises`} hoje`
                : ''}
            </Text>
          )}
        </View>
      )}

      {error && (
        <Text
          style={[styles.error, { color: colors.danger }]}
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          {error}
        </Text>
      )}

      <TouchableOpacity
        style={[styles.button, { backgroundColor: loading ? colors.border : colors.primary }]}
        onPress={onGenerate}
        disabled={loading}
        accessibilityRole="button"
        accessibilityState={{ busy: loading, disabled: loading }}
        accessibilityLabel={
          loading ? texts.analyzing : saved ? 'Gerar nova análise' : texts.analyze
        }
      >
        {loading ? (
          <>
            <ActivityIndicator size="small" color={colors.textPrimary} />
            <Text style={[styles.buttonText, { color: colors.textPrimary }]}>Analisando...</Text>
          </>
        ) : (
          <Text style={[styles.buttonText, { color: colors.textInverse }]}>
            {saved ? 'Gerar nova análise' : texts.analyze}
          </Text>
        )}
      </TouchableOpacity>

      <Text style={[styles.privacy, { color: colors.textTertiary }]}>{texts.privacy}</Text>
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: 12, padding: 16, marginTop: 20 },
  cardInSection: { marginTop: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, fontWeight: '700' },
  subtitle: { fontSize: 13, marginTop: 2 },
  result: { marginTop: 16, gap: 10 },
  summary: { fontSize: 15, lineHeight: 21 },
  insight: {
    flexDirection: 'row',
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  insightIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightKind: { fontSize: 12, fontWeight: '600' },
  insightTitle: { fontSize: 15, fontWeight: '600', marginTop: 2 },
  insightDetail: { fontSize: 14, lineHeight: 20, marginTop: 2 },
  meta: { fontSize: 12, marginTop: 4 },
  error: { fontSize: 14, marginTop: 14 },
  button: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    paddingVertical: 12,
    marginTop: 16,
  },
  buttonText: { fontSize: 15, fontWeight: '600' },
  privacy: { fontSize: 12, lineHeight: 17, marginTop: 10, textAlign: 'center' },
});
