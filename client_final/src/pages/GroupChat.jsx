import React, { useCallback, useEffect, useRef, useState } from 'react';
import { chatApi } from '../services/api.js';
import { useConfirmation } from '../components/ConfirmationProvider.jsx';
import './GroupChat.css';

const roleNames = { normalStudent: 'Normal student', advisingStudent: 'Advising student', advisor: 'Advisor', coordinator: 'Coordinator', administrator: 'Administrator' };

export default function GroupChat({ user, advisorConversation = false, studentId, contactName }) {
  const room = ['normalStudent', 'advisingStudent'].includes(user?.role) ? 'students' : 'staff';
  const isStudentRoom = room === 'students';
  const conversationPath = advisorConversation ? `/advisor/${studentId || 'me'}` : `/${room}`;
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const { requestConfirmation } = useConfirmation();

  const refresh = useCallback(async (silent = false) => {
    try {
      const { data } = await chatApi.get(conversationPath);
      setMessages(data.messages || []);
      setError('');
      if (!silent && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    } catch (requestError) {
      if (!silent) setError(requestError.response?.data?.message || 'Chat messages could not be loaded.');
    } finally { if (!silent) setLoading(false); }
  }, [conversationPath]);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(() => refresh(true), 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const latestMessageId = messages[messages.length - 1]?._id;
  useEffect(() => {
    const stream = listRef.current;
    if (!stream || !messages.length) return undefined;
    const frame = window.requestAnimationFrame(() => { stream.scrollTop = stream.scrollHeight; });
    return () => window.cancelAnimationFrame(frame);
  }, [messages.length, latestMessageId]);

  const send = async (event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sending) return;
    setSending(true); setError('');
    try {
      await chatApi.post(conversationPath, { message });
      setDraft('');
      await refresh();
      inputRef.current?.focus();
    } catch (requestError) { setError(requestError.response?.data?.message || 'Your message could not be sent.'); }
    finally { setSending(false); }
  };

  const remove = (message) => requestConfirmation({
    action: 'delete', itemName: 'this chat message',
    description: 'This permanently deletes the message from the chat history for everyone.',
    successMessage: 'Message deleted.',
    onConfirm: async () => {
      try { await chatApi.delete(`${conversationPath}/${message._id}`); setMessages((current) => current.filter((entry) => entry._id !== message._id)); }
      catch (requestError) { throw new Error(requestError.response?.data?.message || 'Unable to delete this message.'); }
    },
  });

  const heading = advisorConversation ? (user?.role === 'advisor' ? `Contact ${contactName || 'student'}` : 'Contact advisor') : (isStudentRoom ? 'Student group chat' : 'Staff group chat');
  const description = advisorConversation ? (contactName ? `A private conversation with ${contactName}.` : 'A private conversation with your assigned advisor.') : (isStudentRoom ? 'A shared space for all students.' : 'A shared space for advisors, coordinators, and administrators.');
  return <section className="group-chat-page">
    <header className="group-chat-heading"><div><span className="admin-eyebrow">GUC PORTAL · {advisorConversation ? 'ADVISING' : 'COMMUNITY'}</span><h1>{heading}</h1><p>{description}</p></div></header>
    <section className="group-chat-panel" aria-label={`${heading} messages`}>
      <div className="group-chat-stream" ref={listRef} aria-live="polite" aria-relevant="additions text">
        {loading ? <p className="group-chat-empty">Loading chat history…</p> : !messages.length && error ? <div className="group-chat-empty" role="alert"><strong>Conversation unavailable</strong><span>{error}</span></div> : messages.length ? messages.map((message) => {
          const own = String(message.sender) === String(user?.id || user?._id);
          const mayDelete = own || (!advisorConversation && !isStudentRoom && user?.role === 'administrator');
          return <article key={message._id} className={`group-chat-message${own ? ' is-own' : ''}`}>
            <div className="group-chat-message-head"><strong>{message.senderName || 'Portal member'}</strong>{(advisorConversation || !isStudentRoom) && <span>{roleNames[message.senderRole] || 'Staff'}</span>}<time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString()}</time></div>
            <p>{message.message}</p>
            {mayDelete && <button type="button" className="group-chat-delete" onClick={() => remove(message)} aria-label={`Delete message from ${message.senderName}`}>Delete</button>}
          </article>;
        }) : <div className="group-chat-empty"><strong>No messages yet</strong><span>Start the conversation with a message.</span></div>}
      </div>
      {error && messages.length > 0 && <p className="group-chat-error" role="alert">{error}</p>}
      <form className="group-chat-composer" onSubmit={send}><input ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={250} placeholder="Write a message…" aria-label="Write a message"/><span className="group-chat-char-count">{draft.length}/250</span><button type="submit" disabled={!draft.trim() || sending || (!messages.length && Boolean(error))}>{sending ? 'Sending…' : 'Send'}</button></form>
    </section>
  </section>;
}
