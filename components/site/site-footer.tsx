import { MapPin, MessageCircle, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { whatsappUrl } from "@/lib/phone";
import type { SiteLink } from "./site-header";

/** The website footer, on the clinic's brand band: name, slogan, page links and contact links. */
export async function SiteFooter({
  name,
  tagline,
  links,
  phone,
  whatsappPhone,
  mapUrl,
}: {
  name: string;
  tagline: string | null;
  links: SiteLink[];
  phone: string | null;
  whatsappPhone: string | null;
  mapUrl: string | null;
}) {
  const t = await getTranslations("site");
  const tc = await getTranslations("clinic");
  const year = new Date().getFullYear();
  return (
    <footer className="mt-auto bg-band pb-24 text-band-foreground md:pb-0">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-14 md:grid-cols-[1.4fr_1fr_1fr] md:px-6">
        <div className="flex flex-col gap-2">
          <p className="text-2xl font-light">{name}</p>
          {tagline ? <p className="opacity-80">{tagline}</p> : null}
        </div>
        <nav aria-label={t("footerLinks")}>
          <ul className="flex flex-col gap-1">
            {links.map((link) => (
              <li key={link.href}>
                <a href={link.href} className="inline-flex min-h-11 items-center opacity-85 underline-offset-4 hover:underline hover:opacity-100">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <ul className="flex flex-col gap-1">
          {phone ? (
            <li>
              <a href={`tel:${phone}`} dir="ltr" className="inline-flex min-h-11 items-center gap-2 opacity-85 hover:opacity-100">
                <Phone aria-hidden className="size-4" />
                {phone}
              </a>
            </li>
          ) : null}
          {whatsappPhone ? (
            <li>
              <a href={whatsappUrl(whatsappPhone)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 opacity-85 hover:opacity-100">
                <MessageCircle aria-hidden className="size-4" />
                {tc("whatsapp")}
              </a>
            </li>
          ) : null}
          {mapUrl ? (
            <li>
              <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 opacity-85 hover:opacity-100">
                <MapPin aria-hidden className="size-4" />
                {tc("map")}
              </a>
            </li>
          ) : null}
        </ul>
      </div>
      <div className="border-t border-band-foreground/15">
        <p className="mx-auto w-full max-w-6xl px-4 py-5 text-sm opacity-70 md:px-6">{t("copyright", { year, name })}</p>
      </div>
    </footer>
  );
}
