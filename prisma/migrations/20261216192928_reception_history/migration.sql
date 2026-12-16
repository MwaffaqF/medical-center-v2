-- CreateEnum
CREATE TYPE "AppointmentEventKind" AS ENUM ('created', 'status', 'rescheduled');

-- CreateEnum
CREATE TYPE "MessageChannel" AS ENUM ('whatsapp_link');

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "noShowAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AppointmentEvent" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "kind" "AppointmentEventKind" NOT NULL,
    "fromStatus" "AppointmentStatus",
    "toStatus" "AppointmentStatus",
    "fromStartAt" TIMESTAMPTZ(3),
    "toStartAt" TIMESTAMPTZ(3),
    "fromDoctorId" TEXT,
    "toDoctorId" TEXT,
    "reason" TEXT,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppointmentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageLog" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "requestId" TEXT,
    "templateKey" "MessageTemplateKey" NOT NULL,
    "channel" "MessageChannel" NOT NULL DEFAULT 'whatsapp_link',
    "sentById" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AppointmentEvent_clinicId_appointmentId_createdAt_idx" ON "AppointmentEvent"("clinicId", "appointmentId", "createdAt");

-- CreateIndex
CREATE INDEX "AppointmentEvent_clinicId_kind_createdAt_idx" ON "AppointmentEvent"("clinicId", "kind", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentEvent_clinicId_id_key" ON "AppointmentEvent"("clinicId", "id");

-- CreateIndex
CREATE INDEX "MessageLog_clinicId_appointmentId_idx" ON "MessageLog"("clinicId", "appointmentId");

-- CreateIndex
CREATE INDEX "MessageLog_clinicId_requestId_idx" ON "MessageLog"("clinicId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageLog_clinicId_id_key" ON "MessageLog"("clinicId", "id");

-- AddForeignKey
ALTER TABLE "AppointmentEvent" ADD CONSTRAINT "AppointmentEvent_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentEvent" ADD CONSTRAINT "AppointmentEvent_clinicId_appointmentId_fkey" FOREIGN KEY ("clinicId", "appointmentId") REFERENCES "Appointment"("clinicId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AppointmentEvent" ADD CONSTRAINT "AppointmentEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageLog" ADD CONSTRAINT "MessageLog_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageLog" ADD CONSTRAINT "MessageLog_clinicId_appointmentId_fkey" FOREIGN KEY ("clinicId", "appointmentId") REFERENCES "Appointment"("clinicId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MessageLog" ADD CONSTRAINT "MessageLog_clinicId_requestId_fkey" FOREIGN KEY ("clinicId", "requestId") REFERENCES "BookingRequest"("clinicId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MessageLog" ADD CONSTRAINT "MessageLog_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A row's clinic never changes.
CREATE TRIGGER "AppointmentEvent_clinic_id_immutable" BEFORE UPDATE ON "AppointmentEvent"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();
CREATE TRIGGER "MessageLog_clinic_id_immutable" BEFORE UPDATE ON "MessageLog"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();

-- Basic shape checks.
ALTER TABLE "AppointmentEvent" ADD CONSTRAINT "AppointmentEvent_reason_length" CHECK (char_length(coalesce("reason", '')) <= 500);
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_internal_note_length" CHECK (char_length(coalesce("internalNote", '')) <= 2000);
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_cancel_reason_length" CHECK (char_length(coalesce("cancelReason", '')) <= 500);
-- A message belongs to exactly one appointment or one call-back request.
ALTER TABLE "MessageLog" ADD CONSTRAINT "MessageLog_one_target" CHECK (("appointmentId" IS NULL) <> ("requestId" IS NULL));
