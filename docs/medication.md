# Medication: the idea and what limits it

A possible second area for Gota: for each person, what they take, how much is left to collect on
each prescription, until when, and when to act. Under discussion; nothing is built.

## What it would answer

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

## Decided (15 December 2026)

- Each pharmacy visit is recorded by the user; the app does not assume collection on schedule.
- A calendar entry is enough as a reminder. Email and phone alerts are parked.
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
