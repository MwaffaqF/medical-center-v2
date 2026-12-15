-- CreateEnum
CREATE TYPE "MessageTemplateKey" AS ENUM ('confirmation', 'reminder', 'rescheduled', 'cancelled', 'request_followup');

-- CreateTable
CREATE TABLE "MessageTemplate" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "key" "MessageTemplateKey" NOT NULL,
    "bodyAr" TEXT NOT NULL,
    "bodyEn" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MessageTemplate_clinicId_key_key" ON "MessageTemplate"("clinicId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "MessageTemplate_clinicId_id_key" ON "MessageTemplate"("clinicId", "id");

-- AddForeignKey
ALTER TABLE "MessageTemplate" ADD CONSTRAINT "MessageTemplate_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every existing clinic gets v1's default wording (new clinics get it when they are created).
INSERT INTO "MessageTemplate" ("id", "clinicId", "key", "bodyAr", "bodyEn", "updatedAt")
SELECT gen_random_uuid()::text, c."id", d.key::"MessageTemplateKey", d.ar, d.en, CURRENT_TIMESTAMP
FROM "Clinic" c CROSS JOIN (VALUES
  ('confirmation', 'مرحباً {patient_name}، تم تأكيد موعد {booking_type} مع {doctor_name} يوم {date} الساعة {time}. الرسوم: {price} (نقداً). رقم الحجز: {reference}. الموقع: {map_url} — {center_name}', 'Hello {patient_name}, your {booking_type} with {doctor_name} is confirmed for {date} at {time}. Fee: {price} (cash). Ref: {reference}. Location: {map_url} — {center_name}'),
  ('reminder', 'تذكير: موعدك مع {doctor_name} يوم {date} الساعة {time}. للتعديل يرجى الرد على هذه الرسالة. — {center_name}', 'Reminder: your appointment with {doctor_name} is on {date} at {time}. To change it, please reply to this message. — {center_name}'),
  ('rescheduled', 'تم تغيير موعدك مع {doctor_name} إلى يوم {date} الساعة {time}. رقم الحجز: {reference}. — {center_name}', 'Your appointment with {doctor_name} has been moved to {date} at {time}. Ref: {reference}. — {center_name}'),
  ('cancelled', 'تم إلغاء موعدك مع {doctor_name} يوم {date} الساعة {time}. تواصل معنا لحجز موعد آخر. — {center_name}', 'Your appointment with {doctor_name} on {date} at {time} has been cancelled. Contact us to book another time. — {center_name}'),
  ('request_followup', 'مرحباً {patient_name}، استلمنا طلبك لحجز موعد مع {doctor_name}. ما اليوم والوقت المناسب لك؟ — {center_name}', 'Hello {patient_name}, we received your request to see {doctor_name}. Which day and time suit you? — {center_name}')
) AS d(key, ar, en);

-- A template never changes clinic (same guard as the other clinic tables).
CREATE TRIGGER "MessageTemplate_clinic_id_immutable" BEFORE UPDATE OF "clinicId" ON "MessageTemplate"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();
