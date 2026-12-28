import { Empty } from "@/components/ui";
export default function NotFound() {
  return <div className="page"><Empty title="We couldn't find that page" href="/products" action="Browse products">It may have moved, or you may need to log in with a different account.</Empty></div>;
}
