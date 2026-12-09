# CAM battle review — RES-01 (candidate, no deployment)
Separate review branch while R04 progresses; preserve the existing engine and rule semantics.
- Entry hooks: Commander, inheritance, Symbiosis, fusion option reads scoped with canonical roster checks.
- Automatic Wimp Out / Emergency Exit: scoped card/party lookup, validated replacement before mutation, existing official lineup validator, scoped fury closeout.
- Form changes: scoped card lookup, shared HP write, school HP adjustment, persistent profile writes and round callbacks. Restoration that also resets status/HP/Will remains explicitly blocked for CAM; Mega, final form cleanup and transformations still need conversion.
- Synthetic rollback fixture covers cross-campaign rejection, stale ownership, replay, wild replacement, ordinary Morpeko form cycles, and unsupported restoration.
- Public lifecycle/submit/resolve/projection remain gated. No claim that Pokémon battles can start. Do not remove the guards until the complete scoped lifecycle and public HTTP tests pass.
- Existing R03 presence integration is not yet attached to automatic ability replacement; handle structured exit/entry events before activating. Preserve no invented physical positions.
- No production data, migrations, deployment or merge. Tests need execution on a disposable MariaDB environment.
