import { Redirect } from 'expo-router';

import { LoadingScreen } from '@/components/vera-ui';
import { useSession } from '@/session/session-provider';

export default function IndexScreen() {
  const { ready, serverConfigured, credentials, session } = useSession();
  if (!ready) return <LoadingScreen label="Восстанавливаем смену…" />;
  if (session) return <Redirect href="/home" />;
  if (!serverConfigured) return <Redirect href="/server" />;
  if (!credentials) return <Redirect href="/setup" />;
  return <Redirect href="/login" />;
}
