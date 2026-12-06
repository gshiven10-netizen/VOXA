import { socket } from '@/lib/socket';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Notification } from '@/types';

export function useNotifications(enabled: boolean) {
  const queryClient = useQueryClient();
  const [pulse, setPulse] = useState(0);

  const query = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => api<{ count: number }>('/api/v1/notifications/unread-count'),
    enabled,
    refetchInterval: 60_000,
  });

  useEffect(() => {
    if (!enabled) return;
    const handler = () => {
      setPulse((p) => p + 1);
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    };
    socket.on('notification:new', handler);
    return () => {
      socket.off('notification:new', handler);
    };
  }, [enabled, queryClient]);

  return { unreadCount: query.data?.count ?? 0, pulse, loading: query.isLoading };
}

export function useMyNotifications(page = 1) {
  return useQuery({
    queryKey: ['notifications', 'list', page],
    queryFn: () =>
      api<{
        items: Notification[];
        unreadCount: number;
        pagination: { page: number; total: number; totalPages: number };
      }>(`/api/v1/notifications?page=${page}&pageSize=20`),
  });
}
