import { signToken } from '@/lib/auth/session';

(async () => {
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const token = await signToken({ user: { id: 34 }, expires });
  console.log('=== COOKIE DE SESSION POUR fogon.gaming@gmail.com (id 34) ===');
  console.log(token);
  console.log('=== Dans le navigateur (DevTools > Application > Cookies > localhost:3000) : ===');
  console.log(`Nom: session`);
  console.log(`Valeur: ${token}`);
  console.log(`Puis rechargez http://localhost:3000/dashboard`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
