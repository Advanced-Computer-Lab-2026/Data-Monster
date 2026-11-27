function gradeIsFailed(grade) {
  const value = String(grade || '').trim().toUpperCase();
  if (['F', 'FAIL', 'FAILED'].includes(value)) return true;
  const numeric = Number(value);
  return value !== '' && Number.isFinite(numeric) && numeric < 2;
}

function mandatoryTranscriptCodes(student) {
  return mandatoryTranscriptRecords(student).map((item) => item.courseCode);
}

function mandatoryTranscriptRecords(student) {
  const latestByCode = new Map();
  for (const item of student.transcript || []) {
    const courseCode = String(item.courseCode || '').trim().toUpperCase();
    if (courseCode) latestByCode.set(courseCode, item);
  }
  return [...latestByCode.entries()]
    .filter(([, item]) => item.status === 'unattended' || (item.status === 'completed' && gradeIsFailed(item.grade)))
    .map(([courseCode, item]) => ({ courseCode, status: item.status, grade: item.grade || '', semesterTaken: item.semesterTaken ?? null }));
}

function studentHourAllowance(student) {
  const base = student.currentSemester <= 4 ? 34 : student.currentSemester <= 6 ? 30 : student.currentSemester === 7 ? 28 : 24;
  return student.academicStanding === 'Probation' && Number(student.gpa) >= 3.7
    ? Math.ceil(base * 0.75)
    : base;
}

module.exports = { gradeIsFailed, mandatoryTranscriptCodes, mandatoryTranscriptRecords, studentHourAllowance };
