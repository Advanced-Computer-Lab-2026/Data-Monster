// GPA calculator (German grading scale). Read-only: it never changes a student's
// record, the stored User.gpa, or any existing advising rule.
//
// Rules agreed for this feature:
// - German scale: 0.7 is the best grade, 4.0 is the lowest pass, 5.0 is a fail.
// - F, U and a missing grade on a completed course count as 5.0.
// - Only the latest attempt of each course counts. Unattended and current rows are
//   skipped when picking it, so an earlier graded attempt (for example an F) still counts.
// - A cumulative GPA of 3.71 or higher is a probation warning; 3.50 to 3.70 is at risk.
// - A cumulative GPA of 0.9 or better is on track for honors.

const BEST_GRADE = 0.7;
const FAIL_VALUE = 5.0;
const PROBATION_CUTOFF = 3.71;
const AT_RISK_FROM = 3.5;
const HONORS_CUTOFF = 0.9;
const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };
const FAIL_LETTERS = new Set(['', 'F', 'U', 'FAIL', 'FAILED']);

const round2 = (value) => Math.round(value * 100) / 100;
const normaliseCode = (code) => String(code || '').trim().toUpperCase();

// Returns the grade's value on the German scale, or null when it cannot be read.
function gradeValue(grade) {
  const text = String(grade ?? '').trim().toUpperCase();
  if (FAIL_LETTERS.has(text)) return FAIL_VALUE;
  const numeric = Number(text);
  if (Number.isFinite(numeric) && numeric >= BEST_GRADE && numeric <= FAIL_VALUE) return numeric;
  return null;
}

function statusFor(gpa) {
  if (gpa === null || gpa === undefined || !Number.isFinite(gpa)) return { key: 'none', label: 'No GPA yet' };
  const value = round2(gpa);
  if (value >= PROBATION_CUTOFF) return { key: 'probation', label: 'Probation warning' };
  if (value >= AT_RISK_FROM) return { key: 'atRisk', label: 'At risk' };
  if (value <= HONORS_CUTOFF) return { key: 'honors', label: 'On track for honors' };
  return { key: 'good', label: 'Good standing' };
}

const isGradedRow = (row) => (row?.status || 'completed') === 'completed';

// Latest graded attempt of each course, in transcript order (the same order the
// existing advising rules use for "latest").
function latestGradedRows(transcript = []) {
  const latest = new Map();
  for (const row of transcript) {
    const code = normaliseCode(row?.courseCode);
    if (!code || !isGradedRow(row)) continue;
    latest.set(code, row);
  }
  return latest;
}

function termKey(row) {
  return row.academicYear && row.season ? `${row.academicYear}|${row.season}` : null;
}

function compareTerms(a, b) {
  return a.academicYear.localeCompare(b.academicYear) || (SEASON_ORDER[a.season] ?? 9) - (SEASON_ORDER[b.season] ?? 9);
}

function sumRows(rows) {
  const points = rows.reduce((total, row) => total + row.value * row.creditHours, 0);
  const hours = rows.reduce((total, row) => total + row.creditHours, 0);
  return { points, hours, gpa: hours ? points / hours : null };
}

// creditByCode: Map of course code -> credit hours (from the Course collection).
function calculateGpa(transcript = [], creditByCode = new Map()) {
  const counted = [];
  const excluded = [];
  const toCounted = (row) => {
    const courseCode = normaliseCode(row.courseCode);
    const value = gradeValue(row.grade);
    const creditHours = Number(creditByCode.get(courseCode) || 0);
    if (value === null) return { excluded: { courseCode, grade: row.grade ?? '', reason: 'Grade cannot be read on the German scale' } };
    if (!creditHours) return { excluded: { courseCode, grade: row.grade ?? '', reason: 'Course or its credit hours not found' } };
    return {
      counted: {
        courseCode,
        grade: String(row.grade ?? '').trim() || '—',
        value,
        creditHours,
        academicYear: row.academicYear || null,
        season: row.season || null,
        attempt: row.attempt || 'regular'
      }
    };
  };

  for (const row of latestGradedRows(transcript).values()) {
    const result = toCounted(row);
    if (result.counted) counted.push(result.counted); else excluded.push(result.excluded);
  }
  const totals = sumRows(counted);

  // Term GPA: the grades earned in that term (latest attempt within the term).
  // Cumulative after each term: latest attempts up to and including that term.
  const terms = new Map();
  for (const row of transcript) {
    if (!isGradedRow(row)) continue;
    const key = termKey(row);
    if (!key) continue;
    if (!terms.has(key)) terms.set(key, { academicYear: row.academicYear, season: row.season });
  }
  const orderedTerms = [...terms.values()].sort(compareTerms);
  const perTerm = orderedTerms.map((term) => {
    const inTerm = transcript.filter((row) => row.academicYear === term.academicYear && row.season === term.season);
    const upTo = transcript.filter((row) => row.academicYear && row.season && compareTerms(row, term) <= 0);
    const termRows = [...latestGradedRows(inTerm).values()].map(toCounted).filter((item) => item.counted).map((item) => item.counted);
    const cumulativeRows = [...latestGradedRows(upTo).values()].map(toCounted).filter((item) => item.counted).map((item) => item.counted);
    const termTotals = sumRows(termRows);
    const cumulativeTotals = sumRows(cumulativeRows);
    return {
      academicYear: term.academicYear,
      season: term.season,
      gpa: termTotals.gpa === null ? null : round2(termTotals.gpa),
      hours: termTotals.hours,
      cumulative: cumulativeTotals.gpa === null ? null : round2(cumulativeTotals.gpa)
    };
  }).filter((term) => term.hours > 0);

  return {
    calculated: totals.gpa === null ? null : round2(totals.gpa),
    countedPoints: round2(totals.points),
    countedHours: totals.hours,
    status: statusFor(totals.gpa),
    perTerm,
    counted,
    excluded
  };
}

// Average this term's courses need to keep the cumulative GPA below 3.71.
// Courses being retaken replace their old grade, so the old grade is taken out first.
function probationTarget(counted = [], currentCourses = []) {
  const currentHours = currentCourses.reduce((total, course) => total + Number(course.creditHours || 0), 0);
  if (!currentHours) return null;
  const retaken = new Set(currentCourses.map((course) => normaliseCode(course.courseCode)));
  const base = sumRows(counted.filter((row) => !retaken.has(row.courseCode)));
  const bound = (PROBATION_CUTOFF * (base.hours + currentHours) - base.points) / currentHours;
  let state = 'target';
  if (bound > FAIL_VALUE) state = 'safe';
  else if (bound > 4.0) state = 'anyPass';
  else if (bound <= BEST_GRADE) state = 'unreachable';
  return { currentHours, requiredBelow: round2(bound), state, cutoff: PROBATION_CUTOFF };
}

function honorsProgress(gpa) {
  if (gpa === null || gpa === undefined) return null;
  const gap = Math.max(0, round2(gpa - HONORS_CUTOFF));
  const progress = Math.min(1, Math.max(0, (FAIL_VALUE - gpa) / (FAIL_VALUE - HONORS_CUTOFF)));
  return { cutoff: HONORS_CUTOFF, gap, progress: round2(progress), onTrack: round2(gpa) <= HONORS_CUTOFF };
}

module.exports = {
  BEST_GRADE,
  FAIL_VALUE,
  PROBATION_CUTOFF,
  AT_RISK_FROM,
  HONORS_CUTOFF,
  gradeValue,
  statusFor,
  latestGradedRows,
  calculateGpa,
  probationTarget,
  honorsProgress
};