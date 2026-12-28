// Netlify runs this every hour. It asks the site to confirm old deliveries, pay suppliers
// and finish refunds (see app/api/cron/settle). On another host, call that address instead.
export default async () => {
  const response = await fetch(`${process.env.URL}/api/cron/settle`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  console.log("settle", response.status, await response.text());
};

export const config = { schedule: "@hourly" };
