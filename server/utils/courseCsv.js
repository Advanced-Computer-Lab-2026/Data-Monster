const headers = {
  code: ['code', 'coursecode', 'course code'],
  name: ['name', 'coursename', 'course name'],
  creditHours: ['credithours', 'credit hours', 'credits'],
  category: ['category', 'coursetype', 'course type', 'type'],
  faculty: ['faculty'],
  major: ['major'],
  facultyMajor: ['facultymajor', 'faculty/major', 'faculty major'],
  recommendedSemester: ['recommendedsemester', 'recommended semester', 'semester'],
  offeringSeasons: ['offeringseasons', 'offering seasons', 'offeringseason', 'offering season', 'seasons'],
  prerequisiteCodes: ['prerequisitecodes', 'prerequisite codes', 'prerequisites', 'prerequisite']
};

const normalizeHeader = (value) => value.trim().toLowerCase().replace(/[_-]/g, ' ').replace(/\s+/g, ' ');

function parseRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') { cell += '"'; index += 1; }
      else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(cell); cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell); cell = '';
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
    } else cell += char;
  }
  if (quoted) throw new Error('The CSV has an unclosed quoted value.');
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

function parseCourseCsv(text) {
  const rows = parseRows(text.replace(/^\uFEFF/, ''));
  if (rows.length < 2) throw new Error('Add a header row and at least one course row.');
  const normalizedHeaders = rows[0].map(normalizeHeader);
  const columns = {};
  for (const [field, aliases] of Object.entries(headers)) {
    columns[field] = normalizedHeaders.findIndex((header) => aliases.includes(header));
  }
  const required = ['code', 'name', 'creditHours', 'category', 'recommendedSemester', 'offeringSeasons'];
  for (const field of required) {
    if (columns[field] < 0) throw new Error(`Missing required CSV column: ${field}.`);
  }
  if (columns.faculty < 0 && columns.facultyMajor < 0) throw new Error('Add a Faculty column (or a Faculty/Major column).');
  if (columns.major < 0 && columns.facultyMajor < 0) throw new Error('Add a Major column (or a Faculty/Major column).');

  const seen = new Set();
  const courses = [];
  const errors = [];
  const cell = (row, field) => columns[field] < 0 ? '' : String(row[columns[field]] ?? '').trim();
  rows.slice(1).forEach((row, index) => {
    const rowNumber = index + 2;
    const value = (field) => cell(row, field);
    const splitList = (raw) => raw.split(/[;|]/).map((item) => item.trim()).filter(Boolean);
    let faculty = value('faculty');
    let major = value('major');
    if (columns.facultyMajor >= 0 && (!faculty || !major)) {
      const pair = value('facultyMajor').split(/[/:]/).map((part) => part.trim()).filter(Boolean);
      faculty ||= pair[0] || '';
      major ||= pair[1] || pair[0] || '';
    }
    const code = value('code').toUpperCase();
    const category = value('category').toLowerCase();
    const creditHours = Number(value('creditHours'));
    const recommendedSemester = Number(value('recommendedSemester'));
    const offeringSeasons = splitList(value('offeringSeasons')).map((season) => season[0]?.toUpperCase() + season.slice(1).toLowerCase());
    const rowErrors = [];
    if (row.length !== normalizedHeaders.length) rowErrors.push(`expected ${normalizedHeaders.length} columns but found ${row.length}`);
    for (const field of ['code', 'name', 'category', 'recommendedSemester', 'offeringSeasons']) {
      if (!value(field)) rowErrors.push(`${field} is required`);
    }
    if (!value('creditHours')) rowErrors.push('credit hours is required');
    if (!faculty || !major) rowErrors.push('faculty and major are required');
    if (!Number.isFinite(creditHours) || creditHours < 0) rowErrors.push('credit hours must be a non-negative number');
    if (!Number.isInteger(recommendedSemester) || recommendedSemester < 1 || recommendedSemester > 10) rowErrors.push('recommended semester must be from 1 to 10');
    if (!['core', 'elective', 'huma'].includes(category)) rowErrors.push('course type must be core, elective or huma');
    if (!offeringSeasons.length || offeringSeasons.some((season) => !['Winter', 'Spring', 'Summer'].includes(season))) rowErrors.push('offering season must include Winter, Spring or Summer (separate multiple seasons with semicolons)');
    if (code && seen.has(code)) rowErrors.push(`course code ${code} appears more than once in the file`);
    if (code) seen.add(code);
    if (rowErrors.length) errors.push({ row: rowNumber, code, errors: rowErrors });
    else courses.push({
      code, name: value('name'), creditHours, category, faculty: faculty.toUpperCase(), major: major.toUpperCase(),
      recommendedSemester, offeringSeasons,
      prerequisiteCodes: splitList(value('prerequisiteCodes')).map((item) => item.toUpperCase())
    });
  });
  return { courses, errors };
}

module.exports = { parseCourseCsv };
