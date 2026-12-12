import { useEffect, useState } from 'react';
import { studentsApi } from '../services/api.js';

// Loads one student's GPA report. Pass 'me' for the signed-in student.
// Returns { data, loading, error }; data is null until it loads or when it fails.
export function useStudentGpa(studentKey) {
  const [state, setState] = useState({ key: null, data: null, error: '' });
  useEffect(() => {
    if (!studentKey) return undefined;
    let active = true;
    const route = studentKey === 'me' ? '/me/gpa' : `/${encodeURIComponent(studentKey)}/gpa`;
    studentsApi.get(route)
      .then(({ data }) => { if (active) setState({ key: studentKey, data: data.gpa, error: '' }); })
      .catch((error) => { if (active) setState({ key: studentKey, data: null, error: error.response?.data?.message || 'Unable to calculate the GPA.' }); });
    return () => { active = false; };
  }, [studentKey]);
  const current = Boolean(studentKey) && state.key === studentKey;
  return { data: current ? state.data : null, loading: Boolean(studentKey) && !current, error: current ? state.error : '' };
}

// Loads the calculated GPA of every student the signed-in staff member may see.
// Returns a Map keyed by both the record id and the student ID.
export function useGpaOverview(enabled = true) {
  const [overview, setOverview] = useState(new Map());
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    studentsApi.get('/gpa-overview')
      .then(({ data }) => {
        if (!active) return;
        const map = new Map();
        for (const item of data.students || []) {
          map.set(String(item.id), item);
          if (item.studentId) map.set(String(item.studentId), item);
        }
        setOverview(map);
      })
      .catch(() => { if (active) setOverview(new Map()); });
    return () => { active = false; };
  }, [enabled]);
  return overview;
}