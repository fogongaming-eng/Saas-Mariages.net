-- Sur Supabase, chaque nouvelle table reçoit par défaut tous les droits pour les rôles de l'API publique
-- (anon, authenticated). Les tables existantes de la production en ont été privées ; les tables ajoutées depuis
-- (empreintes de mots de passe, jetons de session, tâches) le sont ici, dans la même transaction que leur création.
-- Aumatly n'utilise pas l'API publique de Supabase : l'application se connecte directement à Postgres.
-- Sans ces rôles (PGlite, Postgres local), rien n'est fait.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE "auth_accounts", "auth_sessions", "auth_verifications", "work_tasks", "work_task_dependencies" FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON SEQUENCE "work_tasks_id_seq", "work_task_dependencies_id_seq" FROM %I', api_role);
    END IF;
  END LOOP;
END $$;
