import React, { useEffect, useId, useRef, useState } from 'react';

export function ActiveFilterChips({ filters = [], className = '' }) {
  if (!filters.length) return null;
  return <div className={`active-filter-chips ${className}`} aria-label="Active filters">
    {filters.map((filter) => <button type="button" className="active-filter-chip" key={filter.key} onClick={filter.onRemove} aria-label={`Remove ${filter.label} filter`}>
      <span>{filter.label}: {filter.value}</span><b aria-hidden="true">×</b>
    </button>)}
  </div>;
}

export default function FilterMenu({ title = 'Filters', activeFilters = [], onClear, onApply, children, applyLabel = 'Apply filters', disabled = false }) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false);
      if (event.key === 'Tab') {
        const focusable = panelRef.current?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])');
        if (!focusable?.length) return;
        const first = focusable[0]; const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
      triggerRef.current?.focus();
    };
  }, [open]);

  const apply = async () => {
    await onApply?.();
    setOpen(false);
  };

  return <>
    <div className="filter-menu-control"><button ref={triggerRef} type="button" className={`filter-menu-trigger${activeFilters.length ? ' has-active-filters' : ''}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} disabled={disabled}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10m-7 6h4" /></svg>
      <span>Filter</span>{activeFilters.length > 0 && <span className="filter-menu-count" aria-label={`${activeFilters.length} active filters`}>{activeFilters.length}</span>}
    </button></div>
    {open && <div className="filter-menu-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <aside ref={panelRef} className="filter-menu-panel" role="dialog" aria-modal="true" aria-labelledby={headingId}>
        <header className="filter-menu-header"><div><span className="admin-eyebrow">REFINE RESULTS</span><h2 id={headingId}>{title}</h2></div><button ref={closeRef} type="button" className="filter-menu-close" aria-label="Close filters" onClick={() => setOpen(false)}>×</button></header>
        {activeFilters.length > 0 && <section className="filter-menu-active"><div><strong>Active filters</strong><button type="button" onClick={onClear}>Clear all</button></div><div className="filter-menu-chips">{activeFilters.map((filter) => <button type="button" className="filter-menu-chip" key={filter.key} onClick={filter.onRemove} aria-label={`Remove ${filter.label} filter`}><span>{filter.label}: {filter.value}</span><b aria-hidden="true">×</b></button>)}</div></section>}
        <div className="filter-menu-content">{children}</div>
        <footer className="filter-menu-footer"><button type="button" className="admin-secondary" onClick={onClear}>Clear all</button><button type="button" className="admin-primary" onClick={apply}>{applyLabel}</button></footer>
      </aside>
    </div>}
  </>;
}
