-- Every minute, release stock held by checkouts that ran out of time.
-- Uses Supabase's built-in pg_cron. Skipped automatically where pg_cron isn't installed
-- (for example a plain local Postgres used for tests).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('release-expired-holds', '* * * * *',
                          'select public.release_expired_holds()');
  end if;
end;
$$;
