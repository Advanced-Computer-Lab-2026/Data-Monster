# University Schedule Management System

A MERN-stack web platform for managing GUC students, advisors, coordinators, administrators, curriculum data, and university scheduling workflows.

---

## Motivation

Advisors, coordinators, and administrators at the university still handle much of the advising and scheduling process on paper or through disconnected tools: assigning advising students to groups, building weekly schedules, approving extra hours, handling slot-change and swap requests, and tracking payments. This is slow, error-prone, and hard to audit.

This project (built for the Advanced Computer Lab course) is a centralized web platform that:

- lets **advisors** build and review advising students' schedules,
- lets **coordinators** manage standard schedules, advisor rosters, and approval workflows,
- lets **administrators** maintain terms, the course catalogue, offerings, and accounts,
- lets **students** view their schedule, submit requests, and receive notifications in one place.

The detailed behavior of every feature is defined by the course's system requirements workbook.

---

## Build Status

Last recorded checks: the frontend production build succeeded and all 73 backend JavaScript files passed syntax checks. Earlier API verification after merging `main` passed 76/76 status and guard checks plus 18/18 Newman assertions against seeded data.

**Known issues and limitations (there is no perfect project):**

- **Database-backed workflows could not be re-verified in the latest check.** The configured MongoDB Atlas host returned a DNS error (`ECONNREFUSED`), so seed scripts and API tests were not re-run against it. They need a reachable MongoDB instance.
- **Passwords are stored and compared as plaintext.** This is a development shortcut and must be replaced with hashing (e.g. bcrypt) before any real deployment.
- **The access-token helper is a development implementation,** not a production JWT/session strategy. A strong secret and expiry handling are needed before deployment.
- **Password-reset OTPs** are hashed in storage, but when SMTP is not configured they are printed to the server terminal instead of emailed.
- **SMTP email and Google Calendar sync** depend on valid external credentials. Calendar sync has not been exercised without configured Google OAuth credentials.
- **Semester 8** has a bachelor-project requirement but no schedulable catalogue course in this branch.
- **Port inconsistency in documentation:** the backend runs on port `5000`, the Vite frontend on `5001` (proxying `/api` to the backend). Some older notes use one or the other; both work through the proxy.
- **Start script:** the backend can be started with `npm start` or `node index.js`; confirm `server/package.json` contains the `start` script in your checkout.
- **Screenshots** of the running system must be added to `docs/screenshots/` (see the Screenshots section).
- **Tests were not re-run** as part of the last README update, and they require an isolated test database.
- Timetable migration scripts modify data; use them only on a test database.

---

## Code Style

- **Backend:** CommonJS modules (`require` / `module.exports`). Express routes only declare paths and middleware and delegate to controller functions. Mongoose models describe stored records. Authentication and role middleware protect routes. Validation and authorization are always enforced on the server even when the frontend also validates.
- **Frontend:** React function components and hooks, React Router for navigation, Axios for HTTP calls.
- **Naming conventions:**
  - `camelCase` for variables and functions
  - `PascalCase` for React components and Mongoose model names
  - `UPPER_SNAKE_CASE` for constants
  - Route paths use lowercase, hyphenated segments (e.g. `/action-requests`, `/swap-requests`)
- **Structure:** one controller file per feature area, one model file per collection.

---

## Screenshots

> Add real captures of the running system to `docs/screenshots/` using these file names. Use test data only. Do not show passwords, tokens, or connection strings.

| # | Screen | File |
| --- | --- | --- |
| 1 | Login | ![Login](docs/screenshots/login.png) |
| 2 | Student dashboard | ![Student dashboard](docs/screenshots/student-dashboard.png) |
| 3 | Student weekly schedule | ![Weekly schedule](docs/screenshots/student-weekly-schedule.png) |
| 4 | Advisor advising-student list | ![Advisor students](docs/screenshots/advisor-students.png) |
| 5 | Coordinator workflow dashboard | ![Coordinator workflow](docs/screenshots/coordinator-workflow-dashboard.png) |
| 6 | Administrator academic setup | ![Academic setup](docs/screenshots/administrator-academic-setup.png) |
| 7 | Postman test run (optional) | ![Postman](docs/screenshots/postman-tests.png) |

---

## Tech/Framework Used

The project uses the **MERN stack**:

- **MongoDB** with **Mongoose** for models and queries
- **Express.js** for the REST API
- **React 19** for the client
- **Node.js** for the server runtime

Additional technologies:

- **Vite**: dev server and production build for the React client (also proxies `/api` to the backend)
- **React Router**: client-side navigation
- **Axios**: HTTP client
- **Nodemailer**: SMTP email (password-reset OTPs, probation warnings)
- **Google OAuth + Google Calendar API**: optional calendar synchronization
- **xlsx**: workbook-related frontend functionality
- **Postman / Newman and Node's built-in test runner**: API and integration testing

---

## Features

The project implements the Sprint 2 requirements of the system requirements workbook.

**Authentication and accounts**
- Role-based login for normal students, advising students, advisors, coordinators, and administrators
- Active/inactive account handling (administrators can deactivate or reactivate without deleting history)
- Password reset via emailed one-time code (expires in ten minutes, single use)
- Client-side logout

**Student management**
- Coordinator/administrator student directory with search (ID, name, email) and filters (student type, advisor, major, semester, academic standing, workflow status, blocking step, account status)
- Student profile management, academic history (Completed / Current / Remaining courses)
- Academic standing per term, with an automatic email warning after two consecutive probation terms

**Curriculum and academic setup**
- MET/DMET curriculum catalogue and per-semester requirements
- Administrator creation and update of academic terms and key dates
- Course catalogue create / update / delete and all-or-nothing CSV import
- Course offerings per term (instructors, eligible groups, publication status, lecture/tutorial/lab groups, calculated remaining capacity), with conflict checks and term-to-term duplication

**Scheduling**
- Standard schedule templates and assignment/reassignment of normal students to groups
- Weekly schedule view for every role, CSV export, and print
- Whole-schedule swap requests between normal students (submit, view anonymous open requests, complete, history)
- Advising schedules: drafts, preferences, mandatory-course handling, one-group-at-a-time assignment, ready-for-review, processing, reopening, and full schedule history

**Requests and workflows**
- Slot-change requests (with withdrawal), extra-hours requests, exit-exam requests, graduation plans, mandatory-course removal, financial reversals, and deferred charges
- Advisor roster and advising-student assignment with append-only history
- Coordinator workflow dashboard and decision queue
- Advisor graduation-plan editor with prerequisite, season, and credit-hour validation

**Notifications and integrations**
- In-app notifications for students, advisors, and coordinators
- Automatic advising-deadline reminders (checked every six hours)
- Wallet with payments and refunds for advising students
- Optional Google Calendar synchronization of the processed schedule

## Seeded evaluation accounts

Run `cd server; npm run seed:all` to create or refresh these accounts and their sample profiles. All listed accounts use the development password `password123`.

| User | Role | Login email | Seeded data |
| --- | --- | --- | --- |
| Aly Elamragy | Advising student | `aly.elamragy@student.guc.edu.eg` | Student ID `61-2412`; transcript, Winter 2027 schedule ready for review, advisor assignment, and notification |
| Aly Elamragy | Normal student | `alyelamragy@gmail.com` | Student ID `61-2410`; transcript, processed schedule, and schedule history |
| Mark Ket | Advisor | `mark.ket@student.guc.edu.eg` | Assigned advising students and advisor notification |
| Mohamed Elsegeeny | Administrator | `mohamed.elsegeeny@student.guc.edu.eg` | Administrator account and seeded schedule history / review notification |
| Omar Fakhry | Coordinator | `omar.fakhry@student.guc.edu.eg` | Coordinator account and workflow notifications |

These are development fixtures, not production credentials. The staff test accounts intentionally use student-domain emails; the advisor assignment to Mark is seeded directly, and the normal assignment form may reject that email domain.

---

## Code Examples

Short excerpts from project functions. Full implementations are in the referenced files.

### 1. Generate a one-time password
`server/controllers/authController.js`
```js
const makeOtp = () => crypto.randomInt(100000, 1000000).toString();
```

### 2. Hash an OTP before storing it
`server/controllers/authController.js`
```js
const hashOtp = (otp) =>
  crypto.createHash('sha256').update(String(otp)).digest('hex');
```

### 3. Compare OTP hashes safely
`server/controllers/authController.js`
```js
const matchesOtp = (storedHash, otp) => {
  if (!storedHash || !/^([a-f\d]{64})$/i.test(storedHash)) return false;
  const expected = Buffer.from(storedHash, 'hex');
  const received = Buffer.from(hashOtp(otp), 'hex');
  return crypto.timingSafeEqual(expected, received);
};
```

### 4. Authenticate a user
`server/controllers/authController.js`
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
> Note: plaintext password comparison is a known limitation (see Build Status).

### 5. Validate and import catalogue courses from CSV
`server/controllers/courseImportController.js`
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

---

## Installation

### What you need installed

- [Node.js](https://nodejs.org/) and npm
- [Git](https://git-scm.com/)
- MongoDB locally **or** a reachable MongoDB Atlas database
- [Postman](https://www.postman.com/) (for API testing)
- VS Code (recommended editor)

### 1. Install dependencies

```powershell
cd server
npm install

cd ..\client_final
npm install
```

### 2. Configure environment variables

Create `server/.env` locally. **Never commit this file or paste real values into the README.**

```env
PORT=5000
MONGO_URI=<your-mongodb-connection-string>
# Optional Atlas mongodb:// URI used only when mongodb+srv DNS lookup fails
MONGO_URI_STANDARD=<your-atlas-standard-connection-string>

# Optional: Google Calendar sync
GOOGLE_OAUTH_CLIENT_ID=<your-google-oauth-client-id>
GOOGLE_OAUTH_CLIENT_SECRET=<your-google-oauth-client-secret>
GOOGLE_CALENDAR_REDIRECT_URI=http://localhost:5000/api/calendar/google/callback
CALENDAR_TOKEN_ENCRYPTION_KEY=<64-hex-character-random-key>
UNIVERSITY_TIMEZONE=Africa/Cairo

# Optional: email (password reset OTPs, probation warnings)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=<your-email-address>
SMTP_PASS=<your-app-password>
MAIL_FROM=<your-email-address>

# Optional: Stripe Checkout (test mode only)
STRIPE_SECRET_KEY=<your-sk_test_secret-key>
STRIPE_WEBHOOK_SECRET=<the-whsec-secret-printed-by-stripe-listen>
CLIENT_URL=http://localhost:5001
```

#### Atlas connection failures on mobile hotspots

If the backend reports `querySrv ECONNREFUSED`, `querySrv ETIMEOUT`, or another `_mongodb._tcp` DNS lookup error, the hotspot's DNS resolver may not support Atlas SRV records. In Atlas, open **Connect → Drivers**, turn off **SRV Connection String**, and put the resulting standard `mongodb://` URI in `MONGO_URI_STANDARD`. The backend retries with this URI only when the `MONGO_URI` SRV DNS lookup fails. Keep both URIs private in `server/.env`.

If the standard URI also fails with a timeout or `ECONNREFUSED` to an Atlas node on port `27017`, the network is blocking the database connection. A connection string change cannot bypass that; try a different network or run the backend on a host whose network can reach Atlas. Setting the computer's DNS to a resolver that supports SRV records (such as `8.8.8.8` or `1.1.1.1`) can help with SRV lookup failures. These DNS addresses do not belong in the Atlas IP access list.

Generate an encryption key with:
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3. Seed the database (test database only)

```powershell
cd server
npm run seed:all
```

Optional extra fixtures:
```powershell
npm run seed:requirements
npm run seed:requirement-workflows
npm run seed:schedules
```

### 4. Run the project

Backend (terminal 1):
```powershell
cd server
npm start
```

Frontend (terminal 2):
```powershell
cd client_final
npm run dev
```

Open `http://localhost:5001`. The Vite dev server proxies `/api` requests to the backend at `http://localhost:5000`.

### Test accounts (fictional, password `password123`)

| Role | Email |
| --- | --- |
| Normal student | `student@student.guc.edu.eg` |
| Advising student | `mariam.adel@student.guc.edu.eg` |
| Advisor | `advisor@guc.edu.eg` |
| Coordinator | `nour.elmasry@guc.edu.eg` |
| Administrator | `admin@guc.edu.eg` |
| Inactive student | `inactive@student.guc.edu.eg` |

---

## API References

Base URL: `http://localhost:5001/api` (through the Vite proxy) or `http://localhost:5000/api` (direct).
Protected routes require `Authorization: Bearer <token>`. Obtain a token from `POST /auth/login`.

### Authentication

| Method | Route | Purpose | Role |
| --- | --- | --- | --- |
| `POST` | `/api/auth/login` | Sign in and receive an access token | Public |
| `POST` | `/api/auth/forgot-password` | Send a reset OTP | Public |
| `POST` | `/api/auth/reset-password` | Reset password with OTP | Public |
| `GET` | `/api/auth/me` | Signed-in user's profile | Any |
| `GET` | `/api/auth/notifications` | Own notifications | Any |

### Students and schedules

| Method | Route | Purpose | Role |
| --- | --- | --- | --- |
| `GET` | `/api/students` | List/search/filter students (`search`, `major`, `currentSemester`, ...) | Coordinator, Admin |
| `GET` | `/api/students/:studentId/schedule` | Weekly schedule with credit hours | Own student, Advisor, Coordinator, Admin |
| `GET` | `/api/students/:studentId/schedule/export` | Download processed schedule as CSV | Own student |
| `GET` | `/api/students/:studentId/schedule/swap-options` | Eligible swap destinations | Normal student |
| `POST` | `/api/students/:studentId/schedule/swap-requests` | Submit a swap request | Normal student |
| `POST` | `/api/students/:studentId/schedule/swap-requests/:requestId/complete` | Complete an open swap | Normal student |
| `GET` | `/api/students/:studentId/history` | Completed / Current / Remaining courses | Student, Advisor, Coordinator |
| `POST` / `GET` | `/api/students/action-requests/me` | Submit / list own action requests | Student |
| `PATCH` | `/api/students/action-requests/me/:requestId/withdraw` | Withdraw an open slot-change request | Advising student |

### Schedules (staff)

| Method | Route | Purpose | Role |
| --- | --- | --- | --- |
| `GET` | `/api/schedules/templates` | Load standard templates | Coordinator |
| `PUT` | `/api/schedules/templates` | Create/update a template | Coordinator |
| `PUT` | `/api/schedules/students/:studentId/standard-template` | Assign/reassign standard group | Coordinator |
| `PUT` | `/api/schedules/students/:studentId` | Save a schedule draft | Advisor, Coordinator |
| `PATCH` | `/api/schedules/students/:studentId/ready-for-review` | Mark ready for student review | Advisor, Coordinator |
| `PATCH` | `/api/schedules/students/:studentId/process` | Process the schedule | Advisor, Coordinator |
| `GET` | `/api/schedules/history` | Advising schedule history | Coordinator, Admin |

### Advisor and coordinator

| Method | Route | Purpose | Role |
| --- | --- | --- | --- |
| `GET` | `/api/advisor/advising-students` | List/filter advising students | Advisor |
| `GET` | `/api/advisor/students/:id` | One advising student's details | Advisor |
| `GET` / `PUT` | `/api/advisor/graduation-plans/:studentId` | Load / save graduation plan | Assigned advisor |
| `GET` | `/api/coordinator/advisors` | Advisor roster | Coordinator |
| `PUT` | `/api/coordinator/students/:studentId/advisor` | Assign/reassign advisor | Coordinator |
| `GET` | `/api/coordinator/workflow-dashboard` | Workflow status overview | Coordinator |
| `PATCH` | `/api/coordinator/action-requests/:requestId/decision` | Approve/reject a request | Coordinator |

### Administrator

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` / `POST` | `/api/admin/terms` | List / create academic terms |
| `PATCH` | `/api/admin/terms/:id` | Update term dates |
| `GET` / `POST` | `/api/admin/courses` | List / create catalogue courses |
| `PUT` / `DELETE` | `/api/admin/courses/:id` | Update / delete a course |
| `POST` | `/api/admin/courses/import` | CSV course import (`text/csv`) |
| `GET` / `POST` | `/api/admin/offerings` | List (`?termId=`) / create offerings |
| `PATCH` / `DELETE` | `/api/admin/offerings/:offeringId` | Update / delete an offering |
| `PUT` / `DELETE` | `/api/admin/offerings/:offeringId/slots/:slotId` | Update / delete a group |
| `POST` | `/api/admin/offerings/duplicate` | Copy offerings to another term |
| `PATCH` | `/api/admin/users/:id/status` | Activate/deactivate account |
| `PATCH` | `/api/admin/students/:studentId/profile` | Update student profile |
| `PUT` | `/api/admin/students/:studentId/academic-standing` | Record academic standing |
| `GET` / `POST` | `/api/admin/students/:studentId/wallet[/transactions]` | Wallet balance / add transaction |
| `GET` / `POST` | `/api/admin/students/:studentId/notifications` | List / add notifications |

### Example: login

```http
POST /api/auth/login
Content-Type: application/json

{ "email": "nour.elmasry@guc.edu.eg", "password": "password123" }
```

Expected authorization behavior across protected routes: `200` for allowed roles, `403` for the wrong role, `401` for a missing or invalid token, `400` for invalid input.

---

## Tests

Tests are database-backed integration tests (Node's built-in test runner) plus Postman/Newman API checks. **Run them only against an isolated local test database, never production data.** They were not re-run as part of the last README update (see Build Status).

```powershell
cd server
npm run test:graduation
npm run test:mandatory-removals
node --test tests/extraHoursFinancialRecords.test.js
npm run test:reqs                    # requires backend running on port 5000
npm run test:requirement-workflows   # requires backend running on port 5000
```

### Test cases

| # | Test | Expected result |
| --- | --- | --- |
| 1 | Graduation options use transcript records and exclude courses from the other major | Only remaining courses of the student's major are offered |
| 2 | Graduation plan rejects omitted, duplicate, and unknown remaining courses | `400` with an error |
| 3 | Graduation plan enforces prerequisite ordering | Plan rejected when a prerequisite is scheduled later |
| 4 | Mandatory-course requests support combined advisor, status, and date filters | Only matching requests are returned |
| 5 | Financial-record APIs reject unauthorized users and invalid paging or IDs | `403` / `400` |
| 6 | CSV import with one invalid row is rejected as a whole | `400` with row-level errors, no rows imported |
| 7 | Student token calling a coordinator route (`GET /api/students`) | `403 Forbidden` |
| 8 | Deactivated account attempts login | `403 Account is deactivated` |
| 9 | Standard template reassignment | Teaching-slot assigned counts do not double-count the student |
| 10 | Offering update with capacity below assigned count / room overlap | `400` invalid capacity / `409` timetable conflict |

### Manual Postman checks

Postman screenshots of these flows are accepted as evidence; add them under `docs/screenshots/`:

1. Login as coordinator, copy `token`, call `GET /api/students?search=Mariam`.
2. Repeat with a student token and confirm `403`.
3. As a student, call `GET /api/students/61-2001/schedule/export` and confirm `Content-Type: text/csv`.
4. As an administrator, update term dates with `PATCH /api/admin/terms/:id`.
5. As an administrator, import a valid CSV, then an invalid one, and confirm all-or-nothing behavior.

---

## Contribute

1. Fork or clone the repository and create a feature branch (`feature/<requirement-or-topic>`).
2. Keep each change focused on one requirement or fix.
3. Preserve role-based access control and server-side validation.
4. Add or update tests, and run the relevant checks before opening a pull request.
5. Follow the code style described above.
6. Open a pull request describing the requirement, the changes, and test results.
7. Never commit secrets (`server/.env`, tokens, passwords, connection strings).

Team members should make meaningful, individual commits that show their own contribution.

---

## Credits

The project scope, functional requirements, and MET/DMET curriculum come from the Advanced Computer Lab course materials and the system requirements workbook.

Libraries and documentation used:

- React: https://react.dev
- Vite: https://vitejs.dev
- React Router: https://reactrouter.com
- Express: https://expressjs.com
- Mongoose: https://mongoosejs.com/docs
- MongoDB / Atlas: https://www.mongodb.com/docs
- Axios: https://axios-http.com
- Nodemailer: https://nodemailer.com
- Google Calendar API and OAuth 2.0: https://developers.google.com/calendar
- Postman: https://learning.postman.com

**TODO (team must complete before submission):** add the exact URLs of any tutorials, articles, Stack Overflow answers, AI assistants, and **YouTube videos** you used. The course requires every source to be listed.

---

## Stripe test-mode setup (Requirement 91)

The **Pay with Stripe** action creates a card-only Stripe Checkout Session on the server using the Coordinator-approved EGP amount. This project requires a sandbox `sk_test_` secret key. Set it in the local `server/.env`; never commit or share it. Get it from the API keys page while viewing your Stripe sandbox. The backend marks the request paid only after Stripe confirms the Checkout Session. It does not collect or store card details. Wallet payment and installment deferral remain separate options.

Set `CLIENT_URL=http://localhost:5001` for the local Vite app. To test webhook delivery locally, start the backend and run the Stripe CLI in a separate terminal:

```sh
stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.expired --forward-to localhost:5000/api/stripe/webhook
```

Copy the CLI's local `whsec_...` signing secret into `STRIPE_WEBHOOK_SECRET` in `server/.env`, restart the backend, and leave the listener running during the test. Use Stripe's test card numbers only (for example, `4242 4242 4242 4242` for a successful payment); never enter real card details. Cancelling Checkout returns to Service requests without marking the request paid. See Stripe's [API key guidance](https://docs.stripe.com/keys), [CLI webhook forwarding guide](https://docs.stripe.com/cli/listen), and [test card guide](https://docs.stripe.com/testing).

## License

This project is developed for the Advanced Computer Lab course and does not declare a separate open-source license. The `ISC` value in `server/package.json` is package metadata only.

Third-party technologies and their licenses (verify against each package's `package.json` / LICENSE before submission):

| Technology | License |
| --- | --- |
| React, React Router, Vite | MIT |
| Express, Mongoose, Axios | MIT |
| Node.js | MIT |
| Nodemailer | MIT-0 (check installed version) |
| xlsx (SheetJS) | Apache-2.0 |
| Google APIs client / Google Calendar API | Apache-2.0 (client library); Google API Terms of Service apply to the service |
| MongoDB Server | SSPL (MongoDB Atlas is governed by MongoDB's cloud terms) |
