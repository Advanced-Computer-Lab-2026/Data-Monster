import React from 'react';

export default function AsyncState({ loading, error, onRetry, isEmpty, loadingText = 'Loading…', emptyText = 'No results found.', children }) {
  return <div className="async-state" aria-busy={Boolean(loading)}>
    {loading ? <p role="status" className="async-state-message">{loadingText}</p>
      : error ? <div role="alert" className="async-state-error"><span>{typeof error === 'string' ? error : 'This information could not be loaded.'}</span>{onRetry && <button type="button" className="admin-secondary" onClick={onRetry}>Retry</button>}</div>
        : isEmpty ? <p className="async-state-message">{emptyText}</p> : children}
  </div>;
}
