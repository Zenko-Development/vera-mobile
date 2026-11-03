import { Image } from 'expo-image';
import { router, usePathname } from 'expo-router';
import { Activity, Clock3, ListTodo, LogOut, MapPinned, Moon, Settings, Sun } from 'lucide-react-native';
import type { PropsWithChildren } from 'react';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { errorMessage } from '@/api/client';
import { useSession } from '@/session/session-provider';
import { palette, useVeraTheme } from '@/theme/vera-theme';
import { AppText as Text } from '@/components/app-text';
import { confirmAction } from '@/components/confirm-action';
import { ErrorBanner, WarningBanner } from '@/components/vera-ui';

const items = [
  { href: '/home', label: 'Вызовы', icon: Activity },
  { href: '/map', label: 'Карта', icon: MapPinned },
  { href: '/checklists', label: 'Формы', icon: ListTodo },
] as const;

export function AppShell({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const { colors, dark, toggleTheme } = useVeraTheme();
  const { width, height } = useWindowDimensions();
  const portrait = height >= width;
  const showClock = width >= 840;
  const { activeCall, activeRun, locationIssue, logout } = useSession();
  const [time, setTime] = useState(new Date());
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const interval = setInterval(() => setTime(new Date()), 1_000);
    return () => clearInterval(interval);
  }, []);

  function confirmLogout() {
    if (activeCall) {
      confirmAction({
        title: activeRun ? 'Сначала завершите форму' : 'Сначала закройте вызов',
        message: activeRun
          ? 'Перед завершением смены заполните или отмените текущую медицинскую форму, затем завершите либо отмените вызов.'
          : 'Перед завершением смены завершите либо отмените активный вызов.',
        confirmText: 'Перейти',
        onConfirm: () => activeRun
          ? router.replace({ pathname: '/checklist/[runId]', params: { runId: activeRun.id } })
          : router.replace('/map'),
      });
      return;
    }
    confirmAction({
      title: 'Выйти из системы?',
      message: 'Для продолжения работы потребуется снова открыть смену.',
      confirmText: 'Выйти',
      destructive: true,
      onConfirm: () => void logout()
        .then(() => router.replace('/login'))
        .catch((error) => setActionError(errorMessage(error, 'Не удалось завершить смену'))),
    });
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={[styles.layout, portrait && styles.layoutPortrait, width >= 1024 && styles.layoutWide]}>
        <View style={[styles.sidebar, portrait && styles.sidebarPortrait, { backgroundColor: colors.nav }]}> 
          <View style={[styles.menuTop, portrait && styles.menuTopPortrait]}>
            <Pressable accessibilityLabel="На главную" accessibilityRole="button" onPress={() => router.replace('/home')} style={styles.logoButton}>
              <Image
                contentFit="contain"
                source={require('@/assets/images/vera-logo-icon.svg')}
                style={styles.logo}
              />
            </Pressable>
            <View style={[styles.menuList, portrait && styles.menuListPortrait]}>
              {items.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <NavigationButton
                    key={item.href}
                    label={item.label}
                    icon={item.icon}
                    active={active}
                    onPress={() => router.replace(item.href)}
                  />
                );
              })}
            </View>
          </View>
          <View style={[styles.menuList, portrait && styles.menuListPortrait]}>
            <NavigationButton label="Настройки" icon={Settings} active={pathname === '/settings'} onPress={() => router.replace('/settings')} />
            <NavigationButton label="Выйти" icon={LogOut} onPress={confirmLogout} />
          </View>
        </View>

        <View style={styles.workspace}>
          <View style={styles.headerRight}>
            <Pressable accessibilityLabel="Сменить тему" accessibilityRole="button" onPress={toggleTheme} style={[styles.themeButton, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
              {dark ? <Sun size={18} color={colors.text} /> : <Moon size={18} color={colors.text} />}
            </Pressable>
            {showClock ? <View style={[styles.clock, { backgroundColor: colors.elevated, borderColor: colors.border }]}> 
              <Text style={[styles.clockText, { color: colors.text }]}>{time.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</Text>
              <Clock3 size={16} color={colors.text} />
            </View> : null}
          </View>
          {children}
          <ErrorBanner message={actionError} />
          <WarningBanner message={locationIssue} />
        </View>
      </View>
    </SafeAreaView>
  );
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`) || (href === '/checklists' && pathname.startsWith('/checklist/')) || (href === '/map' && pathname === '/destination');
}

function NavigationButton({ icon: ItemIcon, active = false, label, onPress }: { icon: typeof Activity; active?: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.menuButton, active && styles.menuButtonActive, pressed && styles.pressed]}>
      <ItemIcon size={22} strokeWidth={2} color={active ? palette.black : palette.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  layout: { flex: 1, flexDirection: 'row', direction: 'ltr', gap: 14, padding: 14 },
  layoutPortrait: { flexDirection: 'column-reverse', gap: 10, padding: 10 },
  layoutWide: { gap: 20, padding: 18 },
  sidebar: { width: 64, flexShrink: 0, borderRadius: 32, padding: 8, justifyContent: 'space-between' },
  sidebarPortrait: { width: '100%', height: 64, borderRadius: 32, paddingHorizontal: 8, paddingVertical: 8, flexDirection: 'row', alignItems: 'center' },
  menuTop: { gap: 18 },
  menuTopPortrait: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  menuList: { gap: 5 },
  menuListPortrait: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  logoButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 44, height: 44 },
  menuButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  menuButtonActive: { backgroundColor: palette.white },
  pressed: { opacity: 0.72 },
  workspace: { flex: 1, minWidth: 0, direction: 'ltr' },
  headerRight: { position: 'absolute', top: 0, right: 0, zIndex: 20, flexDirection: 'row', gap: 4 },
  themeButton: { width: 48, height: 48, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  clock: { height: 48, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
  clockText: { flexShrink: 0, fontSize: 15, fontWeight: '600' },
});
