'use client';

/**
 * VIEW — AI dashboard: provider status, token usage, background tasks, pending AI approvals,
 * latest insights and the highest risks. Task history is the table at the bottom.
 */
import { useState } from 'react';
import Link from 'next/link';
import { Activity, AlertTriangle, Bot, CheckCircle2, Cpu, History, ListChecks, RefreshCw, Sparkles } from 'lucide-react';
import { aiApi } from '@/lib/api';
import { apiError, formatDate } from '@/lib/utils';
import {
  Button, Card, Column, DataTable, Grid, Notice, Page, PageHeader, Select, StatCard, useAsync,
} from '@/components/ui';
import { AiDisabledNotice, AiLabel, AiText, RiskBadge } from '@/components/ai/AiBits';
import { PREDICTION_LABELS, TASK_LABELS, type AiDashboard, type AiTask } from '@/models/ai';

const STATUS_TONE: Record<string, string> = { completed: 'ai-risk-low', failed: 'ai-risk-high', running: 'ai-risk-medium', queued: 'ai-risk-medium' };

export default function AiDashboardPage() {
  const dash = useAsync<AiDashboard>(async () => (await aiApi.dashboard()).data.data, []);
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const tasks = useAsync<AiTask[]>(async () => (await aiApi.tasks({ type: type || undefined, status: status || undefined })).data.data, [type, status]);

  const d = dash.data;
  const totalTokens = d?.usage.reduce((s, u) => s + u.tokens, 0) ?? 0;
  const totalCalls = d?.usage.reduce((s, u) => s + u.calls, 0) ?? 0;

  const taskColumns: Column<AiTask>[] = [
    { header: 'Task', cell: (t) => TASK_LABELS[t.type] ?? t.type },
    { header: 'Details', cell: (t) => <span className="muted">{describe(t)}</span> },
    { header: 'Status', cell: (t) => <span className={`ai-risk ${STATUS_TONE[t.status]}`}>{t.status}</span>, nowrap: true },
    { header: 'Started', cell: (t) => formatDate(t.createdAt), nowrap: true },
    { header: 'Took', cell: (t) => (t.startedAt && t.finishedAt ? `${Math.max(0, Math.round((+new Date(t.finishedAt) - +new Date(t.startedAt)) / 1000))} s` : '—'), align: 'right' },
    { header: 'Error', cell: (t) => (t.error ? <span style={{ color: 'var(--color-danger)' }} title={t.error}>{t.error.slice(0, 60)}</span> : '') },
  ];

  return (
    <Page>
      <PageHeader
        title="AI dashboard"
        actions={<Button variant="secondary" icon={RefreshCw} iconSpin={dash.loading} onClick={() => { void dash.reload(); void tasks.reload(); }}>Refresh</Button>}
      />
      {dash.error ? <Notice kind="error">{apiError(dash.error)}</Notice> : null}
      <AiDisabledNotice enabled={d?.status.enabled} />

      <Grid cols={4}>
        <StatCard label="AI status" icon={Cpu} loading={dash.loading} value={d ? (d.status.enabled ? 'On' : 'Off') : '—'} hint={d ? `${d.status.provider} · ${d.status.model} · queue: ${d.status.queue}` : undefined} />
        <StatCard label="AI calls (30 days)" icon={Activity} loading={dash.loading} value={totalCalls.toLocaleString()} hint={`${totalTokens.toLocaleString()} tokens`} />
        <StatCard label="Tasks running" icon={ListChecks} loading={dash.loading} value={((d?.tasks.running ?? 0) + (d?.tasks.queued ?? 0)).toLocaleString()} hint={`${d?.tasks.completed ?? 0} done · ${d?.tasks.failed ?? 0} failed (30 days)`} />
        <StatCard label="Waiting for approval" icon={CheckCircle2} color="#f5a524" loading={dash.loading} value={d?.pendingApprovals ?? 0} hint="AI-proposed actions" />
      </Grid>

      <Grid cols={2} style={{ marginTop: 16 }}>
        <Card title="Latest insights" icon={Sparkles} action={<Link href="/ai/analytics">Open analytics</Link>}>
          {d?.insights.length ? d.insights.map((i) => (
            <div key={i.id} style={{ marginBottom: 14 }}>
              <div className="ai-section-head"><strong>{i.title}</strong><AiLabel /></div>
              <AiText text={i.narrative?.split('\n').slice(0, 3).join('\n')} />
            </div>
          )) : <p className="muted">No insights yet. Generate one on the analytics page.</p>}
        </Card>
        <Card title="Highest risks" icon={AlertTriangle} action={<Link href="/ai/analytics?tab=predictions">All predictions</Link>}>
          {d?.risks.length ? (
            <ul className="ai-list">
              {d.risks.map((r) => (
                <li key={r.id}>
                  <RiskBadge level={r.level} /> <strong>{PREDICTION_LABELS[r.kind] ?? r.kind}</strong>: {String(r.evidence?.label ?? '')} <span className="muted">(score {r.score})</span>
                </li>
              ))}
            </ul>
          ) : <p className="muted">No high risks in the latest predictions.</p>}
          <div style={{ marginTop: 8 }}><AiLabel prediction /></div>
        </Card>
      </Grid>

      <Card title="Usage by feature (30 days)" icon={Bot} style={{ marginTop: 16 }}>
        <DataTable
          bare compact rowKey={(r) => r.feature} rows={d?.usage ?? []} loading={dash.loading}
          empty="No AI calls yet"
          columns={[
            { header: 'Feature', cell: (r) => r.feature },
            { header: 'Calls', cell: (r) => r.calls.toLocaleString(), align: 'right' },
            { header: 'Tokens', cell: (r) => r.tokens.toLocaleString(), align: 'right' },
            { header: 'Errors', cell: (r) => r.errors, align: 'right' },
          ]}
        />
      </Card>

      <Card
        title="Task history" icon={History} style={{ marginTop: 16 }}
        action={(
          <div className="ai-row">
            <Select className="form-input" value={type} onChange={(e) => setType(e.target.value)} aria-label="Task type">
              <option value="">All tasks</option>
              {Object.entries(TASK_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Select className="form-input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
              <option value="">Any status</option>
              {['queued', 'running', 'completed', 'failed'].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </div>
        )}
      >
        {tasks.error ? <Notice kind="error">{apiError(tasks.error)}</Notice> : null}
        <DataTable bare rowKey={(t) => t.id} rows={tasks.data ?? []} loading={tasks.loading} columns={taskColumns} empty="No AI tasks yet" />
      </Card>
    </Page>
  );
}

function describe(t: AiTask): string {
  const i = t.input ?? {};
  if (t.type === 'report') return `${i.type} · ${String(i.format).toUpperCase()} · ${i.days} days`;
  if (t.type === 'analytics') return String(i.kind ?? '').replace(/_/g, ' ');
  if (t.type === 'document_analysis') return `Document #${i.documentId}`;
  if (t.type === 'document_compare') return `Document #${i.documentId} vs #${i.otherId}`;
  if (t.type === 'workflow') return `Run #${i.workflowLogId}`;
  return '';
}
