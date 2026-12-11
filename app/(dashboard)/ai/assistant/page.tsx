'use client';

/**
 * VIEW — AI assistant chat. Answers come from read-only tools that respect the user's organization
 * and screen permissions; each answer lists the data it looked up.
 */
import { useEffect, useRef, useState } from 'react';
import { Bot, MessageSquarePlus, Send, Trash2 } from 'lucide-react';
import { aiApi } from '@/lib/api';
import { apiError, formatRelative } from '@/lib/utils';
import { Button, Card, Notice, Page, PageHeader, Spinner, useAsync, useConfirm } from '@/components/ui';
import { AiDisabledNotice, AiLabel, AiText } from '@/components/ai/AiBits';
import type { AiConversation, AiMessage, AiStatus } from '@/models/ai';

const SUGGESTIONS = [
  'Give me a business summary for the last 30 days',
  'Show my recent payments',
  'Which deliveries are waiting for approval?',
  'Which subscriptions are active?',
  'Show the proof history of my latest delivery',
];

const TOOL_LABELS: Record<string, string> = {
  search_customers: 'customers', get_payments: 'payments', get_subscriptions: 'subscriptions',
  get_pending_approvals: 'pending approvals', get_document_history: 'document history', list_deliveries: 'deliveries',
  get_business_summary: 'business summary', get_monthly_revenue: 'monthly revenue',
};

export default function AiAssistantPage() {
  const status = useAsync<AiStatus>(async () => (await aiApi.health()).data.data, []);
  const list = useAsync<AiConversation[]>(async () => (await aiApi.conversations()).data.data, []);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [loadingConv, setLoadingConv] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  /** Negative ids for messages shown before the server has saved them. */
  const tempId = useRef(0);
  const { confirm, dialog } = useConfirm();

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, sending]);

  const open = async (id: number) => {
    setActiveId(id);
    setError(null);
    setLoadingConv(true);
    try {
      setMessages((await aiApi.conversation(id)).data.data.messages);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoadingConv(false);
    }
  };

  const startNew = () => { setActiveId(null); setMessages([]); setError(null); };

  const send = async (message: string) => {
    const m = message.trim();
    if (!m || sending) return;
    setSending(true);
    setError(null);
    setText('');
    tempId.current -= 1;
    const optimistic: AiMessage = { id: tempId.current, conversationId: activeId ?? 0, role: 'user', content: m, toolCalls: null, totalTokens: 0, createdAt: '' };
    setMessages((prev) => [...prev, optimistic]);
    try {
      const res = (await aiApi.chat(m, activeId ?? undefined)).data.data as { conversation: AiConversation; userMessage: AiMessage; reply: AiMessage };
      setMessages((prev) => [...prev.filter((x) => x.id !== optimistic.id), res.userMessage, res.reply]);
      if (!activeId) {
        setActiveId(res.conversation.id);
        void list.reload();
      }
    } catch (err) {
      setMessages((prev) => prev.filter((x) => x.id !== optimistic.id));
      setText(m);
      setError(apiError(err));
    } finally {
      setSending(false);
    }
  };

  const remove = async (c: AiConversation) => {
    if (!(await confirm({ title: 'Delete conversation?', message: `"${c.title}" and its messages will be deleted.`, confirmLabel: 'Delete', danger: true }))) return;
    try {
      await aiApi.deleteConversation(c.id);
      if (activeId === c.id) startNew();
      void list.reload();
    } catch (err) {
      setError(apiError(err));
    }
  };

  return (
    <Page>
      <PageHeader title="AI assistant" actions={<Button icon={MessageSquarePlus} onClick={startNew}>New chat</Button>} />
      <AiDisabledNotice enabled={status.data?.enabled} />
      <div className="ai-chat">
        <Card title="Conversations">
          <div className="ai-chat-list">
            {list.loading && <Spinner />}
            {!list.loading && !list.data?.length && <p className="muted">No conversations yet.</p>}
            {list.data?.map((c) => (
              <div key={c.id} className={`ai-chat-item${c.id === activeId ? ' active' : ''}`} role="button" tabIndex={0}
                onClick={() => void open(c.id)} onKeyDown={(e) => { if (e.key === 'Enter') void open(c.id); }}>
                <span title={c.title}>{c.title}<br /><small className="muted">{formatRelative(c.updatedAt)}</small></span>
                <Button variant="ghost" size="sm" iconOnly icon={Trash2} aria-label="Delete conversation"
                  onClick={(e) => { e.stopPropagation(); void remove(c); }} />
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <div className="ai-chat-main">
            <div className="ai-chat-msgs" aria-live="polite">
              {loadingConv && <Spinner label="Loading conversation" />}
              {!loadingConv && !messages.length && (
                <div style={{ padding: '24px 4px' }}>
                  <div className="ai-section-head"><Bot size={20} /><strong>Ask about your customers, payments, subscriptions, approvals or documents.</strong></div>
                  <p className="muted">The assistant only reads data you are allowed to see. It cannot change records, approve payments or submit blockchain transactions.</p>
                  <div className="ai-suggestions">
                    {SUGGESTIONS.map((s) => <button key={s} type="button" onClick={() => void send(s)}>{s}</button>)}
                  </div>
                </div>
              )}
              {messages.filter((m) => m.role !== 'tool').map((m) => (m.role === 'user' ? (
                <div key={m.id} className="ai-msg ai-msg-user"><p>{m.content}</p></div>
              ) : (
                <div key={m.id} className="ai-msg ai-msg-assistant">
                  <AiText text={m.content} />
                  <div className="ai-msg-meta">
                    <AiLabel />
                    {m.toolCalls?.map((t, i) => (
                      <span key={i} className="ai-chip" title={t.error ?? JSON.stringify(t.arguments)}>
                        {t.error ? '⚠ ' : ''}looked up {TOOL_LABELS[t.name] ?? t.name}{typeof t.rows === 'number' ? ` (${t.rows})` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )))}
              {sending && <div className="ai-msg ai-msg-assistant"><Spinner label="Thinking…" /></div>}
              <div ref={bottom} />
            </div>
            {error && <Notice kind="error">{error}</Notice>}
            <form className="ai-chat-input" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
              <textarea
                value={text} maxLength={4000} placeholder="Ask a question…" aria-label="Message"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(text); } }}
              />
              <Button type="submit" icon={Send} loading={sending} disabled={!text.trim()}>Send</Button>
            </form>
          </div>
        </Card>
      </div>
      {dialog}
    </Page>
  );
}
