import React from 'react';
import { formatGpa, isFlagged } from '../utils/gpa.js';
import './Gpa.css';

// Colored GPA status badge. By default only "needs attention" or "honors" students get one,
// so lists stay quiet. Pass always to show good standing too.
export default function GpaBadge({ status, gpa, always = false, large = false, className = '', children }) {
  const key = status?.key || 'none';
  if (!always && !isFlagged(key)) return null;
  const label = children || (gpa !== undefined && gpa !== null ? `${formatGpa(gpa)} · ${status?.label || ''}` : status?.label);
  return <span className={`gpa-badge is-${key}${large ? ' is-large' : ''}${className ? ` ${className}` : ''}`}>{label}</span>;
}