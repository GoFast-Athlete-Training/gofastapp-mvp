-- Rename stakeholder narrative column; preserve text.
ALTER TABLE "runhuddle_activations"
RENAME COLUMN "brandOpportunity" TO "stakeholderEngagementSummary";