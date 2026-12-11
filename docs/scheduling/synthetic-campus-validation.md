# Synthetic campus scheduling validation

## Safety boundary

All fixtures in this suite are fictional, generated in test code, and use synthetic IDs. The suite does not connect to Supabase, read district records, create auth users, or write schedule data. Never replace these fixtures with student exports.

## Campus models covered

- WHS and NGC: Daily Periods 1 and 8; A-day 2, 4, and 6; B-day 3, 5, and 7.
- Hall and Tison: traditional daily periods.

The current tests focus on the scheduling engine's rotation semantics and the Student Scheduler's review calculations. They are not a substitute for authenticated RLS/integration tests against a separate non-production database.

## Scenarios

- Same-number A-day and B-day assignments are allowed.
- Daily assignments conflict with A-day and B-day in the same numbered period.
- Traditional campus periods are treated as daily periods.
- Approved required/elective choices remain missing until assigned; alternates do not create missing-course alerts.
- Missing catalog-linked sections and full sections produce distinct reasons.
- A schedule is marked ready only when primary approved choices are assigned and no period conflict is detected.
- Capacity warnings appear at 90%; over-capacity enrollment is flagged.

## Run

```bash
npm run test:scheduling
npx tsc --noEmit
```

## Known validation boundaries

These fixtures do not yet model prerequisites, graduation requirements, lunch rules, teacher qualifications, room inventory, inclusion/SPED service minutes, course sequence constraints, or the Skyward export contract. Those require district-approved rules and synthetic acceptance examples before implementation.
