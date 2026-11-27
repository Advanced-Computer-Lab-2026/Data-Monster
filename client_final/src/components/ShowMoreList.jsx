import React, { useState } from 'react';

export default function ShowMoreList({ items = [], renderItem, initialCount = 7, className = '', label = 'items' }) {
  const [expanded, setExpanded] = useState(false);
  const visibleItems = expanded ? items : items.slice(0, initialCount);
  if (!items.length) return null;
  return <>
    <div className={className}>{visibleItems.map(renderItem)}</div>
    {items.length > initialCount && <button type="button" className="show-more-list-button" onClick={() => setExpanded((current) => !current)} aria-expanded={expanded}>
      {expanded ? 'Show less' : `Show more (${items.length - initialCount} more ${label})`}
    </button>}
  </>;
}
