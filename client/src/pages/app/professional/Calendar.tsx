import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CalendarDays, Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Button, Card, Field, PageLoader, Select } from '@/components/ui';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface Slot {
  id: string;
  dayOfWeek: number | null;
  startTime: string;
  endTime: string;
  isBooked: boolean;
}

export default function ProCalendarPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [day, setDay] = useState('1');
  const [start, setStart] = useState('10:00');
  const [end, setEnd] = useState('13:00');
  const [adding, setAdding] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['pro', 'slots'],
    queryFn: () => api<{ items: Slot[] }>('/api/v1/professionals/slots'),
  });

  const add = async () => {
    setAdding(true);
    try {
      await api('/api/v1/professionals/slots', {
        method: 'POST',
        body: { dayOfWeek: Number(day), startTime: start, endTime: end },
      });
      void queryClient.invalidateQueries({ queryKey: ['pro', 'slots'] });
      toast('Availability window added.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add the window.', 'error');
    } finally {
      setAdding(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api(`/api/v1/professionals/slots/${id}`, { method: 'DELETE' });
      void queryClient.invalidateQueries({ queryKey: ['pro', 'slots'] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove the window.', 'error');
    }
  };

  if (isLoading) return <PageLoader />;

  const byDay = DAYS.map((_, i) => (data?.items ?? []).filter((s) => s.dayOfWeek === i));

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Appointment availability</h1>
        <p className="mt-1 text-ink-500">Weekly windows clients can book. Each booking occupies one slot for its duration.</p>
      </div>

      <Card className="p-6">
        <h2 className="font-display text-lg text-ink-900">Add a weekly window</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-4 sm:items-end">
          <Field label="Day" htmlFor="ps-day">
            <Select id="ps-day" value={day} onChange={(e) => setDay(e.target.value)}>
              {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </Select>
          </Field>
          <Field label="From" htmlFor="ps-start">
            <input id="ps-start" type="time" className="input-base" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="To" htmlFor="ps-end">
            <input id="ps-end" type="time" className="input-base" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
          <Button onClick={() => void add()} loading={adding} icon={<Plus size={15} />}>Add</Button>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="flex items-center gap-2 font-display text-lg text-ink-900"><CalendarDays size={17} className="text-teal-600" /> Your weekly availability</h2>
        {(data?.items ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-ink-300">No windows yet — clients cannot book until you add availability.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {byDay.map((slots, i) =>
              slots.length === 0 ? null : (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <span className="w-24 text-sm font-medium text-ink-900">{DAYS[i]}</span>
                  {slots.map((s) => (
                    <span
                      key={s.id}
                      className={`flex items-center gap-2 rounded-full px-3 py-1 text-sm ${
                        s.isBooked ? 'bg-lavender-100 text-lavender-500' : 'bg-teal-50 text-teal-800'
                      }`}
                    >
                      {s.startTime}–{s.endTime}
                      {s.isBooked ? (
                        <span className="text-[10px] font-semibold uppercase">booked</span>
                      ) : (
                        <button onClick={() => void remove(s.id)} aria-label={`Remove ${s.startTime}–${s.endTime}`} className="text-teal-600 hover:text-red-600">
                          <Trash2 size={13} />
                        </button>
                      )}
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
