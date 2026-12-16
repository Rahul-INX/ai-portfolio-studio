ALTER TABLE "JobFitInquiry" ADD COLUMN "fitScore" INTEGER;

UPDATE "JobFitInquiry"
SET "fitScore" = CASE
  WHEN jsonb_typeof("coreResult" #> '{scoring,fitScore}') = 'number'
    AND ("coreResult" #>> '{scoring,fitScore}') ~ '^(0|[1-9][0-9]?|100)$'
  THEN ("coreResult" #>> '{scoring,fitScore}')::INTEGER
  ELSE NULL
END;

ALTER TABLE "JobFitInquiry"
ADD CONSTRAINT "JobFitInquiry_fitScore_range_check"
CHECK ("fitScore" IS NULL OR "fitScore" BETWEEN 0 AND 100);

CREATE INDEX "JobFitInquiry_fitScore_idx" ON "JobFitInquiry"("fitScore");
