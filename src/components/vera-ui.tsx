import { SymbolView } from 'expo-symbols';
import { Image } from 'expo-image';
import type { PropsWithChildren, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import type { GestureResponderEvent } from 'react-native';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText as Text } from '@/components/app-text';
import { FeedbackNotice } from '@/components/feedback-overlay';
import { layout, palette, useVeraTheme } from '@/theme/vera-theme';

export { ErrorBanner, InfoBanner, SuccessBanner, WarningBanner } from '@/components/feedback-overlay';

type IconName = { ios: string; android: string };

export function Icon({ name, color, size = 22 }: { name: IconName; color: string; size?: number }) {
  return (
    <SymbolView
      name={name as never}
      size={size}
      tintColor={color}
      fallback={<Text style={{ color, fontSize: size * 0.72 }}>●</Text>}
    />
  );
}

export function Screen({
  children,
  scroll = true,
  footer,
  style,
}: PropsWithChildren<{ scroll?: boolean; footer?: ReactNode; style?: StyleProp<ViewStyle> }>) {
  const { colors } = useVeraTheme();
  const content = <View style={[styles.screenContent, style]}>{children}</View>;
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {content}
        </ScrollView>
      ) : (
        <View style={styles.flex}>{content}</View>
      )}
      {footer}
    </SafeAreaView>
  );
}

export function Header({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  const { colors } = useVeraTheme();
  return (
    <View style={styles.header}>
      <View style={styles.headerText}>
        {eyebrow ? <Text style={[styles.eyebrow, { color: palette.primaryStrong }]}>{eyebrow}</Text> : null}
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        {description ? <Text style={[styles.description, { color: colors.muted }]}>{description}</Text> : null}
      </View>
      {action}
    </View>
  );
}

export function Card({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const { colors } = useVeraTheme();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }, style]}>{children}</View>;
}

export function Field({ label, hint, error, ...props }: TextInputProps & { label: string; hint?: string; error?: string }) {
  const { colors } = useVeraTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <TextInput
        maxFontSizeMultiplier={1.15}
        placeholderTextColor={colors.faint}
        selectionColor={palette.primary}
        style={[
          styles.input,
          { backgroundColor: colors.input, borderColor: error ? palette.danger : colors.border, color: colors.text },
        ]}
        {...props}
      />
      <FeedbackNotice message={error} tone="error" />
      {hint ? <Text style={[styles.hint, { color: colors.muted }]}>{hint}</Text> : null}
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  style,
}: {
  title: string;
  onPress: (event: GestureResponderEvent) => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useVeraTheme();
  const background =
    variant === 'primary' ? palette.primary : variant === 'danger' ? colors.softDanger : variant === 'ghost' ? 'transparent' : colors.input;
  const foreground = variant === 'danger' ? palette.danger : variant === 'primary' ? palette.white : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, borderColor: variant === 'ghost' ? colors.border : background },
        (disabled || loading) && styles.buttonDisabled,
        pressed && styles.buttonPressed,
        style,
      ]}>
      {loading || icon ? <View pointerEvents="none" style={styles.buttonLeading}>{loading ? <ActivityIndicator color={foreground} /> : icon ? <Icon name={icon} color={foreground} size={19} /> : null}</View> : null}
      <Text style={[styles.buttonText, { color: foreground }]}>{title}</Text>
    </Pressable>
  );
}

export function StatusPill({ tone, children }: PropsWithChildren<{ tone: 'info' | 'success' | 'warning' | 'danger' | 'neutral' }>) {
  const { colors } = useVeraTheme();
  const values = {
    info: [colors.softPrimary, palette.primaryStrong],
    success: [colors.softSuccess, palette.success],
    warning: [colors.softWarning, palette.warning],
    danger: [colors.softDanger, palette.danger],
    neutral: [colors.input, colors.muted],
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: values[0] }]}>
      <View style={[styles.pillDot, { backgroundColor: values[1] }]} />
      <Text style={[styles.pillText, { color: values[1] }]}>{children}</Text>
    </View>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  const { colors } = useVeraTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.input }]}>
        <Icon name={{ ios: 'waveform.path.ecg', android: 'ecg_heart' }} color={colors.muted} size={28} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.emptyDescription, { color: colors.muted }]}>{description}</Text>
    </View>
  );
}

export function LoadingScreen({ label = 'Загружаем данные…' }: { label?: string }) {
  const { colors } = useVeraTheme();
  return (
    <SafeAreaView style={[styles.loadingScreen, { backgroundColor: colors.background }]} edges={['top', 'bottom', 'left', 'right']}>
      <BrandLoader label={label} />
    </SafeAreaView>
  );
}

export function BrandLoader({ label = 'Загружаем данные…' }: { label?: string }) {
  const { colors } = useVeraTheme();
  const [rotation] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 1_100,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [rotation]);

  const rotate = rotation.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <View style={[styles.brandLoader, { backgroundColor: colors.background }]} accessibilityRole="progressbar" accessibilityLabel={label}>
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Image
          contentFit="contain"
          source={require('@/assets/images/vera-logo-icon.svg')}
          style={styles.loadingLogo}
        />
      </Animated.View>
    </View>
  );
}

export const iconNames = {
  home: { ios: 'house.fill', android: 'home' },
  form: { ios: 'list.clipboard.fill', android: 'assignment' },
  route: { ios: 'location.fill', android: 'near_me' },
  settings: { ios: 'gearshape.fill', android: 'settings' },
  ambulance: { ios: 'cross.case.fill', android: 'emergency' },
  arrow: { ios: 'arrow.right', android: 'arrow_forward' },
  back: { ios: 'chevron.left', android: 'arrow_back_ios_new' },
  clock: { ios: 'clock.fill', android: 'schedule' },
  gps: { ios: 'location.fill', android: 'my_location' },
  check: { ios: 'checkmark.circle.fill', android: 'check_circle' },
  scan: { ios: 'qrcode.viewfinder', android: 'qr_code_scanner' },
} satisfies Record<string, IconName>;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  screenContent: {
    width: '100%',
    minWidth: 0,
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 128,
    gap: 20,
  },
  header: { minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 },
  headerText: { flex: 1, minWidth: 0, gap: 5 },
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  title: { flexShrink: 1, fontSize: 30, lineHeight: 35, fontWeight: '700', letterSpacing: -0.8 },
  description: { flexShrink: 1, fontSize: 16, lineHeight: 23 },
  card: { minWidth: 0, borderWidth: StyleSheet.hairlineWidth, borderRadius: layout.cardRadius, padding: 20, gap: 14 },
  field: { minWidth: 0, gap: 8 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  input: { width: '100%', minWidth: 0, minHeight: 52, borderWidth: 1, borderRadius: layout.controlRadius, paddingHorizontal: 15, paddingVertical: 11, fontSize: 16, direction: 'ltr', textAlign: 'left', includeFontPadding: false },
  button: { minWidth: 0, minHeight: 48, borderRadius: layout.controlRadius, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, direction: 'ltr' },
  buttonLeading: { width: 22, height: 22, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  buttonText: { minWidth: 0, flexShrink: 1, fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center', includeFontPadding: false },
  buttonDisabled: { opacity: 0.5 },
  buttonPressed: { transform: [{ translateY: 1 }], opacity: 0.88 },
  pill: { maxWidth: '100%', alignSelf: 'flex-start', minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 14, paddingHorizontal: 10 },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { flexShrink: 1, fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', paddingVertical: 28, paddingHorizontal: 20, gap: 8 },
  emptyIcon: { width: 58, height: 58, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  emptyDescription: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  loadingScreen: { flex: 1 },
  brandLoader: { flex: 1, width: '100%', minHeight: 220, alignItems: 'center', justifyContent: 'center', padding: 24 },
  loadingLogo: { width: 78, height: 78 },
});
