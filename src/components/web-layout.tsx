import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { useVeraTheme } from '@/theme/vera-theme';
import { AppText as Text } from '@/components/app-text';

export function PageHeader({ title, counter, action }: { title: string; counter?: number; action?: ReactNode }) {
  const { colors } = useVeraTheme();
  const { width } = useWindowDimensions();
  const compact = width < 840;
  return (
    <View style={[styles.header, compact && styles.headerCompact]}>
      <View style={styles.titleRow}>
        <Text style={[styles.title, compact && styles.titleCompact, { color: colors.text }]}>{title}</Text>
        {counter !== undefined ? <Text style={[styles.counter, { color: colors.muted }]}>{counter}</Text> : null}
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 48, paddingRight: 170, marginBottom: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerCompact: { minHeight: 48, paddingRight: 60 },
  titleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 28, lineHeight: 34, fontWeight: '600', letterSpacing: -0.5, textAlign: 'left' },
  titleCompact: { fontSize: 23, lineHeight: 28 },
  counter: { flexShrink: 0, marginTop: 8, fontSize: 15, textAlign: 'left' },
});
