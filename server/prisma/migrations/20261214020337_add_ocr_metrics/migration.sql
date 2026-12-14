-- AlterTable
ALTER TABLE "namecards" ADD COLUMN     "ocr_ended_at" TIMESTAMP(3),
ADD COLUMN     "ocr_started_at" TIMESTAMP(3),
ADD COLUMN     "ocr_tokens" INTEGER,
ADD COLUMN     "ocr_tps" DOUBLE PRECISION;
