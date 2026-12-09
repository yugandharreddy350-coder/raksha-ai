import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  apiRequest,
  ApiRequestError,
  clearStoredToken,
  getStoredToken,
  setStoredToken,
  getOfflineQueue,
  syncOfflineQueue,
} from '../lib/api';
import { getPublicSupabaseClient } from '../lib/supabase';
import { connectSocket, disconnectSocket } from '../lib/socket';
import { setAppLanguage } from '../i18n';

export type UserRole =
  | 'citizen'
  | 'responder'
  | 'hospital_admin'
  | 'supplier'
  | 'driver'
  | 'admin';

export function getDashboardRouteForRole(role?: UserRole | string): string {
  switch (role) {
    case 'admin':
      return '/admin/command-center';
    case 'hospital_admin':
      return '/hospital';
    case 'supplier':
      return '/supplier';
    case 'driver':
      return '/driver';
    case 'responder':
      return '/responder';
    default:
      return '/dashboard';
  }
}

export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  mobile_number: string;
  state: string;
  district: string;
  preferred_language: string;
  onboarding_completed: boolean;
  notification_sms: boolean;
  notification_email: boolean;
  notification_push: boolean;
  location_sharing_enabled: boolean;
  is_demo: boolean;
  roles: UserRole[];
  primary_role: UserRole;
}

export interface AccessibilityPrefs {
  large_text_mode: boolean;
  high_contrast_mode: boolean;
  simple_language_mode: boolean;
  voice_input_enabled: boolean;
  tts_enabled: boolean;
}

export interface RegisterResult {
  requiresEmailConfirmation: boolean;
  message?: string;
  user: AuthUser;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  systemMode: 'demo' | 'live';
  unreadCount: number;
  isOnline: boolean;
  pendingSyncCount: number;
  accessibility: AccessibilityPrefs;
  passwordRecoveryMode: boolean;
  clearPasswordRecoveryMode: () => void;
  login: (email: string, password: string, remember?: boolean) => Promise<AuthUser>;
  register: (payload: Record<string, unknown>) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string>;
  completePasswordReset: (newPassword: string) => Promise<void>;
  resendConfirmation: (email: string) => Promise<string>;
  refreshUser: () => Promise<void>;
  refreshUnread: () => Promise<void>;
  updateAccessibility: (partial: Partial<AccessibilityPrefs>) => Promise<void>;
  triggerSync: () => Promise<{ synced: number; remaining: number }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [systemMode, setSystemMode] = useState<'demo' | 'live'>(
    import.meta.env.VITE_APP_MODE === 'live' ? 'live' : 'demo'
  );
  const [unreadCount, setUnreadCount] = useState(0);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(getOfflineQueue().length);
  const [accessibility, setAccessibility] = useState<AccessibilityPrefs>({
    large_text_mode: false,
    high_contrast_mode: false,
    simple_language_mode: false,
    voice_input_enabled: true,
    tts_enabled: false,
  });

  const applyAccessibilityDom = useCallback((prefs: AccessibilityPrefs) => {
    document.documentElement.classList.toggle('raksha-large-text', prefs.large_text_mode);
    document.documentElement.classList.toggle('raksha-high-contrast', prefs.high_contrast_mode);
  }, []);

  const applyUserPreferences = useCallback(
    (u: AuthUser, prefs?: Partial<AccessibilityPrefs> | null) => {
      setUser(u);
      if (u.preferred_language) {
        setAppLanguage(u.preferred_language);
      }
      if (prefs) {
        const merged: AccessibilityPrefs = {
          large_text_mode: Boolean(prefs.large_text_mode),
          high_contrast_mode: Boolean(prefs.high_contrast_mode),
          simple_language_mode: Boolean(prefs.simple_language_mode),
          voice_input_enabled: prefs.voice_input_enabled !== false,
          tts_enabled: Boolean(prefs.tts_enabled),
        };
        setAccessibility(merged);
        applyAccessibilityDom(merged);
      }
    },
    [applyAccessibilityDom]
  );

  const refreshUnread = useCallback(async () => {
    try {
      const res = await apiRequest<{ unreadCount: number }>('/notifications');
      setUnreadCount(res.unreadCount || 0);
    } catch {
      // ignore offline or unauthenticated errors
    }
  }, []);

  const bindSocket = useCallback((accessToken?: string) => {
    try {
      const sock = connectSocket(accessToken);
      sock.off('notification:new');
      sock.on('notification:new', () => {
        setUnreadCount((c) => c + 1);
      });
    } catch {
      // ignore socket setup failure when offline
    }
  }, []);

  const refreshUser = useCallback(async () => {
    let detectedMode: 'demo' | 'live' =
      import.meta.env.VITE_APP_MODE === 'live' ? 'live' : 'demo';

    try {
      const status = await apiRequest<{ mode: 'demo' | 'live' }>('/admin/system-status');
      detectedMode = status.mode;
      setSystemMode(status.mode);
    } catch {
      // keep fallback mode
    }

    const sb = getPublicSupabaseClient();
    if (detectedMode === 'live' && sb) {
      try {
        const { data } = await sb.auth.getSession();
        if (data.session?.access_token) {
          const synced = await apiRequest<{
            user: AuthUser;
            preferences: Partial<AccessibilityPrefs> | null;
          }>('/auth/supabase-session', {
            method: 'POST',
            headers: { Authorization: `Bearer ${data.session.access_token}` },
          });
          applyUserPreferences(synced.user, synced.preferences);
          await refreshUnread();
          await bindSocket(data.session.access_token);
          setLoading(false);
          return;
        }
      } catch {
        await sb.auth.signOut().catch(() => {});
        clearStoredToken();
        setUser(null);
        setLoading(false);
        return;
      }
    }

    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const res = await apiRequest<{
        user: AuthUser;
        preferences: Partial<AccessibilityPrefs> | null;
      }>('/auth/me');
      applyUserPreferences(res.user, res.preferences);
      await refreshUnread();
      await bindSocket(token);
    } catch {
      clearStoredToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [applyUserPreferences, bindSocket, refreshUnread]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const sb = getPublicSupabaseClient();
    if (!sb) return;

    const { data: listener } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryMode(true);
      } else if (event === 'SIGNED_OUT') {
        clearStoredToken();
        disconnectSocket();
        setUser(null);
        setUnreadCount(0);
      } else if (event === 'TOKEN_REFRESHED' && session?.access_token) {
        void bindSocket(session.access_token);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [bindSocket]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      syncOfflineQueue().then(() => setPendingSyncCount(getOfflineQueue().length));
    };
    const onOffline = () => setIsOnline(false);
    const onQueueChange = () => setPendingSyncCount(getOfflineQueue().length);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('raksha-offline-queue-changed', onQueueChange);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('raksha-offline-queue-changed', onQueueChange);
    };
  }, []);

  const login = async (email: string, password: string, remember = true): Promise<AuthUser> => {
    const cleanEmail = email.trim().toLowerCase();
    const sb = getPublicSupabaseClient();

    if (systemMode === 'live' && sb) {
      clearStoredToken();
      const { data, error } = await sb.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error || !data.session?.access_token) {
        const msg = (error?.message || '').toLowerCase();
        if (msg.includes('email not confirmed') || msg.includes('not confirmed')) {
          throw new ApiRequestError(
            'Please confirm your email address via the verification link in your inbox before signing in.',
            403,
            'EMAIL_NOT_CONFIRMED'
          );
        }
        if (error?.status === 429 || msg.includes('rate limit') || msg.includes('too many')) {
          throw new ApiRequestError(
            'Too many login attempts. Please wait a moment and try again.',
            429,
            'RATE_LIMITED'
          );
        }
        throw new ApiRequestError('Incorrect email or password.', 401, 'INVALID_CREDENTIALS');
      }

      const synced = await apiRequest<{
        user: AuthUser;
        preferences: Partial<AccessibilityPrefs> | null;
      }>('/auth/supabase-session', {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });

      applyUserPreferences(synced.user, synced.preferences);
      await refreshUnread();
      await bindSocket(data.session.access_token);
      return synced.user;
    }

    const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: cleanEmail, password }),
    });
    setStoredToken(res.token, remember);
    applyUserPreferences(res.user);
    await refreshUnread();
    await bindSocket(res.token);
    return res.user;
  };

  const register = async (payload: Record<string, unknown>): Promise<RegisterResult> => {
    const res = await apiRequest<{
      requiresEmailConfirmation?: boolean;
      message?: string;
      token: string | null;
      refreshToken?: string | null;
      user: AuthUser;
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    const sb = getPublicSupabaseClient();
    if (res.requiresEmailConfirmation || !res.token) {
      return {
        requiresEmailConfirmation: true,
        message:
          res.message ||
          'Account created! Please check your email and confirm your address before signing in.',
        user: res.user,
      };
    }

    if (systemMode === 'live' && sb && res.token && res.refreshToken) {
      await sb.auth.setSession({
        access_token: res.token,
        refresh_token: res.refreshToken,
      });
    } else if (res.token) {
      setStoredToken(res.token, true);
    }

    applyUserPreferences(res.user);
    await bindSocket(res.token);
    return {
      requiresEmailConfirmation: false,
      message: res.message,
      user: res.user,
    };
  };

  const requestPasswordReset = async (email: string): Promise<string> => {
    const cleanEmail = email.trim().toLowerCase();
    const sb = getPublicSupabaseClient();
    if (systemMode === 'live' && sb) {
      const { error } = await sb.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/auth?mode=reset`,
      });
      if (error) {
        throw new ApiRequestError(error.message, error.status || 400);
      }
      return 'If an account exists for this email, a password reset link has been sent.';
    }

    const res = await apiRequest<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: cleanEmail }),
    });
    return res.message;
  };

  const completePasswordReset = async (newPassword: string): Promise<void> => {
    const sb = getPublicSupabaseClient();
    if (!sb) {
      throw new Error('Password reset confirmation requires live Supabase Auth.');
    }
    const { error } = await sb.auth.updateUser({ password: newPassword });
    if (error) {
      throw new ApiRequestError(error.message, error.status || 400);
    }
    setPasswordRecoveryMode(false);
    await refreshUser();
  };

  const resendConfirmation = async (email: string): Promise<string> => {
    const cleanEmail = email.trim().toLowerCase();
    const res = await apiRequest<{ message: string }>('/auth/resend-confirmation', {
      method: 'POST',
      body: JSON.stringify({ email: cleanEmail }),
    });
    return res.message;
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // continue client logout even if offline
    }
    const sb = getPublicSupabaseClient();
    if (sb) {
      await sb.auth.signOut().catch(() => {});
    }
    clearStoredToken();
    disconnectSocket();
    setUser(null);
    setUnreadCount(0);
  };

  const updateAccessibility = async (partial: Partial<AccessibilityPrefs>) => {
    const next = { ...accessibility, ...partial };
    setAccessibility(next);
    applyAccessibilityDom(next);
    await apiRequest('/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify(next),
    }).catch(() => {});
  };

  const triggerSync = async () => {
    const result = await syncOfflineQueue();
    setPendingSyncCount(result.remaining);
    return result;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        systemMode,
        unreadCount,
        isOnline,
        pendingSyncCount,
        accessibility,
        passwordRecoveryMode,
        clearPasswordRecoveryMode: () => setPasswordRecoveryMode(false),
        login,
        register,
        logout,
        requestPasswordReset,
        completePasswordReset,
        resendConfirmation,
        refreshUser,
        refreshUnread,
        updateAccessibility,
        triggerSync,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
