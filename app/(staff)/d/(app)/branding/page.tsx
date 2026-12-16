import { getTranslations } from "next-intl/server";
import { BrandColorsForm } from "@/components/staff/branding/brand-colors-form";
import { GalleryManager } from "@/components/staff/branding/gallery-manager";
import { ImageSlot } from "@/components/staff/branding/image-slot";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/app-shell/page-header";
import { requireClinicAccess } from "@/server/auth/guards";
import { CLINIC_IMAGE_KINDS, GALLERY_MAX, getClinicBranding } from "@/server/clinics/branding";
import { clinicUrl } from "@/server/routing/urls";
import {
  addGalleryImageAction,
  moveGalleryImageAction,
  removeClinicImageAction,
  removeGalleryImageAction,
  saveBrandColorsAction,
  updateGalleryCaptionsAction,
  uploadClinicImageAction,
} from "../../actions";

export default async function BrandingPage() {
  const { clinic } = await requireClinicAccess({ roles: ["manager"] });
  const b = await getClinicBranding(clinic.id);
  const t = await getTranslations("staff.branding");
  const urls = { logo: b.logoUrl, logo_dark: b.logoDarkUrl, cover: b.coverUrl };

  return (
    <>
      <PageHeader title={t("title")} />
      <p className="text-muted-foreground">
        {t("intro")}{" "}
        <a href={clinicUrl(clinic.slug)} className="text-link underline-offset-4 hover:underline">
          {t("viewSite")}
        </a>
      </p>
      <Card className="w-full max-w-2xl">
        <CardTitle>{t("colors.title")}</CardTitle>
        <CardDescription>{t("colors.intro")}</CardDescription>
        <BrandColorsForm initial={{ brandPrimary: b.brandPrimary, brandSecondary: b.brandSecondary, showNameWithLogo: b.showNameWithLogo }} action={saveBrandColorsAction} />
      </Card>
      <Card className="w-full max-w-2xl">
        <CardTitle>{t("images.title")}</CardTitle>
        <CardDescription>{t("images.intro")}</CardDescription>
        <div className="flex flex-col gap-8">
          {CLINIC_IMAGE_KINDS.map((kind) => (
            <ImageSlot key={kind} kind={kind} url={urls[kind]} upload={uploadClinicImageAction} remove={removeClinicImageAction} />
          ))}
        </div>
      </Card>
      <Card className="w-full max-w-2xl">
        <CardTitle>{t("gallery.title")}</CardTitle>
        <CardDescription>{t("gallery.intro", { count: b.gallery.length, max: GALLERY_MAX })}</CardDescription>
        <GalleryManager
          photos={b.gallery}
          max={GALLERY_MAX}
          actions={{ add: addGalleryImageAction, update: updateGalleryCaptionsAction, remove: removeGalleryImageAction, move: moveGalleryImageAction }}
        />
      </Card>
    </>
  );
}
