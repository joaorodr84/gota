# Medication: the idea and what limits it

The second area of Gota: for each person, what they take, how much is left to collect on each
prescription, until when, and when to act. Built on 15 December 2026, under the Medication page:
To do, Pharmacy message, Medicines, Prescriptions, Visits, Table and Import. The calculations are
in `apps/web/public/js/meds.js`, the storage in `apps/server/src/medication-store.js`.

## What it answers

- How many days of each medicine are left at home.
- How many packages are left on the prescription, and until when.
- When to go to the pharmacy, and when to ask for a new prescription.

## What Gota can and cannot know

| Needed | Where it comes from |
| --- | --- |
| Medicine, units per package, packages prescribed, validity | The prescription guide ([format](prescription-guide.md)) or typed in |
| Daily amount | Read from the guide as a suggestion, **confirmed by the user** |
| Packages already collected | The user records each pharmacy visit; the guide does not show it |
| Units at home at the start | The user counts them |
| Doses skipped or changed | The user corrects the count |

Every date is therefore an estimate. The screen shows what it was worked out from.

```text
days at home  = units at home / units per day
days on paper = packages left x units per package / units per day
run-out date  = today + days at home + days on paper
```

Example with invented numbers: 56 units per package at 1.5 a day is 37 full days.

A prescription also stops at its validity date, so packages not collected by then do not count.

## The spreadsheet it replaces

The workbook in use today has these parts, and Gota should lose none of them:

| Part | What it holds |
| --- | --- |
| Summary sheet | One row per medicine: units at breakfast, lunch, afternoon snack, dinner and bedtime; in use or not; notes; units per day; units per package; days a package lasts; what it is for |
| One sheet per prescription | Date, doctor, reason, prescription number, access code, option code, and each medicine with packages left and validity |
| Below each prescription | The text to email to the pharmacy, built by formulas |
| Stock sheet | Packages left per medicine across prescriptions, the days they cover, and a colour for 0, 1 and 2 or more |

The workbook has no column for how often a medicine is taken when it is not taken at set times of
day, so a medicine in use with nothing in the five time columns would come in as "as needed", which
is wrong for a weekly one and leaves it out of the forecast. The import preview therefore asks about
each such medicine (GOTA-58): as needed (the default), weekly or monthly, with the units each time.
It shows the medicine's own notes beside the question and does not guess from them. Weekly or monthly
with no amount is not sent.

What Gota does better:

- A package on an expired prescription must not count as stock (the workbook counts it).
- No fixed number of prescriptions or of medicines per prescription.
- Weekly, monthly and as-needed medicines, which a units-per-day division cannot express.
- One list of medicines feeds both the stock and the printed table, so they cannot disagree.

## The pharmacy message

The user picks how many packages of each medicine to buy. Gota takes them from the prescription
that expires first and writes the text to copy, grouped by prescription. Invented values:

```text
Maria Exemplo - 15/01/2030 - Dr. Exemplo - Medicação habitual
Número de receita: 0000 0000 0000 0000 000
Código de acesso e dispensa: 000000
Código de direito de opção: 0000
- 2x Exemplamina 20 mg (Marca Inventada)
```

It warns when a request is more than two months of treatment or more than the packages left.

## The medication table

A one-page PDF, in Portuguese, to take to a doctor or keep at home: the person's name, optionally
the health service number, the date of the last change, and one row per medicine in use with the
columns `Nome`, `Pequeno-almoço`, `Almoço`, `Lanche`, `Jantar`, `Deitar` and `Obs.`. Halves are
written `1/2`, as-needed doses go in `Obs.` with `em S.O.S.`, and a weekly medicine spans the
columns with `semanal`.

## Decided (15 December 2026)

- Each pharmacy visit is recorded by the user; the app does not assume collection on schedule.
- A calendar entry is the main reminder. Email alerts are optional ([alerts](alerts.md)); phone and
  text alerts were not built.
- Reading the prescription guide comes before entering medicines by hand.

## Rules in Portugal (checked 15 December 2026)

- Long-term prescriptions are valid for 12 months, short or medium ones for 30 days
  ([SNS](https://www.sns.gov.pt/medicacao-doenca-cronica/)).
- A pharmacy hands out at most the packages for two months of treatment at a time (same source).
- Regular medication can be renewed through SNS 24, if it is registered as such.

These change by law, so they are settings with a date, not constants buried in code.

## Outside services (checked 15 December 2026)

- **SNS / SPMS:** no public API for a patient's prescriptions was found. The published interfaces
  are for prescribing and dispensing software
  ([prescribing specification](https://pem.spms.min-saude.pt/wp-content/uploads/2020/10/Especifica%C3%A7%C3%B5es_t%C3%A9cnicas-relativas-aos-softwares-de-prescri%C3%A7%C3%A3o-de-medicamentos-e-produtos-de-sa%C3%BAde_V3.2.pdf)).
  Gota does not log in to SNS 24 on anyone's behalf.
- **Infarmed:** no public API was found. The medicine database is handed out as an Access file on
  request, free to public administration and 150 euros plus VAT a year to others
  ([provision page](https://www.infarmed.pt/web/infarmed/cedencia-de-bases-de-dados-de-medicamentos)).
  An older page lists 2500 euros for other purposes, so the price must be confirmed in writing.
- **Infomed website:** it refuses automated access. Gota does not scrape it.

## Safety

- Gota never suggests, changes or checks a dose, and says nothing about interactions.
- Estimates err early: a reminder that comes too soon is harmless, one that comes late is not.
- Privacy rules are those of the [prescription guide](prescription-guide.md#privacy).
