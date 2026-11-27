import React, { useEffect, useRef } from 'react';
import WeeklyScheduleCalendar from './WeeklyScheduleCalendar.jsx';

export default function SchedulePreviewModal({ schedule, title, onClose, onSelect, selected = false, returnFocusRef }) {
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onCloseRef.current();
      if (event.key === 'Tab') {
        const controls = [...document.querySelectorAll('.schedule-preview-dialog button:not(:disabled)')];
        if (!controls.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      if (returnFocusRef?.current?.isConnected) returnFocusRef.current.focus();
    };
  }, [returnFocusRef]);

  return <div className="schedule-preview-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="schedule-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="schedule-preview-title">
      <header className="schedule-preview-header"><div><span className="admin-eyebrow">SCHEDULE PREVIEW</span><h2 id="schedule-preview-title">{title}</h2><p>{schedule?.term?.name || ''}</p></div><button ref={closeRef} type="button" className="schedule-preview-close" onClick={onClose} aria-label="Close schedule preview">×</button></header>
      <div className="schedule-preview-body"><WeeklyScheduleCalendar schedule={schedule} /></div>
      {onSelect && <footer className="schedule-preview-footer"><button type="button" className={selected ? 'admin-secondary' : 'admin-primary'} onClick={onSelect}>{selected ? 'Remove from selected groups' : 'Select this group'}</button></footer>}
    </section>
  </div>;
}
