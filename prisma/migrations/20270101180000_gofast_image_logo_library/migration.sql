-- Enums
CREATE TYPE "GofastPublicImagePrimaryUse" AS ENUM ('race', 'club', 'article', 'activation', 'product');
CREATE TYPE "GofastPublicImageType" AS ENUM ('action', 'group', 'illustration');
CREATE TYPE "GofastLogoOwnerKind" AS ENUM ('race', 'club', 'brand', 'charity');

-- Public image library metadata
ALTER TABLE "gofast_public_images" ADD COLUMN "primaryUse" "GofastPublicImagePrimaryUse",
ADD COLUMN "imageType" "GofastPublicImageType",
ADD COLUMN "slug" TEXT,
ADD COLUMN "title" TEXT,
ADD COLUMN "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN "photoCredit" TEXT NOT NULL DEFAULT '',
ADD COLUMN "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "sourceUrl" TEXT,
ADD COLUMN "width" INTEGER,
ADD COLUMN "height" INTEGER,
ADD COLUMN "focusX" DOUBLE PRECISION,
ADD COLUMN "focusY" DOUBLE PRECISION,
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "gofast_public_images" ALTER COLUMN "kind" DROP NOT NULL;

UPDATE "gofast_public_images"
SET
  "primaryUse" = CASE
    WHEN "kind" = 'race_header' THEN 'race'::"GofastPublicImagePrimaryUse"
    WHEN "kind" = 'product' THEN 'product'::"GofastPublicImagePrimaryUse"
    ELSE NULL
  END,
  "slug" = 'img-' || "id",
  "title" = 'Legacy image';

ALTER TABLE "gofast_public_images" ALTER COLUMN "slug" SET NOT NULL;
ALTER TABLE "gofast_public_images" ALTER COLUMN "title" SET NOT NULL;

CREATE UNIQUE INDEX "gofast_public_images_slug_key" ON "gofast_public_images"("slug");
CREATE INDEX "gofast_public_images_primaryUse_idx" ON "gofast_public_images"("primaryUse");
CREATE INDEX "gofast_public_images_imageType_idx" ON "gofast_public_images"("imageType");

-- Entity image pointers
ALTER TABLE "race_registry" ADD COLUMN "imageUrl" TEXT;
ALTER TABLE "run_clubs" ADD COLUMN "imageUrl" TEXT;

-- Logo registry
CREATE TABLE "gofast_logos" (
    "id" TEXT NOT NULL,
    "ownerKind" "GofastLogoOwnerKind" NOT NULL,
    "ownerId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "storageUrl" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "format" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "updatedByStaffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gofast_logos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "gofast_logos_ownerKind_ownerId_key" ON "gofast_logos"("ownerKind", "ownerId");
CREATE UNIQUE INDEX "gofast_logos_ownerKind_slug_key" ON "gofast_logos"("ownerKind", "slug");
CREATE INDEX "gofast_logos_slug_idx" ON "gofast_logos"("slug");