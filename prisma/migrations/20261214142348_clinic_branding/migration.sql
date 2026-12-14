-- AlterTable
ALTER TABLE "Clinic" ADD COLUMN     "brandPrimary" TEXT,
ADD COLUMN     "brandSecondary" TEXT,
ADD COLUMN     "coverUrl" TEXT,
ADD COLUMN     "logoDarkUrl" TEXT,
ADD COLUMN     "logoUrl" TEXT,
ADD COLUMN     "showNameWithLogo" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "GalleryImage" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "captionAr" TEXT,
    "captionEn" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GalleryImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GalleryImage_clinicId_sortOrder_idx" ON "GalleryImage"("clinicId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "GalleryImage_clinicId_id_key" ON "GalleryImage"("clinicId", "id");

-- AddForeignKey
ALTER TABLE "GalleryImage" ADD CONSTRAINT "GalleryImage_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A gallery photo never changes clinic (same guard as the other clinic tables).
CREATE TRIGGER "GalleryImage_clinic_id_immutable" BEFORE UPDATE OF "clinicId" ON "GalleryImage"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();

-- Colours are stored only as #RRGGBB, so they are always safe to put into the website's styles.
ALTER TABLE "Clinic" ADD CONSTRAINT "Clinic_brandPrimary_hex" CHECK ("brandPrimary" IS NULL OR "brandPrimary" ~ '^#[0-9A-F]{6}$');
ALTER TABLE "Clinic" ADD CONSTRAINT "Clinic_brandSecondary_hex" CHECK ("brandSecondary" IS NULL OR "brandSecondary" ~ '^#[0-9A-F]{6}$');
