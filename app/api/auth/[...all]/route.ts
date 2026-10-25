import { toNextJsHandler } from 'better-auth/next-js';
import { betterAuthInstance } from '@/lib/auth/better-auth';

export const { GET, POST } = toNextJsHandler(betterAuthInstance);