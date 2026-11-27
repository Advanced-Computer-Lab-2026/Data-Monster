const canonicalRoles = {
  normalstudent: 'normalStudent',
  advisingstudent: 'advisingStudent',
  advisor: 'advisor',
  coordinator: 'coordinator',
  admin: 'administrator',
  administrator: 'administrator'
};

const normalizeRole = (role) => canonicalRoles[String(role || '').trim().toLowerCase()] || String(role || '').trim();

module.exports = { normalizeRole };
