import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Check, Phone, Search, UserPlus, UserCheck, UserX, Users, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { socket } from '@/lib/socket';
import { useAuth } from '@/hooks/useAuth';
import { useCall } from '@/hooks/useCall';
import { useToast } from '@/hooks/useToast';
import { Avatar, Badge, Button, Card, EmptyState, Input, PageLoader } from '@/components/ui';

interface PeerUser {
  id: string;
  voxaId: string | null;
  displayName: string;
  role: string;
  city: string | null;
  bio?: string | null;
  isOnline: boolean;
}

interface LookupResult extends PeerUser {
  connectionStatus: 'SELF' | 'NONE' | 'PENDING_SENT' | 'PENDING_RECEIVED' | 'ACCEPTED';
  connectionId: string | null;
}

interface ContactEntry {
  connectionId: string;
  connectedAt?: string;
  createdAt?: string;
  user: PeerUser;
}

interface ConnectionsResponse {
  contacts: ContactEntry[];
  incomingRequests: ContactEntry[];
  outgoingRequests: ContactEntry[];
}

export default function ContactsPage() {
  const { user, refresh } = useAuth();
  const { call, startCall } = useCall();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [searchId, setSearchId] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.voxaId) void refresh();
  }, [user?.voxaId, refresh]);

  const { data, isLoading } = useQuery({
    queryKey: ['connections'],
    queryFn: () => api<ConnectionsResponse>('/api/v1/users/connections'),
    refetchInterval: 15_000,
  });

  useEffect(() => {
    const onUpdate = () => {
      void queryClient.invalidateQueries({ queryKey: ['connections'] });
    };
    socket.on('connection:updated', onUpdate);
    return () => {
      socket.off('connection:updated', onUpdate);
    };
  }, [queryClient]);

  const copyMyId = async () => {
    if (!user?.voxaId) return;
    await navigator.clipboard.writeText(user.voxaId).catch(() => undefined);
    setCopied(true);
    toast(`Copied ${user.voxaId}`, 'success');
    window.setTimeout(() => setCopied(false), 2000);
  };

  const findUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchId.trim();
    if (!cleaned) return;
    setSearching(true);
    setLookupError(null);
    setLookup(null);
    try {
      const res = await api<{ user: LookupResult }>(`/api/v1/users/lookup?voxaId=${encodeURIComponent(cleaned)}`);
      setLookup(res.user);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Could not find a user with that ID.');
    } finally {
      setSearching(false);
    }
  };

  const sendRequest = async (voxaId: string) => {
    setBusyId(voxaId);
    try {
      const res = await api<{ connection: { id: string; status: string } }>('/api/v1/users/connections', {
        method: 'POST',
        body: { voxaId },
      });
      toast(
        res.connection.status === 'ACCEPTED'
          ? 'Connected! You can now call each other directly.'
          : 'Contact request sent!',
        'success'
      );
      void queryClient.invalidateQueries({ queryKey: ['connections'] });
      setLookup((prev) =>
        prev && prev.voxaId === voxaId
          ? {
              ...prev,
              connectionId: res.connection.id,
              connectionStatus: res.connection.status === 'ACCEPTED' ? 'ACCEPTED' : 'PENDING_SENT',
            }
          : prev
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send request.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const respond = async (connectionId: string, action: 'ACCEPT' | 'REJECT') => {
    setBusyId(connectionId);
    try {
      await api(`/api/v1/users/connections/${connectionId}`, {
        method: 'PUT',
        body: { action },
      });
      toast(action === 'ACCEPT' ? 'Contact added! You can call each other now.' : 'Request declined.', 'info');
      void queryClient.invalidateQueries({ queryKey: ['connections'] });
      if (lookup?.connectionId === connectionId) {
        setLookup((prev) =>
          prev
            ? {
                ...prev,
                connectionStatus: action === 'ACCEPT' ? 'ACCEPTED' : 'NONE',
                connectionId: action === 'ACCEPT' ? connectionId : null,
              }
            : null
        );
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update request.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const removeConnection = async (connectionId: string) => {
    setBusyId(connectionId);
    try {
      await api(`/api/v1/users/connections/${connectionId}`, { method: 'DELETE' });
      toast('Removed.', 'info');
      void queryClient.invalidateQueries({ queryKey: ['connections'] });
      if (lookup?.connectionId === connectionId) {
        setLookup((prev) => (prev ? { ...prev, connectionStatus: 'NONE', connectionId: null } : null));
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove contact.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const callContact = async (peer: PeerUser) => {
    setBusyId(peer.id);
    try {
      await startCall({
        hostId: peer.id,
        hostName: peer.displayName,
        sessionType: 'COMMUNITY_VOICE',
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not start the call.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) return <PageLoader />;

  const contacts = data?.contacts ?? [];
  const incoming = data?.incomingRequests ?? [];
  const outgoing = data?.outgoingRequests ?? [];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Contacts & direct voice calls</h1>
        <p className="mt-1 text-ink-500">
          Share your unique VOXA ID to add someone you know. Once both sides connect, you can call each other directly.
        </p>
      </div>

      {/* My Unique ID */}
      <Card className="flex flex-col justify-between gap-4 border-teal-600/20 bg-teal-50/60 p-5 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">Your Unique VOXA ID</p>
          <p className="mt-1 font-mono text-2xl font-bold tracking-wider text-ink-900">{user?.voxaId ?? 'Assigning…'}</p>
          <p className="mt-1 text-xs text-ink-500">Share this ID with another VOXA user so they can find and add you.</p>
        </div>
        <Button variant="outline" onClick={() => void copyMyId()} disabled={!user?.voxaId} icon={copied ? <Check size={15} /> : <Copy size={15} />}>
          {copied ? 'Copied' : 'Copy my ID'}
        </Button>
      </Card>

      {/* Find by ID */}
      <Card className="p-5">
        <h2 className="font-display text-lg text-ink-900">Find someone by VOXA ID</h2>
        <form onSubmit={(e) => void findUser(e)} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" aria-hidden />
            <Input
              className="pl-9 font-mono uppercase"
              placeholder="Enter VOXA ID (e.g. VOX-7K9P2M)"
              value={searchId}
              onChange={(e) => setSearchId(e.target.value)}
              aria-label="Search by VOXA ID"
            />
          </div>
          <Button type="submit" loading={searching} disabled={!searchId.trim()}>
            Find user
          </Button>
        </form>

        {lookupError && <p className="mt-3 text-sm text-red-600">{lookupError}</p>}

        {lookup && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-ink-900/10 bg-cream-50 p-4">
            <div className="flex items-center gap-3">
              <Avatar name={lookup.displayName} online={lookup.isOnline} />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium text-ink-900">{lookup.displayName}</p>
                  <Badge tone="neutral">{lookup.voxaId}</Badge>
                  {lookup.isOnline && <Badge tone="green">Online</Badge>}
                </div>
                <p className="text-xs text-ink-500">
                  {lookup.role.toLowerCase()}
                  {lookup.city ? ` · ${lookup.city}` : ''}
                </p>
              </div>
            </div>
            <div>
              {lookup.connectionStatus === 'SELF' && <Badge tone="neutral">This is you</Badge>}
              {lookup.connectionStatus === 'NONE' && lookup.voxaId && (
                <Button size="sm" icon={<UserPlus size={14} />} loading={busyId === lookup.voxaId} onClick={() => void sendRequest(lookup.voxaId!)}>
                  Add contact
                </Button>
              )}
              {lookup.connectionStatus === 'PENDING_SENT' && <Badge tone="amber">Request sent</Badge>}
              {lookup.connectionStatus === 'PENDING_RECEIVED' && lookup.connectionId && (
                <Button size="sm" icon={<UserCheck size={14} />} loading={busyId === lookup.connectionId} onClick={() => void respond(lookup.connectionId!, 'ACCEPT')}>
                  Accept request
                </Button>
              )}
              {lookup.connectionStatus === 'ACCEPTED' && (
                <Button size="sm" icon={<Phone size={14} />} disabled={!!call} loading={busyId === lookup.id} onClick={() => void callContact(lookup)}>
                  Call now
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Incoming requests */}
      {incoming.length > 0 && (
        <section aria-labelledby="incoming-req">
          <h2 id="incoming-req" className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">
            Incoming contact requests ({incoming.length})
          </h2>
          <div className="space-y-3">
            {incoming.map((req) => (
              <Card key={req.connectionId} className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="flex items-center gap-3">
                  <Avatar name={req.user.displayName} online={req.user.isOnline} />
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-ink-900">{req.user.displayName}</p>
                      {req.user.voxaId && <Badge tone="neutral">{req.user.voxaId}</Badge>}
                    </div>
                    <p className="text-xs text-ink-500">Wants to connect with you for direct calls</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" icon={<UserX size={14} />} loading={busyId === req.connectionId} onClick={() => void respond(req.connectionId, 'REJECT')}>
                    Decline
                  </Button>
                  <Button size="sm" icon={<UserCheck size={14} />} loading={busyId === req.connectionId} onClick={() => void respond(req.connectionId, 'ACCEPT')}>
                    Accept
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Contacts list */}
      <section aria-labelledby="my-contacts">
        <h2 id="my-contacts" className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">
          My contacts ({contacts.length})
        </h2>
        {contacts.length === 0 ? (
          <EmptyState
            icon={<Users size={28} />}
            title="No contacts yet"
            description="Find someone using their VOXA ID above, or share your VOXA ID so they can add you."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {contacts.map((c) => (
              <Card key={c.connectionId} className="flex items-center justify-between gap-3 p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={c.user.displayName} online={c.user.isOnline} />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink-900">{c.user.displayName}</p>
                    <p className="truncate text-xs text-ink-500">
                      {c.user.voxaId ?? ''} · {c.user.isOnline ? 'Online' : 'Offline'}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    size="sm"
                    icon={<Phone size={14} />}
                    disabled={!!call}
                    loading={busyId === c.user.id}
                    onClick={() => void callContact(c.user)}
                  >
                    Call
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${c.user.displayName}`}
                    loading={busyId === c.connectionId}
                    onClick={() => void removeConnection(c.connectionId)}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Outgoing requests */}
      {outgoing.length > 0 && (
        <section aria-labelledby="sent-req">
          <h2 id="sent-req" className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">
            Sent requests ({outgoing.length})
          </h2>
          <div className="space-y-2">
            {outgoing.map((req) => (
              <Card key={req.connectionId} className="flex items-center justify-between gap-3 p-3.5">
                <div className="flex items-center gap-2.5">
                  <Avatar name={req.user.displayName} size="sm" />
                  <span className="text-sm font-medium text-ink-900">{req.user.displayName}</span>
                  {req.user.voxaId && <Badge tone="neutral">{req.user.voxaId}</Badge>}
                  <Badge tone="amber">Pending</Badge>
                </div>
                <Button size="sm" variant="ghost" loading={busyId === req.connectionId} onClick={() => void removeConnection(req.connectionId)}>
                  Cancel
                </Button>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
