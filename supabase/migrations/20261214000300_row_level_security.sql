-- Row level security: who can READ what straight from the browser.
-- All WRITES that touch stock, orders or money go through the server functions instead.

-- Is the logged-in user a member of this company?
create or replace function is_member(p_company_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from company_members
    where company_id = p_company_id and user_id = auth.uid()
  );
$$;

alter table companies        enable row level security;
alter table company_members  enable row level security;
alter table products         enable row level security;
alter table product_variants enable row level security;
alter table price_tiers      enable row level security;
alter table warehouses       enable row level security;
alter table stock_levels     enable row level security;
alter table stock_movements  enable row level security;
alter table orders           enable row level security;
alter table order_items      enable row level security;
alter table reservations     enable row level security;
alter table ledger_entries   enable row level security;
alter table payment_events    enable row level security;
alter table platform_settings enable row level security;

-- Companies: anyone may see a supplier's public profile; members see their own company.
-- Sensitive columns (tax_id, payout_account_id) are hidden from the browser entirely.
create policy "public supplier profiles and own company" on companies for select
  using (kind in ('supplier', 'both') or is_member(id));

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke select on companies from anon, authenticated;
    grant select (id, display_name, kind, country, verification, payouts_enabled, created_at)
      on companies to anon, authenticated;
  end if;
end;
$$;

create policy "see own memberships" on company_members for select
  using (user_id = auth.uid());

-- Catalog: everyone sees active products; suppliers see and edit their own.
create policy "read active or own products" on products for select
  using (status = 'active' or is_member(supplier_id));
create policy "suppliers manage own products" on products for all
  using (is_member(supplier_id)) with check (is_member(supplier_id));

create policy "read variants of visible products" on product_variants for select
  using (exists (select 1 from products p where p.id = product_id
                 and (p.status = 'active' or is_member(p.supplier_id))));
create policy "suppliers manage own variants" on product_variants for all
  using (exists (select 1 from products p where p.id = product_id and is_member(p.supplier_id)))
  with check (exists (select 1 from products p where p.id = product_id and is_member(p.supplier_id)));

create policy "read tiers of visible variants" on price_tiers for select
  using (exists (select 1 from product_variants v join products p on p.id = v.product_id
                 where v.id = variant_id and (p.status = 'active' or is_member(p.supplier_id))));
create policy "suppliers manage own tiers" on price_tiers for all
  using (exists (select 1 from product_variants v join products p on p.id = v.product_id
                 where v.id = variant_id and is_member(p.supplier_id)))
  with check (exists (select 1 from product_variants v join products p on p.id = v.product_id
                      where v.id = variant_id and is_member(p.supplier_id)));

-- Inventory: anyone can see how many are available; only the supplier sees warehouses and history.
create policy "read stock levels" on stock_levels for select using (true);
create policy "suppliers see own warehouses" on warehouses for select using (is_member(company_id));
create policy "suppliers manage own warehouses" on warehouses for all
  using (is_member(company_id)) with check (is_member(company_id));
create policy "suppliers see own stock history" on stock_movements for select
  using (exists (select 1 from warehouses w where w.id = warehouse_id and is_member(w.company_id)));

-- Orders: the buyer's and the supplier's people can see them. Nobody edits them from the browser.
create policy "parties see their orders" on orders for select
  using (is_member(buyer_company_id) or is_member(supplier_company_id));
create policy "parties see their order items" on order_items for select
  using (exists (select 1 from orders o where o.id = order_id
                 and (is_member(o.buyer_company_id) or is_member(o.supplier_company_id))));

-- reservations, ledger_entries, payment_events, platform_settings: no browser access at all
-- (RLS is on and there are no policies, so only the server can read them).
