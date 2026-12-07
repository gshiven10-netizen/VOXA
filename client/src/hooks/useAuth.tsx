import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError, api, getToken, setToken } from '@/lib/api';
import { disconnectSocket } from '@/lib/socket';
import type { AuthUser } from '@/types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<AuthUser>;
  logout: () => void;
  refresh: () => Promise<void>;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
  role: 'MEMBER' | 'LISTENER' | 'THERAPIST';
  preferredLanguage?: string;
  city?: string;
  bio?: string;
  listenerTopics?: string[];
  professionalTitle?: string;
  licenseNumber?: string;
  consultationFee?: number;
  specializations?: string[];
}

const USER_CACHE_KEY = 'voxa_user';

function readCachedUser(): AuthUser | null {
  try {
    const raw = sessionStorage.getItem(USER_CACHE_KEY) || localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(u: AuthUser | null) {
  if (u) {
    const encoded = JSON.stringify(u);
    sessionStorage.setItem(USER_CACHE_KEY, encoded);
    localStorage.setItem(USER_CACHE_KEY, encoded);
  } else {
    sessionStorage.removeItem(USER_CACHE_KEY);
    localStorage.removeItem(USER_CACHE_KEY);
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => (getToken() ? readCachedUser() : null));
  const [loading, setLoading] = useState<boolean>(() => !!getToken() && !readCachedUser());

  const refresh = useCallback(async () => {
    const tok = getToken();
    if (!tok) {
      writeCachedUser(null);
      setUser(null);
      setLoading(false);
      return;
    }

    const attempt = async () => api<{ token?: string; user: AuthUser }>('/api/v1/auth/me');

    try {
      const data = await attempt();
      if (data.token) setToken(data.token);
      writeCachedUser(data.user);
      setUser(data.user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
        writeCachedUser(null);
        setUser(null);
      } else {
        // Render cold-start or temporary offline network: keep user signed in and retry once.
        window.setTimeout(() => {
          if (!getToken()) return;
          void attempt()
            .then((data) => {
              if (data.token) setToken(data.token);
              writeCachedUser(data.user);
              setUser(data.user);
            })
            .catch((retryErr) => {
              if (retryErr instanceof ApiError && retryErr.status === 401) {
                setToken(null);
                writeCachedUser(null);
                setUser(null);
              }
            });
        }, 2000);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api<{ token: string; user: AuthUser }>('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    disconnectSocket();
    setToken(data.token);
    writeCachedUser(data.user);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const data = await api<{ token: string; user: AuthUser }>('/api/v1/auth/register', {
      method: 'POST',
      body: input,
    });
    disconnectSocket();
    setToken(data.token);
    writeCachedUser(data.user);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    disconnectSocket();
    setToken(null);
    writeCachedUser(null);
    setUser(null);
    window.location.href = '/';
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, refresh }),
    [user, loading, login, register, logout, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
