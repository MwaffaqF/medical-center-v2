-- CreateEnum
CREATE TYPE "BookingType" AS ENUM ('visit', 'revisit', 'session');

-- AlterTable
ALTER TABLE "Clinic" ADD COLUMN     "currencyCode" TEXT NOT NULL DEFAULT 'SYP';

-- CreateTable
CREATE TABLE "Currency" (
    "code" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "symbolAr" TEXT NOT NULL,
    "symbolEn" TEXT NOT NULL,
    "decimals" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Currency_pkey" PRIMARY KEY ("code")
);

-- The currencies, SYP first. Reference data lives here so every database has it without a seed.
INSERT INTO "Currency" ("code", "nameAr", "nameEn", "symbolAr", "symbolEn", "decimals", "sortOrder", "updatedAt") VALUES
  ('SYP', 'الليرة السورية', 'Syrian pound', 'ل.س', 'SYP', 0, 0, CURRENT_TIMESTAMP),
  ('USD', 'الدولار الأمريكي', 'US dollar', '$', '$', 2, 1, CURRENT_TIMESTAMP);
ALTER TABLE "Currency" ADD CONSTRAINT "Currency_decimals_range" CHECK ("decimals" BETWEEN 0 AND 3);

-- CreateTable
CREATE TABLE "DoctorService" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "bookingType" "BookingType" NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "price" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DoctorService_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DoctorService_clinicId_idx" ON "DoctorService"("clinicId");

-- CreateIndex
CREATE UNIQUE INDEX "DoctorService_doctorId_bookingType_key" ON "DoctorService"("doctorId", "bookingType");

-- CreateIndex
CREATE UNIQUE INDEX "DoctorService_clinicId_id_key" ON "DoctorService"("clinicId", "id");

-- AddForeignKey
ALTER TABLE "Clinic" ADD CONSTRAINT "Clinic_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorService" ADD CONSTRAINT "DoctorService_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorService" ADD CONSTRAINT "DoctorService_clinicId_doctorId_fkey" FOREIGN KEY ("clinicId", "doctorId") REFERENCES "Doctor"("clinicId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;


-- A booking type never changes clinic (same guard as the other clinic tables).
CREATE TRIGGER "DoctorService_clinic_id_immutable" BEFORE UPDATE OF "clinicId" ON "DoctorService"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();

-- Lengths between 5 minutes and 8 hours; prices never negative.
ALTER TABLE "DoctorService" ADD CONSTRAINT "DoctorService_duration_range" CHECK ("durationMinutes" BETWEEN 5 AND 480);
ALTER TABLE "DoctorService" ADD CONSTRAINT "DoctorService_price_positive" CHECK ("price" IS NULL OR "price" >= 0);
