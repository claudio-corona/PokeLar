# CAM-E — service layer (not exposed by legacy routes)

Implemented: platform metadata projection, explicit Master appointment/revocation, existing-account player membership and assignment, local co-control, global account security revision and last-Admin guard, last-Master guard, suspension of player access after security removal of the last Master, archive/reopen with revisions and active battle/synergy checks, atomic minimal audit. Creation, permanent purge and copy-model gates deny requests until fully implemented and reviewed.

The service expects verified new claims and finalized schema. Do not mount it in the legacy HTTP router or execute it against production. Existing-account pending invitations are supported; onboarding of new Google accounts, Admin HTTP endpoints/UI, catalog editors and dependency-aware model copy remain open. Audit is intentionally metadata only. Global operations serialize on all roots while creation is closed. Review lock order together with domain writers before activation.

Tests are wired into the private MariaDB rehearsal; an actual green CI run is required. F/G and runtime cutover remain open. No campaign or account changes in production.
