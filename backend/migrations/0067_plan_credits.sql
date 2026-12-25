-- Plans bring credits every month, and so does working without a plan. They are kept with the promo
-- credits, because they work the same way: they end on a day of their own, are used first, and come
-- back when a job fails. What sets them apart is that they belong to a month instead of a gift.
ALTER TABLE promo_grants
    ALTER COLUMN gift_id DROP NOT NULL,
    -- 'free' or the plan that they came with.
    ADD COLUMN plan TEXT CHECK (plan IN ('free', 'editor', 'pro', 'studio')),
    ADD COLUMN month_start TIMESTAMPTZ,
    ADD CONSTRAINT promo_grants_source CHECK (
        (gift_id IS NULL) = (plan IS NOT NULL) AND (plan IS NULL) = (month_start IS NULL)
    );
CREATE UNIQUE INDEX idx_promo_grants_month ON promo_grants (organization_id, month_start)
    WHERE plan IS NOT NULL;

ALTER TABLE credit_ledger_entries DROP CONSTRAINT credit_ledger_entries_kind_check;
ALTER TABLE credit_ledger_entries ADD CONSTRAINT credit_ledger_entries_kind_check CHECK (kind IN (
    'trial', 'purchase', 'reserve', 'capture', 'refund_failure', 'spend', 'refund', 'adjustment',
    'expiry', 'affiliate', 'promo', 'promo_expiry', 'plan', 'plan_expiry'
));

ALTER TABLE studio_passes DROP CONSTRAINT studio_passes_plan_check;
ALTER TABLE studio_passes ADD CONSTRAINT studio_passes_plan_check
    CHECK (plan IN ('own_key', 'editor', 'pro', 'studio'));

-- Whether a workspace gets credits every month while it has no plan. A second account of one mailbox
-- does not.
ALTER TABLE organizations ADD COLUMN free_credits BOOLEAN NOT NULL DEFAULT TRUE;
UPDATE organizations o SET free_credits = FALSE
WHERE ai_access = 'credits'
  AND NOT EXISTS (SELECT 1 FROM trial_claims t WHERE t.organization_id = o.id)
  AND EXISTS (
      SELECT 1 FROM organization_members m JOIN users u ON u.id = m.user_id
      JOIN account_links l ON l.email = u.email AND l.kind = 'signup'
      WHERE m.organization_id = o.id AND m.role = 'owner' AND l.used_at IS NOT NULL
  );

-- An invitation can come with a plan for some days.
ALTER TABLE account_links
    ADD COLUMN plan TEXT CHECK (plan IN ('own_key', 'editor', 'pro', 'studio')),
    ADD COLUMN plan_days INTEGER CHECK (plan_days > 0),
    ADD CONSTRAINT account_links_plan CHECK ((plan IS NULL) = (plan_days IS NULL));
