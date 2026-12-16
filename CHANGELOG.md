# Changelog

Notable changes to Gota, newest first. Entries describe what the app does now, not how it was
built.

## [Unreleased]

Open work is listed in [TODO.md](TODO.md).

### Changed

- Dates always show the day with two digits (07, not 7).
- A new password must have at least 14 characters instead of 10. Existing passwords keep working.

### Added

- Sign-in can ask for a six-digit code from an authenticator app, or one of 10 one-time recovery
  codes. The owner sets it up from the command line.
- The sign-in form shows a code field when a code is asked for.
- Importing a JSON file also saves its earlier values (old results printed by a later report), so
  they appear in the history and charts, marked as such, with the lab of the report that printed
  them.
- A person can be made the default, and the app opens on them.
- A Medication page reads a prescription guide PDF and saves the prescription and its medicines.
- Medicines can be added by hand or from a prescription line, with a schedule and the units at home.
- Prescriptions can be typed and edited, and show the packages left and whether they have expired.
- Each pharmacy visit can be recorded in a few taps, and corrected later.
- A To do list shows when to go to the pharmacy or ask for a new prescription, and why.
- The forecast dates can be downloaded as a calendar file, without medicine names unless asked.
- A pharmacy message is written from the packages you choose, ready to paste into an email.
- A request for a new prescription is written for each doctor.
- The medication in use can be downloaded as a one-page table in Portuguese.
- The medication spreadsheet can be imported, after checking what was read.
- Every screen works on a phone-sized display.
- Result charts can mark when medicines started, stopped or changed.
- Comparisons can be opened from the report list, show the time between reports, fit a phone and print cleanly.
- Scanned reports can be read with OCR and saved after checking each value against the page.
- Optional daily email when medication needs attention.
- A person's medication (prescriptions, medicines, visits and guides) can be moved to another person
  from the Import tab, after confirming what will move. It refuses if the other person already has a
  prescription with the same number.
- The Import tab on the Medication page has a "Delete all medication" panel, shown only when the
  person has something saved. After a confirmation that shows how many visits, prescriptions and
  medicines will go, it deletes them all at once. The health service number is kept.
- Uploads and requests have limits: JSON up to 100 KB; a PDF, scan or workbook up to 10 MB; a
  workbook may unpack to at most 40 MB; a PDF at most 40 pages; and the OCR of one scan at most 150
  seconds.
- A "busy" message (503) appears when another file is being read. Try again in a moment.
- A "took too long" message (422) appears when a PDF takes more than 20 seconds to read.
- A red banner, in Portuguese or English, appears for everyone signed in when the alert mail has
  not succeeded for 36 hours, so a stopped schedule is noticed. It shows only when alerts are
  expected, that is, when `GOTA_ALERT_TO` is set.
- `npm run alerts -- --all` mails every address in `GOTA_ALERT_TO`, and
  `npm run alerts -- --status` exits with 1 when the mail is late, for a monitor to check. The
  mail itself is unchanged.

## 2026-12-16

### Added

- The workbook import preview asks about each medicine in use that has no time of day: how often
  it is taken (as needed, weekly or monthly) and how many units each time. Before, all of them
  silently came in as "as needed", which left weekly and monthly ones out of the forecast; now
  they appear in it. "As needed" stays the default, the medicine's own notes are shown beside the
  question, and nothing is guessed from them. A weekly or monthly medicine without an amount is
  not saved, and the preview names it.

### Changed

- A person's name, birth date and beneficiary (health service) number are now encrypted in the
  database with AES-256-GCM, so a copy of the database or a backup no longer shows them in plain
  text. People already saved are sealed automatically when the server starts. Nothing changes in
  how the app looks or works. Each sealed row is bound to its person and user, so it cannot be
  copied onto another person.
- People are sorted in Portuguese order in the app, since the database can no longer sort them by
  name.

## 2026-12-15

### Added

- Newer LABETO reports are read, including diabetes, thyroid, vitamin, clotting and prostate tests.
- J. M. Chau reports are read, with their reference limits kept apart from LABETO's.
- The results page can show one report, picked by date and lab (and file name when
  two would look the same), instead of the latest value of every test. It lists
  only that report's tests, judged by the page's reference choice, while the trend
  and history still cover all reports.
- Each report in the report list has a "See results" link that opens it on the
  results page.
- A "Compare with report" picker beside "Show" puts two reports side by side,
  the older on the left, listing every test found in either. Tests found in only
  one report sit in a collapsed section, with a dash for the other report and no
  Change column. Each side shows its value, flag and the limits it was judged
  against, following the page's reference choice, and only an out-of-range side
  is coloured.
- When comparing two reports, a Change column gives the difference and
  percentage, says when a test is "now above", "now below" or "back in range",
  and shows "Limits differ" when the two sides are judged by different limits.
  Only limit crossings are coloured there, since going up is not good or bad in
  itself. Different units and "<" or ">" values get no difference, and word
  results only read "Same" or "Different"; the column says which case applies.
  Tests in "%" show no percentage.
- A tally above the comparison counts the tests now out of range, back in range
  and crossing no limit, among those in both reports and whatever the filters.
- An "Only crossed a limit" filter appears while comparing two reports.
- A Settings page offers three themes: Gota, the default, which still follows the
  device, and Dark and Light, which override it. The theme is saved in the
  account, while the sign-in screen always uses Gota.
- The Add page takes a `.json` file in the documented per-person format, so scans
  and other reports that no parser reads can get in. Every value is shown, and
  saved only after you tick that you checked it against the original report.
- A JSON file that does not follow the format is refused whole, while values that
  contradict each other are warnings to check in the original before saving.
- Importing skips reports already saved for that person (same lab, date and
  number), and uploading the PDF of an imported report is refused until the
  imported one is deleted.
- Imported reports are marked as such in the report list and have no PDF to
  download. Earlier results listed in the file are not imported.
- The server answers `GET /health` (and `HEAD`) so a hosting platform can check
  that Gota is running. It replies 200 when the database responds within 2
  seconds and 503 otherwise, always with an empty body, so it reveals no data.
- `npm run backup` writes the whole database to one encrypted file. Sessions and
  sign-in locks are not included.
- `npm run restore -- <file>` loads a backup into an empty database. It never
  merges with or overwrites existing data, and it is all or nothing.
- `npm run restore -- --verify <file>` loads a backup into a scratch schema,
  checks the row counts and that every sealed value opens with the file's key,
  then drops the scratch schema, so a backup can be tested without touching real
  data.
- Backups need a new key, `GOTA_BACKUP_KEY`. `npm run setup` writes it into a new
  `.env`; an older `.env` must have it added by hand. See `docs/backup.md`.
  Sending the file off the host, keeping old backups and scheduling are not
  included yet.
- Staging is a separate deployment with its own host, database and keys, holding
  invented data only, where `develop` is tried before `main`.
- When the server runs as staging (`GOTA_ENVIRONMENT=staging`), every screen
  shows a red banner saying so, in Portuguese and English.
- `npm run seed:staging` fills a staging database with invented people and
  reports.
- A server refuses to start on a database claimed by another environment, and a
  backup made in one environment is refused by another.
- The account page has a "Download everything" button. It saves one JSON file with the account
  settings and, for each person, the history, the original report PDFs and the medication.
  Prescription access codes, passwords and second-factor secrets are left out, and the file says so.
- The account page has a "Delete the account" panel. After typing the user name and entering the
  password again, everything the account owns is removed at once. Backups no longer hold it after 30
  days.

### Changed

- The account response (`/api/me`) now includes the environment the server runs
  as.
- The reference selector on the results page, formerly labelled "Compare with",
  is now "Reference limits", so it isn't mistaken for comparing reports.
- The language choice moved from the Account page to the Settings page, and is
  still remembered in the browser.
- Every screen now uses a wider display: the page and header can grow from
  68rem to 96rem, and the side padding increases on large screens. Paragraphs
  keep their readable line length, charts scale to the new width, and printing
  is unchanged.
- The sign-in lock is kept in the database, so restarting the server no
  longer clears it. A name is still locked for 15 minutes after 5 wrong
  passwords, and now one client address is also locked for 15 minutes after 20
  failed sign-ins, whatever names it tries. Behind the proxy, the real address
  is read from the proxy's forwarded-address header only when the request comes
  from a trusted proxy (set with `GOTA_TRUSTED_PROXIES`), so a client cannot
  pick its own address.

### Fixed

- The text "falsefalse" no longer appears at the top left of every page, and a stray "false" no
  longer appears on the import screen after an import is saved, or on the workbook and guide
  previews. Parts of a screen that are left out when they do not apply were being printed as text.

## 2026-12-14

### Added

- A command that turns a report PDF into JSON, with one catalogue of tests shared by all labs.
- Reads LABETO reports.
- Reads TEST IT Lab reports.
- Reads Affidea reports.
- A guide to fixing a parser or writing one for a new lab by hand.
- Sign in with a user name and password. Each user sees only the people they added.
- Uploaded reports are read on the server and saved with their PDF, which is encrypted in the database.
- A web page to sign in and add, change or remove people, in Portuguese or English.
- Drop one or several PDF reports and check what was read. They are listed by person: choose the person once and save them all together. A report with warnings is saved only on its own.
- A results page with each person's tests across labs: the latest value between its reference limits, the trend, and a chart and history on demand.
- Choose whether results are judged against each report's own limits or a lab's, for the whole page or one test.
- List a person's reports, download the original PDF, delete it, export the data, and change your password or language.
- One command sets up the database and keys; the README explains running, backing up and restoring.

### Changed

- The app now runs on port 6074 unless `PORT` says otherwise.

### Fixed

- Urine density is stored on the same scale for every lab.
- Long remarks on a report are no longer cut into separate pieces.
- The web page now opens when the server runs on Windows.
