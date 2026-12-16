# Gota TODO

The active backlog. Every item carries a `GOTA-<n>` ID registered in [TASKS.md](TASKS.md). An item
leaves this file in the commit that closes it.

## Priorities

Every item has a `[P1]`–`[P4]` tag, assigned when it is added. **P1** do next · **P2** queued ·
**P3** wanted, not urgent · **P4** parked.

## Backlog

- **GOTA-47 · [P4]** Fill in a medicine from Infarmed's database instead of typing it. Parked until its price and terms of use are confirmed in writing with Infarmed; a draft request is in [docs/infarmed-request.md](docs/infarmed-request.md), for the owner to send.
- **GOTA-56 · [P4]** Installable web app over HTTPS. Needs a public HTTPS address, so it waits for the owner to host Gota (the code for it is done; see "To host it" in [docs/hosting-plan.md](docs/hosting-plan.md)). See [docs/mobile.md](docs/mobile.md).
- **GOTA-57 · [P4]** Parked until the installable web app (GOTA-56) proves not enough. See [docs/mobile.md](docs/mobile.md).
- **GOTA-58 · [P2]** In the workbook import preview, ask how often each medicine with no time of day is taken. Today they all come in as S.O.S., which is wrong for a weekly one and leaves it out of the forecast.
- **GOTA-60 · [P2]** One To do page across all people, so nobody has to switch person to find that something is due.
- **GOTA-61 · [P3]** One PDF with the medication table, the latest out-of-range results with their trend, and the prescriptions about to end.
- **GOTA-62 · [P3]** Store the scan, encrypted like other reports, so a value can be checked again later.
- **GOTA-63 · [P3]** Straighten and clean the image before OCR, read the reference column a second time, and put a mark on the page where each value was read.
- **GOTA-64 · [P3]** On adding a guide, list medicines that are new, missing, or have a different strength or name from the saved list. It lists differences only and judges none.
- **GOTA-92 · [P2]** Add `GOTA_BACKUP_KEY` to the dev `.env` and make the first backup of the real dev data, then check it with `npm run restore -- --verify`. Backup, restore and `rekey --check` have only ever run on invented data. Docs: [docs/backup.md](docs/backup.md).
- **GOTA-93 · [P3]** Open the app in a browser and try what was only tested without one: the account page (download everything, delete with a throwaway user), the staging and late-alert banners, the sign-in code field, the import and guide previews after GOTA-88.
- **GOTA-94 · [P3]** A test that renders a page with a DOM (jsdom or similar) so a bug like the stray "false" of GOTA-88 is caught by `npm test`. The web tests have no DOM today.
- **GOTA-95 · [P3]** One server test failed once during GOTA-86 and passed on two reruns; the cause is unknown. Run the suite many times, find which test and why (timing, a shared schema, the lock), and fix it.
- **GOTA-96 · [P3]** Send one real alert mail from dev with a real SMTP account (`npm run alerts -- <user> <email>`) and read it. The mail code has only run against a stand-in. Docs: [docs/alerts.md](docs/alerts.md).
- **GOTA-97 · [P3]** Decide whether `person.name`, `birth_date` and `beneficiary_number` are sealed like the medication data. They are plain columns today, a copied database shows them. Cheap to do (read whole, never searched in SQL except the name sort); the owner has not been asked. See the accepted findings in [docs/storage-and-security.md](docs/storage-and-security.md).
- **GOTA-98 · [P4]** The dev database is claimed as `production` because `GOTA_ENVIRONMENT` is unset. Decide whether to keep that (a dev backup then restores to a hosted production database without an override) or mark it `development` in `.env` and in the `instance` row.
- **GOTA-99 · [P4]** A `.gitattributes` so Windows checkouts stop turning files into CRLF: it hid a failing test for weeks (GOTA-77) and git warns on every commit. Needs a one-time renormalise.
- **GOTA-100 · [P4]** Sessions last 7 days with no renewal and no list. Add a list of signed-in browsers with a way to end one, and an idle timeout. Accepted for now in [docs/storage-and-security.md](docs/storage-and-security.md).

## Hosting

Hosting is **prepared and parked** (decided 16 December 2026): nothing is deployed and no host is chosen, and the development version is what is used. Every hosting task (GOTA-59, 68 to 87) is done in code and docs; what is left is the owner's own steps, listed under "To host it" in [docs/hosting-plan.md](docs/hosting-plan.md). Nothing is deployed until those are done and the review of GOTA-87 is repeated on staging.

- **GOTA-101 · [P4]** Choose the platform and check its terms: the region is in the EU, a data processing agreement is offered, where staff can reach the data from. Write the answers in [docs/hosting-plan.md](docs/hosting-plan.md) ("Still open") and fill the square brackets in [docs/privacy.md](docs/privacy.md). Fall back to an EU VPS if one fails.
- **GOTA-102 · [P4]** Make staging on the host ([docs/staging.md](docs/staging.md)) and rehearse every procedure of [docs/runbook.md](docs/runbook.md) there: deploy, rollback with a broken image, restore, key rotation, the first off-site backup and `backup:check`. Fill the runbook's "Rehearsed" column; fix any step that was wrong. Needs GOTA-101.
- **GOTA-103 · [P4]** Repeat the security review of GOTA-87 against staging with the real proxy in front, and run `/security-review`. Ideally someone other than the author. Update [docs/storage-and-security.md](docs/storage-and-security.md). Needs GOTA-102. Decide GOTA-97 first.
- **GOTA-104 · [P4]** Switch on branch protection for `main` with the three CI checks ([docs/ci.md](docs/ci.md)), switch on Dependabot ([docs/updates.md](docs/updates.md)), and turn on two-factor for the GitHub and the platform accounts: they hold the deploy keys.
- **GOTA-105 · [P4]** Set the GitHub variables and secrets for deploy, staging, uptime and backup, the platform's secrets ([docs/runbook.md](docs/runbook.md), procedure 1) and the schedules: `offsite.js send` daily, `check` weekly, the alert mail daily. Run each once by hand and read the result. Needs GOTA-101.
- **GOTA-106 · [P4]** Cut the first release (`npm run release`), deploy it, and only then put real data on the host, and only after `backup:check` has restored a backup there. Needs GOTA-102 to 105.
