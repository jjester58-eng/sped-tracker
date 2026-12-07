
alter default privileges in schema public revoke all privileges on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;
alter default privileges in schema public revoke all privileges on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
