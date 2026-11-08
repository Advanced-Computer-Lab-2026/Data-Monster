import React, { useCallback, useEffect, useRef, useState } from 'react';
import { coordinatorApi } from '../services/api.js';

export default function ExtraHoursFinancialRecords() {
  const [filters, setFilters] = useState({ search: '', from: '', to: '', settlementOption: '', status: '' });
  const [records, setRecords] = useState([]);
  const [selected, setSelected] = useState(null);
  const detailsRef = useRef(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try { const { data } = await coordinatorApi.get('/extra-hours-financial-records', { params: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) }); setRecords(data.records || []); setMessage(''); }
    catch (error) { setMessage(error.response?.data?.message || 'Unable to load financial records.'); }
    finally { setLoading(false); }
  }, [filters]);
  useEffect(() => { const timer = setTimeout(load, filters.search ? 250 : 0); return () => clearTimeout(timer); }, [load]);
  useEffect(() => {
    if (selected) detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [selected]);
  const field = (key, label, options) => <label className="admin-field">{label}{options ? <select value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}><option value="">All</option>{options.map((value) => <option key={value} value={value}>{value}</option>)}</select> : <input type={key === 'from' || key === 'to' ? 'date' : 'search'} value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })} />}</label>;
  return <section className="admin-workspace"><div className="admin-heading"><div><span className="admin-eyebrow">FINANCE</span><h2>Extra-hours financial records</h2><p>Search and filter paid and deferred extra-hours charges.</p></div><button className="admin-secondary" onClick={load} disabled={loading}>Refresh</button></div>
    <div className="admin-card"><div className="admin-form-grid">{field('search', 'Student ID, request ID, or transaction reference')}{field('from', 'Date from')}{field('to', 'Date through')}{field('settlementOption', 'Settlement option', ['wallet', 'gateway', 'deferred'])}{field('status', 'Status', ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded'])}</div></div>
    {message && <div className="admin-message" role="alert">{message}</div>}
    <div className="admin-card"><h3>Records ({records.length})</h3><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Student</th><th>Request</th><th>Amount</th><th>Settlement</th><th>Reference</th><th>Date</th><th>Status</th><th>Details</th></tr></thead><tbody>{records.map((r) => <tr key={r.id}><td>{r.student?.fullName || '—'}<br /><small>{r.student?.studentId || '—'}</small></td><td>{r.requestId}</td><td>EGP {r.amount.toFixed(2)}</td><td>{r.settlementOption}</td><td>{r.reference}</td><td>{r.date ? new Date(r.date).toLocaleString() : '—'}</td><td>{r.status}</td><td><button className="admin-secondary" onClick={async () => { try { setSelected((await coordinatorApi.get(`/extra-hours-financial-records/${r.id}`)).data.record); } catch (e) { setMessage(e.response?.data?.message || 'Unable to load record details.'); } }}>Open</button></td></tr>)}{!records.length && <tr><td colSpan="8">{loading ? 'Loading…' : 'No financial records match these filters.'}</td></tr>}</tbody></table></div></div>
    {selected && <div ref={detailsRef} className="admin-card" style={{ scrollMarginTop: 20 }}><h3>Financial record details</h3><p>{selected.student?.fullName} · {selected.student?.studentId} · Request {selected._id}</p><p>Amount: EGP {Number(selected.extraHours?.amount || 0).toFixed(2)} · Status: {selected.extraHours?.paymentStatus || 'Not settled'}</p><p>Settlement: {selected.extraHours?.settlementOption || '—'} · Reference: {selected.reference || '—'}{selected.extraHours?.nextInstallment ? ` · Installment: ${selected.extraHours.nextInstallment}` : ''}</p><h4>Settlement history</h4>{(selected.extraHours?.history || []).map((h, i) => <p key={i}>{h.status} · {new Date(h.at).toLocaleString()} · {h.reference || '—'}{h.note ? ` · ${h.note}` : ''}</p>)}<button className="admin-secondary" onClick={() => setSelected(null)}>Close</button></div>}
  </section>;
}
