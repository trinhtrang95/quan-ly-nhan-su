import { getSupabaseClient } from '../services/supabaseClient';

export interface OrgChartRealtimeEvent {
  table: 'departments' | 'employees' | 'companies';
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
}

export function subscribeToOrgChartRealtime(
  onChange: (event: OrgChartRealtimeEvent) => void,
  onStatusChange?: (status: string) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const client = getSupabaseClient();
  const channelName = `org-chart-realtime-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  const channel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'departments' },
      (payload) =>
        onChange({
          table: 'departments',
          eventType: payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE',
        })
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'employees' },
      (payload) =>
        onChange({
          table: 'employees',
          eventType: payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE',
        })
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'companies' },
      (payload) =>
        onChange({
          table: 'companies',
          eventType: payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE',
        })
    )
    .subscribe((status) => {
      onStatusChange?.(status);
    });

  return () => {
    void client.removeChannel(channel);
  };
}
