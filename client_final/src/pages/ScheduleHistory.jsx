import React, { useCallback, useEffect, useRef, useState } from 'react';
import { schedulesApi } from '../services/api.js';
import FilterMenu, { ActiveFilterChips } from '../components/FilterMenu.jsx';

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
  const clearFilters = () => {
    setAction(''); setStartDate(''); setEndDate(''); setSearchBy('studentId'); setSearch('');
    const cleared = { action: '', startDate: '', endDate: '', searchBy: 'studentId', search: '' };
    setAppliedFilters(cleared); load(cleared);
  };
  const activeFilterItems = [
    ['search', appliedFilters.searchBy === 'studentId' ? 'Student ID' : appliedFilters.searchBy === 'staffName' ? 'Staff name' : 'Staff email', appliedFilters.search],
    ['action', 'Action', appliedFilters.action], ['startDate', 'From', appliedFilters.startDate], ['endDate', 'To', appliedFilters.endDate]
  ].filter(([, , value]) => value).map(([key, label, value]) => ({ key, label, value, onRemove: () => {
    const next = { ...appliedFilters, [key]: '' };
    if (key === 'search') setSearch(''); if (key === 'action') setAction(''); if (key === 'startDate') setStartDate(''); if (key === 'endDate') setEndDate('');
    setAppliedFilters(next); load(next);
  } }));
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
    <div className="filter-menu-toolbar"><FilterMenu title="Filter schedule history" activeFilters={activeFilterItems} onClear={clearFilters} onApply={applyFilters} disabled={loading}>
      <section className="filter-menu-section"><h3>Search</h3><label className="admin-field">Search by<select value={searchBy} onChange={(event) => setSearchBy(event.target.value)}><option value="studentId">Student ID</option><option value="staffName">Staff member name</option><option value="staffEmail">Staff GUC email</option></select></label><label className="admin-field">Search value<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={searchBy === 'studentId' ? 'Enter student ID' : searchBy === 'staffName' ? 'Enter staff name' : 'Enter staff GUC email'} /></label></section>
      <section className="filter-menu-section"><h3>Activity and dates</h3><label className="admin-field">Action type<select value={action} onChange={(event) => setAction(event.target.value)}><option value="">All actions</option><option value="processed">Processed</option><option value="reopened">Reopened</option></select></label><div className="filter-menu-date-grid"><label className="admin-field">From date<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label><label className="admin-field">To date<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label></div></section>
    </FilterMenu><span className="slot-change-result-count">{history.length} matching activities</span></div>
    <ActiveFilterChips filters={activeFilterItems} />
    <div className="admin-table-wrap schedule-history-table-wrap"><table className="admin-table schedule-history-table"><thead><tr><th>Student</th><th>Activity</th><th>Schedule</th><th>Staff member</th><th>Recorded</th></tr></thead><tbody>
      {history.map((entry) => <tr key={`${entry._id}`}>
        <td data-label="Student"><strong className="schedule-history-student-id">{entry.studentId}</strong></td>
        <td data-label="Activity"><span className={`schedule-history-action is-${entry.action === 'reopened' ? 'reopened' : 'processed'}`}>{entry.action === 'reopened' ? 'Reopened' : 'Processed'}</span></td>
        <td data-label="Schedule"><span className="schedule-history-version">Version {entry.scheduleVersion}</span></td>
        <td data-label="Staff member"><span className="schedule-history-staff"><strong>{entry.staffName || '—'}</strong><small>{entry.staffEmail || '—'}</small><small>{entry.staffRole || '—'}</small></span></td>
        <td data-label="Recorded"><span className="schedule-history-recorded"><strong>{date(entry.occurredAt)}</strong>{entry.reopeningReason && <small><b>Reopening reason</b>{entry.reopeningReason}</small>}</span></td>
      </tr>)}
      {!history.length && <tr className="schedule-history-empty-row"><td colSpan="5">{loading ? 'Loading schedule history…' : appliedFilters.action || appliedFilters.search || appliedFilters.startDate || appliedFilters.endDate ? 'No history entries match these filters.' : 'No advising schedule processing history is recorded.'}</td></tr>}
    </tbody></table></div>
  </section>;
}
