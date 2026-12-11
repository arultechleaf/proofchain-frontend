'use client';

/**
 * VIEW — AI workflow automation. A workflow runs its steps in the background whenever its event happens
 * (e.g. PAYMENT_SUCCESSFUL after the Razorpay payment is verified). Steps can summarise with AI, notify
 * the team, analyse a document, or propose an action that waits here for a person to approve.
 */
import { useState } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, History, Pencil, Play, Plus, Trash2, Workflow, X, XCircle } from 'lucide-react';
import { aiApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { apiError, formatDate } from '@/lib/utils';
import {
  Button, Card, CheckField, Column, DataTable, Field, Notice, Page, PageHeader, Select, Tabs, canWrite, useAsync, useConfirm,
} from '@/components/ui';
import { AiDisabledNotice, AiLabel } from '@/components/ai/AiBits';
import {
  AI_EVENTS, AI_STEP_ACTIONS, type AiApproval, type AiStatus, type AiWorkflow, type AiWorkflowLog, type AiWorkflowStep,
} from '@/models/ai';

type Tab = 'workflows' | 'approvals' | 'history';
const actionLabel = (k: string) => AI_STEP_ACTIONS.find((a) => a.key === k)?.label ?? k;

export default function AiAutomationPage() {
  const status = useAsync<AiStatus>(async () => (await aiApi.health()).data.data, []);
  const [tab, setTab] = useState<Tab>('workflows');
  return (
    <Page>
      <PageHeader title="AI automation" />
      <AiDisabledNotice enabled={status.data?.enabled} />
      <div style={{ marginBottom: 16 }}>
        <Tabs<Tab> value={tab} onChange={setTab} options={[
          { key: 'workflows', label: 'Workflows' },
          { key: 'approvals', label: 'Approvals' },
          { key: 'history', label: 'Run history' },
        ]} />
      </div>
      {tab === 'workflows' && <WorkflowsTab />}
      {tab === 'approvals' && <ApprovalsTab />}
      {tab === 'history' && <HistoryTab />}
    </Page>
  );
}

/* ── Workflows ── */

interface Draft { id?: number; name: string; event: string; isActive: boolean; global: boolean; steps: AiWorkflowStep[] }
const EMPTY: Draft = { name: '', event: 'PAYMENT_SUCCESSFUL', isActive: true, global: false, steps: [{ action: 'ai_summary', config: null }, { action: 'notify_users', config: null }] };

function WorkflowsTab() {
  const { user } = useAuth();
  const writable = canWrite(user?.role);
  const list = useAsync<AiWorkflow[]>(async () => (await aiApi.workflows()).data.data, []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const { confirm, dialog } = useConfirm();

  const toggle = async (w: AiWorkflow) => {
    try {
      await aiApi.updateWorkflow(w.id, { isActive: !w.isActive });
      void list.reload();
    } catch (err) { setMessage({ kind: 'error', text: apiError(err) }); }
  };
  const remove = async (w: AiWorkflow) => {
    if (!(await confirm({ title: 'Delete workflow?', message: `"${w.name}" and its run history will be deleted.`, confirmLabel: 'Delete' }))) return;
    try {
      await aiApi.deleteWorkflow(w.id);
      void list.reload();
    } catch (err) { setMessage({ kind: 'error', text: apiError(err) }); }
  };
  const test = async (w: AiWorkflow) => {
    try {
      await aiApi.testWorkflow(w.id);
      setMessage({ kind: 'success', text: `Test run of "${w.name}" started. See Run history.` });
    } catch (err) { setMessage({ kind: 'error', text: apiError(err) }); }
  };

  const columns: Column<AiWorkflow>[] = [
    { header: 'Name', cell: (w) => <strong>{w.name}</strong> },
    { header: 'When', cell: (w) => <span className="ai-chip">{w.event}</span>, nowrap: true },
    { header: 'Steps', cell: (w) => w.steps.map((s) => actionLabel(s.action)).join(' → ') },
    { header: 'Scope', cell: (w) => (w.companyId === null ? 'All organizations' : 'My organization') },
    { header: 'Active', cell: (w) => <CheckField label="" checked={w.isActive} disabled={!writable} onChange={() => void toggle(w)} aria-label="Active" /> },
    {
      header: '', id: 'act', align: 'right', cell: (w) => writable && (
        <div className="ai-row" style={{ justifyContent: 'flex-end' }}>
          <Button size="sm" variant="ghost" icon={Play} onClick={() => void test(w)}>Test</Button>
          <Button size="sm" variant="ghost" iconOnly icon={Pencil} aria-label="Edit"
            onClick={() => setDraft({ id: w.id, name: w.name, event: w.event, isActive: w.isActive, global: w.companyId === null, steps: w.steps.map((s) => ({ action: s.action, config: s.config })) })} />
          <Button size="sm" variant="ghost" iconOnly icon={Trash2} aria-label="Delete" onClick={() => void remove(w)} />
        </div>
      ),
    },
  ];

  return (
    <>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      {draft ? (
        <WorkflowEditor draft={draft} isAdmin={user?.role === 'admin'} onCancel={() => setDraft(null)}
          onSaved={() => { setDraft(null); setMessage({ kind: 'success', text: 'Workflow saved.' }); void list.reload(); }} />
      ) : (
        <Card title="Workflows" icon={Workflow} action={writable && <Button icon={Plus} onClick={() => setDraft({ ...EMPTY, steps: [...EMPTY.steps] })}>New workflow</Button>}>
          {list.error ? <Notice kind="error">{apiError(list.error)}</Notice> : null}
          <DataTable bare rowKey={(w) => w.id} rows={list.data ?? []} loading={list.loading} columns={columns}
            empty="No workflows yet. Create one to react to payments, subscriptions, documents or approvals." />
        </Card>
      )}
      {dialog}
    </>
  );
}

function WorkflowEditor({ draft, isAdmin, onCancel, onSaved }: { draft: Draft; isAdmin: boolean; onCancel: () => void; onSaved: () => void }) {
  const [d, setD] = useState<Draft>(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setStep = (i: number, patch: Partial<AiWorkflowStep>) => setD({ ...d, steps: d.steps.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
  const setCfg = (i: number, key: string, value: unknown) => setStep(i, { config: { ...(d.steps[i].config ?? {}), [key]: value === '' ? undefined : value } });
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= d.steps.length) return;
    const steps = [...d.steps];
    [steps[i], steps[j]] = [steps[j], steps[i]];
    setD({ ...d, steps });
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    const body = { name: d.name.trim(), event: d.event, isActive: d.isActive, steps: d.steps.map((s) => ({ action: s.action, config: s.config ?? undefined })) };
    try {
      if (d.id) await aiApi.updateWorkflow(d.id, body);
      else await aiApi.createWorkflow({ ...body, global: isAdmin && d.global });
      onSaved();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={d.id ? 'Edit workflow' : 'New workflow'} icon={Workflow} action={<Button variant="ghost" icon={X} onClick={onCancel}>Cancel</Button>}>
      <div className="ai-form-row">
        <Field label="Name" required>
          <input className="form-input" type="text" value={d.name} maxLength={120} onChange={(e) => setD({ ...d, name: e.target.value })} />
        </Field>
        <Field label="When this happens" required>
          <Select className="form-input" value={d.event} onChange={(e) => setD({ ...d, event: e.target.value })}>
            {AI_EVENTS.map((e) => <option key={e} value={e}>{e}</option>)}
          </Select>
        </Field>
        <CheckField label="Active" checked={d.isActive} onChange={(e) => setD({ ...d, isActive: e.target.checked })} />
        {isAdmin && !d.id && <CheckField label="Apply to all organizations" checked={d.global} onChange={(e) => setD({ ...d, global: e.target.checked })} />}
      </div>

      <h4 style={{ margin: '16px 0 8px' }}>Steps (run in order)</h4>
      {d.steps.map((s, i) => (
        <div key={i} className="ai-step">
          <span className="ai-step-num">{i + 1}</span>
          <div>
            <Select className="form-input" value={s.action} onChange={(e) => setStep(i, { action: e.target.value, config: null })} aria-label={`Step ${i + 1} action`}>
              {AI_STEP_ACTIONS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
            </Select>
            <div className="ai-form-row" style={{ marginTop: 8 }}>
              {s.action === 'ai_summary' && (
                <input className="form-input" type="text" maxLength={300} placeholder="Extra instruction for the AI (optional)"
                  value={String(s.config?.instruction ?? '')} onChange={(e) => setCfg(i, 'instruction', e.target.value)} />
              )}
              {(s.action === 'notify_users' || s.action === 'request_approval') && (
                <>
                  <input className="form-input" type="text" maxLength={150} placeholder="Title (optional)" value={String(s.config?.title ?? '')} onChange={(e) => setCfg(i, 'title', e.target.value)} />
                  <input className="form-input" type="text" maxLength={500} placeholder="Message (default: the AI summary)" value={String(s.config?.message ?? '')} onChange={(e) => setCfg(i, 'message', e.target.value)} />
                  <Select className="form-input" value={String(s.config?.recipient ?? 'organization')} onChange={(e) => setCfg(i, 'recipient', e.target.value)} aria-label="Recipient">
                    <option value="organization">The organization&apos;s team</option>
                    <option value="event_user">The user the event is about</option>
                  </Select>
                </>
              )}
              <CheckField label="Continue if this step fails" checked={!!s.config?.continueOnError} onChange={(e) => setCfg(i, 'continueOnError', e.target.checked || undefined)} />
            </div>
            {s.action === 'request_approval' && <p className="muted" style={{ marginTop: 6 }}>Nothing is sent until someone approves it on the Approvals tab.</p>}
          </div>
          <div className="ai-row">
            <Button size="sm" variant="ghost" iconOnly icon={ArrowUp} aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} />
            <Button size="sm" variant="ghost" iconOnly icon={ArrowDown} aria-label="Move down" disabled={i === d.steps.length - 1} onClick={() => move(i, 1)} />
            <Button size="sm" variant="ghost" iconOnly icon={Trash2} aria-label="Remove step" disabled={d.steps.length === 1} onClick={() => setD({ ...d, steps: d.steps.filter((_, n) => n !== i) })} />
          </div>
        </div>
      ))}
      {d.steps.length < 10 && <Button variant="secondary" icon={Plus} onClick={() => setD({ ...d, steps: [...d.steps, { action: 'notify_users', config: null }] })}>Add step</Button>}
      {error && <Notice kind="error">{error}</Notice>}
      <div className="ai-row" style={{ marginTop: 16 }}>
        <Button loading={busy} disabled={d.name.trim().length < 2} onClick={() => void save()}>Save workflow</Button>
      </div>
    </Card>
  );
}

/* ── Approvals ── */

function ApprovalsTab() {
  const { user } = useAuth();
  const writable = canWrite(user?.role);
  const [status, setStatus] = useState('pending');
  const list = useAsync<AiApproval[]>(async () => (await aiApi.approvals(status || undefined)).data.data, [status]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const decide = async (a: AiApproval, approve: boolean) => {
    setBusy(a.id);
    setError(null);
    try {
      await aiApi.decideApproval(a.id, approve);
      void list.reload();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(null);
    }
  };

  const columns: Column<AiApproval>[] = [
    { header: 'Proposed action', cell: (a) => <><strong>{a.title}</strong><br /><span className="muted">{a.action.replace(/_/g, ' ')}</span></> },
    { header: 'Message', cell: (a) => <span>{String(a.payload?.message ?? '')} {String(a.payload?.message ?? '').startsWith('[AI]') && <AiLabel />}</span> },
    { header: 'Status', cell: (a) => a.status, nowrap: true },
    { header: 'Created', cell: (a) => formatDate(a.createdAt), nowrap: true },
    {
      header: '', id: 'act', align: 'right', cell: (a) => (a.status === 'pending' && writable ? (
        <div className="ai-row" style={{ justifyContent: 'flex-end' }}>
          <Button size="sm" variant="success" icon={CheckCircle2} loading={busy === a.id} onClick={() => void decide(a, true)}>Approve</Button>
          <Button size="sm" variant="secondary" icon={XCircle} disabled={busy === a.id} onClick={() => void decide(a, false)}>Reject</Button>
        </div>
      ) : (a.note ? <span className="muted">{a.note}</span> : null)),
    },
  ];

  return (
    <Card title="Actions waiting for a person" icon={CheckCircle2} action={(
      <Select className="form-input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
        <option value="pending">Pending</option>
        <option value="executed">Executed</option>
        <option value="rejected">Rejected</option>
        <option value="failed">Failed</option>
        <option value="">All</option>
      </Select>
    )}>
      <p className="muted" style={{ marginTop: 0 }}>AI never approves payments, changes prices or permissions, or submits blockchain transactions. It can only propose a notification here.</p>
      {error && <Notice kind="error">{error}</Notice>}
      {list.error ? <Notice kind="error">{apiError(list.error)}</Notice> : null}
      <DataTable bare rowKey={(a) => a.id} rows={list.data ?? []} loading={list.loading} columns={columns} empty="Nothing waiting." />
    </Card>
  );
}

/* ── History ── */

function HistoryTab() {
  const list = useAsync<AiWorkflowLog[]>(async () => (await aiApi.workflowLogs()).data.data, []);
  const columns: Column<AiWorkflowLog>[] = [
    { header: 'Workflow', cell: (l) => l.workflow?.name ?? `#${l.workflowId}` },
    { header: 'Event', cell: (l) => <span className="ai-chip">{l.event}</span>, nowrap: true },
    { header: 'Status', cell: (l) => <span className={`ai-risk ${l.status === 'completed' ? 'ai-risk-low' : l.status === 'failed' ? 'ai-risk-high' : 'ai-risk-medium'}`}>{l.status}</span> },
    {
      header: 'Steps', cell: (l) => (
        <ul className="ai-list">
          {(l.stepResults ?? []).map((s) => (
            <li key={s.step}>
              {s.ok ? '✓' : '✗'} {actionLabel(s.action)}
              {s.error && <span style={{ color: 'var(--color-danger)' }}> — {s.error}</span>}
              {s.action === 'ai_summary' && typeof (s.output as { summary?: string })?.summary === 'string' && (
                <div className="muted">{(s.output as { summary: string }).summary} <AiLabel /></div>
              )}
            </li>
          ))}
        </ul>
      ),
    },
    { header: 'When', cell: (l) => formatDate(l.createdAt), nowrap: true },
  ];
  return (
    <Card title="Run history" icon={History}>
      {list.error ? <Notice kind="error">{apiError(list.error)}</Notice> : null}
      <DataTable bare rowKey={(l) => l.id} rows={list.data ?? []} loading={list.loading} columns={columns} empty="No runs yet." />
    </Card>
  );
}
