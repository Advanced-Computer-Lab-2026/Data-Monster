function gradeIsFailed(grade) {
  const value = String(grade || '').trim().toUpperCase();
  if (['F', 'FAIL', 'FAILED'].includes(value)) return true;
  const numeric = Number(value);
  return value !== '' && Number.isFinite(numeric) && numeric < 2;
}

function mandatoryTranscriptCodes(student) {
  const latestByCode = new Map();
  for (const item of student.transcript || []) latestByCode.set(item.courseCode, item);
  return [...latestByCode.entries()]
    .filter(([, item]) => item.status === 'unattended' || (item.status === 'completed' && gradeIsFailed(item.grade)))
    .map(([code]) => code);
}

function studentHourAllowance(student) {
  const base = student.currentSemester <= 4 ? 34 : student.currentSemester <= 6 ? 30 : student.currentSemester === 7 ? 28 : 24;
  return student.academicStanding === 'Probation' && Number(student.gpa) >= 3.7
    ? Math.ceil(base * 0.75)
    : base;
}

module.exports = { gradeIsFailed, mandatoryTranscriptCodes, studentHourAllowance };
