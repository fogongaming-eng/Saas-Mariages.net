'use client';

import { createAuthClient } from 'better-auth/react';

// Côté navigateur : formulaires de connexion, inscription, mot de passe. Même origine que l'application.
export const authClient = createAuthClient();
