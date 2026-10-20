import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react-native';
import type { PropsWithChildren } from 'react';
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { palette, useVeraTheme } from '@/theme/vera-theme';
import { AppText as Text } from '@/components/app-text';

export type FeedbackTone = 'error' | 'warning' | 'success' | 'info';

type FeedbackEntry = {
  id: string;
  message: string;
  tone: FeedbackTone;
  order: number;
};

type FeedbackContextValue = {
  publish: (entry: Omit<FeedbackEntry, 'order'>) => void;
  remove: (id: string) => void;
};

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export function FeedbackProvider({ children }: PropsWithChildren) {
  const [entries, setEntries] = useState<FeedbackEntry[]>([]);
  const sequence = useRef(0);

  const publish = useCallback((entry: Omit<FeedbackEntry, 'order'>) => {
    setEntries((current) => {
      const existing = current.find((item) => item.id === entry.id);
      if (existing?.message === entry.message && existing.tone === entry.tone) return current;
      const order = existing?.order ?? ++sequence.current;
      return [...current.filter((item) => item.id !== entry.id), { ...entry, order }].sort((left, right) => left.order - right.order);
    });
  }, []);

  const remove = useCallback((id: string) => {
    setEntries((current) => current.some((entry) => entry.id === id) ? current.filter((entry) => entry.id !== id) : current);
  }, []);

  const value = useMemo(() => ({ publish, remove }), [publish, remove]);
  return (
    <FeedbackContext.Provider value={value}>
      <View style={styles.provider}>
        {children}
        <FeedbackViewport entries={entries.slice(-3)} onDismiss={remove} />
      </View>
    </FeedbackContext.Provider>
  );
}

export function FeedbackNotice({ message, tone = 'error' }: { message?: string | null; tone?: FeedbackTone }) {
  const id = useId();
  const context = useContext(FeedbackContext);

  useEffect(() => {
    if (message) context?.publish({ id, message, tone });
    else context?.remove(id);
    return () => context?.remove(id);
  }, [context, id, message, tone]);

  return null;
}

export function ErrorBanner({ message }: { message?: string | null }) {
  return <FeedbackNotice message={message} tone="error" />;
}

export function WarningBanner({ message }: { message?: string | null }) {
  return <FeedbackNotice message={message} tone="warning" />;
}

export function SuccessBanner({ message }: { message?: string | null }) {
  return <FeedbackNotice message={message} tone="success" />;
}

export function InfoBanner({ message }: { message?: string | null }) {
  return <FeedbackNotice message={message} tone="info" />;
}

function FeedbackViewport({ entries, onDismiss }: { entries: FeedbackEntry[]; onDismiss: (id: string) => void }) {
  const insets = useSafeAreaInsets();
  if (!entries.length) return null;
  return (
    <View pointerEvents="box-none" style={[styles.viewport, { top: insets.top + 12 }]}>
      <View pointerEvents="box-none" style={styles.stack}>
        {entries.map((entry) => <FeedbackCard key={entry.id} entry={entry} onDismiss={() => onDismiss(entry.id)} />)}
      </View>
    </View>
  );
}

function FeedbackCard({ entry, onDismiss }: { entry: FeedbackEntry; onDismiss: () => void }) {
  const { colors } = useVeraTheme();
  const [translateY] = useState(() => new Animated.Value(-220));
  const [opacity] = useState(() => new Animated.Value(0));
  const [cardHeight, setCardHeight] = useState(80);
  const config = {
    error: { background: colors.softDanger, foreground: palette.danger, Icon: CircleAlert },
    warning: { background: colors.softWarning, foreground: palette.warning, Icon: TriangleAlert },
    success: { background: colors.softSuccess, foreground: palette.success, Icon: CircleCheck },
    info: { background: colors.softPrimary, foreground: palette.primaryStrong, Icon: Info },
  }[entry.tone];
  const NoticeIcon = config.Icon;

  const restorePosition = useCallback(() => {
    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        speed: 24,
        bounciness: 4,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 120,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, translateY]);

  const dismiss = useCallback(() => {
    translateY.stopAnimation();
    opacity.stopAnimation();
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -(cardHeight + 48),
        duration: 170,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 140,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) onDismiss();
    });
  }, [cardHeight, onDismiss, opacity, translateY]);

  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dy < -6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderGrant: () => {
      translateY.stopAnimation();
      opacity.stopAnimation();
    },
    onPanResponderMove: (_, gesture) => {
      const offset = Math.min(0, gesture.dy);
      translateY.setValue(offset);
      opacity.setValue(Math.max(0.35, 1 - Math.abs(offset) / (cardHeight + 48)));
    },
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy < -48 || gesture.vy < -0.55) dismiss();
      else restorePosition();
    },
    onPanResponderTerminate: restorePosition,
  }), [cardHeight, dismiss, opacity, restorePosition, translateY]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
    return () => {
      translateY.stopAnimation();
      opacity.stopAnimation();
    };
  }, [opacity, translateY]);

  return (
    <Animated.View
      {...panResponder.panHandlers}
      accessibilityHint="Проведите вверх, чтобы скрыть"
      accessibilityLiveRegion="assertive"
      accessibilityRole="alert"
      onLayout={(event) => setCardHeight(event.nativeEvent.layout.height)}
      style={[
        styles.card,
        { backgroundColor: config.background, borderColor: config.foreground, opacity, transform: [{ translateY }] },
      ]}>
      <NoticeIcon size={20} color={config.foreground} />
      <Text maxFontSizeMultiplier={1.2} style={[styles.message, { color: config.foreground }]}>{entry.message}</Text>
      <Pressable accessibilityLabel="Закрыть уведомление" accessibilityRole="button" hitSlop={8} onPress={dismiss} style={styles.close}>
        <X size={18} color={config.foreground} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  provider: { flex: 1 },
  viewport: { position: 'absolute', left: 16, right: 16, zIndex: 10_000, elevation: 24, alignItems: 'center' },
  stack: { width: '100%', maxWidth: 680, gap: 8 },
  card: {
    width: '100%',
    minHeight: 54,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 15,
    paddingRight: 10,
    paddingVertical: 12,
    flexDirection: 'row',
    direction: 'ltr',
    alignItems: 'center',
    gap: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 14,
  },
  message: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 14, lineHeight: 20, fontWeight: '600', includeFontPadding: false },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
