# University Schedule Management System

A MERN-stack application for managing GUC students, advisors, curriculum data, and university scheduling workflows.

## Current Scope

The current implementation includes:

- Role-aware login for students, advisors, coordinators, and administrators.
- Active and inactive account handling.
- Password-reset OTP generation with a ten-minute expiry. The current development version prints the OTP in the server terminal instead of sending a real email.
- Client-side logout.
- Curriculum catalogue data for MET and DMET.
- Curriculum requirements by major and semester.
- Coordinator/administrator student listing.
- Requirement 7 search by student ID, full name, or GUC email.
- Requirement 8 filters by student type, advisor, major, semester, academic standing, workflow status, blocking step, and account status.
- Administrator academic setup for creating terms, adding courses, and viewing the MET/DMET course catalogue.
- Requirement 20: administrators can edit course catalogue records, including changing a course code while keeping prerequisite and curriculum references in sync.
- Requirement 21: administrators can delete an unreferenced course; deletion is blocked when another course or a curriculum requirement still references it.
- Requirement 53: advisors can open an advising student's details from the advising-student list. The detail view includes the student's identity, major, semester, standing, assigned advisor, schedule workflow status, blocking step, and last update time.

The dashboard currently contains the initial authenticated shell. Scheduling, course-offering management, most advisor workflows, notifications, payments, graduation planning, and other later requirements are not implemented yet. Requirement 53 adds the advisor student list and student-detail view described below.

## Requirements 20, 21, and 53

From **Academic setup → Course catalogue**, an Administrator selects a course and chooses **Edit course** to update its catalogue fields. Saving validates the course type, credit hours, semester, offering seasons, prerequisites, and unique course code. A course-code change updates existing prerequisite and curriculum-requirement references in the same database transaction. **Delete course** removes a course only when it has no prerequisite or curriculum-requirement references; otherwise, the UI shows the reason deletion is blocked.

An Advisor can open **Advising students** from the dashboard, select a student in the list, and view that student's advising details. The backend restricts this list and detail endpoint to active Advisor accounts. Invalid IDs and records that are not advising students return a not-found response. No database schema changes or migrations were required.

### Added API routes

| Method | Route | Role | Purpose |
| --- | --- | --- | --- |
| `PUT` | `/api/admin/courses/:id` | Administrator | Validate and update a course. The JSON body contains `code`, `name`, `creditHours`, `category`, `faculty`, `major`, `recommendedSemester`, `offeringSeasons`, and `prerequisiteCodes`. Returns `{ course }`; invalid values return `400`, a duplicate code or reference conflict returns `409`, and an unknown course returns `404`. |
| `DELETE` | `/api/admin/courses/:id` | Administrator | Delete an unreferenced course. Returns a success message and ID; returns `409` if a prerequisite or curriculum requirement still uses the course. |
| `GET` | `/api/advising/students` | Advisor | Return `{ count, students }` for the advising-student list. |
| `GET` | `/api/advising/students/:id` | Advisor | Open one advising student's details by the MongoDB user ID returned in the list and return `{ student }`; invalid or unknown IDs return `404`. |

All routes require the existing Bearer-token authentication. Other roles receive `403`; missing or invalid tokens receive `401`.

Administrators can open **Academic setup** from the dashboard to create academic terms and courses, review catalogue details, and inspect saved term dates. Course records include type, faculty, major, recommended semester, offering seasons, and prerequisites. The curriculum workbook supplies course information and semester placement; offering seasons are selected by the administrator because the curriculum sheet does not specify them.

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

Create `server/.env` locally. Do not commit the real file or expose the MongoDB connection string.

```env
PORT=5001
MONGO_URI=mongodb+srv://warsha:warsha@cluster0.kmazucj.mongodb.net/UniversityScheduleDB?retryWrites=true&w=majority
```

```powershell
node index.js
```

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

The curriculum seed creates or updates 65 catalogue courses and 68 curriculum requirements. It uses upserts and does not delete users or schedules.

Start the backend:

```powershell
node index.js
```

Start the frontend in a second terminal:

```powershell
cd client_final
npm run dev
```

Open the Vite URL shown in the terminal, usually `http://localhost:5173`.

## Test Accounts

All fictional test accounts use `password123`.

| Role | Email | Status |
| --- | --- | --- |
| Advising student | `mariam.adel@student.guc.edu.eg` | Active |
| Normal student | `student@student.guc.edu.eg` | Active |
| Advisor | `advisor@guc.edu.eg` | Active |
| Coordinator | `nour.elmasry@guc.edu.eg` | Active |
| Administrator | `admin@guc.edu.eg` | Active |
| Normal student | `inactive@student.guc.edu.eg` | Inactive |

The seed contains 10 advising students, 4 normal students, 5 advisors, 1 coordinator, and 1 administrator.

## Authentication API

Base URL with the default port:

```text
http://localhost:5001/api
```

Use port 5001 instead if the server was started on that port.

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
GET /students?currentSemester=6
GET /students?academicStanding=Probation
GET /students?workflowStatus=Draft
GET /students?blockingStep=payment
GET /students?accountStatus=inactive
```

Search and filters can be combined:

```text
GET /students?studentType=advising&major=CS&academicStanding=Probation
```

Expected authorization behavior:

- Coordinator or administrator: `200 OK`
- Student or advisor: `403 Forbidden`
- Missing or invalid token: `401 Unauthorized`
- Invalid filter value: `400 Bad Request`

## Postman Test Sequence

1. Send `POST http://localhost:5001/api/auth/login` using the coordinator account.
2. Copy the `token` from the response.
3. Create `GET http://localhost:5001/api/students`.
4. In the Authorization tab, select `Bearer Token` and paste the token.
5. Send the request and confirm that the response contains `count` and `students`.
6. Add query parameters such as `search=Mariam`, `major=DMET`, or `currentSemester=6`.
7. Repeat the request with a student token and confirm that it returns `403 Forbidden`.

## Curriculum Data

The MET/DMET curriculum is stored in MongoDB in two collections:

- `courses`: concrete catalogue courses, contact hours, calculated credit hours, and prerequisite codes.
- `curriculumrequirements`: major/semester requirements, electives, seminar, and bachelor-project rules.

`Elective I`, `Elective II`, and `Seminar` are curriculum requirements rather than fake catalogue courses. Actual elective course records still need to be added for the final evaluation dataset.

## Development Notes and Limitations

- The current seed data is fictional and intended for testing.
- Passwords are currently stored in plaintext and must be hashed before production use.
- OTP delivery is mocked through the server terminal.
- The access-token helper is a development implementation. Use a production JWT/session strategy and a strong secret before deployment.
- No automated backend test suite has been added yet.
- The backend `npm test` command is currently a placeholder that exits with an error; there is no existing automated test suite to run.
- The backend package currently uses `node index.js` directly rather than a dedicated `start` script.
- The frontend Axios base URL is configured in `client_final/src/services/api.js`; update it if the backend port changes.

## License

This project is developed for the Advanced Computer Lab course and is not currently distributed under a separate open-source license.
