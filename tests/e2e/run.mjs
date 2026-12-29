// Walks through the whole marketplace in a real browser, against a LOCAL site and database.
// Usage: npm run build && npm start, then: node tests/e2e/run.mjs
// Needs Playwright, a local Supabase (npx supabase start) and PAYMENT_PROVIDER=test.
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");

const SITE = "http://localhost:3000";
const DB = process.env.E2E_DB ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const SHOTS = process.env.E2E_SHOTS;
const sql = (q) => execFileSync("psql", [DB, "-qAtc", q]).toString().trim();
const run = Date.now().toString(36);
// Stands in for the email service (start the site with EMAIL_PROVIDER=resend RESEND_API_URL=http://localhost:3099).
const mail = [];
const mailServer = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => { body += d; }).on("end", () => { mail.push({ ...JSON.parse(body), key: req.headers["idempotency-key"] }); res.end("{}"); });
}).listen(3099);
async function gotMail(to, subject) {
  for (let i = 0; i < 50; i++) {
    const found = mail.find((m) => m.to[0] === to && subject.test(m.subject));
    if (found) return found;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(`no email "${subject}" to ${to}. Got: ${mail.map((m) => `${m.to}: ${m.subject}`).join(" | ")}`);
}
const browser = await chromium.launch();
const errors = [];
let step = "";
const say = (s) => { step = s; console.log("•", s); };

async function person(name, mobile = false) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("dialog", (d) => d.accept());
  page.on("pageerror", (e) => errors.push(`${name} [${step}] ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("404") && errors.push(`${name} [${step}] ${m.text()}`));
  page.go = (path) => page.goto(SITE + path);
  page.press_ = (label) => page.getByRole("button", { name: label }).click();
  page.sees = (text) => page.getByText(text).first().waitFor();
  page.shot = async (file) => SHOTS && page.screenshot({ path: `${SHOTS}/${file}.png`, fullPage: true });
  page.email = `${name}-${run}@example.com`;
  return page;
}
async function signUp(page, next = "") {
  await page.go(`/signup${next}`);
  await page.getByLabel("Work email").fill(page.email);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.press_("Create account");
  await page.waitForURL("**/onboarding**");
}
async function buyerCompany(page, name) {
  await page.getByLabel("Legal business name").fill(name);
  await page.press_("Start buying");
}
async function address(page) {
  await page.getByLabel("Contact phone").fill("305-555-0142");
  await page.getByLabel("Street address").fill("120 Brickell Ave");
  await page.getByLabel("City").fill("Miami");
  await page.getByLabel("State").selectOption("FL");
  await page.getByLabel("ZIP").fill("33101");
}

try {
  const supplier = await person("supplier");
  const buyer = await person("buyer", true);
  const other = await person("other");
  const admin = await person("admin");
  const title = `Test coffee ${run}`;

  say("supplier signs up and waits for verification");
  await supplier.go("/sell");
  await supplier.getByRole("link", { name: "Start selling" }).click();
  await signUp(supplier, "?next=/onboarding?kind=supplier");
  await supplier.getByLabel("Legal business name").fill(`Finca ${run} SAS`);
  await supplier.getByLabel("Country").selectOption("CO");
  await supplier.getByLabel("Tax ID").fill("900.123.456-7");
  await supplier.press_("Send for verification");
  await supplier.sees("We're checking your business");

  say("supplier adds a product; a wrong volume price is refused and nothing typed is lost");
  await supplier.go("/supplier/products/new");
  await supplier.getByLabel("Name").fill(title);
  await supplier.getByLabel("Category").selectOption("Food and beverages");
  await supplier.getByLabel("One unit is a").fill("5 lb bag");
  await supplier.locator("[name=unit_price]").fill("50.00");
  await supplier.locator("[name=tier_qty_1]").fill("10");
  await supplier.locator("[name=tier_price_1]").fill("55");
  await supplier.locator("[name=shipping_base]").fill("12");
  await supplier.locator("[name=shipping_per_unit]").fill("1.50");
  await supplier.locator("[name=stock]").fill("30");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  await supplier.getByLabel("Photo").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await supplier.sees("Photo ready.");
  await supplier.press_("Save product");
  await supplier.sees("Volume prices should get lower");
  assert.equal(await supplier.getByLabel("Name").inputValue(), title);
  await supplier.locator("[name=tier_price_1]").fill("45");
  await supplier.press_("Save product");
  await supplier.sees("Product saved.");
  const product = sql(`select id from products where title = '${title}'`);
  const photo = sql(`select image_url from products where id = '${product}'`);
  assert.match(photo, /product-images.*-large\.jpg$/);
  for (const url of [photo, photo.replace("-large", "-small")]) {
    const got = await fetch(url);
    assert.equal(got.headers.get("content-type"), "image/jpeg");
    assert.match(got.headers.get("cache-control"), /max-age=31536000/);
  }

  say("buyers can't see it until an admin approves the supplier");
  const missing = await other.go(`/products/${product}`);
  assert.equal(missing.status(), 404);
  await signUp(admin);
  await admin.go("/admin");
  assert.equal(new URL(admin.url()).pathname, "/", "not an admin yet");
  sql(`insert into platform_admins values ('${admin.email}')`);
  await admin.go("/admin");
  const row = admin.locator(".card", { hasText: `Finca ${run} SAS` }).last();
  await row.getByRole("button", { name: "Approve" }).click();
  await row.getByText("Verified").waitFor();
  await admin.shot("admin");

  say("buyer finds it, sees volume prices, signs up on the way and lands back at checkout");
  await buyer.go("/");
  await buyer.shot("home-mobile");
  await buyer.go(`/products?q=${encodeURIComponent(title)}`);
  await buyer.getByRole("link", { name: new RegExp(title) }).click();
  await buyer.locator("#qty").fill("12");
  await buyer.getByRole("link", { name: "Buy now: $570.00" }).waitFor();
  await buyer.shot("product-mobile");
  await buyer.getByRole("link", { name: "Buy now: $570.00" }).click();
  await buyer.waitForURL("**/login**");
  await buyer.getByRole("link", { name: "Create an account" }).click();
  await buyer.waitForURL("**/signup**");
  await buyer.getByLabel("Work email").fill(buyer.email);
  await buyer.getByLabel("Password").fill("correct-horse-battery");
  await buyer.press_("Create account");
  await buyer.waitForURL("**/onboarding**");
  await buyerCompany(buyer, `Corner Cafe ${run}`);
  await buyer.waitForURL("**/checkout**");
  await address(buyer);
  await buyer.shot("checkout-mobile");
  await buyer.press_("Continue to payment: $570.00");
  await buyer.sees("Your items are set aside for you for");
  assert.equal(sql(`select sum(reserved) from stock_levels s join product_variants v on v.id = s.variant_id where product_id = '${product}'`), "12");
  await buyer.shot("pay-mobile");
  await buyer.press_("Pay $570.00 (test)");
  await buyer.sees("The supplier is preparing your order");
  const order = buyer.url().split("/").pop();

  assert.match((await gotMail(buyer.email, /^Order #\d+ is confirmed$/)).html, new RegExp(`/orders/${order}`));
  assert.match((await gotMail(supplier.email, /^New order #\d+: 12 × Test coffee/)).text, /You receive: \$526\.80/);

  say("nobody else can open the order");
  await signUp(other);
  await buyerCompany(other, `Nosy ${run}`);
  await other.waitForURL("**/products");
  assert.equal((await other.go(`/orders/${order}`)).status(), 404);
  await other.go("/supplier");
  assert.equal(new URL(other.url()).pathname, "/sell");

  say("supplier ships, both sides chat, buyer confirms, payout waits for bank details then goes out");
  await supplier.go(`/orders/${order}`);
  await supplier.sees("You receive");
  await supplier.sees("$526.80"); // 570 total minus 8% of 540 goods
  await supplier.getByLabel("Carrier").fill("DHL");
  await supplier.getByLabel("Tracking number").fill("JD014600");
  await supplier.getByLabel("Expected arrival").fill(new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10));
  await supplier.press_("Mark as shipped");
  await supplier.sees("On its way");
  await supplier.getByLabel("Write a message").fill("Shipped today!");
  await supplier.press_("Send");
  await supplier.sees("Shipped today!");
  assert.match((await gotMail(buyer.email, /is on its way$/)).text, /JD014600/);
  assert.match((await gotMail(buyer.email, /^New message from Finca/)).text, /Shipped today!/);
  await buyer.go(`/orders/${order}`);
  await buyer.sees("Shipped today!");
  await buyer.shot("order-mobile");
  await buyer.press_("Yes, everything's good");
  await buyer.sees("Thanks for confirming");
  assert.equal(sql(`select status from orders where id = '${order}'`), "delivered");
  await supplier.go("/supplier/payouts");
  await supplier.press_("Set up payouts");
  await supplier.sees("You're all set");
  const denied = await fetch(`${SITE}/api/cron/settle`, { headers: { authorization: "Bearer wrong" } });
  assert.equal(denied.status, 401);
  const settled = await (await fetch(`${SITE}/api/cron/settle`, { headers: { authorization: "Bearer local-cron-secret" } })).json();
  assert.ok(settled.paidOut >= 1, JSON.stringify(settled));
  assert.equal(sql(`select status from orders where id = '${order}'`), "completed");
  assert.equal(sql(`select amount_cents from ledger_entries where order_id = '${order}' and kind = 'transfer'`), "-52680");

  await gotMail(supplier.email, /^You've been paid for order/);

  say("buyer leaves a review that shows on the product");
  await buyer.go(`/orders/${order}`);
  await buyer.getByLabel("Rating").selectOption("5");
  await buyer.press_("Post review");
  await buyer.sees("Your review");
  await buyer.go(`/products/${product}`);
  await buyer.sees("5.0 out of 5 (1)");

  say("quote: ask, offer, accept at the negotiated price, then cancel for a full refund and restock");
  await buyer.go(`/products/${product}/quote`);
  await buyer.getByLabel("How many").fill("15");
  await buyer.getByLabel("ZIP").fill("33101");
  await buyer.press_("Send request");
  await buyer.waitForURL(/quotes\/[0-9a-f-]{36}/);
  const quote = buyer.url().split("/").pop();
  assert.equal((await other.go(`/quotes/${quote}`)).status(), 404);
  await supplier.go(`/quotes/${quote}`);
  await supplier.locator("[name=unit_price]").fill("40");
  await supplier.locator("[name=shipping]").fill("25");
  await supplier.press_("Send offer");
  await supplier.sees("Your offer");
  await buyer.reload();
  await buyer.getByRole("link", { name: "Accept and pay $625.00" }).click();
  await buyer.waitForURL("**/checkout**");
  await buyer.press_("Continue to payment: $625.00"); // the address is remembered
  await buyer.press_("Pay $625.00 (test)");
  await buyer.press_("Cancel and refund");
  await buyer.sees("Refunded");
  assert.equal(sql(`select sum(on_hand)::text || '/' || sum(reserved) from stock_levels s join product_variants v on v.id = s.variant_id where product_id = '${product}'`), "18/0");

  say("problem: buyer reports it, admin refunds");
  await buyer.go(`/checkout?product=${product}&qty=2`);
  await buyer.press_("Continue to payment: $115.00");
  await buyer.press_("Pay $115.00 (test)");
  await buyer.sees("The supplier is preparing your order");
  const bad = buyer.url().split("/").pop();
  await supplier.go(`/orders/${bad}`);
  await supplier.getByLabel("Carrier").fill("UPS");
  await supplier.getByLabel("Expected arrival").fill(new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10));
  await supplier.press_("Mark as shipped");
  await supplier.sees("On its way");
  await buyer.reload();
  await buyer.getByText("Something's wrong").click();
  await buyer.getByLabel("What's wrong?").fill("Bags were torn");
  await buyer.press_("Report the problem");
  await buyer.sees("A problem is being reviewed");
  await admin.go(`/admin/orders/${bad}`);
  await admin.press_("Refund the buyer $115.00");
  await admin.sees("Refunded");
  assert.equal(sql(`select status from orders where id = '${bad}'`), "refunded");

  say("changing the price while someone is at checkout never charges the new price silently");
  await buyer.go(`/checkout?product=${product}&qty=1`);
  sql(`update product_variants set unit_price_cents = 6000 where product_id = '${product}'`);
  await buyer.press_("Continue to payment: $63.50");
  await buyer.sees("The price changed");

  say("cart: works before logging in, one order per supplier, cancelling puts things back");
  sql(`update product_variants set unit_price_cents = 5000 where product_id = '${product}'`);
  await supplier.go("/supplier/products/new");
  await supplier.getByLabel("Name").fill(`Test mugs ${run}`);
  await supplier.getByLabel("Category").selectOption("Furniture and decor");
  await supplier.getByLabel("One unit is a").fill("box");
  await supplier.locator("[name=unit_price]").fill("20");
  await supplier.locator("[name=stock]").fill("10");
  await supplier.press_("Save product");
  await supplier.sees("Product saved.");
  const mugs = sql(`select id from products where title = 'Test mugs ${run}'`);
  const sample = sql("select p.id from products p join companies c on c.id = p.supplier_id where c.is_sample and p.title = 'Leather belt'");
  const shopper = await person("shopper", true);
  for (const id of [product, mugs, sample]) {
    await shopper.go(`/products/${id}`);
    await shopper.press_("Add to cart");
    await shopper.sees("Added to your cart.");
  }
  await shopper.getByRole("link", { name: "See your cart" }).click();
  await shopper.getByRole("link", { name: "Check out: $83.50" }).waitFor(); // 50 + 12 + 1.50 shipping + 20
  await shopper.getByLabel(`Quantity of Test mugs ${run}`).fill("99");
  await shopper.sees("Only 10 in stock.");
  await shopper.getByLabel(`Quantity of Test mugs ${run}`).fill("3");
  await shopper.getByRole("link", { name: "Check out: $123.50" }).waitFor();
  await shopper.shot("cart-mobile");
  await shopper.getByRole("link", { name: "Check out: $123.50" }).click();
  await shopper.waitForURL("**/login**");
  await shopper.getByRole("link", { name: "Create an account" }).click();
  await shopper.getByLabel("Work email").fill(shopper.email);
  await shopper.getByLabel("Password").fill("correct-horse-battery");
  await shopper.press_("Create account");
  await shopper.waitForURL("**/onboarding**");
  await buyerCompany(shopper, `Shopper ${run}`);
  await shopper.waitForURL("**/checkout?cart=**");
  await address(shopper);
  await shopper.press_("Continue to payment: $123.50");
  await shopper.sees("Your items are set aside for you for");
  await shopper.press_("Cancel this order");
  await shopper.waitForURL("**/cart");
  await shopper.getByRole("link", { name: "Check out: $123.50" }).click();
  await shopper.press_("Continue to payment: $123.50");
  await shopper.press_("Pay $123.50 (test)");
  await shopper.sees("You still have items in your cart from another supplier.");
  await shopper.shot("order-cart-mobile");
  const cartOrder = shopper.url().split("/").pop();
  assert.equal(sql(`select count(distinct variant_id) from order_items where order_id = '${cartOrder}'`), "2");
  await gotMail(shopper.email, /is confirmed$/);
  await shopper.go("/cart");
  assert.equal(await shopper.getByRole("link", { name: /^Check out/ }).count(), 1, "only the other supplier is left");
  await shopper.getByRole("button", { name: "Remove Leather belt" }).click();
  await shopper.sees("Your cart is empty");

  say("Spanish: the switch is remembered, pages and emails follow, search finds samples");
  await shopper.getByLabel("Language").selectOption("es");
  await shopper.sees("Tu carrito está vacío");
  assert.equal(await shopper.locator("html").getAttribute("lang"), "es");
  await shopper.go("/products?q=cinturón");
  await shopper.sees("Cinturón de cuero");
  await shopper.go(`/orders/${cartOrder}`);
  await shopper.sees("El proveedor está preparando tu pedido");
  await shopper.shot("order-es-mobile");
  await shopper.getByRole("button", { name: "Cancelar y reembolsar" }).click();
  await shopper.sees("Se te devolvió el total de $123.50");
  assert.match((await gotMail(shopper.email, /^Tu reembolso del pedido/)).html, /lang="es"/);
  const visitor = await (await browser.newContext({ locale: "es-MX" })).newPage();
  await visitor.goto(SITE);
  await visitor.getByText("Compra por categoría").waitFor();
  assert.equal(new Set(mail.map((m) => m.key)).size, mail.length, "no email was sent twice");
  assert.equal(sql("select count(*) from email_outbox where status = 'waiting' and attempts > 0"), "0");

  say("Hebrew: right to left, remembered, search finds samples, chosen from the browser's language");
  await shopper.getByLabel("Idioma").selectOption("he");
  await shopper.getByText("הכסף הוחזר").first().waitFor();
  assert.equal(await shopper.locator("html").getAttribute("dir"), "rtl");
  for (const [name, path] of [["home", "/"], ["search", "/products?q=חגורת"], ["order", `/orders/${cartOrder}`], ["orders", "/orders"], ["sell", "/sell"]]) {
    await shopper.go(path);
    const [page, screen] = await shopper.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(page <= screen, `${path} is wider than the screen in Hebrew`);
    if (name === "search") await shopper.sees("חגורת עור");
    if (name === "order") assert.doesNotMatch(await shopper.locator("main").innerText(), /Shipping|Total|Free/, "nothing left in English");
    await shopper.shot(`he-${name}`);
  }
  const hebrew = await (await browser.newContext({ locale: "he-IL" })).newPage();
  await hebrew.goto(SITE);
  await hebrew.getByText("קנייה לפי קטגוריה").waitFor();

  say("desktop pages");
  for (const [name, path] of [["home", "/"], ["products", "/products"], ["how", "/how-it-works"], ["sell", "/sell"], ["login", "/login"]]) { await other.go(path); await other.shot(name); }
} catch (e) {
  console.error(`\nFAILED at: ${step}\n`, e.message);
  process.exitCode = 1;
  if (SHOTS) for (const [i, c] of browser.contexts().entries()) await c.pages()[0].screenshot({ path: `${SHOTS}/fail-${i}.png` });
} finally {
  mailServer.close();
  await browser.close();
}
if (errors.length) { console.error("\nBrowser errors:\n" + errors.join("\n")); process.exitCode = 1; }
if (!process.exitCode) console.log("\nALL BROWSER TESTS PASSED");
