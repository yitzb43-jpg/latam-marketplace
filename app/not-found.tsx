import { Empty } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
export default async function NotFound() {
  const t = await getT();
  return <div className="page"><Empty title={t("We couldn't find that page")} href="/products" action={t("Browse products")}>{t("It may have moved, or you may need to log in with a different account.")}</Empty></div>;
}
