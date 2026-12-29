// Names, categories and countries used across the site. Change them here, nowhere else.
export const SITE_NAME = "SoderSource";

export const CATEGORIES = [
  "Food and beverages",
  "Textiles and apparel",
  "Building materials",
  "Packaging",
  "Furniture and decor",
  "Footwear and leather",
  "Auto parts",
  "Machinery and equipment",
] as const;

// The picture on each category tile. The files are in public/samples.
export const CATEGORY_PHOTOS: Record<(typeof CATEGORIES)[number], string> = {
  "Food and beverages": "/samples/coffee-beans.jpg",
  "Textiles and apparel": "/samples/fabric.jpg",
  "Building materials": "/samples/floor-tile.jpg",
  "Packaging": "/samples/jars.jpg",
  "Furniture and decor": "/samples/basket.jpg",
  "Footwear and leather": "/samples/work-boots.jpg",
  "Auto parts": "/samples/tires.jpg",
  "Machinery and equipment": "/samples/espresso.jpg",
};
export const HERO_PHOTOS = ["throw", "cacao", "western-boots", "cookware", "wall-tile", "chilies", "duffel", "basket", "cushions", "decking"].map((n) => `/samples/${n}.jpg`);

export const COUNTRIES: Record<string, string> = {
  US: "United States",
  MX: "Mexico",
  AR: "Argentina",
  BO: "Bolivia",
  BR: "Brazil",
  CL: "Chile",
  CO: "Colombia",
  EC: "Ecuador",
  PY: "Paraguay",
  PE: "Peru",
  UY: "Uruguay",
};
export const SUPPLIER_COUNTRIES = Object.keys(COUNTRIES).filter((c) => c !== "US");

export const US_STATES =
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");

export function siteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || "http://localhost:3000";
}

export function paymentProviderName() {
  return process.env.PAYMENT_PROVIDER ?? "stripe";
}
