-- Test data: one supplier with one coffee variant split over two warehouses, two buyers.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'buyer-a@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'buyer-b@example.com'),
  ('00000000-0000-0000-0000-0000000000c1', 'supplier@example.com');

insert into companies (id, legal_name, display_name, kind, verification) values
  ('10000000-0000-0000-0000-00000000000a', 'Buyer A LLC', 'Buyer A', 'buyer', 'pending'),
  ('10000000-0000-0000-0000-00000000000b', 'Buyer B LLC', 'Buyer B', 'buyer', 'pending'),
  ('10000000-0000-0000-0000-00000000000c', 'Finca Sur SA', 'Finca Sur', 'supplier', 'verified');
insert into company_members values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner'),
  ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000c1', 'owner');

insert into products (id, supplier_id, title, status) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000c', 'Coffee beans', 'active');
insert into product_variants (id, product_id, sku, title, unit_price_cents) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'COF-5LB', '5 lb bag', 5000);
insert into price_tiers values ('30000000-0000-0000-0000-000000000001', 10, 4500);

insert into warehouses (id, company_id, name) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000c', 'Miami'),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000c', 'Houston');
select adjust_stock('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 8, 'restock');
select adjust_stock('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', 4, 'restock');
