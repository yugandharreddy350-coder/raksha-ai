import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  apiRequest,
  clearStoredToken,
  getStoredToken,
  setStoredToken,
  getOfflineQueue,
  syncOfflineQueue,
} from '../lib/api';
import { connectSocket, disconnectSocket } from '../lib/socket';
import { setAppLanguage } from '../i18n';

export type UserRole =
  | 'citizen'
  | 'responder'
  | 'hospital_admin'
  | 'supplier'
  | 'driver'
  | 'admin';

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

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  systemMode: 'demo' | 'live';
  unreadCount: number;
  isOnline: boolean;
  pendingSyncCount: number;
  accessibility: AccessibilityPrefs;
  login: (email: string, password: string, remember?: boolean) => Promise<AuthUser>;
  register: (payload: Record<string, unknown>) => Promise<AuthUser>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshUnread: () => Promise<void>;
  updateAccessibility: (partial: Partial<AccessibilityPrefs>) => Promise<void>;
  triggerSync: () => Promise<{ synced: number; remaining: number }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [systemMode, setSystemMode] = useState<'demo' | 'live'>('demo');
  const [unreadCount, setUnreadCount] = useState(0);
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

  const refreshUnread = useCallback(async () => {
    if (!getStoredToken()) return;
    try {
      const res = await apiRequest<{ unreadCount: number }>('/notifications');
      setUnreadCount(res.unreadCount || 0);
    } catch {
      // ignore offline errors
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const status = await apiRequest<{ mode: 'demo' | 'live' }>('/admin/system-status');
      setSystemMode(status.mode);
    } catch {
      // keep existing mode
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
      setUser(res.user);
      if (res.user.preferred_language) {
        setAppLanguage(res.user.preferred_language);
      }
      if (res.preferences) {
        const merged: AccessibilityPrefs = {
          large_text_mode: Boolean(res.preferences.large_text_mode),
          high_contrast_mode: Boolean(res.preferences.high_contrast_mode),
          simple_language_mode: Boolean(res.preferences.simple_language_mode),
          voice_input_enabled: res.preferences.voice_input_enabled !== false,
          tts_enabled: Boolean(res.preferences.tts_enabled),
        };
        setAccessibility(merged);
        applyAccessibilityDom(merged);
      }
      await refreshUnread();
      const sock = connectSocket();
      sock.off('notification:new');
      sock.on('notification:new', () => {
        setUnreadCount((c) => c + 1);
      });
    } catch {
      clearStoredToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [applyAccessibilityDom, refreshUnread]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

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

  const login = async (email: string, password: string, remember = true) => {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.token, remember);
    setUser(res.user);
    setAppLanguage(res.user.preferred_language || 'en');
    await refreshUnread();
    connectSocket();
    return res.user;
  };

  const register = async (payload: Record<string, unknown>) => {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.token, true);
    setUser(res.user);
    setAppLanguage(res.user.preferred_language || 'en');
    connectSocket();
    return res.user;
  };

  const logout = () => {
    clearStoredToken();
    disconnectSocket();
    setUser(null);
    setUnreadCount(0);
  };

  const updateAccessibility = async (partial: Partial<AccessibilityPrefs>) => {
    const next = { ...accessibility, ...partial };
    setAccessibility(next);
    applyAccessibilityDom(next);
    if (getStoredToken()) {
      await apiRequest('/auth/preferences', {
        method: 'PATCH',
        body: JSON.stringify(next),
      });
    }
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
        login,
        register,
        logout,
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
