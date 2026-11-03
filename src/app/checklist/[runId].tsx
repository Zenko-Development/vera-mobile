import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { patchCallHistory } from '@/api/call-history';
import { authorizedRequest, errorMessage } from '@/api/client';
import type { ApiEnvelope, ChecklistAnswer, ChecklistForm, ChecklistQuestion, ChecklistResult, ChecklistRun } from '@/api/types';
import { AppText as Text } from '@/components/app-text';
import { AppShell } from '@/components/app-shell';
import { confirmAction } from '@/components/confirm-action';
import { BrandLoader, Button, Card, ErrorBanner, Icon, iconNames } from '@/components/vera-ui';
import { PageHeader } from '@/components/web-layout';
import { sendCurrentLocation } from '@/services/location-task';
import { useSession } from '@/session/session-provider';
import { palette, useVeraTheme } from '@/theme/vera-theme';

type DraftAnswer = string | string[];

export default function ChecklistFormScreen() {
  const { colors } = useVeraTheme();
  const { width, height } = useWindowDimensions();
  const portrait = height >= width;
  const compact = width < 700;
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const { ready, session, setActiveRun, setLastRunId } = useSession();
  const [form, setForm] = useState<ChecklistForm | null>(null);
  const [answers, setAnswers] = useState<Record<string, DraftAnswer>>({});
  const [savedQuestionIds, setSavedQuestionIds] = useState<Set<string>>(() => new Set());
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!runId) return;
    setLoading(true);
    try {
      const [formResponse, answersResponse] = await Promise.all([
        authorizedRequest<ApiEnvelope<ChecklistForm>>(`/checklist-runs/${runId}/form`),
        authorizedRequest<ApiEnvelope<ChecklistAnswer[]>>(`/checklist-runs/${runId}/answers/`),
      ]);
      const restored: Record<string, DraftAnswer> = {};
      for (const answer of answersResponse.data) {
        restored[answer.checklist_question_id] = answer.option_ids.length ? answer.option_ids : answer.value;
      }
      setForm({ ...formResponse.data, questions: [...formResponse.data.questions].sort((a, b) => a.position - b.position) });
      setAnswers(restored);
      setSavedQuestionIds(new Set(answersResponse.data.map((answer) => answer.checklist_question_id)));
      const firstEmpty = formResponse.data.questions.findIndex((question) => restored[question.id] === undefined);
      setIndex(firstEmpty >= 0 ? firstEmpty : Math.max(formResponse.data.questions.length - 1, 0));
    } catch (caught) { setError(errorMessage(caught, 'Не удалось загрузить форму')); }
    finally { setLoading(false); }
  }, [runId]);

  useEffect(() => {
    if (!ready || !session) return;
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [ready, session, load]);

  const question = form?.questions[index];
  const answeredCount = useMemo(() => form?.questions.filter((item) => hasAnswer(answers[item.id])).length ?? 0, [form, answers]);

  if (ready && !session) return <Redirect href="/login" />;
  if (loading) return <AppShell><View style={styles.statePage}><PageHeader title="Медицинская форма" /><View style={[styles.stateCard, styles.loadingStateCard, { borderColor: colors.border }]}><BrandLoader label="Восстанавливаем ответы…" /></View></View></AppShell>;
  if (!form || !question) return <AppShell><View style={styles.statePage}><PageHeader title="Медицинская форма" /><View style={[styles.stateCard, { backgroundColor: colors.card, borderColor: colors.border }]}><ErrorBanner message={error ?? 'Форма недоступна'} /><Button title="Вернуться к формам" variant="secondary" onPress={() => router.replace('/checklists')} /></View></View></AppShell>;
  const currentForm = form;
  const currentQuestion = question;

  function update(value: DraftAnswer) {
    setAnswers((current) => ({ ...current, [currentQuestion.id]: value }));
    setError(null);
  }

  async function saveAndContinue() {
    const value = answers[currentQuestion.id];
    if (currentQuestion.required && !hasAnswer(value)) {
      setError('Ответьте на обязательный вопрос.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (hasAnswer(value)) {
        const body = currentQuestion.type === 'single' || currentQuestion.type === 'multiple'
          ? { option_ids: Array.isArray(value) ? value : [value] }
          : { value: Array.isArray(value) ? value.join(',') : value.trim() };
        await authorizedRequest(`/checklist-runs/${runId}/answers/${currentQuestion.id}`, {
          method: 'PUT', idempotent: true, body: JSON.stringify(body),
        });
        setSavedQuestionIds((current) => new Set(current).add(currentQuestion.id));
      } else if (savedQuestionIds.has(currentQuestion.id)) {
        await authorizedRequest(`/checklist-runs/${runId}/answers/${currentQuestion.id}`, {
          method: 'DELETE', idempotent: true,
        });
        setSavedQuestionIds((current) => {
          const next = new Set(current);
          next.delete(currentQuestion.id);
          return next;
        });
      }
      if (index < currentForm.questions.length - 1) setIndex((current) => current + 1);
      else await complete();
    } catch (caught) { setError(errorMessage(caught, 'Не удалось сохранить ответ')); }
    finally { setSaving(false); }
  }

  async function complete() {
    // A denied permission or unavailable GPS must not block saving the medical result.
    // The map screen keeps a separate retry action for obtaining a fresh point.
    await sendCurrentLocation().catch(() => undefined);
    const response = await authorizedRequest<ApiEnvelope<{ run: ChecklistRun; result: ChecklistResult }>>(`/checklist-runs/${runId}/complete`, {
      method: 'POST', idempotent: true,
    });
    setActiveRun(null);
    await setLastRunId(response.data.run.id);
    await patchCallHistory(response.data.run.emergency_call_id, { resultTitle: response.data.result.title });
    try {
      await authorizedRequest(`/emergency-calls/${response.data.run.emergency_call_id}/destination/resolve`, { method: 'POST', idempotent: true });
    } catch {
      // The map screen can retry and provides a precise error state.
    }
    router.replace({ pathname: '/map', params: { runId: response.data.run.id } });
  }

  function cancel() {
    confirmAction({ title: 'Отменить заполнение?', message: 'Сохранённые ответы останутся в истории, но результат не будет рассчитан.', confirmText: 'Отменить', destructive: true, onConfirm: () => void cancelConfirmed() });
  }

  async function cancelConfirmed() {
    setSaving(true);
    try {
      await authorizedRequest(`/checklist-runs/${runId}/cancel`, { method: 'POST', idempotent: true });
      setActiveRun(null);
      router.replace('/home');
    } catch (caught) { setError(errorMessage(caught)); setSaving(false); }
  }

  return (
    <AppShell>
      <View style={styles.formPage}>
      <ScrollView style={styles.formScroll} contentContainerStyle={[styles.formContent, portrait && styles.formContentPortrait]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <PageHeader title="Медицинская форма" />
      <View style={[styles.topBar, { backgroundColor: colors.card, borderColor: colors.border }]}> 
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backLink}><Icon name={iconNames.back} color={colors.text} size={19} /><Text style={[styles.backText, { color: colors.text }]}>К формам</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={cancel} disabled={saving} style={styles.cancelButton}><Text style={[styles.cancelText, { color: palette.danger }]}>Отменить</Text></Pressable>
      </View>

      <View style={styles.progressHeader}>
        <Text style={[styles.progressText, { color: colors.muted }]}>Вопрос {index + 1} из {currentForm.questions.length}</Text>
        <Text style={[styles.progressText, { color: colors.muted }]}>Заполнено {answeredCount}</Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.border }]}>
        <View style={[styles.progress, { width: `${((index + 1) / currentForm.questions.length) * 100}%`, backgroundColor: palette.primary }]} />
      </View>

      <Card style={[styles.questionCard, portrait && styles.questionCardPortrait]}>
        <View style={styles.questionMeta}>
          <View style={[styles.number, { backgroundColor: colors.softPrimary }]}><Text style={{ color: palette.primaryStrong, fontWeight: '800' }}>{index + 1}</Text></View>
          {currentQuestion.required ? <Text style={[styles.required, { color: palette.danger }]}>Обязательный</Text> : <Text style={[styles.required, { color: colors.muted }]}>Необязательный</Text>}
        </View>
        <Text style={[styles.question, compact && styles.questionCompact, { color: colors.text }]}>{currentQuestion.question}</Text>
        <AnswerControl question={currentQuestion} value={answers[currentQuestion.id]} onChange={update} />
      </Card>
      <ErrorBanner message={error} />
      <Text style={[styles.saveHint, { color: colors.faint }]}>Каждый ответ сохраняется на сервере перед переходом к следующему вопросу.</Text>
      </ScrollView>
        <View style={[styles.footer, { backgroundColor: colors.background, borderColor: colors.border }]}> 
          <View style={[styles.footerInner, compact && styles.footerInnerCompact]}>
            <Button title="Назад" variant="secondary" disabled={index === 0 || saving} onPress={() => setIndex((current) => Math.max(current - 1, 0))} style={styles.backButton} />
            <Button title={index === currentForm.questions.length - 1 ? 'Получить результат' : 'Сохранить и далее'} loading={saving} onPress={() => void saveAndContinue()} style={styles.nextButton} />
          </View>
        </View>
      </View>
    </AppShell>
  );
}

function AnswerControl({ question, value, onChange }: { question: ChecklistQuestion; value: DraftAnswer | undefined; onChange: (value: DraftAnswer) => void }) {
  const { colors } = useVeraTheme();
  if (question.type === 'boolean') {
    return <View style={styles.choiceList}><Choice title="Да" selected={value === 'true'} onPress={() => onChange('true')} /><Choice title="Нет" selected={value === 'false'} onPress={() => onChange('false')} /></View>;
  }
  if (question.type === 'single' || question.type === 'multiple') {
    const selected = Array.isArray(value) ? value : value ? [value] : [];
    return (
      <View style={styles.choiceList}>
        {question.options.map((option) => (
          <Choice
            key={option.id}
            title={option.label ?? option.option ?? option.value ?? 'Вариант ответа'}
            selected={selected.includes(option.id)}
            multiple={question.type === 'multiple'}
            onPress={() => onChange(question.type === 'single' ? [option.id] : selected.includes(option.id) ? selected.filter((id) => id !== option.id) : [...selected, option.id])}
          />
        ))}
      </View>
    );
  }
  return (
    <TextInput
      value={typeof value === 'string' ? value : ''}
      onChangeText={onChange}
      keyboardType={question.type === 'number' ? 'decimal-pad' : 'default'}
      multiline={question.type === 'text'}
      placeholder={question.type === 'number' ? 'Введите число' : 'Введите ответ'}
      placeholderTextColor={colors.faint}
      selectionColor={palette.primary}
      maxFontSizeMultiplier={1.15}
      style={[styles.textInput, question.type === 'text' && styles.multiline, { backgroundColor: colors.input, borderColor: colors.border, color: colors.text }]}
    />
  );
}

function Choice({ title, selected, multiple, onPress }: { title: string; selected: boolean; multiple?: boolean; onPress: () => void }) {
  const { colors } = useVeraTheme();
  return (
    <Pressable accessibilityRole={multiple ? 'checkbox' : 'radio'} accessibilityState={{ checked: selected }} onPress={onPress} style={({ pressed }) => [styles.choice, { backgroundColor: selected ? colors.softPrimary : colors.input, borderColor: selected ? palette.primary : colors.border }, pressed && styles.pressed]}>
      <View style={[multiple ? styles.checkbox : styles.radio, { borderColor: selected ? palette.primary : colors.faint, backgroundColor: selected ? palette.primary : 'transparent' }]}>
        {selected ? <Icon name={iconNames.check} color={palette.white} size={multiple ? 14 : 11} /> : null}
      </View>
      <Text style={[styles.choiceText, { color: colors.text }]}>{title}</Text>
    </Pressable>
  );
}

function hasAnswer(value: DraftAnswer | undefined) {
  return Array.isArray(value) ? value.length > 0 : typeof value === 'string' && value.trim().length > 0;
}

const styles = StyleSheet.create({
  formPage: { flex: 1, minWidth: 0, minHeight: 0, direction: 'ltr' },
  statePage: { flex: 1, minWidth: 0, minHeight: 0, direction: 'ltr' },
  stateCard: { flex: 1, minHeight: 220, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 },
  loadingStateCard: { overflow: 'hidden', padding: 0 },
  formScroll: { flex: 1 },
  formContent: { width: '100%', maxWidth: 980, alignSelf: 'center', gap: 14, paddingBottom: 18 },
  formContentPortrait: { paddingHorizontal: 2 },
  topBar: { minHeight: 60, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  backLink: { minHeight: 48, borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10 },
  backText: { fontSize: 14, fontWeight: '500' },
  cancelButton: { minHeight: 48, borderRadius: 10, justifyContent: 'center', paddingHorizontal: 12 },
  cancelText: { fontSize: 14, fontWeight: '700' },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  progressText: { fontSize: 13, fontWeight: '600' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  progress: { height: '100%', borderRadius: 3 },
  questionCard: { paddingVertical: 26, gap: 22 },
  questionCardPortrait: { paddingHorizontal: 20, paddingVertical: 22, gap: 18 },
  questionMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  number: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  required: { fontSize: 13, fontWeight: '700' },
  question: { fontSize: 25, lineHeight: 34, fontWeight: '700', letterSpacing: -0.4 },
  questionCompact: { fontSize: 22, lineHeight: 30 },
  choiceList: { gap: 12 },
  choice: { minHeight: 64, borderRadius: 14, borderWidth: 1, paddingHorizontal: 17, flexDirection: 'row', alignItems: 'center', gap: 14 },
  pressed: { opacity: 0.78 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  checkbox: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  choiceText: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 17, lineHeight: 24, fontWeight: '600' },
  textInput: { minHeight: 64, borderWidth: 1, borderRadius: 14, paddingHorizontal: 17, fontSize: 18, direction: 'ltr', textAlign: 'left', includeFontPadding: false },
  multiline: { minHeight: 150, paddingTop: 17, textAlignVertical: 'top' },
  saveHint: { fontSize: 13, lineHeight: 19, textAlign: 'center', paddingHorizontal: 28 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, padding: 14 },
  footerInner: { width: '100%', maxWidth: 900, alignSelf: 'center', flexDirection: 'row', gap: 8 },
  footerInnerCompact: { alignItems: 'stretch' },
  backButton: { flex: 0.38 },
  nextButton: { flex: 0.62 },
});
