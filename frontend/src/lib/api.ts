import axios from 'axios';
import { demoStop, inDemo } from './demo';
import { sayServer } from './server-says';
import { APP_PATH, CHANGES_PERSON, keepPerson } from './early';

// In local development the Nest API listens on :5406. In production the
// frontend and backend share one origin and Vercel routes /api/* directly to
// the backend service. An explicit NEXT_PUBLIC_API_URL still wins for other
// deployment targets.
const defaultApiUrl =
  process.env.NODE_ENV === 'production' ? '/api' : 'http://localhost:5406/api';

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || defaultApiUrl,
  withCredentials: true, // Send HttpOnly cookie on every request
  timeout: 15000,
});

// Only these pages need somebody logged in. Everywhere else (the first page, the websites of the agencies,
// a wrong address) a visitor without an account is expected and is never sent to the login.
function isPublicPath(pathname: string): boolean {
  // At the address of an agency everything is public.
  return document.documentElement.dataset.site === '1' || !APP_PATH.test(pathname);
}

// ── Response interceptor ──────────────────────────────────────────────────────
// Redirect to /login on 401, /verify-email on unverified 403, and /onboarding on incomplete 403.
api.interceptors.response.use(
  (response) => {
    // Somebody else is logged in now (login, logout, the demo, an admin looking as an agency).
    if (typeof window !== 'undefined' && CHANGES_PERSON.test(response.config?.url ?? '')) keepPerson(null);
    return response;
  },
  (error) => {
    if (typeof window !== 'undefined') {
      // The server speaks English. A sentence we know is said in the language of the reader;
      // code that must read the first sentence uses rawMessage() from lib/server-says.
      const data = error?.response?.data;
      const locale = document.documentElement.lang || 'en';
      if (locale !== 'en' && data && typeof data === 'object' && !Array.isArray(data) && 'message' in data && !('rawMessage' in data)) {
        const said = sayServer(data.message, locale);
        if (said) Object.assign(data, { rawMessage: data.message, message: said });
      }
      const pathname = window.location.pathname;
      const status = error?.response?.status;
      const code = error?.response?.data?.code;

      if (status === 401) {
        if (!isPublicPath(pathname)) {
          // The demo ends after some hours; opening it again needs no password.
          window.location.href = inDemo() ? '/demo' : '/login';
        }
      } else if (status === 403) {
        if (code === 'EMAIL_VERIFICATION_REQUIRED' && !pathname.startsWith('/verify-email')) {
          window.location.href = '/verify-email';
        } else if (code === 'ONBOARDING_INCOMPLETE' && !pathname.startsWith('/onboarding')) {
          window.location.href = '/onboarding';
        } else if (code === 'DEMO_ONLY') {
          demoStop('save', error.config?.url);
        } else if (code === 'PLAN_LIMIT_REACHED' || code === 'PLAN_FEATURE' || code === 'SUBSCRIPTION_SUSPENDED') {
          // One window explains it, wherever the person is (components/PlanLimit).
          window.dispatchEvent(new CustomEvent('carhub:plan-stop', { detail: error.response.data }));
        }
      }
    }
    return Promise.reject(error);
  },
);

export default api;
