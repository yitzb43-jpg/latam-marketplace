-- Made-up suppliers and products so the site isn't empty in demos. Every one is flagged
-- is_sample, shows a "Sample" tag, and can only be bought in test mode. The photos are in
-- public/samples and their credits are on the /photo-credits page.
-- Safe to run again: it updates what is there and never touches stock.
-- To remove them from the site: Admin > Suppliers > Suspend.
do $$
declare s record; p record; v_company uuid; v_product uuid;
begin
  -- Names used by the first version of this file.
  update products set title = v.new from (values
    ('Panela blocks, unrefined cane sugar', 'Cacao beans, fermented and dried'), ('Kitchen apron, heavy canvas', 'Canvas tote bag'),
    ('Stoneware bowl, glazed', 'Stoneware bowls, glazed'), ('Kraft gift boxes', 'Kraft mailing boxes')) as v(old, new), companies c
    where c.id = supplier_id and c.is_sample and title = v.old;
  for s in select * from (values
    ('CO', 'Sample Coffee Cooperative', 'CO', 'Pitalito', 'Huila', 'Example supplier. A growers'' cooperative selling coffee, cacao and beans.'),
    ('MX', 'Sample Textile Workshop', 'MX', 'León', 'Guanajuato', 'Example supplier. Woven goods, uniforms, tile and pantry staples from central Mexico.'),
    ('PE', 'Sample Home and Clay', 'PE', 'Lima', 'Lima', 'Example supplier. Handmade tableware and home goods.'),
    ('BR', 'Sample Wood and Stone', 'BR', 'Curitiba', 'Paraná', 'Example supplier. Hardwood and natural stone for builders.'),
    ('CL', 'Sample Packaging Company', 'CL', 'Santiago', 'Santiago', 'Example supplier. Boxes, jars, bottles and packing supplies.'),
    ('AR', 'Sample Leather House', 'AR', 'Buenos Aires', 'Buenos Aires', 'Example supplier. Boots, belts and bags in full-grain leather.'),
    ('MN', 'Sample Auto and Machine Works', 'MX', 'Monterrey', 'Nuevo León', 'Example supplier. Auto parts and rebuilt workshop machines.')
  ) as t(key, name, country, city, region, about)
  loop
    select id into v_company from companies where is_sample and display_name = s.name;
    if v_company is null then
      insert into companies (legal_name, display_name, kind, country, city, region, description, verification, is_sample, payout_account_id, payouts_enabled)
      values (s.name, s.name, 'supplier', s.country, s.city, s.region, s.about, 'verified', true, 'test_account_' || s.key, true)
      returning id into v_company;
      insert into warehouses (company_id, name) values (v_company, 'Main warehouse');
    end if;
    update companies set description = s.about where id = v_company;
    for p in select * from (values
      ('CO', 'coffee-beans', 'Whole bean coffee, medium roast', 'Food and beverages', '5 lb bag', 5000, 4500, 10, 4200, 50, 1200, 150, 50, 120, 'Washed arabica, roasted to order and packed in resealable bags.'),
      ('CO', 'green-coffee', 'Green coffee, washed arabica', 'Food and beverages', '70 kg sack', 48000, 45500, 5, 43000, 20, 9000, 2500, null, 80, 'Screen 16 and up, moisture 11%. Lined jute sacks. Shown next to the same beans after roasting.'),
      ('CO', 'cacao', 'Cacao beans, fermented and dried', 'Food and beverages', '25 kg sack', 21500, 19800, 10, 18500, 40, 4500, 900, null, 200, 'Fine-flavor cacao, sun dried. Ready for roasting.'),
      ('MX', 'chilies', 'Red chili peppers', 'Food and beverages', '10 lb box', 3800, 3500, 10, 3200, 40, 1400, 350, 50, 180, 'Small, hot red chilies. Sorted by hand and packed in vented boxes.'),
      ('CO', 'dried-beans', 'Mixed dried beans', 'Food and beverages', '50 lb sack', 5600, 5200, 10, 4800, 40, 2200, 700, null, 260, 'A colorful mix of seven kinds of beans, cleaned and sorted.'),
      ('MX', 'corn', 'Yellow corn kernels', 'Food and beverages', '50 lb sack', 3100, 2850, 20, 2600, 80, 2200, 650, null, 400, 'Dried whole kernels for tortillas, tamales and snacks.'),
      ('MX', 'tshirt', 'Cotton t-shirt, unisex fit', 'Textiles and apparel', 'dozen', 5400, 4900, 10, 4400, 50, 1500, 200, 50, 400, 'Combed ring-spun cotton, 180 gsm. Sizes S to XXL, mixed on request.'),
      ('MX', 'throw', 'Handwoven throw blanket', 'Furniture and decor', 'piece', 2800, 2500, 20, 2200, 100, 1200, 250, null, 150, 'Bright mixed yarns with a hand-knotted fringe. Every piece is a little different.'),
      ('MX', 'tote', 'Canvas tote bag', 'Textiles and apparel', 'pack of 10', 9500, 8800, 5, 8000, 25, 1400, 300, 25, 90, 'Heavy canvas with webbing handles. Logo printing available by quote.'),
      ('MX', 'fabric', 'Handwoven cotton fabric, assorted', 'Textiles and apparel', '10-yard roll', 7800, 7200, 10, 6600, 30, 1600, 280, 40, 140, 'Assorted traditional patterns, 36 inches wide.'),
      ('PE', 'scarf', 'Woven wool scarf', 'Textiles and apparel', 'pack of 6', 11400, 10500, 5, 9600, 25, 1200, 180, 25, 160, 'Soft wool blend with a short fringe.'),
      ('PE', 'cushions', 'Cushion covers, button front', 'Furniture and decor', 'set of 5', 6900, 6300, 10, 5700, 40, 1300, 220, 40, 130, 'Washable cotton in five warm colors, 18 by 18 inches. Inserts not included.'),
      ('BR', 'decking', 'Hardwood decking boards', 'Building materials', 'bundle of 20', 38500, 36000, 5, 33500, 20, 14000, 3500, null, 90, 'Smooth on one side, 1 by 6 inches, 8 feet long. Kiln dried.'),
      ('BR', 'flooring', 'Solid wood flooring', 'Building materials', '24 sq ft box', 14200, 13400, 10, 12500, 50, 9500, 1200, null, 310, 'Tongue and groove, prefinished with a satin seal.'),
      ('MX', 'floor-tile', 'Patterned floor tile', 'Building materials', '10 sq ft box', 6800, 6300, 20, 5800, 80, 8500, 900, null, 520, 'Geometric pattern for kitchens, entries and patios.'),
      ('MX', 'wall-tile', 'Hand-painted wall tiles, assorted', 'Building materials', 'box of 25', 8900, 8200, 10, 7600, 40, 3500, 700, null, 240, 'Glazed ceramic, 4 by 4 inches. A mix of traditional designs.'),
      ('BR', 'stone', 'Granite blocks, split face', 'Building materials', 'pallet', 62000, 59000, 3, 55500, 10, 28000, 9000, null, 45, 'Gray granite for garden walls and paving, strapped on a pallet.'),
      ('MX', 'glazed-tile', 'Glazed brick tile, cobalt blue', 'Building materials', '10 sq ft box', 7400, 6900, 20, 6300, 80, 8500, 900, null, 380, 'Glossy ceramic for backsplashes and bathrooms, 3 by 6 inches.'),
      ('PE', 'boxes', 'Kraft mailing boxes', 'Packaging', 'pack of 100', 6500, 6000, 10, 5400, 50, 1600, 350, 50, 300, 'Recycled kraft board, ships flat. Custom sizes by quote.'),
      ('CL', 'jars', 'Glass jars with metal lids, 8 oz', 'Packaging', 'case of 48', 5200, 4800, 10, 4300, 50, 1900, 600, null, 350, 'Food safe, for jams, sauces and candles.'),
      ('CL', 'bottles', 'Blue glass bottles', 'Packaging', 'case of 24', 4700, 4300, 10, 3900, 40, 1800, 500, null, 210, 'Thick cobalt glass with a screw top.'),
      ('CL', 'tape', 'Kraft packing tape', 'Packaging', 'case of 36', 4100, 3800, 10, 3400, 50, 1200, 300, 40, 500, 'Strong adhesive, 2 inches by 60 yards.'),
      ('PE', 'bowl', 'Stoneware bowls, glazed', 'Furniture and decor', 'set of 6', 4200, 3900, 10, 3500, 40, 1800, 600, null, 110, 'Lead-free glaze, dishwasher safe. Packed in molded pulp.'),
      ('PE', 'basket', 'Handwoven basket with handle', 'Furniture and decor', 'pack of 4', 8800, 8100, 5, 7400, 25, 1700, 500, null, 95, 'Natural fiber woven in bold stripes. Strong enough for a full market run.'),
      ('PE', 'lamp', 'Metal pendant lamp', 'Furniture and decor', 'piece', 5900, 5400, 10, 4900, 40, 1500, 450, null, 170, 'Matte gray, 15 inches wide. Standard US socket, bulb not included.'),
      ('PE', 'cookware', 'Terracotta cookware, assorted', 'Furniture and decor', 'case of 12', 9600, 8900, 5, 8200, 20, 2600, 900, null, 75, 'Glazed inside, safe for the oven. Bowls, dishes and casseroles.'),
      ('AR', 'work-boots', 'Leather work boots', 'Footwear and leather', 'pair', 7200, 6600, 12, 5900, 60, 900, 250, 60, 340, 'Full-grain leather with a stitched sole. US sizes 7 to 13.'),
      ('AR', 'western-boots', 'Western boots, stitched leather', 'Footwear and leather', 'pair', 11800, 10900, 12, 9900, 48, 900, 300, 48, 180, 'Pull-on boots with a stacked heel. US sizes 6 to 13.'),
      ('AR', 'belt', 'Leather belt', 'Footwear and leather', 'pack of 10', 13500, 12400, 5, 11200, 20, 1000, 150, 20, 220, 'Solid leather, 1.5 inches wide, with a steel buckle. Mixed sizes.'),
      ('AR', 'duffel', 'Leather duffel bag', 'Footwear and leather', 'piece', 9800, 9100, 10, 8300, 40, 1200, 350, 40, 85, 'Soft red leather with a two-way zipper and cotton lining.'),
      ('MN', 'wheels', 'Alloy wheel, 15 inch', 'Auto parts', 'set of 4', 31000, 29000, 5, 26500, 20, 6000, 2800, null, 60, 'Silver finish. Fitment list sent on request.'),
      ('MN', 'tires', 'All-season tires', 'Auto parts', 'set of 4', 24500, 22900, 5, 21000, 25, 5500, 2600, null, 150, 'Common passenger sizes from 15 to 18 inches.'),
      ('MN', 'spark-plugs', 'Spark plugs', 'Auto parts', 'box of 100', 18500, 17200, 5, 15800, 25, 1100, 200, 10, 260, 'Standard thread, for most gasoline engines.'),
      ('MN', 'headlamp', 'Round headlamp, chrome ring', 'Auto parts', 'pack of 2', 6400, 5900, 10, 5300, 40, 1200, 300, 40, 190, 'Glass lens, 7 inches. Fits many classic cars and trucks.'),
      ('MN', 'sewing', 'Industrial overlock sewing machine', 'Machinery and equipment', 'unit', 89000, 85000, 3, 79500, 10, 12000, 6500, null, 24, 'For knit and woven fabrics. Rebuilt and tested before shipping.'),
      ('MN', 'lathe', 'Metal lathe, workshop size', 'Machinery and equipment', 'unit', 645000, 620000, 2, 590000, 5, 65000, 40000, null, 6, 'Rebuilt, with a chuck and tool post. Crated for freight.'),
      ('MN', 'espresso', 'Two-group espresso machine', 'Machinery and equipment', 'unit', 285000, 272000, 3, 255000, 8, 18000, 9000, null, 18, 'For busy cafes. Stainless steel body, 220 volts.'),
      ('MN', 'gears', 'Cut steel gears, made to drawing', 'Machinery and equipment', 'set', 42000, 39500, 5, 36000, 20, 4500, 1500, null, 40, 'Send your drawing with a quote request, or order the standard set.')
    ) as t(key, photo, title, category, unit, price, price2, qty2, price3, qty3, ship, ship_unit, free_from, stock, about)
    where t.key = s.key
    loop
      select id into v_product from products where supplier_id = v_company and title = p.title;
      perform save_product(v_company, v_product, jsonb_build_object(
        'title', p.title, 'description', p.about, 'category', p.category, 'status', 'active', 'origin_country', s.country,
        'ships_from', s.city || ', ' || case s.country when 'CO' then 'Colombia' when 'MX' then 'Mexico' when 'PE' then 'Peru' when 'BR' then 'Brazil' when 'CL' then 'Chile' else 'Argentina' end,
        'image_url', '/samples/' || p.photo || '.jpg',
        'lead_time_days', 5, 'sku', 'SAMPLE', 'unit', p.unit, 'unit_price_cents', p.price, 'min_order_qty', 1,
        'shipping_base_cents', p.ship, 'shipping_per_unit_cents', p.ship_unit, 'free_shipping_min_qty', p.free_from, 'stock', p.stock,
        'tiers', jsonb_build_array(jsonb_build_object('min_qty', p.qty2, 'unit_price_cents', p.price2),
                                   jsonb_build_object('min_qty', p.qty3, 'unit_price_cents', p.price3))), null);
    end loop;
  end loop;
end $$;
