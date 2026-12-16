# Gota task ledger

Every task carries an ID of the form `GOTA-<n>`. IDs are assigned once, never reused, and never
renumbered.

**Next ID to assign: `GOTA-108`**

If this file and history ever disagree, history wins:

```sh
git log --oneline | grep -oE 'GOTA-[0-9]+' | sort -t- -k2 -n | tail -1
```

## Open

| ID | Pri | Task | Status | Commit |
| --- | --- | --- | --- | --- |
| GOTA-107 | P3 | Look at the new screens by eye in a real browser | open | — |
| GOTA-96 | P3 | Send one real alert mail from dev | open | — |
| GOTA-100 | P4 | Show the signed-in browsers and expire idle sessions | open | — |
| GOTA-101 | P4 | Choose the host and check its terms | open | — |
| GOTA-102 | P4 | Make staging and rehearse the runbook | open | — |
| GOTA-103 | P4 | Repeat the security review on staging | open | — |
| GOTA-104 | P4 | Protect main, switch on Dependabot and secure the accounts | open | — |
| GOTA-105 | P4 | Set the secrets, variables and schedules | open | — |
| GOTA-106 | P4 | First release and first real data on the host | open | — |
| GOTA-56 | P4 | Install Gota on a phone as a web app | open | — |
| GOTA-57 | P4 | Native mobile app | open | — |
| GOTA-47 | P4 | Look up medicines in Infarmed's database | open | — |
| GOTA-60 | P2 | Everything to do for the whole family on one page | open | — |
| GOTA-61 | P3 | A sheet to take to the doctor | open | — |
| GOTA-62 | P3 | Keep the scanned PDF with a report read by OCR | open | — |
| GOTA-63 | P3 | Read more of a scanned page | open | — |
| GOTA-64 | P3 | Show what changed when a new prescription arrives | open | — |

## Done

| ID | Pri | Task | Status | Date | Commit |
| --- | --- | --- | --- | --- | --- |
| GOTA-58 | P2 | Ask how a medicine is taken when the workbook gives no time of day | done | 2026-12-16 | — |
| GOTA-99 | P4 | Fix the line endings with a .gitattributes | done | 2026-12-16 | — |
| GOTA-93 | P3 | Try the new screens in a browser | done | 2026-12-16 | — |
| GOTA-94 | P3 | Test the pages by rendering them | done | 2026-12-16 | — |
| GOTA-95 | P3 | Find the server test that failed once | done | 2026-12-16 | — |
| GOTA-97 | P3 | Decide whether to seal the person fields | done | 2026-12-16 | — |
| GOTA-98 | P4 | Decide what environment the dev database is | done | 2026-12-16 | — |
| GOTA-92 | P2 | Make the first real backup of the dev data and verify it | done | 2026-12-16 | — |
| GOTA-91 | P3 | Tell the start-services agent about the 14-character password, two-factor and the backup key | done | 2026-12-16 | — |
| GOTA-90 | P3 | Say plainly that hosting is prepared and parked, and bring the docs and README in line | done | 2026-12-16 | — |
| GOTA-89 | P3 | Make server.test.js use a scratch schema | done | 2026-12-15 | — |
| GOTA-88 | P3 | The text "false" showing above the menu | done | 2026-12-15 | — |
| GOTA-87 | P3 | A security review before the first outside user | done | 2026-12-15 | — |
| GOTA-86 | P3 | Keep dependencies and the base image up to date | done | 2026-12-15 | — |
| GOTA-85 | P2 | A runbook for deploy, rollback, restore and lost key | done | 2026-12-15 | — |
| GOTA-84 | P2 | Privacy notice, impact assessment and breach procedure | done | 2026-12-15 | — |
| GOTA-83 | P2 | Let a user export and delete their whole account | done | 2026-12-15 | — |
| GOTA-82 | P2 | Run the alerts on a schedule on the host | done | 2026-12-15 | — |
| GOTA-81 | P2 | Logs and uptime alerts that never contain health data | done | 2026-12-15 | — |
| GOTA-80 | P2 | A staging copy that holds only invented data | done | 2026-12-15 | — |
| GOTA-79 | P2 | Deploy from main, with a rollback | done | 2026-12-15 | — |
| GOTA-78 | P2 | Run the tests on every push and build the image | done | 2026-12-15 | — |
| GOTA-77 | P2 | Limits on uploads, requests and parsing time | done | 2026-12-15 | — |
| GOTA-76 | P1 | Scheduled off-site encrypted backups with a tested restore | done | 2026-12-15 | — |
| GOTA-59 | P2 | One command to back up and restore | done | 2026-12-15 | — |
| GOTA-75 | P1 | Keep secrets on the host and rotate the file key | done | 2026-12-15 | — |
| GOTA-74 | P1 | Close registration and add two-factor sign-in | done | 2026-12-15 | — |
| GOTA-73 | P1 | Keep the sign-in lock in the database and see the real client address | done | 2026-12-15 | — |
| GOTA-72 | P1 | HTTPS and security headers through a reverse proxy | done | 2026-12-15 | — |
| GOTA-71 | P1 | A production compose file: database, server and proxy | done | 2026-12-15 | — |
| GOTA-69 | P1 | A container image for the server | done | 2026-12-15 | — |
| GOTA-70 | P1 | A health check endpoint that reveals no data | done | 2026-12-15 | — |
| GOTA-68 | P1 | Decide where Gota is hosted, who may use it, and under what legal basis | done | 2026-12-15 | — |
| GOTA-65 | P3 | Let the whole app use a wider screen | done | 2026-12-15 | — |
| GOTA-67 | P2 | Delete all of a person's medication | done | 2026-12-15 | — |
| GOTA-66 | P2 | Move a person's medication to another person | done | 2026-12-15 | — |
| GOTA-49 | P4 | Email or phone alerts | done | 2026-12-15 | — |
| GOTA-24 | P3 | Read scanned reports (images with no text), with every value confirmed by hand | done | 2026-12-15 | — |
| GOTA-32 | P3 | Make the comparison easier to reach, read on a phone and print | done | 2026-12-15 | — |
| GOTA-46 | P3 | Mark medication changes on the blood result charts | done | 2026-12-15 | — |
| GOTA-55 | P3 | Make every screen work on a phone | done | 2026-12-15 | — |
| GOTA-53 | P2 | Import an existing medication spreadsheet | done | 2026-12-15 | — |
| GOTA-52 | P2 | Make the medication table as a PDF | done | 2026-12-15 | — |
| GOTA-54 | P3 | Write the request for a new prescription | done | 2026-12-15 | — |
| GOTA-51 | P2 | Write the message to send to the pharmacy | done | 2026-12-15 | — |
| GOTA-45 | P2 | Export reminders to a calendar | done | 2026-12-15 | — |
| GOTA-44 | P2 | Forecast when to buy and when to ask for a new prescription | done | 2026-12-15 | — |
| GOTA-48 | P2 | Record each pharmacy visit | done | 2026-12-15 | — |
| GOTA-43 | P2 | Track prescriptions: packages left and validity | done | 2026-12-15 | — |
| GOTA-42 | P2 | Keep each person's medicines, typed in by hand | done | 2026-12-15 | — |
| GOTA-39 | P2 | Read prescription guides, as the format spec describes | done | 2026-12-15 | — |
| GOTA-41 | P2 | Decide how medication data is protected in the database | done | 2026-12-15 | — |
| GOTA-35 | P2 | Choose a default person, saved in the account | done | 2026-12-15 | — |
| GOTA-50 | P2 | Plan the pharmacy message, medication table and phone app | done | 2026-12-15 | — |
| GOTA-40 | P2 | Plan medication management and check for public APIs | done | 2026-12-15 | — |
| GOTA-38 | P2 | Write the format spec for prescription guides | done | 2026-12-15 | — |
| GOTA-37 | P3 | A stop-services agent | done | 2026-12-15 | — |
| GOTA-36 | P2 | Dev mode that restarts on changes, and a start-services agent | done | 2026-12-15 | — |
| GOTA-34 | P2 | Show the day of a date with two digits | done | 2026-12-15 | — |
| GOTA-33 | P1 | Import the earlier values of a JSON file | done | 2026-12-15 | — |
| GOTA-31 | P1 | Import report data from a JSON file, checked by hand before saving | done | 2026-12-15 | — |
| GOTA-30 | P2 | Show what changed between two compared reports | done | 2026-12-15 | — |
| GOTA-29 | P2 | Settings page: theme (Gota, Dark, Light) and language | done | 2026-12-15 | — |
| GOTA-28 | P2 | Compare two reports on the results page | done | 2026-12-15 | — |
| GOTA-27 | P2 | Show one specific report on the results page | done | 2026-12-15 | — |
| GOTA-26 | P2 | Document the report data JSON with a schema and an invented example | done | 2026-12-15 | — |
| GOTA-25 | P1 | Keep the user-data folder out of the repository | done | 2026-12-15 | — |
| GOTA-23 | P1 | Read J. M. Chau reports, as a lab of their own | done | 2026-12-15 | — |
| GOTA-22 | P1 | Read the 2023 and 2025 LABETO layouts and the tests they add | done | 2026-12-15 | — |
| GOTA-21 | P2 | Serve on port 6074 by default | done | 2026-12-14 | — |
| GOTA-20 | P1 | Add a batch of reports per person and save them together | done | 2026-12-14 | — |
| GOTA-19 | P1 | Serve the web app on Windows | done | 2026-12-14 | — |
| GOTA-16 | P1 | One-command setup, Docker Compose for Postgres, and running instructions | done | 2026-12-14 | — |
| GOTA-15 | P2 | Report list: download, delete, export a person's data, change password | done | 2026-12-14 | — |
| GOTA-7 | P2 | Choose which reference ranges results are judged against | done | 2026-12-14 | — |
| GOTA-6 | P2 | Results page: one person's results across labs, with charts | done | 2026-12-14 | — |
| GOTA-14 | P1 | Add-reports screen: read, review, choose the person, save | done | 2026-12-14 | — |
| GOTA-13 | P1 | Web app shell: sign in and manage people, in Portuguese and English | done | 2026-12-14 | — |
| GOTA-18 | P1 | Keep whole remarks from reports and give urine density no unit | done | 2026-12-14 | — |
| GOTA-17 | P1 | Store urine density on one scale whichever way a lab prints it | done | 2026-12-14 | — |
| GOTA-12 | P1 | Upload reports and store the PDF files, encrypted, in Postgres | done | 2026-12-14 | — |
| GOTA-11 | P1 | Login with password and sessions; each user sees only their own people | done | 2026-12-14 | — |
| GOTA-5 | P1 | Postgres storage for people, results and per-lab dated references | done | 2026-12-14 | — |
| GOTA-10 | P2 | Propose how to store and secure people's results | done | 2026-12-14 | — |
| GOTA-8 | P2 | Guide to tweaking a parser or writing a new one by hand | done | 2026-12-14 | — |
| GOTA-9 | P1 | Parser for Affidea, with synthetic fixtures | done | 2026-12-14 | — |
| GOTA-3 | P1 | Parser for TEST IT Lab, with synthetic fixtures | done | 2026-12-14 | — |
| GOTA-2 | P1 | Parser for LABETO, with synthetic fixtures | done | 2026-12-14 | — |
| GOTA-4 | P1 | Common test catalogue and shared parsing engine | done | 2026-12-14 | — |
| GOTA-1 | P1 | Set up the repository: rules, agents and records | done | 2026-12-14 | — |
