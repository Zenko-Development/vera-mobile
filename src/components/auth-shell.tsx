import { Image } from 'expo-image';
import { Moon, Sun } from 'lucide-react-native';
import type { PropsWithChildren } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useVeraTheme } from '@/theme/vera-theme';
import { AppText as Text } from '@/components/app-text';

export function AuthShell({ children, scroll = true }: PropsWithChildren<{ scroll?: boolean }>) {
  const { colors, dark, toggleTheme } = useVeraTheme();
  const { width, height } = useWindowDimensions();
  const portrait = height >= width;
  const compact = width < 600;
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom', 'left', 'right']}>
      <View style={[styles.frame, portrait && styles.framePortrait, compact && styles.frameCompact]}>
        <View style={[styles.logo, compact && styles.logoCompact]}>
          <Image
            accessibilityLabel="Вера"
            contentFit="contain"
            source={require('@/assets/images/vera-logo.svg')}
            style={styles.logoImage}
          />
        </View>
        <Pressable accessibilityLabel="Сменить тему" accessibilityRole="button" hitSlop={4} onPress={toggleTheme} style={[styles.theme, compact && styles.themeCompact, { backgroundColor: colors.elevated, borderColor: colors.border }]}>{dark ? <Sun size={20} color={colors.text} /> : <Moon size={20} color={colors.text} />}</Pressable>
        {scroll ? (
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scrollContent, portrait && styles.contentPortrait]}>
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.fixedContent, portrait && styles.contentPortrait]}>{children}</View>
        )}
        <Text style={[styles.copyright, { color: colors.muted }]}>© «Вера», 2026. Все права защищены.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  frame: { flex: 1, padding: 28, direction: 'ltr' },
  framePortrait: { paddingHorizontal: 20, paddingVertical: 18 },
  frameCompact: { paddingHorizontal: 14 },
  logo: { position: 'absolute', left: 28, top: 18, zIndex: 2, width: 154, height: 60 },
  logoCompact: { left: 14, width: 132, height: 52 },
  logoImage: { width: '100%', height: '100%' },
  theme: { position: 'absolute', right: 28, top: 24, zIndex: 2, width: 48, height: 48, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  themeCompact: { right: 14 },
  scrollContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 92, paddingHorizontal: 20 },
  fixedContent: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 92, paddingHorizontal: 20, overflow: 'hidden' },
  contentPortrait: { paddingHorizontal: 8, paddingTop: 100, paddingBottom: 72 },
  copyright: { position: 'absolute', left: 20, right: 20, bottom: 18, fontSize: 13, textAlign: 'center', opacity: 0.55 },
});
