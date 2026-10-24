import { toNextJsHandler } from 'better-auth/next-js';
import { auth } from '@/lib/auth/auth';

// Toutes les routes d'authentification : /api/auth/sign-in/email, /api/auth/sign-in/social, /api/auth/callback/google…
export const { GET, POST } = toNextJsHandler(auth);
