-- Separate migration: a new enum value cannot be used in the transaction that adds it.
-- Roles with a stored page list (instead of the code defaults) get the new page.
UPDATE "AdminRolePageAccess"
SET "allowedPages" = array_append("allowedPages", 'DRINK_SALES'::"AdminPage"),
    "version" = "version" + 1
WHERE "role" IN ('OPERATOR', 'ADMIN')
  AND NOT ('DRINK_SALES'::"AdminPage" = ANY ("allowedPages"));
