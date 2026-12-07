-- Local development only: creates the least-privilege runtime role.
-- The schema owner (booking_owner) is created by the postgres image from POSTGRES_USER.
CREATE ROLE booking_app LOGIN PASSWORD 'booking_app';
GRANT CONNECT ON DATABASE booking TO booking_app;
GRANT USAGE ON SCHEMA public TO booking_app;

-- Tables and sequences that booking_owner creates later are readable and writable by the app,
-- but the app can never create, alter or drop them.
ALTER DEFAULT PRIVILEGES FOR ROLE booking_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO booking_app;
ALTER DEFAULT PRIVILEGES FOR ROLE booking_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO booking_app;
