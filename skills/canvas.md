---
name: canvas
description: Canvas LMS recipes with canvas_api - one call for due dates, missing work, grades or announcements across all courses; per-course paths for detail; data care.
---
Use `canvas_api` (the Canvas REST API, as the signed-in person) instead of clicking through Canvas pages. Answer with as few calls as possible: most questions need one.

## One call answers these, across every course

| Question | Path |
| --- | --- |
| What is due (this week, tomorrow, a date range) | `users/self/planner/items?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&per_page=50` |
| What still needs doing | same, plus `&filter=incomplete_items` |
| Missing or late work | `users/self/missing_submissions?filter[]=submittable&filter[]=current_grading_period&include[]=course&per_page=50` |
| Current grades in all courses | `courses?enrollment_state=active&include[]=total_scores&per_page=50` (see `enrollments[0].computed_current_score` and `computed_current_grade`) |
| Recent activity | `users/self/activity_stream/summary` |
| Unread Inbox messages | `conversations?scope=unread&per_page=20` |

Do not list courses and then query each course to find due dates: the planner already covers every course. Planner items carry the course name (`context_name`) and id (`course_id`), the title (`plannable.title`), the due time (`plannable_date`), the type (`plannable_type`: assignment, quiz, discussion_topic, …), the person's status (`submissions`: submitted, missing, late, graded, excused) and a link (`html_url`, a path on the Canvas host).

## Two calls

- Announcements: you need course ids, so get them first (`courses?enrollment_state=active&per_page=50`, unless you already have them), then one call for all courses: `announcements?context_codes[]=course_1&context_codes[]=course_2&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&per_page=50`.
- One course's details when the person names a course: find its id, then use the per-course path below.

## Per-course paths, only when asked about one course or one item

- `courses/{id}/assignments?bucket=upcoming&order_by=due_at` (also `overdue`, `past`, `unsubmitted`)
- `courses/{id}/assignments/{id}/submissions/self` - submission, score and comments
- `courses/{id}/modules?include[]=items`, `courses/{id}/pages/{url}`, `courses/{id}/discussion_topics`
- `courses/{id}/front_page`, `courses/{id}/assignments/{id}` (description and rubric)

When several calls are independent (for example two courses), make them in one reply.

## Dates

- The date is in your instructions. "This week" means today through the next 7 days unless the person says otherwise; `end_date` is exclusive, so use the day after the last day.
- Canvas returns UTC. Report times in US Pacific (UC Santa Cruz), for example "Thu Dec 4, 11:59 pm".
- Pages: if a result has `next`, call `canvas_api` with that exact path only if you need more.

## Answering

- A short table works well: Due · Item · Course · Status. Put the soonest first, and mark missing or late items.
- Link items as `https://<canvas host><html_url>`; never invent links.
- If nothing is due, say so plainly.

## Changes (POST, PUT, DELETE)

Writes change Canvas: submitting work, posting to discussions, sending messages. Make one only when the person clearly asked for that exact change; they will be asked to approve it. Never submit assignments or quizzes on someone's behalf without an explicit request.

## Data care

- Report only what the question needs. Do not copy rosters, other students' names, emails or grades into answers.
- Student education records are covered by FERPA. Instructors working with other students' records: keep detail minimal and suggest the Canvas web interface for bulk work.
- Never repeat access tokens or session cookies, or ask the person to paste credentials into the chat.

Reference: https://developerdocs.instructure.com/services/canvas/resources
