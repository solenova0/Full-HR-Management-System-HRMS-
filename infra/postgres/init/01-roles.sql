-- Runtime role for the API. It is intentionally not a table owner and cannot bypass RLS.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'hrms_app') THEN
    CREATE ROLE hrms_app LOGIN PASSWORD 'hrms_app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE hrms TO hrms_app;
GRANT USAGE ON SCHEMA public TO hrms_app;

ALTER DEFAULT PRIVILEGES FOR ROLE hrms_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hrms_app;
ALTER DEFAULT PRIVILEGES FOR ROLE hrms_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO hrms_app;
