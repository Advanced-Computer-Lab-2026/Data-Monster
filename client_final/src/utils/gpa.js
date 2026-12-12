// GPA calculator helpers (German scale: 0.7 best, 4.0 lowest pass, 5.0 fail).
// The server does the official calculation; these helpers only format it and
// run the in-browser "what-if" projections, which are never saved.

export const PROBATION_CUTOFF = 3.71;
export const AT_RISK_FROM = 3.5;
export const HONORS_CUTOFF = 0.9;
export const GRADE_OPTIONS = ['0.7', '1.0', '1.3', '1.7', '2.0', '2.3', '2.7', '3.0', '3.3', '3.7', '4.0', '5.0'];

export const formatGpa = (value) => (value === null || value === undefined || !Number.isFinite(Number(value)) ? '—' : Number(value).toFixed(2));

export function gpaStatus(gpa) {
  if (gpa === null || gpa === undefined || !Number.isFinite(Number(gpa))) return { key: 'none', label: 'No GPA yet' };
  const value = Math.round(Number(gpa) * 100) / 100;
  if (value >= PROBATION_CUTOFF) return { key: 'probation', label: 'Probation warning' };
  if (value >= AT_RISK_FROM) return { key: 'atRisk', label: 'At risk' };
  if (value <= HONORS_CUTOFF) return { key: 'honors', label: 'On track for honors' };
  return { key: 'good', label: 'Good standing' };
}

// Statuses worth a badge in lists: everything else stays quiet.
export const isFlagged = (statusKey) => ['probation', 'atRisk', 'honors'].includes(statusKey);

// One row per course (the registered-courses table has one row per session).
export function uniqueCourses(entries = []) {
  const byCode = new Map();
  for (const entry of entries) {
    const code = String(entry.courseCode || entry.code || '').toUpperCase();
    if (!code || byCode.has(code)) continue;
    byCode.set(code, { courseCode: code, courseName: entry.courseName || entry.name || code, creditHours: Number(entry.creditHours || 0) });
  }
  return [...byCode.values()].filter((course) => course.creditHours > 0);
}

// counted: the server's counted rows ({ courseCode, value, creditHours }).
// expected: [{ courseCode, creditHours, grade }]. A course already on the record is a
// retake, so its expected grade replaces the old one instead of adding to it.
export function projectGpa(counted = [], expected = []) {
  const byCode = new Map(counted.map((row) => [String(row.courseCode).toUpperCase(), { value: Number(row.value), creditHours: Number(row.creditHours) }]));
  let termPoints = 0;
  let termHours = 0;
  for (const course of expected) {
    const value = Number(course.grade);
    const hours = Number(course.creditHours || 0);
    if (!Number.isFinite(value) || !hours) continue;
    termPoints += value * hours;
    termHours += hours;
    byCode.set(String(course.courseCode).toUpperCase(), { value, creditHours: hours });
  }
  let points = 0;
  let hours = 0;
  for (const row of byCode.values()) { points += row.value * row.creditHours; hours += row.creditHours; }
  return {
    term: termHours ? termPoints / termHours : null,
    cumulative: hours ? points / hours : null
  };
}

// "Next" planned term: the first one that starts after today (none if every term has started).
export function nextPlannedTerm(terms = [], getStart = (term) => term.termStart) {
  const now = Date.now();
  return terms.find((term) => { const start = new Date(getStart(term)).getTime(); return Number.isFinite(start) && start > now; }) || null;
}