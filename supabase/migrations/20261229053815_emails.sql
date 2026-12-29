-- Emails about orders, quotes and messages. The database decides WHO hears about WHAT, in the
-- same transaction as the change itself, by adding rows to email_outbox. The server then
-- sends the waiting rows (lib/email). Nothing here can block an order or a payment.

create table email_outbox (
  id bigint generated always as identity primary key,
  kind text not null,
  user_id uuid not null,
  order_id uuid,
  quote_id uuid,
  message_id bigint,
  company_id uuid,                                    -- the company the email is about
  dedupe_key text not null unique,                    -- the same news is never sent twice
  status text not null default 'waiting' check (status in ('waiting', 'sent', 'skipped', 'failed')),
  attempts integer not null default 0,
  try_after timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index on email_outbox (try_after) where status = 'waiting';
alter table email_outbox enable row level security;   -- no policies: server only

-- One row per person in the company, or per marketplace admin when p_to is null.
create or replace function queue_email(p_kind text, p_to uuid, p_key text, p_order uuid default null,
  p_quote uuid default null, p_message bigint default null, p_about uuid default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  insert into email_outbox (kind, user_id, order_id, quote_id, message_id, company_id, dedupe_key)
  select p_kind, w.user_id, p_order, p_quote, p_message, p_about, p_kind || ':' || p_key || ':' || w.user_id
  from (
    select m.user_id from company_members m where m.company_id = p_to
    union
    select u.id from auth.users u join platform_admins a on a.email = lower(u.email)
     where p_to is null and u.email_confirmed_at is not null
  ) w
  on conflict (dedupe_key) do nothing;
exception when others then
  raise warning 'email % for % not queued: %', p_kind, p_key, sqlerrm;
end;
$$;

create or replace function email_on_order_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  case new.status
    when 'paid' then
      perform queue_email('order_confirmed', new.buyer_company_id, new.id::text, new.id);
      perform queue_email('order_new', new.supplier_company_id, new.id::text, new.id);
    when 'shipped' then
      perform queue_email('order_shipped', new.buyer_company_id, new.id::text, new.id);
    when 'delivered' then
      -- Otherwise "you've been paid" follows seconds later, which says it all.
      if not (select payouts_enabled from companies where id = new.supplier_company_id) then
        perform queue_email('payout_waiting', new.supplier_company_id, new.id::text, new.id);
      end if;
    when 'completed' then
      perform queue_email('payout_sent', new.supplier_company_id, new.id::text, new.id);
    when 'refunded' then
      perform queue_email('order_refunded', new.buyer_company_id, new.id::text, new.id);
      if new.paid_at is not null then
        perform queue_email('order_cancelled', new.supplier_company_id, new.id::text, new.id);
      end if;
    when 'disputed' then
      perform queue_email('order_problem', new.supplier_company_id, new.id::text, new.id);
      perform queue_email('admin_problem', null, new.id::text, new.id);
    else null;
  end case;
  return null;
end;
$$;
create trigger email_order_change after update of status on orders
  for each row when (new.status is distinct from old.status) execute function email_on_order_change();

create or replace function email_on_quote()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'open' then
      perform queue_email('quote_new', new.supplier_company_id, new.id::text, null, new.id);
    end if;
  elsif new.status = 'quoted' and old.status in ('open', 'quoted')
        and (new.unit_price_cents, new.shipping_cents) is distinct from (old.unit_price_cents, old.shipping_cents) then
    perform queue_email('quote_offer', new.buyer_company_id,
                        concat_ws(':', new.id, new.unit_price_cents, new.shipping_cents), null, new.id);
  elsif new.status = 'declined' and old.status <> 'declined' then
    perform queue_email('quote_declined', new.buyer_company_id, new.id::text, null, new.id);
  end if;
  return null;
end;
$$;
create trigger email_quote after insert or update on quotes
  for each row execute function email_on_quote();

-- At most one email per conversation every 10 minutes, however fast people type.
create or replace function email_on_message()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_buyer uuid; v_supplier uuid;
begin
  if new.order_id is not null then
    select buyer_company_id, supplier_company_id into v_buyer, v_supplier from orders where id = new.order_id;
  else
    select buyer_company_id, supplier_company_id into v_buyer, v_supplier from quotes where id = new.quote_id;
  end if;
  perform queue_email('message_new', case when new.sender_company_id = v_buyer then v_supplier else v_buyer end,
                      concat_ws(':', new.order_id, new.quote_id, floor(extract(epoch from now()) / 600)),
                      new.order_id, new.quote_id, new.id, new.sender_company_id);
  return null;
end;
$$;
create trigger email_message after insert on messages
  for each row execute function email_on_message();

create or replace function email_on_company()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.kind = 'buyer' or new.is_sample then
    return null;
  end if;
  if tg_op = 'INSERT' then
    if new.verification = 'pending' then
      perform queue_email('admin_supplier', null, new.id::text, p_about => new.id);
    end if;
  elsif new.verification is distinct from old.verification and new.verification in ('verified', 'rejected') then
    perform queue_email('supplier_' || new.verification, new.id, new.id::text, p_about => new.id);
  end if;
  return null;
end;
$$;
create trigger email_company after insert or update of verification on companies
  for each row execute function email_on_company();

-- Hands out emails to send. A row is out of reach for a while after being handed out, so two
-- senders never take the same one, and a failed send is tried again later (5 times at most).
-- News older than 2 days is skipped, so switching email on never sends a pile of old mail.
create or replace function claim_emails(p_limit integer default 50)
returns table (id bigint, kind text, email text, lang text, order_id uuid, quote_id uuid, message_id bigint, company_id uuid)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
begin
  update email_outbox set status = 'skipped'
   where status = 'waiting' and created_at < now() - interval '2 days';
  return query
  with mine as (
    update email_outbox e
       set attempts = e.attempts + 1, try_after = now() + interval '10 minutes' * (e.attempts + 1)
     where e.id in (select w.id from email_outbox w where w.status = 'waiting' and w.try_after <= now()
                    order by w.id limit p_limit for update skip locked)
    returning e.*
  )
  select m.id, m.kind, u.email::text, u.raw_user_meta_data->>'lang', m.order_id, m.quote_id, m.message_id, m.company_id
  from mine m join auth.users u on u.id = m.user_id
  where u.email_confirmed_at is not null
  order by m.id;
end;
$$;

create or replace function finish_email(p_id bigint, p_error text default null)
returns void
language sql security definer set search_path = public
as $$
  update email_outbox
     set status = case when p_error is null then 'sent' when attempts >= 5 then 'failed' else 'waiting' end,
         sent_at = case when p_error is null then now() end, last_error = left(p_error, 500)
   where id = p_id;
$$;

do $$
declare f text;
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then return; end if;
  revoke all on email_outbox from anon, authenticated;
  grant all on email_outbox to service_role;
  foreach f in array array[
    'queue_email(text, uuid, text, uuid, uuid, bigint, uuid)', 'claim_emails(integer)', 'finish_email(bigint, text)',
    'email_on_order_change()', 'email_on_quote()', 'email_on_message()', 'email_on_company()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;
