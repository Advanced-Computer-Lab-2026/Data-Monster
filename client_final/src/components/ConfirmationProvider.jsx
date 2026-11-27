import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const ConfirmationContext = createContext(null);
const ACTIONS = {
  activate: { title: 'Confirm Activation', verb: 'activate', button: 'Activate Account', progress: 'Activating…' },
  delete: { title: 'Confirm Deletion', verb: 'delete', button: 'Confirm Delete', progress: 'Deleting…' },
  remove: { title: 'Confirm Removal', verb: 'remove', button: 'Confirm Remove', progress: 'Removing…' },
  unassign: { title: 'Confirm Unassignment', verb: 'unassign', button: 'Confirm Unassign', progress: 'Unassigning…' },
  withdraw: { title: 'Confirm Withdrawal', verb: 'withdraw', button: 'Confirm Withdrawal', progress: 'Withdrawing…' },
};

export function useConfirmation() {
  const value = useContext(ConfirmationContext);
  if (!value) throw new Error('useConfirmation must be used inside ConfirmationProvider');
  return value;
}

function TrashIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-.9 13H6.9L6 7m4 4v5m4-5v5" /></svg>;
}

function ActivationIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7 10 17l-5-5" /><path d="M12 3a9 9 0 1 0 9 9" /></svg>;
}

export default function ConfirmationProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  const [toast, setToast] = useState(null);
  const confirmRef = useRef(null);
  const cancelRef = useRef(null);
  const dialogRef = useRef(null);
  const restoreFocusRef = useRef(null);
  const toastTimerRef = useRef(null);

  const notify = useCallback((message, tone = 'success') => {
    setToast({ message, tone });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const requestConfirmation = useCallback((options) => {
    restoreFocusRef.current = document.activeElement;
    loadingRef.current = false;
    setLoading(false);
    setDialog({ action: 'delete', ...options });
  }, []);

  const closeDialog = useCallback(() => {
    if (loadingRef.current) return;
    setDialog(null);
  }, []);

  useEffect(() => {
    if (!dialog) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!loadingRef.current) setDialog(null);
        return;
      }
      if (event.key !== 'Tab') return;
      const nodes = [cancelRef.current, confirmRef.current].filter(Boolean);
      if (!nodes.length) return;
      const first = nodes[0]; const last = nodes[nodes.length - 1];
      if (!dialogRef.current?.contains(document.activeElement)) { event.preventDefault(); first.focus(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      requestAnimationFrame(() => {
        if (restoreFocusRef.current?.isConnected) restoreFocusRef.current.focus();
      });
    };
  }, [dialog]);

  useEffect(() => () => clearTimeout(toastTimerRef.current), []);

  useEffect(() => {
    const handleGlobalSuccess = (event) => notify(event.detail?.message || 'Saved successfully.');
    window.addEventListener('app:success-toast', handleGlobalSuccess);
    return () => window.removeEventListener('app:success-toast', handleGlobalSuccess);
  }, [notify]);

  const confirm = async () => {
    if (!dialog || loading) return;
    loadingRef.current = true;
    setLoading(true);
    if (typeof window !== 'undefined') window.__suppressGlobalSuccessToast = true;
    try {
      await dialog.onConfirm?.();
      loadingRef.current = false;
      setDialog(null);
      notify(dialog.successMessage || `${dialog.itemName} ${dialog.action === 'delete' ? 'deleted' : dialog.action === 'remove' ? 'removed' : dialog.action === 'unassign' ? 'unassigned' : 'withdrawn'} successfully.`);
    } catch (error) {
      if (!error?.silent) notify(error?.response?.data?.message || error?.message || dialog.errorMessage || `Unable to ${dialog.action} ${dialog.itemName}.`, 'error');
      loadingRef.current = false;
      setLoading(false);
    } finally {
      if (typeof window !== 'undefined') window.__suppressGlobalSuccessToast = false;
    }
  };

  const action = ACTIONS[dialog?.action] || ACTIONS.delete;
  const description = dialog?.description || (dialog?.action === 'delete'
    ? `Are you sure you want to permanently delete ${dialog?.itemName || 'this item'}?`
    : `Are you sure you want to ${action.verb} ${dialog?.itemName || 'this item'}?`);

  return <ConfirmationContext.Provider value={{ requestConfirmation, notify }}>
    {children}
    {dialog && <div className="global-confirm-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDialog(); }}>
      <section ref={dialogRef} className={`global-confirm-modal${dialog.action === 'activate' ? ' is-positive' : ''}`} role="alertdialog" aria-modal="true" aria-labelledby="global-confirm-title" aria-describedby="global-confirm-description">
        <div className="global-confirm-icon">{dialog.action === 'activate' ? <ActivationIcon /> : <TrashIcon />}</div>
        <h2 id="global-confirm-title">{dialog.title || action.title}</h2>
        <p id="global-confirm-description">{description}</p>
        <div className="global-confirm-actions">
          <button ref={cancelRef} type="button" className="global-confirm-cancel" disabled={loading} onClick={closeDialog}>Cancel</button>
          <button ref={confirmRef} type="button" className="global-confirm-submit" disabled={loading} onClick={confirm}>{loading ? action.progress : dialog.confirmLabel || action.button}</button>
        </div>
      </section>
    </div>}
    {toast && <div className={`global-action-toast is-${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'} aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}>
      <span>{toast.message}</span><button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)}>×</button>
    </div>}
  </ConfirmationContext.Provider>;
}
