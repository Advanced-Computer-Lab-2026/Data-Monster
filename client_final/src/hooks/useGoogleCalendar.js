import { useCallback, useEffect, useRef, useState } from 'react';
import { calendarApi } from '../services/api.js';

export default function useGoogleCalendar({ enabled = true, termId = '' } = {}) {
  const [status, setStatus] = useState(enabled ? 'loading' : 'disconnected');
  const [error, setError] = useState('');
  const [syncResult, setSyncResult] = useState(null);
  const syncedTimer = useRef(null);

  const verify = useCallback(async ({ quiet = false } = {}) => {
    if (!enabled) return false;
    if (!quiet) setStatus('loading');
    setError('');
    try {
      const { data } = await calendarApi.get('/google/status');
      setStatus(data.connected ? 'connected' : 'disconnected');
      return Boolean(data.connected);
    } catch (requestError) {
      setStatus('error');
      setError(requestError.response?.data?.message || 'Could not verify the Google Calendar connection.');
      return null;
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled) verify();
    return () => window.clearTimeout(syncedTimer.current);
  }, [enabled, verify]);

  const authorize = useCallback(async (popup) => {
    setStatus('connecting');
    setError('');
    try {
      if (!popup) throw new Error('The Google sign-in window was blocked. Allow popups, then try again.');
      const { data } = await calendarApi.get('/google/connect');
      const callbackOrigin = new URL(new URL(data.authorizationUrl).searchParams.get('redirect_uri')).origin;
      return await new Promise((resolve) => {
        let settled = false;
        let closeTimer;
        const finish = (connected, message = '') => {
          if (settled) return;
          settled = true;
          window.removeEventListener('message', onMessage);
          window.clearInterval(closeTimer);
          setStatus(connected ? 'connected' : 'error');
          setError(message);
          resolve(connected);
        };
        const onMessage = (event) => {
          if (event.source !== popup || event.origin !== callbackOrigin || event.data?.type !== 'google-calendar-oauth') return;
          if (event.data.status === 'success') finish(true);
          else if (event.data.status === 'cancelled') finish(false, 'Google Calendar connection was cancelled.');
          else finish(false, 'Google Calendar could not connect. Try again.');
        };
        window.addEventListener('message', onMessage);
        closeTimer = window.setInterval(() => {
          if (popup.closed) window.setTimeout(() => finish(false, 'Google Calendar authorization was closed before it completed.'), 300);
        }, 500);
        popup.location = data.authorizationUrl;
      });
    } catch (requestError) {
      popup?.close();
      setStatus('error');
      setError(requestError.response?.data?.message || requestError.message || 'Unable to start Google Calendar connection.');
      return false;
    }
  }, []);

  const connect = useCallback(() => {
    const popup = window.open('about:blank', 'google-calendar-oauth', 'width=600,height=700');
    return authorize(popup);
  }, [authorize]);

  const reconnect = useCallback(async () => {
    const popup = window.open('about:blank', 'google-calendar-oauth', 'width=600,height=700');
    if (!popup) {
      setStatus('error');
      setError('The Google sign-in window was blocked. Allow popups, then try again.');
      return false;
    }
    setStatus('loading');
    const isConnected = await verify({ quiet: true });
    if (isConnected) {
      popup.close();
      setStatus('connected');
      setError('');
      return true;
    }
    return authorize(popup);
  }, [authorize, verify]);

  const sync = useCallback(async () => {
    if (!enabled) return false;
    setStatus('syncing');
    setError('');
    setSyncResult(null);
    window.clearTimeout(syncedTimer.current);
    try {
      const { data } = await calendarApi.post('/google/sync', { termId: termId || undefined });
      setSyncResult(data);
      setStatus('synced');
      syncedTimer.current = window.setTimeout(() => setStatus('connected'), 2500);
      return true;
    } catch (requestError) {
      const syncError = requestError.response?.data?.message || 'Unable to sync Google Calendar.';
      const connection = await verify({ quiet: true });
      if (connection !== null) {
        setStatus('error');
        setError(connection ? syncError : 'Google Calendar access is unavailable. Reconnect to continue.');
      }
      return false;
    }
  }, [enabled, termId, verify]);

  const disconnect = useCallback(async () => {
    if (!enabled) return false;
    try {
      await calendarApi.delete('/google');
      setStatus('disconnected');
      setError('');
      setSyncResult(null);
      return true;
    } catch (requestError) {
      setStatus('error');
      setError(requestError.response?.data?.message || 'Unable to disconnect Google Calendar.');
      return false;
    }
  }, [enabled]);

  return { status, error, connect, reconnect, sync, disconnect, verify, syncResult };
}
