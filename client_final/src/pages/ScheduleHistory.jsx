import React, { useCallback, useEffect, useRef, useState } from 'react';
import { schedulesApi } from '../services/api.js';

const date = (value) => value ? new Date(value).toLocaleString() : '—';
const localDate = (value) => {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
};
export default function ScheduleHistory() {
  const [history, setHistory] = useState([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [action, setAction] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchBy, setSearchBy] = useState('studentId');
  const [search, setSearch] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({ action: '', startDate: '', endDate: '', searchBy: 'studentId', search: '' });
  const requestId = useRef(0);
  const load = useCallback(async (filters) => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setMessage('Loading schedule history…');
    try {
      const { data } = await schedulesApi.get('/history');
      if (currentRequest !== requestId.current) return;
      const searchText = (filters.search || '').trim().toLocaleLowerCase();
      const filteredHistory = (data.history || []).filter((entry) => {
        const entryDate = localDate(entry.occurredAt);
        const matchesSearch = !searchText || String(entry[filters.searchBy] || '').toLocaleLowerCase().includes(searchText);
        return (!filters.action || entry.action === filters.action)
          && (!filters.startDate || entryDate >= filters.startDate)
          && (!filters.endDate || entryDate <= filters.endDate)
          && matchesSearch;
      });
      setHistory(filteredHistory);
      setMessage(`${filteredHistory.length} matching schedule ${filteredHistory.length === 1 ? 'activity' : 'activities'}.`);
    }
    catch (error) {
      if (currentRequest === requestId.current) setMessage(error.response?.data?.message || 'Unable to load schedule history.');
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, []);
  useEffect(() => { load({ action: '', startDate: '', endDate: '', searchBy: 'studentId', search: '' }); }, [load]);
  const applyFilters = () => {
    const filters = { action, startDate, endDate, searchBy, search };
    setAppliedFilters(filters);
    load(filters);
  };
  const exportHistory = async () => {
    const XLSX = await import('xlsx');
    const columns = [
      ['Student ID', 'studentId'], ['Action', 'action'], ['Schedule version', 'scheduleVersion'],
      ['Staff name', 'staffName'], ['Staff GUC email', 'staffEmail'], ['Staff role', 'staffRole'],
      ['Date and time', 'occurredAt'], ['Reopening reason', 'reopeningReason']
    ];
    const rows = [
      columns.map(([label]) => label),
      ...history.map((entry) => columns.map(([, key]) => (key === 'occurredAt' ? date(entry[key]) : entry[key] ?? '').toString().replace(/[\r\n]+/g, ' ')))
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    worksheet['!cols'] = columns.map((_, columnIndex) => ({ wch: Math.min(255, Math.max(12, ...rows.map((row) => String(row[columnIndex] ?? '').length + 2)) ) }));
    worksheet['!rows'] = rows.map((row) => ({ hpt: Math.max(20, ...row.map((value) => Math.ceil(String(value ?? '').length / 255) * 15)) }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Schedule Activity');
    XLSX.writeFile(workbook, `schedule-activity-history-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };
  return <section className="admin-workspace">
    <div className="admin-heading"><div><span className="admin-eyebrow">AUDIT HISTORY</span><h2>Advising schedule history</h2><p>Automatically recorded processing and reopening actions for advising students.</p></div><div className="directory-actions"><button className="admin-secondary" disabled={loading || !history.length} onClick={exportHistory}>Export displayed history</button><button className="admin-secondary" disabled={loading} onClick={() => load(appliedFilters)}>Refresh</button></div></div>
    {message && <div className="admin-message" role="status" aria-live="polite">{message}</div>}
    <div className="admin-card schedule-history-filters">
      <label className="admin-field">Search by<select value={searchBy} onChange={(event) => setSearchBy(event.target.value)}><option value="studentId">Student ID</option><option value="staffName">Staff member name</option><option value="staffEmail">Staff GUC email</option></select></label>
      <label className="admin-field">Search value<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={searchBy === 'studentId' ? 'Enter student ID' : searchBy === 'staffName' ? 'Enter staff name' : 'Enter staff GUC email'} /></label>
      <label className="admin-field">Action type<select value={action} onChange={(event) => setAction(event.target.value)}><option value="">All actions</option><option value="processed">Processed</option><option value="reopened">Reopened</option></select></label>
      <label className="admin-field">From date<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
      <label className="admin-field">To date<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
      <button className="admin-primary" type="button" disabled={loading} onClick={applyFilters}>{loading ? 'Applying…' : 'Apply filters'}</button>
    </div>
    <div className="admin-card admin-table-wrap"><table className="admin-table"><thead><tr><th>Student ID</th><th>Action</th><th>Schedule version</th><th>Staff member</th><th>Role</th><th>Date and time</th><th>Reopening reason</th></tr></thead><tbody>
      {history.map((entry) => <tr key={`${entry._id}`}><td>{entry.studentId}</td><td>{entry.action}</td><td>{entry.scheduleVersion}</td><td>{entry.staffName}<br />{entry.staffEmail}</td><td>{entry.staffRole}</td><td>{date(entry.occurredAt)}</td><td>{entry.reopeningReason || '—'}</td></tr>)}
      {!history.length && <tr><td colSpan="7">No advising schedule processing history is recorded.</td></tr>}
    </tbody></table></div>
  </section>;
}
