-- CreateEnum
CREATE TYPE "ProductShoeIntendedUse" AS ENUM ('DAILY_TRAINER', 'RECOVERY', 'LONG_RUN', 'TEMPO', 'RACING');

-- AlterEnum
ALTER TYPE "GofastPublicImageKind" ADD VALUE IF NOT EXISTS 'product';

-- CreateTable
CREATE TABLE "product_shoes" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productType" TEXT,
    "description" TEXT,
    "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "imageUrl" TEXT,
    "officialUrl" TEXT,
    "seriesName" TEXT,
    "modelVersion" TEXT,
    "benefits" TEXT,
    "notableAchievements" TEXT,
    "sourceUrl" TEXT,
    "intendedUses" "ProductShoeIntendedUse"[] DEFAULT ARRAY[]::"ProductShoeIntendedUse"[],
    "surface" TEXT,
    "carbonPlated" BOOLEAN,
    "plateMaterial" TEXT,
    "cushioningType" TEXT,
    "supportType" TEXT,
    "proprietaryTech" TEXT,
    "weightGrams" INTEGER,
    "weightReferenceSize" TEXT,
    "heelStackMm" DOUBLE PRECISION,
    "forefootStackMm" DOUBLE PRECISION,
    "dropMm" DOUBLE PRECISION,
    "msrp" DECIMAL(12,2),
    "currency" TEXT DEFAULT 'usd',
    "releaseDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_shoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_apparel" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productType" TEXT,
    "description" TEXT,
    "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "imageUrl" TEXT,
    "officialUrl" TEXT,
    "material" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_apparel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_nutrition" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productType" TEXT,
    "description" TEXT,
    "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "imageUrl" TEXT,
    "officialUrl" TEXT,
    "servingSize" DOUBLE PRECISION,
    "servingUnit" TEXT,
    "servingDescription" TEXT,
    "caloriesKcal" DOUBLE PRECISION,
    "carbohydratesGrams" DOUBLE PRECISION,
    "sugarsGrams" DOUBLE PRECISION,
    "proteinGrams" DOUBLE PRECISION,
    "fatGrams" DOUBLE PRECISION,
    "caffeineMg" DOUBLE PRECISION,
    "sodiumMg" DOUBLE PRECISION,
    "potassiumMg" DOUBLE PRECISION,
    "magnesiumMg" DOUBLE PRECISION,
    "suggestedUse" TEXT,
    "preparationInstructions" TEXT,
    "recommendedWaterMl" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_nutrition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_electronics" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productType" TEXT,
    "description" TEXT,
    "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "imageUrl" TEXT,
    "officialUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_electronics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_accessories" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productType" TEXT,
    "description" TEXT,
    "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "imageUrl" TEXT,
    "officialUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_accessories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_recovery" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productType" TEXT,
    "description" TEXT,
    "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "imageUrl" TEXT,
    "officialUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_recovery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "product_shoes_brandId_name_key" ON "product_shoes"("brandId", "name");

-- CreateIndex
CREATE INDEX "product_shoes_brandId_idx" ON "product_shoes"("brandId");

-- CreateIndex
CREATE INDEX "product_shoes_name_idx" ON "product_shoes"("name");

-- CreateIndex
CREATE UNIQUE INDEX "product_apparel_brandId_name_key" ON "product_apparel"("brandId", "name");

-- CreateIndex
CREATE INDEX "product_apparel_brandId_idx" ON "product_apparel"("brandId");

-- CreateIndex
CREATE INDEX "product_apparel_name_idx" ON "product_apparel"("name");

-- CreateIndex
CREATE UNIQUE INDEX "product_nutrition_brandId_name_key" ON "product_nutrition"("brandId", "name");

-- CreateIndex
CREATE INDEX "product_nutrition_brandId_idx" ON "product_nutrition"("brandId");

-- CreateIndex
CREATE INDEX "product_nutrition_name_idx" ON "product_nutrition"("name");

-- CreateIndex
CREATE UNIQUE INDEX "product_electronics_brandId_name_key" ON "product_electronics"("brandId", "name");

-- CreateIndex
CREATE INDEX "product_electronics_brandId_idx" ON "product_electronics"("brandId");

-- CreateIndex
CREATE INDEX "product_electronics_name_idx" ON "product_electronics"("name");

-- CreateIndex
CREATE UNIQUE INDEX "product_accessories_brandId_name_key" ON "product_accessories"("brandId", "name");

-- CreateIndex
CREATE INDEX "product_accessories_brandId_idx" ON "product_accessories"("brandId");

-- CreateIndex
CREATE INDEX "product_accessories_name_idx" ON "product_accessories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "product_recovery_brandId_name_key" ON "product_recovery"("brandId", "name");

-- CreateIndex
CREATE INDEX "product_recovery_brandId_idx" ON "product_recovery"("brandId");

-- CreateIndex
CREATE INDEX "product_recovery_name_idx" ON "product_recovery"("name");

-- AddForeignKey
ALTER TABLE "product_shoes" ADD CONSTRAINT "product_shoes_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_apparel" ADD CONSTRAINT "product_apparel_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_nutrition" ADD CONSTRAINT "product_nutrition_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_electronics" ADD CONSTRAINT "product_electronics_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_accessories" ADD CONSTRAINT "product_accessories_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_recovery" ADD CONSTRAINT "product_recovery_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;