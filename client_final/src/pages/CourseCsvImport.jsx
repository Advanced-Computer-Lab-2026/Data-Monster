import React, { useState } from 'react';
import { adminApi } from '../services/api.js';

const template = 'code,name,creditHours,category,faculty,major,recommendedSemester,offeringSeasons,prerequisiteCodes\nCSEN 101,Introduction to Computing,4,core,MET,CS,1,"Winter;Spring",\n';

export default function CourseCsvImport() {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState([]);

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([template], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'course-import-template.csv'; link.click(); URL.revokeObjectURL(url);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!file) { setMessage('Choose a CSV file to import.'); return; }
    setBusy(true); setMessage(''); setErrors([]);
    try {
      const csv = await file.text();
      const response = await adminApi.post('/courses/import', csv, { headers: { 'Content-Type': 'text/csv' } });
      setMessage(`${response.data.message} ${response.data.created} created; ${response.data.updated} updated.`);
      setFile(null); event.target.reset();
    } catch (error) {
      setMessage(error.response?.data?.message || 'Unable to import the CSV file.');
      setErrors(error.response?.data?.errors || []);
    } finally { setBusy(false); }
  };

  return <div className="admin-columns admin-import-columns"><form className="admin-card admin-form" onSubmit={submit}><h3>Import courses from CSV</h3><p>New course codes are created. Existing codes are updated without creating duplicates.</p><button type="button" className="admin-secondary admin-template" onClick={downloadTemplate}>Download CSV template</button><label className="admin-field">CSV file<input type="file" accept=".csv,text/csv" onChange={(event) => setFile(event.target.files?.[0] || null)} /></label>{file && <p className="admin-file-name">Selected: {file.name}</p>}<div className="admin-import-note"><strong>Required columns</strong><span>code, name, creditHours, category, faculty, major, recommendedSemester, offeringSeasons</span><span>Use core, elective or huma for category. Separate multiple seasons and prerequisites with semicolons.</span></div><button className="admin-primary" disabled={busy || !file}>{busy ? 'Importing…' : 'Validate and import'}</button></form><div className="admin-card"><h3>Import result</h3>{message ? <p role="status">{message}</p> : <p>Choose a file to see its validation result here.</p>}{errors.length > 0 && <div className="admin-import-errors"><strong>Fix these rows and upload again</strong>{errors.map((item) => <article key={item.row}><b>Row {item.row}{item.code ? ` · ${item.code}` : ''}</b><span>{item.errors.join('; ')}</span></article>)}</div>}</div></div>;
}
