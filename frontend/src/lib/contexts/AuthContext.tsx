"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { turnOffAlerts } from '@/lib/phone-app';
import api from '@/lib/api';
import { useRouter } from 'next/navigation';
import { inDemo, setInDemo } from '@/lib/demo';
import { can as mayDo, type Viewer } from '@/lib/nav';

type UserRole = 'ROOT_ADMIN' | 'OWNER' | 'MANAGER' | 'AGENT' | 'RENTER' | null;

interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  agencyId?: string;
  agencyName?: string;
  isVerified?: boolean;
  emailVerifiedAt?: string | null;
  onboardingStatus?: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  onboardingCurrentStep?: number;
  isImpersonated?: boolean;
  impersonatorId?: string;
  /** A visitor of the public demo: reads everything, saves nothing. */
  demo?: boolean;
  /** What this person may do, as the server checks it. */
  capabilities?: string[];
}

interface AuthContextType {
  user: User | null;
  role: UserRole;
  /** Role and rights together, for the menu and the buttons. */
  viewer: Viewer;
  /** `can('fleet.manage')`: may this person do it? Hide the button when not. */
  can: (right?: string) => boolean;
  isLoading: boolean;
  /** Gives back a ticket when the person must also type the code of the phone. */
  login: (email: string, password: string) => Promise<string | null>;
  loginCode: (ticket: string, code: string) => Promise<void>;
  logout: () => void;
  exitImpersonation: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  const refreshUser = async () => {
    try {
      const { data } = await api.get('/auth/me');
      if (data && data.user) {
        setInDemo(!!data.user.demo);
        setUser(data.user);
        setRole(data.user.role);
        return data.user;
      }
    } catch (e) {
      // Not authenticated or error
    }
    return null;
  };

  useEffect(() => {
    // Hydrate user by calling the API using the HttpOnly cookie
    const fetchUser = async () => {
      try {
        await refreshUser();
      } finally {
        setIsLoading(false);
      }
    };
    
    fetchUser();
  }, []);

  const login = async (email: string, password: string) => {
    const { data } = await api.post('/auth/login', { email, password });
    if (data.needsCode) return data.ticket as string;
    await enter(data);
    return null;
  };

  const loginCode = async (ticket: string, code: string) => {
    const { data } = await api.post('/auth/login/code', { ticket, code });
    await enter(data);
  };

  /** The door is open: who is it, and which page is theirs? */
  const enter = async (data: { user: User }) => {
    // The profile also tells what the person may do; the login answer does not.
    if (!(await refreshUser())) {
      setUser(data.user);
      setRole(data.user.role);
    }

    // Gating checks
    if (data.user.role !== 'ROOT_ADMIN' && data.user.isVerified === false) {
      router.push('/verify-email');
      return;
    }

    if (data.user.role === 'OWNER' && data.user.onboardingStatus !== 'COMPLETED') {
      router.push('/onboarding');
      return;
    }

    // Route based on real role
    switch (data.user.role) {
      case 'ROOT_ADMIN': router.push('/admin'); break;
      case 'OWNER': router.push('/dashboard'); break;
      case 'MANAGER': router.push('/dashboard'); break;
      case 'AGENT': router.push('/agent'); break;
      case 'RENTER': router.push('/portal'); break;
      default: router.push('/login');
    }
  };

  const logout = async () => {
    await turnOffAlerts().catch(() => undefined);
    const after = inDemo() ? '/landing' : '/login';
    try {
      await api.post('/auth/logout');
    } catch (e) {
      // Ignore errors on logout
    }
    setInDemo(false);
    setRole(null);
    setUser(null);
    router.push(after);
  };

  // Exit an impersonation session: swaps the cookie back to the founder's own
  // session and returns them to the platform console.
  const exitImpersonation = async () => {
    const { data } = await api.post('/auth/exit-impersonation');
    setUser(data.user);
    setRole(data.user.role);
    router.push('/admin');
  };

  const viewer = useMemo<Viewer>(() => ({ role, capabilities: user?.capabilities }), [role, user?.capabilities]);
  const can = useCallback((right?: string) => mayDo(viewer, right), [viewer]);

  return (
    <AuthContext.Provider
      value={{ user, role, viewer, can, isLoading, login, loginCode, logout, exitImpersonation, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
