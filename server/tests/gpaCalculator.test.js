const test = require('node:test');
const assert = require('node:assert/strict');
const { gradeValue, statusFor, calculateGpa, probationTarget, honorsProgress } = require('../utils/gpaCalculator');

const credit = new Map([['CSEN 401', 6], ['CSEN 403', 4], ['MATH 401', 6], ['DMET 402', 4], ['CSEN 404', 6], ['ENGD 301', 4], ['CSEN 301', 6]]);
const row = (courseCode, grade, academicYear, season, extra = {}) => ({ courseCode, grade, academicYear, season, attempt: 'regular', status: 'completed', ...extra });

test('grades read on the German scale; F, U and missing grades are 5.0', () => {
  assert.equal(gradeValue('0.7'), 0.7);
  assert.equal(gradeValue('3.7'), 3.7);
  assert.equal(gradeValue('F'), 5);
  assert.equal(gradeValue('U'), 5);
  assert.equal(gradeValue(''), 5);
  assert.equal(gradeValue(undefined), 5);
  assert.equal(gradeValue('0'), null);
  assert.equal(gradeValue('A+'), null);
});

test('status bands: probation 3.71+, at risk 3.50-3.70, honors 0.9 or better', () => {
  assert.equal(statusFor(3.71).key, 'probation');
  assert.equal(statusFor(3.7).key, 'atRisk');
  assert.equal(statusFor(3.5).key, 'atRisk');
  assert.equal(statusFor(3.49).key, 'good');
  assert.equal(statusFor(0.9).key, 'honors');
  assert.equal(statusFor(0.91).key, 'good');
  assert.equal(statusFor(null).key, 'none');
});

test('credit-hour weighted cumulative GPA with per-term GPA', () => {
  const transcript = [
    row('CSEN 401', '3.7', '2025/2026', 'Spring'),
    row('MATH 401', 'F', '2025/2026', 'Spring'),
    row('CSEN 403', '2.0', '2025/2026', 'Winter')
  ];
  const result = calculateGpa(transcript, credit);
  // (3.7*6 + 5*6 + 2.0*4) / 16 = 60.2 / 16 = 3.7625
  assert.equal(result.calculated, 3.76);
  assert.equal(result.countedHours, 16);
  assert.equal(result.status.key, 'probation');
  assert.deepEqual(result.perTerm.map((term) => [term.season, term.gpa, term.cumulative]), [['Winter', 2, 2], ['Spring', 4.35, 3.76]]);
});

test('only the latest attempt counts; unattended and current rows are skipped', () => {
  const transcript = [
    row('MATH 401', 'F', '2025/2026', 'Winter'),
    row('MATH 401', '3.0', '2025/2026', 'Winter', { attempt: 'firstMakeup' }),
    row('CSEN 401', 'F', '2025/2026', 'Winter'),
    row('CSEN 401', '', '2025/2026', 'Spring', { status: 'unattended' }),
    row('CSEN 301', '', '2026/2027', 'Winter', { status: 'current' })
  ];
  const result = calculateGpa(transcript, credit);
  // MATH 401 makeup 3.0 replaces the F; CSEN 401's earlier F still counts; CSEN 301 is not graded yet.
  assert.equal(result.countedHours, 12);
  assert.equal(result.calculated, 4);
});

test('unreadable grades and unknown courses are left out and listed', () => {
  const result = calculateGpa([row('CSEN 401', '2.0', '2025/2026', 'Winter'), row('TEST 108', '2.0', '2025/2026', 'Winter'), row('CSEN 403', 'A', '2025/2026', 'Winter')], credit);
  assert.equal(result.calculated, 2);
  assert.equal(result.excluded.length, 2);
});

test('probation target: average this term must stay below the bound; retakes replace the old grade', () => {
  // 60 hours at 3.62 = 217.2 points; 30 hours this term -> (3.71*90 - 217.2) / 30 = 3.89
  const counted = [{ courseCode: 'X', value: 3.62, creditHours: 60 }];
  const target = probationTarget(counted, [{ courseCode: 'A', creditHours: 30 }]);
  assert.equal(target.requiredBelow, 3.89);
  assert.equal(target.state, 'target');
  const retake = probationTarget([{ courseCode: 'MATH 401', value: 5, creditHours: 6 }, { courseCode: 'Y', value: 3, creditHours: 6 }], [{ courseCode: 'MATH 401', creditHours: 6 }]);
  // Without the old F: (3.71*12 - 18) / 6 = 4.42 -> any pass is enough
  assert.equal(retake.state, 'anyPass');
  assert.equal(probationTarget(counted, []), null);
});

test('honors progress toward 0.9', () => {
  assert.deepEqual(honorsProgress(3.62), { cutoff: 0.9, gap: 2.72, progress: 0.34, onTrack: false });
  assert.equal(honorsProgress(0.86).onTrack, true);
  assert.equal(honorsProgress(null), null);
});