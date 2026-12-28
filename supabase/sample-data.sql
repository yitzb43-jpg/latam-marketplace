-- Made-up suppliers and products so the site isn't empty in demos. Every one is flagged
-- is_sample, shows a "Sample listing" tag, and can only be bought in test mode.
-- Safe to run twice. To remove them from the site: Admin > Suppliers > Suspend.
do $$
declare s record; p record; v_company uuid; v_product uuid;
begin
  if exists (select 1 from companies where is_sample) then return; end if;
  for s in select * from (values
    ('Sample Coffee Cooperative', 'CO', 'Pitalito', 'Huila', 'Example supplier. A growers'' cooperative selling roasted and green coffee.'),
    ('Sample Textile Workshop', 'MX', 'León', 'Guanajuato', 'Example supplier. Cotton basics, uniforms and woven blankets.'),
    ('Sample Home and Clay', 'PE', 'Lima', 'Lima', 'Example supplier. Handmade tableware and home goods.')
  ) as t(name, country, city, region, about)
  loop
    insert into companies (legal_name, display_name, kind, country, city, region, description, verification, is_sample, payout_account_id, payouts_enabled)
    values (s.name, s.name, 'supplier', s.country, s.city, s.region, s.about, 'verified', true, 'test_account_' || s.country, true)
    returning id into v_company;
    insert into warehouses (company_id, name) values (v_company, 'Main warehouse');
    for p in select * from (values
      ('CO', 'Whole bean coffee, medium roast', 'Food and beverages', '5 lb bag', 5000, 4500, 10, 4200, 50, 1200, 150, 50, 120, 'Washed arabica, roasted to order and packed in resealable bags.'),
      ('CO', 'Green coffee, washed arabica', 'Food and beverages', '70 kg sack', 48000, 45500, 5, 43000, 20, 9000, 2500, null, 80, 'Screen 16 and up, moisture 11%. Lined jute sacks.'),
      ('CO', 'Panela blocks, unrefined cane sugar', 'Food and beverages', 'case of 24', 3600, 3300, 10, 3000, 40, 1500, 400, null, 200, 'Case of 24 blocks, 500 g each.'),
      ('MX', 'Cotton t-shirt, unisex fit', 'Textiles and apparel', 'dozen', 5400, 4900, 10, 4400, 50, 1500, 200, 50, 400, 'Combed ring-spun cotton, 180 gsm. Sizes S to XXL, mixed on request.'),
      ('MX', 'Handwoven throw blanket', 'Furniture and decor', 'piece', 2800, 2500, 20, 2200, 100, 1200, 250, null, 150, 'Recycled cotton blend, 50 by 70 inches.'),
      ('MX', 'Kitchen apron, heavy canvas', 'Textiles and apparel', 'pack of 10', 9500, 8800, 5, 8000, 25, 1400, 300, 25, 90, 'Adjustable neck strap and two pockets. Logo printing available by quote.'),
      ('PE', 'Stoneware bowl, glazed', 'Furniture and decor', 'set of 6', 4200, 3900, 10, 3500, 40, 1800, 600, null, 110, 'Lead-free glaze, dishwasher safe. Packed in molded pulp.'),
      ('PE', 'Kraft gift boxes', 'Packaging', 'pack of 100', 6500, 6000, 10, 5400, 50, 1600, 350, 50, 300, 'Recycled kraft board, ships flat. Custom sizes by quote.')
    ) as t(country, title, category, unit, price, price2, qty2, price3, qty3, ship, ship_unit, free_from, stock, about)
    where t.country = s.country
    loop
      v_product := save_product(v_company, null, jsonb_build_object(
        'title', p.title, 'description', p.about, 'category', p.category, 'status', 'active', 'origin_country', s.country,
        'ships_from', s.city || ', ' || case s.country when 'CO' then 'Colombia' when 'MX' then 'Mexico' else 'Peru' end,
        'lead_time_days', 5, 'sku', 'SAMPLE', 'unit', p.unit, 'unit_price_cents', p.price, 'min_order_qty', 1,
        'shipping_base_cents', p.ship, 'shipping_per_unit_cents', p.ship_unit, 'free_shipping_min_qty', p.free_from, 'stock', p.stock,
        'tiers', jsonb_build_array(jsonb_build_object('min_qty', p.qty2, 'unit_price_cents', p.price2),
                                   jsonb_build_object('min_qty', p.qty3, 'unit_price_cents', p.price3))), null);
    end loop;
  end loop;
end $$;
