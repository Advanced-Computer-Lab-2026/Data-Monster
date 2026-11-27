import React from 'react';

export function GoogleCalendarLogo() {
  return <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M10 9h28a4 4 0 0 1 4 4v25a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V13a4 4 0 0 1 4-4z"/><path fill="#34A853" d="M6 18h36v20a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z"/><path fill="#188038" d="M6 18h9v24h-5a4 4 0 0 1-4-4z"/><path fill="#FBBC04" d="M15 18h27v9H15z"/><path fill="#EA4335" d="M10 6h5v15h-5zM33 6h5v15h-5z"/><path fill="#fff" d="M17 23h16a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3V26a3 3 0 0 1 3-3z"/><path fill="#4285F4" d="M19 27h4v10h-4zM25 27h7v3h-7zM25 31h6v3h-6zM25 35h7v2h-7z"/></svg>;
}

export default function GoogleCalendarButton({ calendar, syncEnabled = true }) {
  const { status, error, syncResult, connect, reconnect, sync } = calendar;
  const busy = ['loading', 'connecting', 'syncing'].includes(status);
  const labelByStatus = {
    loading: 'Checking...',
    connecting: 'Connecting...',
    disconnected: 'Connect Google',
    connected: syncEnabled ? 'Sync to Google' : 'Connected',
    syncing: 'Syncing...',
    synced: syncEnabled ? 'Synced' : 'Connected',
    error: 'Reconnect Google',
  };
  const onClick = status === 'error' ? reconnect : status === 'disconnected' ? connect : syncEnabled ? sync : undefined;

  return <div className="google-calendar-button-wrap">
    <button type="button" className={`google-calendar-button state-${status}`} onClick={onClick} disabled={busy || (!syncEnabled && ['connected', 'synced'].includes(status))} aria-label={status === 'error' && error ? `${labelByStatus[status]}. ${error}` : labelByStatus[status]} title={status === 'error' ? `Reconnect your Google Calendar. ${error || ''}` : status === 'disconnected' ? 'Connect Google Calendar to sync your timetable.' : status === 'synced' ? 'Your timetable is synced with Google Calendar.' : status === 'connected' ? 'Sync your timetable with Google Calendar.' : 'Checking Google Calendar connection.'}>
      <GoogleCalendarLogo />
      {busy && <span className="calendar-spinner" aria-hidden="true" />}
      {status === 'connected' && <span className="google-calendar-state-dot is-connected" aria-hidden="true" />}
      {status === 'error' && <span className="google-calendar-state-dot is-error" aria-hidden="true" />}
      {status === 'synced' && syncEnabled && <span className="google-calendar-check" aria-hidden="true">✓</span>}
      <span>{labelByStatus[status] || 'Connect Google'}</span>
    </button>
    {status === 'synced' && syncResult && <span className="google-calendar-button-feedback success" role="status">{syncResult.eventsSynced} event(s) synced.</span>}
  </div>;
}
