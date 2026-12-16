-- CreateTable
CREATE TABLE "PushKey" (
    "id" TEXT NOT NULL DEFAULT 'vapid',
    "publicKey" TEXT NOT NULL,
    "privateKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PushSubscription_clinicId_memberId_idx" ON "PushSubscription"("clinicId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_clinicId_endpoint_key" ON "PushSubscription"("clinicId", "endpoint");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_clinicId_id_key" ON "PushSubscription"("clinicId", "id");

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_clinicId_memberId_fkey" FOREIGN KEY ("clinicId", "memberId") REFERENCES "ClinicMember"("clinicId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- A row's clinic never changes.
CREATE TRIGGER "PushSubscription_clinic_id_immutable" BEFORE UPDATE ON "PushSubscription"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();

-- Basic shape checks.
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_endpoint_https" CHECK ("endpoint" LIKE 'https://%' AND char_length("endpoint") <= 1000);
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_keys_length" CHECK (char_length("p256dh") <= 200 AND char_length("auth") <= 100);
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_user_agent_length" CHECK ("userAgent" IS NULL OR char_length("userAgent") <= 300);
