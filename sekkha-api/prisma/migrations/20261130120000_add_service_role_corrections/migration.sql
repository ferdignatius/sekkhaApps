ALTER TABLE "point_transactions"
ADD COLUMN "effective_at" TIMESTAMP(3),
ADD COLUMN "corrected_attendance_id" TEXT;

CREATE INDEX "point_transactions_effective_at_idx" ON "point_transactions"("effective_at");
CREATE INDEX "point_transactions_corrected_attendance_id_idx" ON "point_transactions"("corrected_attendance_id");

CREATE TABLE "service_role_corrections" (
    "event_id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "changes" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "service_role_corrections_pkey" PRIMARY KEY ("event_id", "request_id")
);
