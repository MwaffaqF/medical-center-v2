-- CreateEnum
CREATE TYPE "PlatformRole" AS ENUM ('none', 'admin');

-- CreateEnum
CREATE TYPE "MemberRole" AS ENUM ('manager', 'receptionist', 'doctor');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "platformRole" "PlatformRole" NOT NULL DEFAULT 'none',
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClinicMember" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "MemberRole" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notificationsSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClinicMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Specialty" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Specialty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Doctor" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "memberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Doctor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoctorSpecialty" (
    "clinicId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "specialtyId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoctorSpecialty_pkey" PRIMARY KEY ("doctorId","specialtyId")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "ClinicMember_clinicId_idx" ON "ClinicMember"("clinicId");

-- CreateIndex
CREATE UNIQUE INDEX "ClinicMember_userId_clinicId_key" ON "ClinicMember"("userId", "clinicId");

-- CreateIndex
CREATE UNIQUE INDEX "ClinicMember_clinicId_id_key" ON "ClinicMember"("clinicId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Specialty_clinicId_slug_key" ON "Specialty"("clinicId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "Specialty_clinicId_id_key" ON "Specialty"("clinicId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Doctor_memberId_key" ON "Doctor"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "Doctor_clinicId_slug_key" ON "Doctor"("clinicId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "Doctor_clinicId_id_key" ON "Doctor"("clinicId", "id");

-- CreateIndex
CREATE INDEX "DoctorSpecialty_clinicId_idx" ON "DoctorSpecialty"("clinicId");

-- CreateIndex
CREATE INDEX "DoctorSpecialty_specialtyId_idx" ON "DoctorSpecialty"("specialtyId");

-- AddForeignKey
ALTER TABLE "ClinicMember" ADD CONSTRAINT "ClinicMember_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicMember" ADD CONSTRAINT "ClinicMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Specialty" ADD CONSTRAINT "Specialty_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "ClinicMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorSpecialty" ADD CONSTRAINT "DoctorSpecialty_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorSpecialty" ADD CONSTRAINT "DoctorSpecialty_clinicId_doctorId_fkey" FOREIGN KEY ("clinicId", "doctorId") REFERENCES "Doctor"("clinicId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DoctorSpecialty" ADD CONSTRAINT "DoctorSpecialty_clinicId_specialtyId_fkey" FOREIGN KEY ("clinicId", "specialtyId") REFERENCES "Specialty"("clinicId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- A row never changes clinic: clinicId is immutable on every clinic-owned table.
CREATE OR REPLACE FUNCTION mc_clinic_id_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW."clinicId" IS DISTINCT FROM OLD."clinicId" THEN
    RAISE EXCEPTION '%.clinicId cannot be changed', TG_TABLE_NAME USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ClinicMember','Specialty','Doctor','DoctorSpecialty'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OF "clinicId" ON %I FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable()',
      t || '_clinic_id_immutable', t);
  END LOOP;
END $$;

-- Same-clinic guard for OPTIONAL links (Postgres skips a composite foreign key when one column is NULL).
-- TG_ARGV[0] = referenced table, TG_ARGV[1] = foreign key column on NEW.
CREATE OR REPLACE FUNCTION mc_assert_same_clinic() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  ref_id text := to_jsonb(NEW) ->> TG_ARGV[1];
  ref_clinic text;
BEGIN
  IF ref_id IS NULL THEN
    RETURN NEW;
  END IF;
  EXECUTE format('SELECT "clinicId" FROM %I WHERE id = $1', TG_ARGV[0]) INTO ref_clinic USING ref_id;
  IF ref_clinic IS DISTINCT FROM NEW."clinicId" THEN
    RAISE EXCEPTION 'cross-clinic link: %.% points to a % row of another clinic', TG_TABLE_NAME, TG_ARGV[1], TG_ARGV[0]
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Doctor_member_same_clinic" BEFORE INSERT OR UPDATE OF "memberId", "clinicId" ON "Doctor"
  FOR EACH ROW EXECUTE FUNCTION mc_assert_same_clinic('ClinicMember', 'memberId');
