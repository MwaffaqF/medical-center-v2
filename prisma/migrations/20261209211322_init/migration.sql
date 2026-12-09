-- CreateEnum
CREATE TYPE "ClinicStatus" AS ENUM ('active', 'suspended');

-- CreateTable
CREATE TABLE "Clinic" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "ClinicStatus" NOT NULL DEFAULT 'active',
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT,
    "defaultLocale" TEXT NOT NULL DEFAULT 'ar',
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Damascus',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Clinic_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Clinic_slug_key" ON "Clinic"("slug");
