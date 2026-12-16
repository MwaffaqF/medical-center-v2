-- CreateEnum
CREATE TYPE "PreferredPeriod" AS ENUM ('morning', 'afternoon', 'evening', 'any');

-- CreateEnum
CREATE TYPE "BookingRequestStatus" AS ENUM ('new', 'contacted', 'converted', 'declined');

-- CreateTable
CREATE TABLE "BookingRequest" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "referenceCode" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "bookingType" "BookingType" NOT NULL,
    "preferredDate" TEXT,
    "preferredPeriod" "PreferredPeriod" NOT NULL DEFAULT 'any',
    "patientNote" TEXT,
    "status" "BookingRequestStatus" NOT NULL DEFAULT 'new',
    "appointmentId" TEXT,
    "handledById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookingRequest_clinicId_status_createdAt_idx" ON "BookingRequest"("clinicId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "BookingRequest_doctorId_idx" ON "BookingRequest"("doctorId");

-- CreateIndex
CREATE INDEX "BookingRequest_patientId_idx" ON "BookingRequest"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "BookingRequest_clinicId_id_key" ON "BookingRequest"("clinicId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BookingRequest_clinicId_referenceCode_key" ON "BookingRequest"("clinicId", "referenceCode");

-- AddForeignKey
ALTER TABLE "BookingRequest" ADD CONSTRAINT "BookingRequest_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingRequest" ADD CONSTRAINT "BookingRequest_clinicId_patientId_fkey" FOREIGN KEY ("clinicId", "patientId") REFERENCES "Patient"("clinicId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BookingRequest" ADD CONSTRAINT "BookingRequest_clinicId_doctorId_fkey" FOREIGN KEY ("clinicId", "doctorId") REFERENCES "Doctor"("clinicId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BookingRequest" ADD CONSTRAINT "BookingRequest_clinicId_appointmentId_fkey" FOREIGN KEY ("clinicId", "appointmentId") REFERENCES "Appointment"("clinicId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BookingRequest" ADD CONSTRAINT "BookingRequest_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A row's clinic never changes.
CREATE TRIGGER "BookingRequest_clinic_id_immutable" BEFORE UPDATE ON "BookingRequest"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();

-- Basic shape checks.
ALTER TABLE "BookingRequest" ADD CONSTRAINT "BookingRequest_preferred_date" CHECK ("preferredDate" IS NULL OR "preferredDate" ~ '^\d{4}-\d{2}-\d{2}$');
ALTER TABLE "BookingRequest" ADD CONSTRAINT "BookingRequest_note_length" CHECK (char_length(coalesce("patientNote", '')) <= 500);
