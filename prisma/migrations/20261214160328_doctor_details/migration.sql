-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('male', 'female');

-- AlterTable
ALTER TABLE "Doctor" ADD COLUMN     "bioAr" TEXT,
ADD COLUMN     "bioEn" TEXT,
ADD COLUMN     "gender" "Gender",
ADD COLUMN     "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "photoUrl" TEXT,
ADD COLUMN     "qualificationsAr" TEXT,
ADD COLUMN     "qualificationsEn" TEXT,
ADD COLUMN     "titleAr" TEXT,
ADD COLUMN     "titleEn" TEXT,
ADD COLUMN     "yearsExperience" INTEGER;

-- At most one primary specialty per doctor.
CREATE UNIQUE INDEX "DoctorSpecialty_one_primary" ON "DoctorSpecialty"("doctorId") WHERE "isPrimary";
