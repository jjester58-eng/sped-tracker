# Student schedule conflict and completion review

The Student Scheduler includes a campus- and school-year-scoped review panel for staff.

## Review queues

- **Period conflicts:** compares each student's active schedule entries and flags overlapping meeting periods, including Daily vs A/B and same-rotation conflicts.
- **Missing requested courses:** compares approved required/elective course request items with active schedule assignments. Alternates are excluded from required completion.
- **Section capacity:** flags sections at 90% or greater of listed capacity and identifies over-capacity sections. Counts are per master schedule section, not course-wide.
- **Ready for human review:** lists students with at least one approved required/elective request item, all those items assigned, and no detected period conflicts.

## Important limits

This is a review aid, not a final scheduler or approval workflow. It does not yet validate prerequisites/transcripts, graduation requirements, lunch, travel time, teacher qualifications, room inventory, inclusion/SPED service constraints, or every district-specific rule. A student marked ready still requires staff review. No schedule is automatically approved, published, or exported to Skyward.

The panel uses the campus/year data already loaded by Student Scheduler and does not introduce a new database table or migration. Database row-level security remains authoritative.
