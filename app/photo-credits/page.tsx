import { Photo } from "@/components/ui";
import credits from "@/lib/photo-credits.json";
import { getT, titled } from "@/lib/i18n/server";

export const generateMetadata = titled("Photo credits");

// The licence of these photos asks for the author's name, a link, and a note that they were changed.
export default async function PhotoCredits() {
  const t = await getT();
  return (
    <div className="page">
      <h1 className="title">{t("Photo credits")}</h1>
      <p className="max-w-2xl text-muted">{t("The photos on sample products come from these photographers. License:")}{" "}<a href="https://creativecommons.org/licenses/by/2.0/" className="link">Creative Commons Attribution 2.0</a>. {t("We cropped and resized them. The photographers have no connection to the sample products.")}</p>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(credits).map(([src, c]) => (
          <li key={src} className="flex items-center gap-3 rounded-xl border border-line bg-white p-3">
            <Photo src={src} alt="" className="h-14 w-18 shrink-0 rounded-lg" />
            <p className="min-w-0 text-sm [overflow-wrap:anywhere]"><a href={c.url} className="link"><bdi>{c.title}</bdi></a><br />{t("by {author}", { author: c.author })}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
