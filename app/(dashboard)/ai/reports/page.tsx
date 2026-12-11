'use client';

/** VIEW — AI report generator: customer, payment, subscription, document, approval and business reports as PDF or Excel. */
import { useState } from 'react';
import { Download, FileSpreadsheet, FileText, Sparkles } from 'lucide-react';
import { aiApi } from '@/lib/api';
import { apiError, downloadBlob, formatDate } from '@/lib/utils';
import {
  Button, Card, CheckField, Column, DataTable, Field, Notice, Page, PageHeader, Select, useAsync,
} from '@/components/ui';
import { AiDisabledNotice, TaskStatus } from '@/components/ai/AiBits';
import { useAiTask } from '@/controllers/useAiTask';
import { REPORT_TYPES, type AiStatus, type AiTask } from '@/models/ai';

export default function AiReportsPage() {
  const status = useAsync<AiStatus>(async () => (await aiApi.health()).data.data, []);
  const list = useAsync<AiTask[]>(async () => (await aiApi.reports()).data.data, []);
  const task = useAiTask(() => void list.reload());
  const [type, setType] = useState<string>('business');
  const [format, setFormat] = useState<'pdf' | 'xlsx'>('pdf');
  const [days, setDays] = useState(30);
  const [aiSummary, setAiSummary] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    setError(null);
    try {
      task.track((await aiApi.requestReport({ type, format, days, aiSummary: aiSummary && !!status.data?.enabled })).data.data);
    } catch (err) {
      setError(apiError(err));
    }
  };

  const download = async (t: AiTask) => {
    try {
      const res = await aiApi.downloadReport(t.id);
      downloadBlob(res.data, String(t.result?.fileName ?? `report-${t.id}.${t.input?.format}`));
    } catch (err) {
      setError(apiError(err, 'The report could not be downloaded'));
    }
  };

  const columns: Column<AiTask>[] = [
    { header: 'Report', cell: (t) => REPORT_TYPES.find((r) => r.key === t.input?.type)?.label ?? String(t.input?.type) },
    { header: 'Format', cell: (t) => (t.input?.format === 'xlsx' ? <><FileSpreadsheet size={13} /> Excel</> : <><FileText size={13} /> PDF</>), nowrap: true },
    { header: 'Period', cell: (t) => `${t.input?.days} days` },
    { header: 'AI summary', cell: (t) => (t.input?.aiSummary ? 'Yes' : 'No') },
    { header: 'Created', cell: (t) => formatDate(t.createdAt), nowrap: true },
    { header: 'SHA-256', cell: (t) => (t.result?.sha256 ? <span className="ai-mono" title={String(t.result.sha256)}>{String(t.result.sha256).slice(0, 12)}…</span> : '—') },
    {
      header: '', id: 'dl', align: 'right', cell: (t) => (t.status === 'completed'
        ? <Button size="sm" variant="secondary" icon={Download} onClick={() => void download(t)}>Download</Button>
        : <span className="muted">{t.status}{t.error ? `: ${t.error}` : ''}</span>),
    },
  ];

  return (
    <Page>
      <PageHeader title="AI reports" />
      <AiDisabledNotice enabled={status.data?.enabled} />
      <Card title="New report" icon={FileText}>
        <div className="ai-form-row">
          <Field label="Report">
            <Select className="form-input" value={type} onChange={(e) => setType(e.target.value)}>
              {REPORT_TYPES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            </Select>
          </Field>
          <Field label="Format">
            <Select className="form-input" value={format} onChange={(e) => setFormat(e.target.value as 'pdf' | 'xlsx')}>
              <option value="pdf">PDF</option>
              <option value="xlsx">Excel (.xlsx)</option>
            </Select>
          </Field>
          <Field label="Period (days)">
            <input className="form-input" type="number" min={1} max={365} value={days} onChange={(e) => setDays(Math.min(365, Math.max(1, Number(e.target.value) || 30)))} />
          </Field>
          <CheckField label="Add AI executive summary" checked={aiSummary && !!status.data?.enabled} disabled={!status.data?.enabled} onChange={(e) => setAiSummary(e.target.checked)} />
          <Button icon={Sparkles} loading={task.running} onClick={() => void generate()}>Generate</Button>
        </div>
        <p className="muted" style={{ marginTop: 8 }}>
          Figures come from ProofChain records. The optional summary is AI-generated and is labelled as such in the file.
          Each file&apos;s SHA-256 fingerprint is recorded in the audit log.
        </p>
        <TaskStatus task={task.task} />
        {error && <Notice kind="error">{error}</Notice>}
      </Card>
      <Card title="Generated reports" style={{ marginTop: 16 }}>
        {list.error ? <Notice kind="error">{apiError(list.error)}</Notice> : null}
        <DataTable bare rowKey={(t) => t.id} rows={list.data ?? []} loading={list.loading} columns={columns} empty="No reports yet" />
      </Card>
    </Page>
  );
}
