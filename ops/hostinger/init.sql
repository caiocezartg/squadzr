-- The application owns its database so Drizzle can migrate it without cluster privileges.
\getenv app_password SQUADZR_DB_PASSWORD
CREATE ROLE squadzr LOGIN PASSWORD :'app_password';
ALTER DATABASE squadzr OWNER TO squadzr;
