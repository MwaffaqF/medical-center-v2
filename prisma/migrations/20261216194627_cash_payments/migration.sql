-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('cash');

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" "PaymentMethod" NOT NULL DEFAULT 'cash',
    "cashDate" TEXT NOT NULL,
    "receivedById" TEXT,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "voidedAt" TIMESTAMPTZ(3),
    "voidedById" TEXT,
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashDayClosure" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "total" INTEGER NOT NULL,
    "paymentCount" INTEGER NOT NULL,
    "closedById" TEXT,
    "closedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashDayClosure_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Payment_clinicId_cashDate_idx" ON "Payment"("clinicId", "cashDate");

-- CreateIndex
CREATE INDEX "Payment_clinicId_appointmentId_idx" ON "Payment"("clinicId", "appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_clinicId_id_key" ON "Payment"("clinicId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CashDayClosure_clinicId_id_key" ON "CashDayClosure"("clinicId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CashDayClosure_clinicId_date_key" ON "CashDayClosure"("clinicId", "date");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_clinicId_appointmentId_fkey" FOREIGN KEY ("clinicId", "appointmentId") REFERENCES "Appointment"("clinicId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashDayClosure" ADD CONSTRAINT "CashDayClosure_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashDayClosure" ADD CONSTRAINT "CashDayClosure_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A row's clinic never changes.
CREATE TRIGGER "Payment_clinic_id_immutable" BEFORE UPDATE ON "Payment"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();
CREATE TRIGGER "CashDayClosure_clinic_id_immutable" BEFORE UPDATE ON "CashDayClosure"
  FOR EACH ROW EXECUTE FUNCTION mc_clinic_id_immutable();

-- Basic shape checks.
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_cash_date_format" CHECK ("cashDate" ~ '^\d{4}-\d{2}-\d{2}$');
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_note_length" CHECK (char_length(coalesce("note", '')) <= 300);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_void_reason_length" CHECK (char_length(coalesce("voidReason", '')) <= 300);
ALTER TABLE "CashDayClosure" ADD CONSTRAINT "CashDayClosure_date_format" CHECK ("date" ~ '^\d{4}-\d{2}-\d{2}$');
ALTER TABLE "CashDayClosure" ADD CONSTRAINT "CashDayClosure_totals_not_negative" CHECK ("total" >= 0 AND "paymentCount" >= 0);

-- Closing a cash day and taking or voiding a payment on that day take the same lock, so a payment
-- can never slip into a day while it is being closed (and the closing total always matches).
CREATE OR REPLACE FUNCTION mc_cash_day_lock(clinic TEXT, day TEXT) RETURNS void
LANGUAGE sql AS $$ SELECT pg_advisory_xact_lock(hashtext('cash-day:' || clinic || ':' || day)) $$;

-- A payment is written once. Afterwards only voiding it (once) is allowed, and nothing at all
-- while its cash day is closed.
CREATE OR REPLACE FUNCTION mc_payment_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."voidedAt" IS NOT NULL
       OR NEW."amount" <> OLD."amount"
       OR NEW."appointmentId" <> OLD."appointmentId"
       OR NEW."cashDate" <> OLD."cashDate"
       OR NEW."method" <> OLD."method"
       OR NEW."receivedAt" <> OLD."receivedAt"
       OR NEW."note" IS DISTINCT FROM OLD."note" THEN
      RAISE EXCEPTION 'payment_locked';
    END IF;
  END IF;
  PERFORM mc_cash_day_lock(NEW."clinicId", NEW."cashDate");
  IF EXISTS (SELECT 1 FROM "CashDayClosure" WHERE "clinicId" = NEW."clinicId" AND "date" = NEW."cashDate") THEN
    RAISE EXCEPTION 'cash_day_closed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "Payment_guard" BEFORE INSERT OR UPDATE ON "Payment"
  FOR EACH ROW EXECUTE FUNCTION mc_payment_guard();

CREATE OR REPLACE FUNCTION mc_cash_day_closure_lock() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM mc_cash_day_lock(NEW."clinicId", NEW."date");
  RETURN NEW;
END $$;

CREATE TRIGGER "CashDayClosure_lock" BEFORE INSERT ON "CashDayClosure"
  FOR EACH ROW EXECUTE FUNCTION mc_cash_day_closure_lock();
