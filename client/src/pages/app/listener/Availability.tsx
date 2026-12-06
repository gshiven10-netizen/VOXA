import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CalendarDays, Plus, Trash2, Power } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Button, Card, Field, PageLoader, Select } from '@/components/ui';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface Slot {
  id: string;
  dayOfWeek: number | null;
  startTime: string;
  endTime: string;
}

export default function ListenerAvailabilityPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [day, setDay] = useState('1');
  const [start, setStart] = useState('18:00');
  const [end, setEnd] = useState('21:00');
  const [adding, setAdding] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['listener-availability'],
    queryFn: () => api<{ items: Slot[] }>('/api/v1/listeners/availability'),
  });

  const { data: me } = useQuery({
    queryKey: ['listener', 'me'],
    queryFn: () => api<{ isOnline: boolean }>('/api/v1/listeners/me'),
  });

  const add = async () => {
    setAdding(true);
    try {
      await api('/api/v1/listeners/availability', {
        method: 'POST',
        body: { dayOfWeek: Number(day), startTime: start, endTime: end },
      });
      void queryClient.invalidateQueries({ queryKey: ['listener-availability'] });
      toast('Availability window added.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add the window.', 'error');
    } finally {
      setAdding(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api(`/api/v1/listeners/availability/${id}`, { method: 'DELETE' });
      void queryClient.invalidateQueries({ queryKey: ['listener-availability'] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove the window.', 'error');
    }
  };

  const toggleOnline = async () => {
    if (!me) return;
    try {
      await api('/api/v1/listeners/status', { method: 'PUT', body: { isOnline: !me.isOnline, isAcceptingCalls: !me.isOnline } });
      void queryClient.invalidateQueries({ queryKey: ['listener', 'me'] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update status.', 'error');
    }
  };

  if (isLoading) return <PageLoader />;

  const byDay = DAYS.map((_, i) => (data?.items ?? []).filter((s) => s.dayOfWeek === i));

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-ink-900">Availability</h1>
          <p className="mt-1 text-ink-500">Set when you are usually free. You can still take calls any time you are online.</p>
        </div>
        <Button variant={me?.isOnline ? 'secondary' : 'primary'} onClick={() => void toggleOnline()} icon={<Power size={15} />}>
          {me?.isOnline ? 'Go offline' : 'Go online now'}
        </Button>
      </div>

      <Card className="p-6">
        <h2 className="font-display text-lg text-ink-900">Add a weekly window</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-4 sm:items-end">
          <Field label="Day" htmlFor="av-day">
            <Select id="av-day" value={day} onChange={(e) => setDay(e.target.value)}>
              {DAYS.map((d, i) => (
                <option key={d} value={i}>{d}</option>
              ))}
            </Select>
          </Field>
          <Field label="From" htmlFor="av-start">
            <input id="av-start" type="time" className="input-base" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="To" htmlFor="av-end">
            <input id="av-end" type="time" className="input-base" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
          <Button onClick={() => void add()} loading={adding} icon={<Plus size={15} />}>Add</Button>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="flex items-center gap-2 font-display text-lg text-ink-900"><CalendarDays size={17} className="text-teal-600" /> Your weekly schedule</h2>
        {(data?.items ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-ink-300">No windows set. Members can still call you whenever you are online.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {byDay.map((slots, i) =>
              slots.length === 0 ? null : (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <span className="w-24 text-sm font-medium text-ink-900">{DAYS[i]}</span>
                  {slots.map((s) => (
                    <span key={s.id} className="flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-sm text-teal-800">
                      {s.startTime}–{s.endTime}
                      <button onClick={() => void remove(s.id)} aria-label={`Remove ${s.startTime}–${s.endTime} window`} className="text-teal-600 hover:text-red-600">
                        <Trash2 size={13} />
                      </button>
                    </span>
                  ))}
                </div>
              )
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
