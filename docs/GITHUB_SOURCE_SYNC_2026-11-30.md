# Source synchronization — 2026-11-30

The owner approved synchronizing all current backend/admin source to GitHub after
accepting production. A release branch captures current application source,
tests, generated contracts and durable documentation, retaining the original
working files and excluding local sessions, credentials and build/backup data.

Production remains API e22097c and admin b5a5a4a. This source snapshot also contains
the previously local rating concurrency fix and its tests; pushing this branch
is not a production deployment. No source push changes user roles, wallet
permissions, customer balances, runtime secrets or production order data.

The corresponding customer-app release source is 2.0.3+23 in the separate
Dadebay/A7-TAGAM-food-delivery repository. Android AAB generation and iOS archive
upload are handled through that project's independent signing configuration.

Validation before push: API lint/build/generated contract, 521 passing tests and
coverage gates; admin lint/build and 223 passing checks; API/admin full and
production dependency audits report zero findings. Mobile analysis is clean,
format checks pass, and 63 tests pass with one explicit integration case skipped.
The existing HTTP fixtures now keep a suite-lifetime loopback listener, matching
the established fixtures and removing per-request server-close/socket races.
All application business behavior is unchanged by that test-only stabilization.
