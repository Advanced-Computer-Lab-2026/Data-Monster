import React from 'react';
import GpaBadge from './GpaBadge.jsx';
import { formatGpa, PROBATION_CUTOFF } from '../utils/gpa.js';
import './Gpa.css';

const Y_TOP = 16;
const Y_BOTTOM = 144;
// Lower is better, so the best grade sits at the top. The axis zooms to the student's range.
function yScale(values) {
  const low = Math.max(0.7, Math.floor((Math.min(...values, PROBATION_CUTOFF) - 0.5) * 2) / 2);
  const high = Math.min(5, Math.ceil((Math.max(...values, PROBATION_CUTOFF) + 0.3) * 2) / 2);
  const yFor = (value) => Y_TOP + ((Math.min(high, Math.max(low, value)) - low) / (high - low || 1)) * (Y_BOTTOM - Y_TOP);
  const ticks = [low, (low + high) / 2, high];
  return { yFor, ticks };
}

function headerBadgeText(gpa) {
  const key = gpa.status?.key;
  if (key === 'atRisk') return `At risk · ${formatGpa(PROBATION_CUTOFF - gpa.calculated)} from probation`;
  if (key === 'probation') return 'Probation warning';
  if (key === 'honors') return 'On track for honors';
  if (key === 'good') return 'Good standing';
  return 'No GPA yet';
}

function ProbationTarget({ target, isStudent }) {
  const who = isStudent ? 'your' : 'the student\'s';
  if (!target) {
    return <div className="gpa-target is-calm"><div className="gpa-target-label">PROBATION TARGET</div><p>No current-term courses are recorded yet.</p><small>The target appears once this term's courses are registered.</small></div>;
  }
  const hours = `${target.currentHours} credit hours this term`;
  const content = {
    target: { tone: 'is-amber', text: `Average better than ${formatGpa(target.requiredBelow)} across ${who} ${hours} to stay below ${formatGpa(target.cutoff)}.` },
    anyPass: { tone: 'is-calm', text: `Passing grades (4.0 or better) across ${who} ${hours} keep the GPA below ${formatGpa(target.cutoff)}.` },
    safe: { tone: 'is-calm', text: `This term's grades cannot take the GPA to ${formatGpa(target.cutoff)}.` },
    unreachable: { tone: 'is-red', text: `Even top grades across ${who} ${hours} cannot bring the GPA below ${formatGpa(target.cutoff)} yet.` }
  }[target.state] || { tone: 'is-calm', text: '' };
  return <div className={`gpa-target ${content.tone}`}>
    <div className="gpa-target-label">PROBATION TARGET</div>
    <p>{content.text}</p>
    <small>Advisory only. The coordinator sets academic standing.</small>
  </div>;
}

function HonorsTracker({ honors, calculated }) {
  if (!honors) return <div className="gpa-target is-teal"><div className="gpa-target-label">HONORS TRACKER</div><p>Honors progress appears once graded courses are recorded.</p></div>;
  return <div className="gpa-target is-teal">
    <div className="gpa-target-label">HONORS TRACKER</div>
    <p>{honors.onTrack ? 'On track for honors (0.9 or better).' : `${formatGpa(honors.gap)} points from the honors line (0.9 or better)`}</p>
    <div className="gpa-meter" role="img" aria-label={`${Math.round(honors.progress * 100)} percent of the way from 5.0 to 0.9`}><span style={{ width: `${Math.round(honors.progress * 100)}%` }} /></div>
    <div className="gpa-meter-scale"><span>5.0</span><span>Now: {formatGpa(calculated)}</span><span>Honors 0.9</span></div>
  </div>;
}

function TrendChart({ perTerm }) {
  const points = perTerm.filter((term) => term.gpa !== null);
  if (!points.length) return <p className="gpa-excluded">No graded terms yet.</p>;
  const { yFor, ticks } = yScale(points.flatMap((term) => [term.gpa, term.cumulative]));
  const left = 56;
  const right = 640;
  const xFor = (index) => (points.length === 1 ? (left + right) / 2 : left + 30 + (index * (right - left - 60)) / (points.length - 1));
  const termLine = points.map((term, index) => `${xFor(index)},${yFor(term.gpa)}`).join(' ');
  const cumulativeLine = points.map((term, index) => `${xFor(index)},${yFor(term.cumulative)}`).join(' ');
  const label = points.map((term) => `${term.season} ${term.academicYear}: term ${formatGpa(term.gpa)}, cumulative ${formatGpa(term.cumulative)}`).join('; ');
  const probationY = yFor(PROBATION_CUTOFF);
  return <>
    <svg viewBox="0 0 680 172" role="img" aria-label={`GPA by term. ${label}. Probation line at 3.71; lower is better.`}>
      <g fontFamily="inherit" fontSize="11" fill="#64758A">
        {ticks.map((value) => <text key={`tick-${value}`} x="0" y={yFor(value) + 4}>{value.toFixed(1)}</text>)}
        {points.map((term, index) => <text key={`label-${term.academicYear}-${term.season}`} x={xFor(index)} y="168" textAnchor="middle">{`${term.season} ${term.academicYear.replace(/^20(\d\d)\/20(\d\d)$/, '$1/$2')}`}</text>)}
      </g>
      {ticks.map((value) => <line key={value} x1={left - 16} y1={yFor(value)} x2={right + 20} y2={yFor(value)} stroke="#EDF2F7" />)}
      <line x1={left - 16} y1={probationY} x2={right + 20} y2={probationY} stroke="#B42318" strokeDasharray="5 4" />
      <text x={left - 14} y={probationY - 6} fontSize="11" fill="#B42318">Probation 3.71</text>
      {points.length > 1 && <polyline points={termLine} fill="none" stroke="#087EAB" strokeWidth="2.5" />}
      {points.length > 1 && <polyline points={cumulativeLine} fill="none" stroke="#142D4E" strokeWidth="2" strokeDasharray="2 3" />}
      {points.map((term, index) => <g key={`point-${term.academicYear}-${term.season}`}>
        <circle cx={xFor(index)} cy={yFor(term.gpa)} r="5" fill="#087EAB" />
        <circle cx={xFor(index)} cy={yFor(term.cumulative)} r="4" fill="#142D4E" />
        <text x={xFor(index)} y={yFor(term.gpa) + (term.gpa > term.cumulative ? 18 : -10)} textAnchor="middle" fontSize="12" fontWeight="700" fill="#087EAB">{formatGpa(term.gpa)}</text>
      </g>)}
    </svg>
    <div className="gpa-trend-legend"><span><i style={{ background: '#087EAB' }} />Term GPA</span><span><i style={{ background: '#142D4E' }} />Cumulative GPA</span><span>Lower is better</span></div>
  </>;
}

// GPA summary card shown at the top of the Transcript page.
export default function GpaSummaryCard({ gpa, loading, error, isStudent = true }) {
  if (loading) return <section className="gpa-summary-card" aria-label="GPA summary"><p className="gpa-excluded" role="status">Calculating GPA…</p></section>;
  if (error || !gpa) return error ? <section className="gpa-summary-card" aria-label="GPA summary"><p className="gpa-excluded" role="status">{error}</p></section> : null;
  const current = gpa.currentTerm || {};
  return <section className="gpa-summary-card" aria-label="GPA summary">
    <div className="gpa-summary-heading">
      <div><h3>GPA summary</h3><p>German scale: 0.7 is the best grade and 4.0 the lowest pass. Only the latest attempt of each course counts.</p></div>
      <GpaBadge status={gpa.status} always large>{headerBadgeText(gpa)}</GpaBadge>
    </div>
    <div className="gpa-tiles">
      <div className="gpa-tile is-primary"><span>Calculated GPA</span><strong>{formatGpa(gpa.calculated)}</strong><small>German scale, lower is better</small></div>
      <div className="gpa-tile"><span>Recorded GPA</span><strong>{formatGpa(gpa.stored)}</strong><small>From the student record</small></div>
      <div className="gpa-tile"><span>Counted hours</span><strong>{gpa.countedHours}</strong><small>{gpa.termsCounted} term{gpa.termsCounted === 1 ? '' : 's'} · latest attempts</small></div>
      <div className="gpa-tile"><span>This term</span><strong>{current.hours ? `${current.hours} h` : '—'}</strong><small>{current.hours ? `${current.termName || 'Current term'}, in progress` : 'No current courses recorded'}</small></div>
    </div>
    <div className="gpa-targets">
      <ProbationTarget target={gpa.probationTarget} isStudent={isStudent} />
      <HonorsTracker honors={gpa.honors} calculated={gpa.calculated} />
    </div>
    <details className="gpa-trend">
      <summary>Show GPA trend</summary>
      <TrendChart perTerm={gpa.perTerm || []} />
    </details>
    {gpa.excludedRows?.length > 0 && <p className="gpa-excluded">Not counted: {gpa.excludedRows.map((row) => `${row.courseCode} (${row.reason.toLowerCase()})`).join(', ')}.</p>}
  </section>;
}
