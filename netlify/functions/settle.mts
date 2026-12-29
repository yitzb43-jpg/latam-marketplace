// Netlify runs this every hour. It asks the site to confirm old deliveries, pay suppliers
// and finish refunds (see app/api/cron/settle). On another host, call that address instead.
// Uses the site's own netlify.app address, which works even while a custom domain doesn't.
const site = process.env.SITE_NAME ? `https://${process.env.SITE_NAME}.netlify.app` : process.env.URL;

export default async () => {
  const response = await fetch(`${site}/api/cron/settle`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  console.log("settle", response.status, await response.text());
};

export const config = { schedule: "@hourly" };
