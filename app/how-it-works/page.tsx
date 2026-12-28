import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "How it works" };

const QA = [
  ["What do I pay as a buyer?", "The total on the product page: goods plus shipping. There is no marketplace fee for buyers."],
  ["When does the supplier get paid?", "After you confirm the order arrived. If you don't respond, we confirm it for you several days after the expected arrival date shown on your order."],
  ["What if something's wrong?", "Open the order and choose \"Something's wrong\" before you confirm. The supplier isn't paid while we look into it."],
  ["Can I negotiate a price?", "Yes. Choose \"Ask for a quote\" on any product. The supplier's offer shows the full total, and you decide whether to accept it."],
  ["Can someone buy the last item while I'm paying?", "No. When you start paying, your items are set aside for you, and a timer shows for how long."],
  ["Who are the suppliers?", "Businesses in Mexico and South America. We check each one before their products go live."],
];

export default function HowItWorks() {
  return (
    <div className="page max-w-3xl">
      <h1 className="title">How it works</h1>
      {QA.map(([q, a]) => <section key={q} className="card"><h2 className="text-lg">{q}</h2><p className="mt-1 text-muted">{a}</p></section>)}
      <div><Link href="/products" className="btn">Browse products</Link></div>
    </div>
  );
}
