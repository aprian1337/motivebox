-- A new password for an operator, by email. Unlike 'admin_setup' it leaves the authenticator alone.
ALTER TABLE account_links DROP CONSTRAINT account_links_kind_check;
ALTER TABLE account_links ADD CONSTRAINT account_links_kind_check
    CHECK (kind IN ('invite', 'password_reset', 'admin_setup', 'admin_reset', 'signup', 'member'));
