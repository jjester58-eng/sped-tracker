# Approved course requests to student schedules

## Workflow

1. A student submits course choices during an open selection window.
2. Authorized staff review the request in Course Requests.
3. Staff mark the request **Approved** after counselor review.
4. Staff build and save Master Schedule sections, linking each teaching section to a Course Offering for the same campus and school year.
5. Student Scheduler loads approved primary choices (required and elective; alternates are not automatically assigned).
6. For each pending choice, staff select a matching open section and assign the student.
7. ElevatEd validates the student's existing period assignments and section capacity before inserting a student schedule entry.

## Guardrails

- Only requests currently marked approved appear in the placement queue.
- A course can only be assigned to a section linked to the same Course Offering ID.
- Alternate requests are displayed as a counselor decision, not automatically scheduled.
- Existing assignments for the same student and course offering are excluded from the pending queue, including legacy rows linked through their master schedule section.
- Period conflicts and section capacity are checked before assignment.
- Assignment writes are limited to ElevatEd's student schedule table. This workflow does not publish or write to Skyward.
- A student request is not automatically marked scheduled when one item is assigned. Staff must verify the complete schedule and update request status through the review workflow.

## Current limitations

- The Master Schedule course_offering_id migration must be applied to the intended non-production test database before using the linked section queries.
- Existing master schedule teaching sections need deliberate catalog linking before they can fulfill course requests.
- This is a staff-assisted placement workflow, not an automated final schedule builder. It does not yet resolve all student conflicts across the complete course request set, prerequisites, graduation requirements, teacher qualifications, room inventory, lunch, travel, or special program constraints.
- Database RLS remains authoritative. Test the workflow with synthetic accounts and records in a non-production environment before loading real student data.
