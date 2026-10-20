import { Redirect, useLocalSearchParams } from 'expo-router';

export default function DestinationRedirect() {
  const { runId } = useLocalSearchParams<{ runId?: string }>();
  return <Redirect href={{ pathname: '/map', params: runId ? { runId } : {} }} />;
}
