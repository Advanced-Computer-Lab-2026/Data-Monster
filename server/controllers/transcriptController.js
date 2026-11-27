const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const { SimplePdf, PAGE_H } = require('../utils/simplePdf');

const SEASONS = ['Winter', 'Spring', 'Summer'];
const ATTEMPT_LABELS = { regular: 'Regular', firstMakeup: 'First makeup', secondMakeup: 'Second makeup' };
const ATTEMPT_ORDER = ['regular', 'firstMakeup', 'secondMakeup'];
const YEAR_FORMAT = /^\d{4}\/\d{4}$/;

// Req 55/56: students may view their own transcript; advisors may view their
// assigned advising students; coordinators may view student transcripts.
async function loadAuthorizedStudent(req, res) {
  const { studentId } = req.params;
  const filter = mongoose.isValidObjectId(studentId) ? { _id: studentId } : { studentId };
  const student = await User.findOne({ ...filter, role: { $in: ['normalStudent', 'advisingStudent'] } }).lean();
  if (!student) { res.status(404).json({ message: 'Student not found' }); return null; }

  const user = req.user;
  const allowed =
    (['normalStudent', 'advisingStudent'].includes(user.role) && String(user._id) === String(student._id)) ||
    (user.role === 'advisor' && student.role === 'advisingStudent' && student.assignedAdvisorEmail === user.email) ||
    user.role === 'coordinator';
  if (!allowed) { res.status(403).json({ message: 'You are not authorized to view this transcript' }); return null; }
  return student;
}

const attendedYears = (student) => [...new Set((student.transcript || []).map((t) => t.academicYear).filter(Boolean))].sort().reverse();

async function buildTranscript(student, requestedYear) {
  const years = attendedYears(student);
  if (!years.length) return { error: { status: 404, message: 'No transcript records are available for this student yet' }, years };
  const academicYear = requestedYear || years[0];
  if (!YEAR_FORMAT.test(academicYear)) return { error: { status: 400, message: 'academicYear must look like 2024/2025' }, years };
  if (!years.includes(academicYear)) return { error: { status: 404, message: `${student.fullName} did not attend academic year ${academicYear}` }, years };

  const rows = student.transcript.filter((t) => t.academicYear === academicYear);
  const courses = await Course.find({ code: { $in: rows.map((r) => r.courseCode) } }).select('code name creditHours').lean();
  const byCode = new Map(courses.map((c) => [c.code, c]));

  const seasons = SEASONS.map((season) => ({
    season,
    results: rows
      .filter((r) => r.season === season)
      .map((r) => ({
        courseCode: r.courseCode,
        courseName: byCode.get(r.courseCode)?.name || 'Unknown Course',
        creditHours: byCode.get(r.courseCode)?.creditHours || 0,
        attempt: r.attempt || 'regular',
        attemptLabel: ATTEMPT_LABELS[r.attempt || 'regular'],
        grade: r.grade || '-',
        status: r.status
      }))
      .sort((a, b) => a.courseCode.localeCompare(b.courseCode) || ATTEMPT_ORDER.indexOf(a.attempt) - ATTEMPT_ORDER.indexOf(b.attempt))
  })).filter((s) => s.results.length);

  return {
    academicYears: years,
    transcript: {
      academicYear,
      student: { id: student._id, studentId: student.studentId, fullName: student.fullName, faculty: student.faculty || 'MET', major: student.major, currentSemester: student.currentSemester },
      seasons
    }
  };
}

exports.getTranscript = async (req, res) => {
  try {
    const student = await loadAuthorizedStudent(req, res);
    if (!student) return;
    const result = await buildTranscript(student, req.query.academicYear?.trim());
    if (result.error) return res.status(result.error.status).json({ message: result.error.message, academicYears: result.years });
    res.json({ academicYears: result.academicYears, ...result.transcript });
  } catch (error) {
    console.error('Transcript error:', error.message);
    res.status(500).json({ message: 'Unable to retrieve the transcript' });
  }
};

function renderPdf({ academicYear, student, seasons }) {
  const pdf = new SimplePdf();
  const LEFT = 50; const RIGHT = 545; const BOTTOM = PAGE_H - 60;
  const cols = { code: LEFT, name: LEFT + 75, hours: LEFT + 290, attempt: LEFT + 345, grade: LEFT + 440 };
  let y = 60;
  const ensure = (needed) => { if (y + needed > BOTTOM) { pdf.addPage(); y = 60; } };
  const fit = (value, max) => (String(value).length > max ? `${String(value).slice(0, max - 3)}...` : String(value));

  pdf.text(LEFT, y, 'German University in Cairo', { size: 11 }); y += 20;
  pdf.text(LEFT, y, 'Academic Transcript', { size: 20, bold: true }); y += 26;
  pdf.text(LEFT, y, `Academic year ${academicYear}`, { size: 12, bold: true }); y += 22;
  for (const [label, value] of [['Student', student.fullName], ['Student ID', student.studentId], ['Faculty / major', `${student.faculty} / ${student.major || 'N/A'}`], ['Current semester', student.currentSemester ?? 'N/A']]) {
    pdf.text(LEFT, y, `${label}:`, { size: 10, bold: true });
    pdf.text(LEFT + 110, y, value, { size: 10 });
    y += 15;
  }
  y += 8;

  let totalHours = 0;
  for (const { season, results } of seasons) {
    ensure(70);
    pdf.text(LEFT, y, `${season} semester`, { size: 13, bold: true }); y += 8;
    pdf.line(LEFT, y, RIGHT, y, { width: 1 }); y += 14;
    for (const [key, label] of [['code', 'Code'], ['name', 'Course'], ['hours', 'Credit hrs'], ['attempt', 'Result type'], ['grade', 'Grade']]) pdf.text(cols[key], y, label, { size: 9, bold: true });
    y += 5; pdf.line(LEFT, y, RIGHT, y); y += 12;
    for (const row of results) {
      ensure(16);
      pdf.text(cols.code, y, row.courseCode, { size: 9 });
      pdf.text(cols.name, y, fit(row.courseName, 40), { size: 9 });
      pdf.text(cols.hours, y, row.creditHours, { size: 9 });
      pdf.text(cols.attempt, y, row.attemptLabel, { size: 9 });
      pdf.text(cols.grade, y, row.grade, { size: 9, bold: true });
      if (row.attempt === 'regular') totalHours += row.creditHours;
      y += 15;
    }
    y += 12;
  }

  ensure(30);
  pdf.line(LEFT, y, RIGHT, y); y += 15;
  pdf.text(LEFT, y, `Credit hours registered in ${academicYear} (regular attempts): ${totalHours}`, { size: 10, bold: true });

  const generated = new Date().toISOString().slice(0, 10);
  for (let p = 0; p < pdf.pageCount; p += 1) {
    pdf.text(LEFT, PAGE_H - 30, `Generated on ${generated}`, { size: 8, page: p });
    pdf.text(RIGHT - 50, PAGE_H - 30, `Page ${p + 1} of ${pdf.pageCount}`, { size: 8, page: p });
  }
  return pdf.toBuffer();
}

exports.downloadTranscriptPdf = async (req, res) => {
  try {
    const student = await loadAuthorizedStudent(req, res);
    if (!student) return;
    const result = await buildTranscript(student, req.query.academicYear?.trim());
    if (result.error) return res.status(result.error.status).json({ message: result.error.message });
    const { transcript } = result;
    const safe = (value) => String(value).replace(/[^A-Za-z0-9-]+/g, '-');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="transcript-${safe(student.studentId)}-${safe(transcript.academicYear)}.pdf"`);
    res.send(renderPdf(transcript));
  } catch (error) {
    console.error('Transcript PDF error:', error.message);
    res.status(500).json({ message: 'Unable to generate the transcript PDF' });
  }
};

// Students an advisor (own assigned) or coordinator (all) can pick from.
exports.listAdvisingRoster = async (req, res) => {
  try {
    const filter = { role: 'advisingStudent', isActive: true };
    if (req.user.role === 'advisor') filter.assignedAdvisorEmail = req.user.email;
    const students = await User.find(filter).select('fullName studentId').sort({ studentId: 1 }).lean();
    res.json({ students: students.map((s) => ({ id: s._id, studentId: s.studentId, fullName: s.fullName })) });
  } catch {
    res.status(500).json({ message: 'Unable to load students' });
  }
};

exports.renderPdf = renderPdf; // exported for local testing
