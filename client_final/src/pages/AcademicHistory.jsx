import React, { useCallback, useEffect, useState } from 'react';
import api from '../services/api.js';

export default function AcademicHistory({ studentId, onBack }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const response = await api.get(`/students/${studentId}/history`);
      setData(response.data);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to load academic history.');
    } finally {
      setBusy(false);
    }
  }, [studentId]);

  useEffect(() => { load(); }, [load]);

  if (busy) return <div className="admin-card"><p>Loading academic history...</p></div>;
  if (message) return <div className="admin-card"><p>{message}</p><button onClick={onBack}>Back</button></div>;
  if (!data) return <div className="admin-card"><p>No data found.</p><button onClick={onBack}>Back</button></div>;

  return (
    <div className="academic-history">
      <div className="admin-card-title">
        <div>
          <span className="admin-eyebrow">ACADEMIC TRANSCRIPT</span>
          <h3>{data.student.fullName}</h3>
        </div>
        <button className="admin-close" onClick={onBack}>×</button>
      </div>

      <div className="history-header">
        <div className="admin-card">
          <div className="stat-grid">
            <div><span className="stat-label">Major</span><strong className="stat-value">{data.student.major}</strong></div>
            <div><span className="stat-label">GPA</span><strong className="stat-value">{data.student.gpa || 'N/A'}</strong></div>
            <div><span className="stat-label">Current Semester</span><strong className="stat-value">{data.student.currentSemester}</strong></div>
            <div><span className="stat-label">Completed Hours</span><strong className="stat-value">{data.student.completedHours}</strong></div>
            <div><span className="stat-label">Assigned Advisor</span><strong className="stat-value">{data.student.assignedAdvisor || 'None'}</strong></div>
          </div>
        </div>
      </div>

      <div className="history-sections">
        <section className="history-section">
          <h4>Completed Courses</h4>
          <table className="admin-table">
            <thead><tr><th>Code</th><th>Course Name</th><th>Grade</th><th>Hours</th></tr></thead>
            <tbody>
              {data.completed.map((c, i) => (
                <tr key={i}><td>{c.courseCode}</td><td>{c.name}</td><td>{c.grade || '-'}</td><td>{c.creditHours}</td></tr>
              ))}
              {data.completed.length === 0 && <tr><td colSpan="4" className="text-center">No courses completed yet.</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="history-section">
          <h4>Current Courses</h4>
          <table className="admin-table">
            <thead><tr><th>Code</th><th>Course Name</th><th>Hours</th></tr></thead>
            <tbody>
              {data.current.map((c, i) => (
                <tr key={i}><td>{c.courseCode}</td><td>{c.name}</td><td>{c.creditHours}</td></tr>
              ))}
              {data.current.length === 0 && <tr><td colSpan="3" className="text-center">No courses currently enrolled.</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="history-section">
          <h4>Remaining Courses</h4>
          <table className="admin-table">
            <thead><tr><th>Code</th><th>Course Name</th><th>Hours</th><th>Prerequisites</th><th>Season</th></tr></thead>
            <tbody>
              {data.remaining.map((c, i) => (
                <tr key={i}>
                  <td>{c.code}</td>
                  <td>{c.name}</td>
                  <td>{c.creditHours}</td>
                  <td>{c.prerequisites.join(', ') || 'None'}</td>
                  <td>{c.offeringSeason}</td>
                </tr>
              ))}
              {data.remaining.length === 0 && <tr><td colSpan="5" className="text-center">All requirements fulfilled!</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="history-section">
          <h4>Mandatory Course Candidates</h4>
          <table className="admin-table">
            <thead><tr><th>Code</th><th>Course Name</th><th>Hours</th></tr></thead>
            <tbody>
              {data.mandatoryCandidates.map((c, i) => (
                <tr key={i}>
                  <td>{c.code}</td>
                  <td>{c.name}</td>
                  <td>{c.creditHours}</td>
                </tr>
              ))}
              {data.mandatoryCandidates.length === 0 && <tr><td colSpan="3" className="text-center">No mandatory course candidates found.</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
