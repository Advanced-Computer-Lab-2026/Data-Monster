# University Schedule Management System

### Calendar sync, coordinator workflows, notifications, and schedule audit

Students can connect Google Calendar from **My Schedule**. The OAuth consent requests only the Google Calendar events scope; the application never requests or stores a calendar password. Calendar refresh tokens are encrypted in MongoDB using `CALENDAR_TOKEN_ENCRYPTION_KEY`. Configure a Google OAuth web client with the callback URI from `server/.env.example`. Sync creates or updates weekly recurring events from the processed schedule for the term's teaching period using `UNIVERSITY_TIMEZONE` (default `Africa/Cairo`), and removes stale events for that term. Events include course code/name, slot type, time, room, and listed instructor.
add to .env:
```
PORT=5000
MONGO_URI=mongodb+srv://warsha:warsha@cluster0.kmazucj.mongodb.net/UniversityScheduleDB?retryWrites=true&w=majority

GOOGLE_OAUTH_CLIENT_ID=819661556769-e54e6krr0eecjbnqbbgh1hj4gas588vs.apps.googleusercontent.com
GOOGLE_OAUTH_CLIENT_SECRET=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
GOOGLE_CALENDAR_REDIRECT_URI=http://localhost:5000/api/calendar/google/callback
CALENDAR_TOKEN_ENCRYPTION_KEY=370cd096da39cdf4ab951e92dc143ceeed6a54fc64826b4328711694ab4347a9
UNIVERSITY_TIMEZONE=Africa/Cairo

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=mohamed.hesham.elsegeeny@gmail.com
SMTP_PASS=mnnxxhcdhsnncdln
MAIL_FROM=mohamed.hesham.elsegeeny@gmail.com
```

Student action requests are submitted and listed at `POST/GET /api/students/action-requests/me`. Request `type` may be `graduationPlan`, `exitExam`, `mandatoryCourseRemoval`, `extraHours`, `financialReversal`, `deferredCharge`, or `slotChange`. Graduation-plan, exit-exam, mandatory-course-removal, extra-hours, financial-reversal, and deferred-charge submissions create coordinator in-app notifications. Slot-change requests notify the student's assigned advisor and can be decided at `/api/advisor/slot-change-requests/:requestId/decision`. Coordinators resolve their action queue at `/api/coordinator/action-requests/:requestId/decision`. Students receive in-app notifications for decisions, relevant group-swap openings/completions, schedule review/processing/reopening, and wallet payments/refunds. Deferred charges and financial reversals become settled only after their matching wallet payment/refund is recorded.

## Requirements 118, 119, and 121 — Advising notifications and reminders

- **Requirement 118:** Administrators record a student's academic standing for a specific term with `PUT /api/admin/students/:studentId/academic-standing` and JSON `{"termId":"TERM_ID","academicStanding":"Probation"}` (or `Good Academic Standing`). If the current and immediately previous academic terms are both recorded as Probation, the student receives one warning email for the current term. The email warns that continued probation in the following semester may expose the student to termination. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` in `server/.env` for email delivery.
- **Requirement 119:** Advisors receive an in-app notification when an advising student is assigned or reassigned to them, submits a slot-change request, or withdraws an open slot-change request. Students can withdraw their own open slot-change request from **My requests**; the API is `PATCH /api/students/action-requests/me/:requestId/withdraw`.
- **Requirement 121:** A background check runs every six hours. During the seven days before an academic term's advising deadline, it sends one in-app reminder for each open advising student schedule to that student's assigned advisor and to coordinators. A schedule is open until it is processed. Reminders are deduplicated by recipient, student, and term.

To record standing, log in with an administrator token, find a term ID using `GET /api/admin/terms`, then call `PUT /api/admin/students/:studentId/academic-standing`. To check Requirement 119, assign an advising student, submit a slot-change request as that student, and withdraw it while it is still open; verify the advisor's notifications. Requirement 121 reminders are generated automatically when a term enters the seven-day window and has unprocessed advising schedules.

The coordinator **Workflow dashboard** shows open/completed normal-student group swaps and advising-student schedule/request/settlement states. These states are derived from schedule, action-request, and wallet records; advisors have no endpoint to manually set workflow states. Schedule processing and reopening actions are recorded automatically with student ID, schedule version, staff name/email/role, timestamp, and reopening reason. Coordinators and administrators can view all advising-student history from **Schedule history** or view one advising student's history in the student directory. APIs are `GET /api/schedules/history` and `GET /api/students/:studentId/schedule-history`.

A MERN-stack application for managing GUC students, advisors, curriculum data, and university scheduling workflows.

## Current Scope

The current implementation includes:

- Role-aware login for students, advisors, coordinators, and administrators.
- Active and inactive account handling.
- Password-reset OTPs sent through SMTP to the email address used to sign in. Reset codes expire after ten minutes and are single-use. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` in `server/.env` for delivery.
- Client-side logout.
- Curriculum catalogue data for MET and DMET.
- Curriculum requirements by major and semester.
- Coordinator/administrator student listing.
- Requirement 7 search by student ID, full name, or GUC email.
- Requirement 8 filters by student type, advisor, major, semester, academic standing, workflow status, blocking step, and account status.
- Requirement 10 administrator account activation/deactivation without deleting user or academic history.
- Coordinator advisor-roster lookup, add/remove, advising-student assignment/reassignment, and assignment history APIs.
- Administrator academic setup for creating terms, adding courses, and viewing the MET/DMET course catalogue.
- Administrator course offerings by academic term, including instructors, eligible student groups, publication status, lecture/tutorial/lab groups, and calculated remaining capacity.
- CSV course-catalogue import with row-level validation and create-or-update behavior by course code.

The dashboard includes the authenticated shell, administrator academic setup, and weekly schedule tools described below. Coordinator and advisor APIs support advisor-roster management, advising-student assignment history, standard schedule templates, and student schedule drafts. Administrator APIs also support maintaining student profile data, notification records, and advising-student wallet transactions for Postman testing.

### Student profile, notifications, and wallet APIs

These write and management routes require an administrator bearer token. Log in with **POST** /api/auth/login, then use the returned token as a Bearer Token in Postman. Set studentId to either the student's MongoDB record ID or their student number.

| Method and route | Purpose |
| --- | --- |
| PATCH /api/admin/students/:studentId/profile | Update editable student profile fields: fullName, email, studentId, studentType, faculty, major, currentSemester, studyGroup, gpa, and academicStanding. |
| GET /api/admin/students/:studentId/wallet | Read an advising student's wallet balance and transaction history. |
| POST /api/admin/students/:studentId/wallet/transactions | Add a wallet transaction. A payment deducts from balance; a refund adds to it. |
| GET /api/admin/students/:studentId/notifications | List notifications for a student. |
| POST /api/admin/students/:studentId/notifications | Add a notification. |
| PATCH /api/admin/students/:studentId/notifications/:notificationId | Edit notification title, message, and/or isRead. |
| DELETE /api/admin/students/:studentId/notifications/:notificationId | Delete a notification. |

Example profile update (application/json):

```json
{
  "fullName": "Omar Hany Mahmoud",
  "major": "CS",
  "currentSemester": 5,
  "academicStanding": "Good Academic Standing"
}
```

Example wallet transaction body:

```json
{
  "type": "refund",
  "amount": 500,
  "relatedType": "payment",
  "relatedId": "postman-test-001",
  "description": "Test wallet credit"
}
```

The wallet is available only to advisingStudent accounts. Transactions are append-only so history stays consistent; use a new refund or payment transaction to adjust the balance. The balance is derived from the latest transaction, starting from zero.

Example notification body:

```json
{
  "title": "Postman test",
  "message": "This notification was added through the API."
}
```

The existing student self-service reads remain available using the student's own bearer token: GET /api/auth/me, GET /api/auth/notifications, and (for advising students) GET /api/auth/wallet. Students can also mark their own notification read with PATCH /api/auth/notifications/:notificationId/read.

Administrators can open **Academic setup** from the dashboard to create academic terms and courses, review catalogue details, and inspect saved term dates. The **Course offerings** section creates and lists term offerings. Each offering stores instructors, eligible majors and semesters, publication status, and lecture/tutorial/lab groups. Remaining capacity is calculated from maximum capacity minus assigned students. An offering is limited to a season selected on its catalogue course.

The **Import courses** section accepts a CSV with `code`, `name`, `creditHours`, `category`, `faculty`, `major`, `recommendedSemester`, and `offeringSeasons` columns. `prerequisiteCodes` is optional. Separate multiple offering seasons and prerequisite codes with semicolons. Valid rows create new courses or update existing courses with the same code. If any row is invalid, the file is rejected without importing rows and row-level errors are shown.

## Omar Sherif Requirements: 22, 23, and 128

### Requirement 22 — Create course offerings and teaching slots
... (keeping existing content) ...

## Mark George Requirements: 17 and 54

### Requirement 17 — Update academic terms and registration dates
Administrators can update the metadata and key dates (term start, term end, advising deadline, etc.) for existing academic terms.

**Manual test method:** Sign in as an administrator, open **Academic setup → Academic terms**, and update the dates for a term. Confirm the changes persist after a page refresh.

**Postman check:**
1. Log in as administrator to get a token.
2. **GET** `http://localhost:5001/api/admin/terms` to retrieve a term `_id`.
3. **PATCH** `http://localhost:5001/api/admin/terms/:id` with JSON body: `{"termStart":"YYYY-MM-DD", "termEnd":"YYYY-MM-DD"}`.
4. Verify `200 OK` and updated data.

### Requirement 54 — Student academic history view
Students, advisors, and coordinators can view a student's academic history, organized into Completed, Current, and Remaining courses. The "Remaining" list is calculated by comparing the student's transcript against the `CurriculumRequirement` for their major.

**Manual test method:**
1. Sign in as a coordinator or administrator.
2. Open **Student directory**, select a student, and click **View Academic History**.
3. Verify the three tables (Completed, Current, Remaining) are populated correctly.
4. Sign in as a coordinator, open **Advisor management → Assign advisors**, and click **Academic History** for a student to verify the side-panel view.

**Postman check:**
1. Log in as a coordinator to get a token.
2. **GET** `http://localhost:5001/api/students/:studentId/history` (where `:studentId` can be the MongoDB `_id`, GUC ID, or email).
3. Verify the response contains `completed`, `current`, and `remaining` arrays.

### Requirement 103 — Advisor graduation plans

An advisor opens one of their assigned students from **My advising students → Open → Graduation plan**. The editor loads remaining required courses from the student's latest transcript and applicable `CurriculumRequirement` rows, excluding courses already passed or currently in progress. It also loads future academic terms, course offering seasons, prerequisites, the standard credit-hour allowance, and any clearly stated approved extra-hours amount. An approved exit-exam request replaces a failed required course only when its `relatedId` is that course code and it is the student's single failed required course. Save requires every remaining course exactly once, an offering season match, completed or earlier-term prerequisites, and term totals within the applicable allowance. Plans persist by student and reload in the editor.

The advisor API is `GET /api/advisor/graduation-plans/:studentId` to load options and the saved plan, and `PUT /api/advisor/graduation-plans/:studentId` with `{"assignments":[{"courseId":"COURSE_ID","termId":"TERM_ID"}]}` to save. Only the assigned advisor can load or change a student's plan.


### Requirement 22 — Create course offerings and teaching slots

Administrators can create one offering for a catalogue course in an academic term. An offering records the term, instructor names or GUC emails, eligible majors and semesters, and draft or published status. Add one or more lecture, tutorial, or lab groups; each group records its number, day, start and end times, room, and maximum capacity. Assigned-student count starts at zero, and remaining capacity is calculated as maximum capacity minus assigned-student count. The selected course must list the term's season in its catalogue offering seasons.

**Manual test method:** Sign in as an administrator, open **Academic setup → Course offerings**, select a term, and create an offering for a course whose offering seasons include that term's season. Add a lecture group and a lab or tutorial group with different days/times and capacities. Confirm the offering appears in the selected term's list, then select it and check the course, term, instructors, eligible groups, publication status, slot details, assigned count, and remaining capacity. Try submitting a group whose end time is before or equal to its start time, a zero capacity, or a course/term season mismatch; the offering should be rejected with an error. Try creating the same course offering in the same term again; it should be rejected as a duplicate.

### Requirement 23 — View offerings and their details by term

Administrators can choose an academic term, view its course offerings, and select an offering to inspect its course and term details, instructors, eligible groups, publication status, and all lecture/tutorial/lab slots, including assigned and remaining capacity.

**Manual test method:** Create offerings for two different terms. In **Academic setup → Course offerings**, choose the first term and confirm only its offerings appear. Select an offering and check all displayed metadata and slot details. Switch to the second term and confirm its list changes to that term's offerings. The corresponding protected API is `GET /api/admin/offerings?termId=<term-id>`.

### Administrator offering maintenance — update, delete, and publication

Administrators can update offering metadata and publication status, update or delete individual lecture/tutorial/lab groups, and delete an entire offering. These routes require an administrator bearer token:

| Method and route | Purpose |
| --- | --- |
| `PATCH /api/admin/offerings/:offeringId` | Update `instructors`, `eligibleMajors`, `eligibleSemesters`, and/or `published`. |
| `PUT /api/admin/offerings/:offeringId/slots/:slotId` | Update a group's `type`, `groupNumber`, `day`, `startTime`, `endTime`, `room`, and/or `maximumCapacity`. |
| `DELETE /api/admin/offerings/:offeringId/slots/:slotId` | Delete an unassigned group. |
| `DELETE /api/admin/offerings/:offeringId` | Delete an offering when none of its groups has assigned students. |

The API rejects invalid slot times, non-positive capacity, capacity below the group's assigned-student count, and timetable overlaps with another offering that share a room or instructor. It also rejects overlaps between groups in the same offering. A group or offering with assigned students cannot be deleted. An offering cannot be left without a group; delete the whole offering instead. Unpublishing an offering with assigned students is rejected. Remaining capacity is calculated as maximum capacity minus assigned-student count and is not writable by clients.

**Postman checks:** With an administrator token and an offering created as described for Requirement 22, send `PATCH /api/admin/offerings/:offeringId` with `{"published":true,"eligibleMajors":["CS","DMET"]}`. Then send `PUT /api/admin/offerings/:offeringId/slots/:slotId` with `{"maximumCapacity":35}` and verify the returned slot's `remainingCapacity`. Try a time/room overlap and a capacity below the assigned-student count; expect `409` for a timetable conflict and `400` for an invalid capacity. Delete an unassigned group with `DELETE .../slots/:slotId`, then delete the offering with `DELETE /api/admin/offerings/:offeringId`. Requests to remove assigned groups/offers or unpublish an offer with assigned students return `409`.

Graduation-plan workflow is not implemented yet. Student schedule drafts and templates can use published offerings only. The current admin offerings list intentionally includes drafts so administrators can manage them.

### Requirement 128 — Import multiple catalogue courses from CSV

Administrators can upload a CSV containing `code`, `name`, `creditHours`, `category`, `faculty`, `major`, `recommendedSemester`, and `offeringSeasons`. `prerequisiteCodes` is optional. The importer validates the file's required columns and each row before writing anything, reports row-level errors, creates new course codes, and updates existing codes without creating duplicates. If any row is invalid, no rows in that file are imported.

**Manual test method:** Open **Academic setup → Import courses** and download the CSV template. Upload a valid file with one new code and one code already in the catalogue; confirm the success message reports the created and updated records, then verify both in **Course catalogue** and verify the existing code still appears once. Next, upload a file with a valid new course followed by a row with an invalid course type or semester. Confirm the affected row and error are shown and the interface reports that no courses were imported; check **Course catalogue** to confirm the valid row from that rejected file was not added. Correct the row and upload again to confirm the file succeeds. The corresponding protected API is `POST /api/admin/courses/import` with the CSV file contents as `text/csv`.

### Requirements 30, 32, and 33 — Standard schedule assignment and student course details

Coordinators can assign or reassign a normal student to a selected standard schedule group matching the student's major, current semester, and selected term. Assignment creates a processed schedule from the group's template, saves the student's study group, and updates teaching-group capacity counts. Students can view registered courses with each course's credit hours and a total; selecting a course shows its assigned lecture, tutorial, and lab groups with day, time, and room.

**Backend API test using the seeded student:** For frontend and Postman testing, a mock CS semester 5 standard template is present for the existing `Winter 2027` term (`termId` `6ac122b7d74b0a6c480ccda1`), group `5th Semester - Group 1`. It uses six existing catalogue courses and 13 non-overlapping mock teaching slots. The normal student is **Omar Hany Mahmoud**, student number `61-2001`, login `student@student.guc.edu.eg` / `password123`. The coordinator login is `nour.elmasry@guc.edu.eg` / `password123`.

In Postman set `baseUrl` to `http://localhost:5001/api`, then log in using **POST** `{{baseUrl}}/auth/login` and save the returned `user.token` as `coordinatorToken` or `studentToken` as applicable. Use `termId` `6ac122b7d74b0a6c480ccda1` and `studentId` `61-2001`.

1. **Req 30 — assign/reassign the template:** As coordinator, send **GET** `{{baseUrl}}/schedules/templates?major=CS&semester=5&studyGroup=5th%20Semester%20-%20Group%201&termId={{termId}}`. Expect one template with 13 entries. Then send **PUT** `{{baseUrl}}/schedules/students/{{studentId}}/standard-template` with JSON `{"termId":"{{termId}}","studyGroup":"5th Semester - Group 1"}`. Expect a success message and `processed` status. Send the same request again to test reassignment; teaching-slot assigned counts should remain one for this student, not increase to two.
2. **Req 32 and 33 — student schedule and course details:** Send **GET** `{{baseUrl}}/students/{{studentId}}/schedule?termId={{termId}}` as coordinator, then again with the student's token. Expect 13 schedule entries covering six courses, each entry with `creditHours` and a `slot` containing type, group, day, time, and room. The total should be **14 credit hours**. The API counts a course once toward the total even when it has multiple teaching groups.
3. **Role check:** Send **GET** `{{baseUrl}}/schedules/options` with the student token. Expect `403`, since schedule administration is coordinator-only.

The mock published offerings were created from existing catalogue records only so the required template can be exercised. They are named with `MOCK-` rooms and use the seeded term; no user or curriculum records were created, deleted, or changed.

Run `npm run seed:schedules` after `npm run seed:users` to add the alternate CS semester 5 Group 2 with the same course-code set. This makes the normal student's whole-schedule swap endpoint return a real destination instead of an empty `options` array. The script is idempotent and removes duplicate processed schedules for the seeded normal student while keeping the newest one.

**API fields:** Coordinators assign using `PUT /api/schedules/students/:studentId/standard-template` with `{"termId":"<term-id>","studyGroup":"<template-group>"}`. Student schedule details are returned by `GET /api/students/:studentId/schedule` with per-entry course credit hours and teaching-slot details, plus `totalCreditHours`.

### Postman requests

The examples below use `http://localhost:5001/api` through the Vite proxy. All `/admin` requests require an administrator bearer token. Get one using **POST** `http://localhost:5001/api/auth/login` with JSON body `{"email":"admin@guc.edu.eg","password":"password123"}`, then select **Authorization → Bearer Token** in Postman and paste the returned `token`.

Create the prerequisite term and course, or use existing IDs from these list requests:

- **POST** `http://localhost:5001/api/admin/terms` — Req 16; create a term whose season matches the course's offering season.
- **GET** `http://localhost:5001/api/admin/terms` — retrieve term IDs.
- **POST** `http://localhost:5001/api/admin/courses` — Req 18; create a catalogue course with `offeringSeasons`, for example `["Winter"]`.
- **GET** `http://localhost:5001/api/admin/courses` — Req 19; retrieve course IDs and confirm imported courses.

Then test the assigned requirements:

- **POST** `http://localhost:5001/api/admin/offerings` — Req 22; send JSON with `termId`, `courseId`, `instructors`, `eligibleMajors`, `eligibleSemesters`, `published`, and a `slots` array. Each slot needs `type` (`lecture`, `tutorial`, or `lab`), `groupNumber`, `day`, `startTime` and `endTime` in `HH:mm`, `room`, and `maximumCapacity`.
- **GET** `http://localhost:5001/api/admin/offerings?termId=TERM_ID` — Req 23; replace `TERM_ID` with the term's `_id` from the term response/list.
- **POST** `http://localhost:5001/api/admin/courses/import` — Req 128; choose **Body → raw → Text**, set `Content-Type: text/csv`, and send the CSV header and rows. The required columns are `code,name,creditHours,category,faculty,major,recommendedSemester,offeringSeasons`; `prerequisiteCodes` is optional. Use semicolons to separate multiple seasons or prerequisites.

To verify Req 128's all-or-nothing behavior, send a CSV with a valid row followed by an invalid row. Expect **400 Bad Request** with row-level errors, then use **GET** `http://localhost:5001/api/admin/courses` to confirm the valid row from that rejected upload was not added.

## Technology

- MongoDB with Mongoose
- Express.js
- React 19
- Node.js
- Vite
- Axios
- React Router

## Project Structure

```text
server/
  config/db.js                 MongoDB connection
  controllers/                 Request handlers
  data/curriculum.js           MET/DMET catalogue and requirements
  data/users.js                Fictional test accounts
  middleware/authMiddleware.js Bearer-token authentication and roles
  models/                      MongoDB schemas
  models/StandardScheduleTemplate.js Coordinator standard timetable templates
  models/StudentSchedule.js    Student draft, review-ready, and processed schedules
  routes/                      Express routes
  seed.js                      User and profile seed
  seedCurriculum.js            Course and curriculum seed
  utils/authToken.js           Development access-token helper
  index.js                     Express server entry point

client_final/
  src/pages/                   Login and password-reset screens
  src/services/api.js          Axios client
  src/App.jsx                  Routes and initial dashboard
```

## Requirements

Install Node.js, MongoDB or access to MongoDB Atlas, and Postman.

## Configuration

Create `server/.env` locally with the values below and replace the MongoDB URI if needed. Never commit `server/.env` or share its contents.

```env
PORT=5000
MONGO_URI=<your-mongodb-connection-string>
```

```powershell
node index.js
```

The backend listens on port `5000` by default. The Vite frontend listens on port `5001` and proxies `/api` requests to the backend, so the app and Postman can use the shared URL `http://localhost:5001`. The two processes cannot both bind directly to the same port. Frontend API requests use relative `/api` paths and go through this proxy.

## Installation and Running

Install backend dependencies:

```powershell
cd server
npm install
```

Install frontend dependencies:

```powershell
cd ..\client_final
npm install
```

Seed users and profiles:

```powershell
cd ..\server
npm run seed:users
```

Seed the MET/DMET curriculum:

```powershell
npm run seed:curriculum
```

The curriculum seed creates or updates 75 catalogue courses (including 10 electives) and 68 curriculum requirements. It uses upserts and does not delete users or schedules.

For a complete local/evaluation dataset, run the idempotent full fixture seeder from `server`:

```powershell
npm run seed:all
```

Schedules allow at most **six distinct class periods per day**. To inspect an existing database, run `npm run audit:schedule-periods` from `server`. To preview the timetable migration, run `npm run migrate:schedule-periods`; add `-- --apply` to apply it. The migration preserves course, section, group, and room assignments while moving meeting times into six periods between 08:00 and 14:00. It saves the previous offering slots under `server/migration-backups` so they can be restored with `npm run migrate:schedule-periods -- --restore .\migration-backups\<backup-file>.json`.

Add the dedicated Requirement 48, 97, 102, and 127 workflow cases after the full seed:

```powershell
npm run seed:requirement-workflows
```

This adds the advising test account `61-2406` (`omar.requirements.fixture@student.guc.edu.eg`, password `password123`), a ready-for-review schedule with pending/approved/rejected slot-change examples, and financial records covering wallet/gateway payment, deferral, awaiting choice, failed/cancelled payment, completed reversal, and pending refund/cancellation decisions. The seed upserts only that fixture student, its schedule, and fixed test record IDs; it does not clear collections or rewrite other students.

With the backend running on port `5000`, exercise the API cases and restore the fixture afterward:

```powershell
npm run test:requirement-workflows
```

This upserts the role accounts and MET/DMET curriculum, adds 10 real elective catalogue entries plus two disposable course-validation fixtures, creates open Winter/Spring/Summer 2027 terms and a closed Winter 2026 term, and prepares published/draft offerings and two-group standard templates for both majors wherever the loaded curriculum has course requirements. Semester 8 has a bachelor-project requirement but no schedulable catalogue course in this branch. The seeder also adds processed normal-student schedules, ready/draft/processed advising schedules, transcript history, all six preference types, read and unread notifications, refund/payment wallet history, and advisor assignment/roster audit examples. It never clears collections; the named demo records are refreshed, and unrelated records are retained.

The full fixture seeder creates an advising student eligible for the bachelor project: student ID **61-2405** (`bachelor.project.fixture@student.guc.edu.eg`). Sign in as a coordinator, open **Student schedule**, enter `61-2405`, then view the schedule to test Requirement 60. The fixture has a Winter 2027 draft schedule and a passing transcript covering the courses used by the eligibility check.

All fixture logins use `password123`. The full seed includes the database-backed advising, schedule, swap request, calendar, action request, and schedule-history flows. It does not create Google OAuth tokens; configure Google OAuth credentials before connecting a calendar.

Start the backend:

```powershell
node index.js
```

Start the frontend in a second terminal:

```powershell
cd client_final
npm run dev
```

Open `http://localhost:5001`.

## Test Accounts

All fictional test accounts use `password123`.

| Role | Email | Status |
| --- | --- | --- |
| Advising student | `mariam.adel@student.guc.edu.eg` | Active |
| Bachelor-project eligible advising student | `bachelor.project.fixture@student.guc.edu.eg` (`61-2405`) | Active |
| Normal student | `student@student.guc.edu.eg` | Active |
| Advisor | `advisor@guc.edu.eg` | Active |
| Coordinator | `nour.elmasry@guc.edu.eg` | Active |
| Administrator | `admin@guc.edu.eg` | Active |
| Normal student | `inactive@student.guc.edu.eg` | Inactive |

The full fixture seed contains 20 advising students, 9 normal students, 7 advisors, 3 coordinators, and 3 administrators. It includes inactive accounts and an advisor outside the advising roster for access and roster tests.

## Authentication API

Base URL with the default port:

```text
http://localhost:5001/api
```

The shared development URL is `http://localhost:5001`; the backend can also be reached directly at `http://localhost:5000/api`.

### Login

```http
POST /auth/login
Content-Type: application/json
```

```json
{
  "email": "nour.elmasry@guc.edu.eg",
  "password": "password123"
}
```

The response contains user information and a Bearer token for protected endpoints.

### Forgot password

```http
POST /auth/forgot-password
Content-Type: application/json
```

```json
{
  "email": "mariam.adel@student.guc.edu.eg"
}
```

For development, read the generated six-digit OTP in the backend terminal.

### Reset password

```http
POST /auth/reset-password
Content-Type: application/json
```

```json
{
  "email": "mariam.adel@student.guc.edu.eg",
  "otp": "123456",
  "newPassword": "new-password"
}
```

### Logout

```http
POST /auth/logout
```

The current client clears its local user and token data on logout.

## Requirements 6, 7, and 8 API

The endpoint is protected and is available only to coordinators and administrators.

```http
GET /students
Authorization: Bearer YOUR_TOKEN
```

It returns each student’s full name, email, student ID, student type, major, current semester, academic standing, assigned advisor, workflow status, blocking step, last update time, and account status.

### Search

```text
GET /students?search=Mariam
GET /students?search=61-2103
GET /students?search=mostafa.rami
```

The `search` value is matched against student ID, full name, and GUC email.

### Filters

```text
GET /students?studentType=advising
GET /students?advisor=Khaled
GET /students?major=DMET
GET /students?currentSemester=5
GET /students?academicStanding=Probation
GET /students?workflowStatus=Draft
GET /students?blockingStep=payment
GET /students?accountStatus=inactive
```

Search and filters can be combined:

```text
GET /students?studentType=advising&major=CS&academicStanding=Probation
```

## Requirement 10 — User account activation and deactivation

Only an administrator can change a user's account status. The operation updates `isActive` only, so the user's academic records, transcript, scheduling data, and audit-related history remain in the database. Login rejects an inactive account with `403 Forbidden`.

### Postman check

1. Log in as `admin@guc.edu.eg` with password `password123` using `POST /api/auth/login`. Use the returned token as a Bearer token.
2. Use `GET /api/students?search=student@student.guc.edu.eg` and copy the returned student's `id`.
3. Send `PATCH /api/admin/users/<student-id>/status` with JSON body:

```json
{"isActive":false}
```

4. Try logging in as `student@student.guc.edu.eg`. It should return `403` with `Account is deactivated`.
5. Repeat the student lookup and confirm the record still exists with `accountStatus: "Inactive"`.
6. Send the same `PATCH` request with `{"isActive":true}`. The student should be able to log in again.

The endpoint rejects a non-boolean `isActive` value with `400`, prevents an administrator from deactivating their own account, and rejects non-administrator tokens with `403`.

Expected authorization behavior:

- Coordinator or administrator: `200 OK`
- Student or advisor: `403 Forbidden`
- Missing or invalid token: `401 Unauthorized`
- Invalid filter value: `400 Bad Request`

## Requirements 34 and 49 — Student schedule actions

Normal students can request eligible whole-schedule swap destinations through `GET /api/students/:studentId/schedule/swap-options`. The endpoint compares the processed schedule's exact course-code set with standard templates for the same major, semester, and term. It returns only different destination groups and includes every lecture, tutorial, and lab slot.

Normal and advising students can download a processed schedule as CSV with `GET /api/students/:studentId/schedule/export`. The schedule page also provides **Download processed schedule** and **Print schedule** actions. Both endpoints require the student's own bearer token.

**Postman checks:** Log in as `student@student.guc.edu.eg` with password `password123`, then call `GET http://localhost:5001/api/students/61-2001/schedule/swap-options` and `GET http://localhost:5001/api/students/61-2001/schedule/export`. The export should return `200 OK` with `Content-Type: text/csv`. An empty swap `options` array means no matching alternative template exists in the database.

## Requirements 35–38 — Whole-schedule swap requests

The normal-student schedule page supports submitting a swap request, viewing anonymous eligible open requests, completing an eligible request, and viewing the student's own request history. The request APIs are:

- `POST /api/students/:studentId/schedule/swap-requests` with `{"termId":"TERM_ID","desiredGroups":["5th Semester - Group 2"]}` — Req 35.
- `GET /api/students/:studentId/schedule/swap-requests/open` — Req 36; only matching requests are returned and the requester identity is hidden.
- `POST /api/students/:studentId/schedule/swap-requests/:requestId/complete` — Req 37; exchanges both processed schedules and group assignments in a transaction.
- `GET /api/students/:studentId/schedule/swap-requests` — Req 38; returns the logged-in student's own request history.

For the seeded example, run `npm run seed:users` and `npm run seed:schedules`. Omar Hany Mahmoud (`61-2001`) is Group 1 and Mazen Adel Mostafa (`61-2003`) is Group 2. Both have the same CS Semester 5 course set, so Omar can submit a request for Group 2 and Mazen can complete it.

## Requirement 52 — Advisor student filters

Advisors can use `GET /api/advisor/advising-students` with any combination of `advisor`, `major`, `advisingReason`, `scheduleStatus`, and `pendingRequestType`. Use `advisor=me` for **My assigned students**. The response includes the matched student's advisor, advising reason, schedule status, and pending request type.

**Postman checks:** Log in as `advisor@guc.edu.eg` with password `password123`, then call `GET http://localhost:5001/api/advisor/advising-students?advisor=me&major=CS`. Invalid majors return `400`; non-advisor tokens return `403`.

## Requirements 20, 21, and 53 — Course administration and advisor student details

Administrators can update or delete catalogue courses through the protected course-management endpoints. The administrator dashboard exposes the same actions from **Academic setup → Course catalogue**.

| Method and route | Purpose |
| --- | --- |
| `PUT /api/admin/courses/:id` | Update a catalogue course. |
| `DELETE /api/admin/courses/:id` | Delete a catalogue course. |
| `GET /api/advisor/students` | List advising students for advisor workspace compatibility. |
| `GET /api/advisor/students/:id` | View one advising student's details. |

The advisor routes are also available under `/api/advising/students` and `/api/advising/students/:id` for compatibility with the Req 53 client flow. Both advisor routes require an advisor bearer token; administrators, coordinators, and students receive `403 Forbidden`.

**Postman checks:** Log in as `admin@guc.edu.eg` with `password123`, fetch `GET /api/admin/courses`, then update or delete a test course using its returned `_id`. Log in as `advisor@guc.edu.eg`, call `GET /api/advisor/students`, copy a returned student `id`, and call `GET /api/advisor/students/<id>`. The list and detail calls should return `200 OK`; an invalid student ID returns `404`, and a non-advisor token returns `403`.

## Coordinator advisor roster and assignment API

These routes are protected and available to coordinators only. Log in with `nour.elmasry@guc.edu.eg` and use its Bearer token.

| Method and route | Purpose |
| --- | --- |
| `GET /api/coordinator/advisors` | List advisor accounts, roster status, and assigned advising-student counts. |
| `GET /api/coordinator/advisors/lookup?email=<guc-email>` | Validate an advisor account and return its roster status and student count. |
| `POST /api/coordinator/advisors` | Add an existing advisor account to the advising roster; JSON body: `{"email":"advisor@guc.edu.eg"}`. |
| `DELETE /api/coordinator/advisors/:email` | Remove an advisor from the roster and clear their current student links. URL-encode the email's `@` as `%40`. |
| `GET /api/coordinator/advising-students` | List advising students and their current advisor. |
| `PUT /api/coordinator/students/:studentId/advisor` | Assign or reassign an advisor; JSON body: `{"advisorEmail":"advisor@guc.edu.eg","reason":"Optional note"}`. |
| `GET /api/coordinator/students/:studentId/advisor-history` | Read the student's append-only advisor assignment history. |

Only active advisor accounts in the roster can be assigned, and only advising students can receive an advisor. Removing an advisor clears those students' current advisor links but retains their user accounts and assignment history for coordinator reassignment. Adding an advisor again does not automatically restore prior assignments. The add/remove responses include `emailStatus`. Without SMTP settings, email is logged in the server terminal; with SMTP settings, the mailer attempts delivery.

**Postman check:** Log in as the coordinator, fetch the advisor roster and advising-student list, look up an advisor, then assign or reassign a seeded advising student using `PUT`. Fetch that student's history and confirm the change was recorded. To verify removal behavior, delete an advisor with assigned students, confirm the students have no current advisor and their history remains, then re-add the advisor. These operations should be run only against a test database.

## Postman Test Sequence

1. Send `POST http://localhost:5001/api/auth/login` using the coordinator account.
2. Copy the `token` from the response.
3. Create `GET http://localhost:5001/api/students`.
4. In the Authorization tab, select `Bearer Token` and paste the token.
5. Send the request and confirm that the response contains `count` and `students`.
6. Add query parameters such as `search=Mariam`, `major=DMET`, or `currentSemester=5`.
7. Repeat the request with a student token and confirm that it returns `403 Forbidden`.

## Curriculum Data

The MET/DMET curriculum is stored in MongoDB in two collections:

- `courses`: concrete catalogue courses, contact hours, calculated credit hours, and prerequisite codes.
- `curriculumrequirements`: major/semester requirements, electives, seminar, and bachelor-project rules.

`Elective I`, `Elective II`, and `Seminar` are curriculum requirements rather than fake catalogue courses. Actual elective course records still need to be added for the final evaluation dataset.

## Standard schedule templates and weekly student schedules

Coordinators can create or update a standard schedule template for a major, semester, study group, and academic term. A template is a set of course and teaching-group assignments and can use only published offerings eligible for that major, semester, and term. The template is checked against the seeded MET/DMET curriculum: required courses and their lecture, tutorial, and lab groups must be present, and assigned groups cannot overlap. The same unique template is updated when the same major/semester/group/term is saved again.

### Template API (Coordinator)

| Method and route | Purpose |
| --- | --- |
| `GET /api/schedules/options` | List academic terms and published offerings for template creation. |
| `GET /api/schedules/templates?major=CS&semester=1&studyGroup=1&termId=TERM_ID` | Load a matching template for editing. All query filters are optional. |
| `PUT /api/schedules/templates` | Create or update the template. |

Example request body (each entry selects one course offering and one lecture/tutorial/lab group):

```json
{
  "major": "CS",
  "semester": 1,
  "studyGroup": "1",
  "termId": "TERM_ID",
  "entries": [
    { "courseId": "COURSE_ID", "offeringId": "OFFERING_ID", "slotId": "SLOT_ID" }
  ]
}
```

### Student weekly schedule visibility

`GET /api/students/:studentId/schedule` returns the weekly calendar data, including course code/name, group type and number, day, start/end times, room, term, and days off. `:studentId` may be the student's Mongo record ID or student ID. Students can only view their own schedule: normal students see only a processed standard schedule; advising students see their own schedule only after it is review-ready or processed. Advisors can view and manage schedules for their assigned advising students. Coordinators can view and manage schedules. Administrators can view schedules without write access.

Advisors and coordinators save or replace a student's schedule draft using `PUT /api/schedules/students/:studentId` with `termId` and an `entries` array in the same format as the template. Incomplete schedules remain hidden from students. The server checks required curriculum courses/groups, published offerings, major/semester eligibility, group capacity, and time conflicts. Advisors or coordinators mark a complete advising draft ready with `PATCH /api/schedules/students/:studentId/ready-for-review` (optional JSON `{"termId":"TERM_ID"}`). A coordinator finalizes a complete schedule with `PATCH /api/schedules/students/:studentId/process` (optional JSON `{"termId":"TERM_ID"}`). Saving an edit returns that draft to draft status; a previously processed schedule remains available while the updated draft is incomplete.

The dashboard's **Weekly schedule** page provides the calendar view for every role and the template editor for coordinators. Use the student's record ID or student ID when looking up another student's schedule. The Vite proxy targets the backend at `http://localhost:5000`; update `client_final/vite.config.js` if you change that backend port.

### Requirements 24, 60, 62 and 63

- Requirement 24: an administrator can copy a source academic year and season into a selected target term with `POST /api/admin/offerings/duplicate`. Copies are unpublished, start with zero assigned students, skip courses already offered in the target term, and report room or instructor conflicts for review.
- Requirements 62 and 63: advisors and coordinators can load advising draft details from `GET /api/schedules/advising/:studentId/options?termId=...` and save an open draft with `PUT /api/schedules/advising/:studentId/draft`. The options include the student's latest preferences when present, the semester credit-hour allowance, bachelor-project eligibility and failed/unattended mandatory courses. A draft can be saved without preferences and stays hidden from the advising student until it is review-ready.
- Requirement 60: the advising draft accepts Winter or Spring for an eligible student's bachelor project and up to two core plus two eligible humanities courses. These additional courses remain pending until the existing extra-hours approval and payment workflow is complete, so pending additions cannot proceed to student review or processing.

### Requirements 76 and 81 — Advising schedule assignments and processing

Advisors and coordinators can assign a single missing teaching group at a time from **Weekly schedule → Assign teaching groups**. The course selector lists only courses with missing curriculum groups, and the group selector lists only the missing component types. After each save, the draft and its blockers reload. The API options endpoint is `GET /api/schedules/advising-assignment-options?studentId=<student-id-or-record-id>&termId=<term-id>`; the assignment is saved through the existing `PUT /api/schedules/students/:studentRecordId` endpoint with the complete current `entries` list. Capacity is reserved atomically, and newly assigned groups are released if saving fails.

Advisors (for their assigned students) and coordinators process a complete advising schedule after marking it Ready for Student Review with `PATCH /api/schedules/students/:studentRecordId/process` and optional `{"termId":"<term-id>"}`. Processing rechecks required curriculum groups and prevents finalization while blockers remain, a slot-change request is pending, or extra-course approval/payment is unresolved. After processing, the advising student can view and download the final schedule; the schedule-specific pre-processing slot-change endpoint no longer accepts requests. The seeded advising student Youssef Tarek Nabil (`61-2102`) is configured with all but the MATH 501 lecture and tutorial groups assigned for testing the one-group-at-a-time flow.

### Requirement 115 — Student exit-exam request

Advising students can select a course from their completed transcript, describe the request, and track its status, selected course, Coordinator response, and responder under **My requests**. The options are included in `GET /api/students/action-requests/me`; submit with `POST /api/students/action-requests/me` and JSON such as `{"type":"exitExam","relatedId":"<completed-course-code>","details":"<reason>"}`. The API rejects a course that is not on the student's completed transcript. Coordinators review and decide the request through **Workflow dashboard** or `PATCH /api/coordinator/action-requests/:requestId/decision` with `{"decision":"approved","note":"<response>"}` (or `rejected`). The student's request history refreshes automatically.

### Requirement 122 — Coordinator workflow dashboard

The coordinator's **Workflow dashboard** summarizes advising-student schedule progress and normal-student swaps; pending coordinator requests are loaded from `GET /api/coordinator/action-requests`. The `GET /api/coordinator/workflow-dashboard` response contains `advisingWorkflow` and `normalStudentSwaps`. Workflow states are derived from persisted schedules, swaps, requests, and wallet transactions. Coordinator decisions and schedule processing use the existing workflow/action routes.

#### Repeatable backend evaluation data and API checks

The requirement fixtures follow the existing seed conventions: fictional student accounts in `server/data/users.js` and clearly named `TEST ###` courses. They are persistent, ordinary database records intended for evaluation. Do not run this against a production database.

From `server/`, on a database that already has the normal users, curriculum, and Winter/Spring 2027 terms:

```powershell
npm run seed:requirements
npm run test:reqs
```

Keep the backend running on port 5000 while running the API checks. If the database is empty, run `npm run seed:all` first, then `npm run seed:requirements` and `npm run test:reqs`. The API checker uses `http://localhost:5000/api` by default; set `API_BASE_URL` to override it.

The requirements seed is repeatable and does not clear data. It adds four fictional advising students (`61-2401` through `61-2404`), the `TEST 994` through `TEST 999` course fixtures, evaluation offerings, transcripts, and one preference record. All four accounts use `password123`; each is assigned to `advisor@guc.edu.eg`. The test run intentionally leaves created schedule drafts and copied offerings in the database for inspection. It checks Requirement 24, Requirement 60, Requirement 62, Requirement 63, plus the preference, eligibility, mandatory-retake, and offering dependencies used by those flows. Re-run the seed before each evaluation to restore the fixture inputs.

## Development Notes and Limitations

- The current seed data is fictional and intended for testing.
- Passwords are currently stored in plaintext and must be hashed before production use.
- OTP delivery is mocked through the server terminal.
- The access-token helper is a development implementation. Use a production JWT/session strategy and a strong secret before deployment.
- The backend package currently uses `node index.js` directly rather than a dedicated `start` script.
- The frontend Axios base URL is configured in `client_final/src/services/api.js`; update it if the backend port changes.
- Earlier API verification after merging `main` passed 76 of 76 status/guard checks plus 18 of 18 Newman assertions against seeded data.

## License

This project is developed for the Advanced Computer Lab course and is not currently distributed under a separate open-source license.


# University Schedule Management System: Course README

## Project Title

**University Schedule Management System**

## Motivation

The course defines this project as a centralized web platform for students, advisors, coordinators, and administrators. Its purpose is to help advisors set advising students' schedules and streamline related work that is usually handled on paper. The system requirements workbook defines the detailed behavior.

## Build Status

Last recorded checks found that the frontend production build succeeded and all 73 backend JavaScript files passed syntax checks. Database-backed API checks and seed scripts could not be verified because the configured MongoDB Atlas host returned a DNS connection error (`ECONNREFUSED`).

Known issues and limits:

- Database-dependent workflows need a reachable MongoDB database and have not been verified against it.
- User passwords are stored and compared as plaintext in the current development implementation.
- The access-token helper is a development implementation, not a production authentication system.
- SMTP email and Google Calendar features need valid external-service configuration.
- Five real application screenshots still need to be added to this README.
- The original README text above this section still contains a literal placeholder, an outdated note about graduation plans, and credential-like values in an environment example. Replace those safely after deciding what original material to retain; rotate any exposed values that are real.
- The course says to use its linked README template. That template is not present in the project folder, so this section follows the rubric headings and still needs to be checked against the official template.
- The README should describe only features that work across the frontend, backend, and database; unverified items must be identified as such.

## Code Style

The backend uses CommonJS modules. Express routes delegate work to controller functions; Mongoose models describe stored records; authentication and role middleware protect routes. The frontend uses React function components and hooks, React Router for navigation, and Axios for API requests.

Names generally use `camelCase` for variables and functions, `PascalCase` for React components and model names, and uppercase names for constants. Backend validation and authorization are required even when the frontend also validates a form.

## Screenshots

The course rubric accepts screenshots or a video. When using screenshots, it requires at least five. No application screenshots are included here yet. Add actual captures of the running system in the following places, then replace these notes with Markdown image links:

1. Login: `docs/screenshots/login.png`
2. Student weekly schedule: `docs/screenshots/student-weekly-schedule.png`
3. Advisor advising-student list: `docs/screenshots/advisor-students.png`
4. Coordinator workflow dashboard: `docs/screenshots/coordinator-workflow-dashboard.png`
5. Administrator academic setup: `docs/screenshots/administrator-academic-setup.png`

Use test data and ensure screenshots do not show passwords, tokens, connection strings, or private account credentials.

## Tech/Framework Used

MERN is required by the course: **MongoDB, Express.js, React.js, and Node.js**. The project also uses:

- Mongoose for MongoDB models and queries.
- Vite to run and build the React client.
- React Router for client-side navigation.
- Axios for HTTP requests.
- Nodemailer for SMTP email.
- Google OAuth and Google Calendar API for optional calendar synchronization.
- The `xlsx` package for workbook-related frontend functionality.

## Features

The project implements the system requirements in the workbook. Its current feature areas include:

- Role-based login for normal students, advising students, advisors, coordinators, and administrators.
- Student directory, search and filters, profile management, account activation status, and academic history.
- MET/DMET curriculum, course catalogue, academic terms, course offerings, and CSV course import.
- Standard schedule templates, group assignment, weekly schedule display, schedule export, and whole-schedule swaps.
- Advising preferences and schedules, mandatory-course handling, review, processing, reopening, and schedule history.
- Slot-change requests, advisor assignments, extra-hours requests, payment and deferred-charge records, and financial reversals.
- Graduation plans, exit-exam requests, notifications, coordinator workflow views, reminders, and optional Google Calendar synchronization.

Requirements are considered complete only when their frontend, backend, and database behavior work together. The course does not award partial credit for a requirement that is only partly implemented. No extra Sprint 3 features are required in this Sprint 2 feature list.

## Code Examples

These are short excerpts from project functions. The full implementations are in the referenced source files.

### 1. Generate a one-time password
Source: `server/controllers/authController.js`

```js
const makeOtp = () => crypto.randomInt(100000, 1000000).toString();
```

### 2. Hash an OTP before storing it
Source: `server/controllers/authController.js`

```js
const hashOtp = (otp) =>
  crypto.createHash('sha256').update(String(otp)).digest('hex');
```

### 3. Compare OTP hashes safely
Source: `server/controllers/authController.js`

```js
const matchesOtp = (storedHash, otp) => {
  if (!storedHash || !/^([a-f\d]{64})$/i.test(storedHash)) return false;
  const expected = Buffer.from(storedHash, 'hex');
  const received = Buffer.from(hashOtp(otp), 'hex');
  return crypto.timingSafeEqual(expected, received);
};
```

### 4. Authenticate a user
Source: `server/controllers/authController.js`

```js
exports.login = async (req, res) => {
  const { password } = req.body;
  const email = req.body.email?.trim().toLowerCase();

  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required' });
  }

  const user = await User.findOne({ email });
  if (!user) return res.status(404).json({ message: 'User not found' });
  if (!user.isActive) return res.status(403).json({ message: 'Account is inactive' });
  if (user.password !== password) return res.status(401).json({ message: 'Invalid credentials' });

  // The full function creates and returns the authenticated session data.
};
```

### 5. Validate and import catalogue courses from CSV
Source: `server/controllers/courseImportController.js`

```js
exports.importCourses = async (req, res) => {
  if (typeof req.body !== 'string' || !req.body.trim()) {
    return res.status(400).json({ message: 'Upload a non-empty CSV file.' });
  }

  const result = parseCourseCsv(req.body);
  if (result.errors.length) {
    return res.status(400).json({
      message: 'No courses were imported.',
      errors: result.errors
    });
  }

  const operations = result.courses.map((course) => ({
    updateOne: {
      filter: { code: course.code },
      update: { $set: course },
      upsert: true
    }
  }));
  const outcome = await Course.bulkWrite(operations, { ordered: true });
  res.json({
    message: 'Course CSV imported successfully.',
    imported: outcome.upsertedCount + outcome.matchedCount,
    created: outcome.upsertedCount,
    updated: outcome.matchedCount
  });
};
```

## Installation

Install Node.js and npm, Git, MongoDB locally or use a reachable MongoDB Atlas database, and Postman. VS Code is used as the project editor.

Install the dependencies:

```powershell
cd server
npm install

cd ..\client_final
npm install
```

Create `server/.env` with your own database connection. Do not paste real credentials into this README or commit them:

```env
PORT=5000
MONGO_URI=<your-mongodb-connection-string>
```

Configure SMTP and Google OAuth environment variables only if you intend to use those integrations. Seed a test database from the `server` directory:

```powershell
npm run seed:all
```

Run the backend in one terminal:

```powershell
cd server
npm start
```

Run the frontend in another terminal:

```powershell
cd client_final
npm install
npm run dev
```

Open `http://localhost:5001`. The Vite development server proxies API requests to the backend at `http://localhost:5000`.

## API References

Protected routes require an `Authorization: Bearer <token>` header. The following routes are examples; the existing README above documents more endpoints and request details.

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/login` | Sign in and receive an access token. |
| `GET` | `/api/auth/me` | Get the signed-in user's profile. |
| `GET` | `/api/students/me/schedule` | Load the signed-in student's own schedule. |
| `GET` | `/api/students/:studentId/schedule` | View an authorized student's weekly schedule. |
| `GET` | `/api/students/:studentId/schedule/export` | Download a processed schedule as CSV. |
| `GET` | `/api/advisor/advising-students` | List and filter advising students. |
| `GET` | `/api/coordinator/workflow-dashboard` | View coordinator workflow status. |
| `POST` | `/api/admin/courses/import` | Import courses from CSV. |

## Tests

The repository includes database-backed integration tests and API-check scripts. Use an isolated local test database for the integration tests; do not point them at production data. The tests have not been rerun as part of this README update.

Run the integration suites from `server`:

```powershell
npm run test:graduation
npm run test:mandatory-removals
node --test tests/extraHoursFinancialRecords.test.js
```

The suite includes more than five test cases. Examples are:

1. Graduation options use transcript records and exclude courses from the other major.
2. Graduation plans reject omitted, duplicate, and unknown remaining courses.
3. Graduation plans enforce prerequisite ordering.
4. Mandatory-course requests support combined advisor, status, and date filters.
5. Financial-record APIs reject unauthorized users and invalid paging or IDs.

The repository also includes `npm run test:reqs` and `npm run test:requirement-workflows` for API checks against seeded data. Postman can be used for manual checks; the course accepts Postman test screenshots as evidence.

## Contribute

Contribute through a feature branch and pull request. Keep each change focused on a requirement, preserve role-based access, add or update tests, run the relevant checks, and describe the requirement and test results in the pull request. Each team member should make meaningful commits that show their own contribution.

## Credits

The project scope, functional requirements, and MET/DMET curriculum come from the Advanced Computer Lab course materials and the system requirements workbook. The project uses the frameworks and libraries listed in the technologies section and package manifests.

Add the exact URLs for online documentation, tutorials, videos, and other sources the team used. The existing project files do not record those sources, so the team must supply them here; include YouTube videos if used.

## License

The project does not currently declare a separate open-source license. The `ISC` value in `server/package.json` is package metadata and should not be treated as the license for the entire project. Check the licenses of third-party packages and services used, and list the applicable license names and notices here before submission.
