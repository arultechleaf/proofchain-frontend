'use client';

/**
 * VIEW — AI document intelligence: upload documents (and new versions), run AI analysis or version
 * comparison, see the stored results and download them as PDF. File hashes and the linked delivery's
 * blockchain proof are shown separately from the AI findings, which are never verification.
 */
import { useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Download, FileSearch, FileUp, GitCompare, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { aiApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { canWrite } from '@/components/ui';
import { apiError, downloadBlob, formatDate } from '@/lib/utils';
import {
  Button, Card, Column, DataTable, EmptyState, Field, Grid, KeyValue, Notice, Page, PageHeader, Select, Spinner, useAsync, useConfirm,
} from '@/components/ui';
import { AiDisabledNotice, AiLabel, AiText, FactLabel, RiskBadge, TaskStatus } from '@/components/ai/AiBits';
import { useAiTask } from '@/controllers/useAiTask';
import type { AiDocument, AiDocumentAnalysis, AiDocumentDetail, AiStatus } from '@/models/ai';

const ACCEPT = '.pdf,.txt,.csv,.json,.md,application/pdf,text/plain,text/csv,application/json,text/markdown';

export default function AiDocumentsPage() {
  const params = useSearchParams();
  const { user } = useAuth();
  const writable = canWrite(user?.role);
  const status = useAsync<AiStatus>(async () => (await aiApi.health()).data.data, []);
  const docs = useAsync<AiDocument[]>(async () => (await aiApi.documents()).data.data, []);
  const [selected, setSelected] = useState<number | null>(Number(params.get('id')) || null);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const { confirm, dialog } = useConfirm();

  // Only the latest version of each document is listed; older versions appear in its detail.
  const latest = Object.values(
    (docs.data ?? []).reduce<Record<string, AiDocument>>((acc, d) => {
      if (!acc[d.documentKey] || acc[d.documentKey].version < d.version) acc[d.documentKey] = d;
      return acc;
    }, {}),
  ).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  const columns: Column<AiDocument>[] = [
    { header: 'Document', cell: (d) => <button type="button" className="btn-link" onClick={() => setSelected(d.id)}>{d.title}</button> },
    { header: 'Version', cell: (d) => `v${d.version}`, align: 'center' },
    { header: 'File', cell: (d) => <span className="muted">{d.fileName} · {(d.sizeBytes / 1024).toFixed(0)} KB</span> },
    { header: 'Uploaded', cell: (d) => formatDate(d.createdAt), nowrap: true },
  ];

  return (
    <Page>
      <PageHeader title="AI document analysis" />
      <AiDisabledNotice enabled={status.data?.enabled} />
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      {writable !== false && (
        <UploadCard
          onUploaded={(d) => { setMessage({ kind: 'success', text: `Uploaded "${d.title}" (v${d.version}).` }); void docs.reload(); setSelected(d.id); }}
          onError={(text) => setMessage({ kind: 'error', text })}
        />
      )}
      <Grid cols={2} style={{ marginTop: 16 }}>
        <Card title="Documents" icon={FileSearch}>
          {docs.error ? <Notice kind="error">{apiError(docs.error)}</Notice> : null}
          <DataTable bare rowKey={(d) => d.id} rows={latest} loading={docs.loading} columns={columns}
            empty={<EmptyState icon={FileUp} title="No documents uploaded yet" />} />
        </Card>
        {selected ? (
          <DocumentDetail
            key={selected} id={selected}
            onChanged={() => void docs.reload()}
            onDeleted={() => { setSelected(null); void docs.reload(); }}
            confirm={confirm}
          />
        ) : (
          <Card title="Details"><p className="muted">Choose a document to see its versions and analyses.</p></Card>
        )}
      </Grid>
      {dialog}
    </Page>
  );
}

function UploadCard({ onUploaded, onError }: { onUploaded: (d: AiDocument) => void; onError: (t: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [deliveryId, setDeliveryId] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const upload = async () => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { onError('The file is larger than 10 MB'); return; }
    setBusy(true);
    try {
      const d = (await aiApi.uploadDocument(file, { title: title || undefined, deliveryId: Number(deliveryId) || undefined })).data.data;
      setFile(null); setTitle(''); setDeliveryId('');
      if (input.current) input.current.value = '';
      onUploaded(d);
    } catch (err) {
      onError(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Upload a document" icon={Upload}>
      <div className="ai-form-row">
        <Field label="File (PDF, TXT, CSV, JSON, MD · max 10 MB)" required>
          <input ref={input} className="form-input" type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </Field>
        <Field label="Title">
          <input className="form-input" type="text" value={title} maxLength={200} placeholder="Defaults to the file name" onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Linked delivery ID" hint="Optional: shows the delivery's blockchain proof next to the analysis">
          <input className="form-input" type="number" min={1} value={deliveryId} onChange={(e) => setDeliveryId(e.target.value)} />
        </Field>
        <Button icon={Upload} loading={busy} disabled={!file} onClick={() => void upload()}>Upload</Button>
      </div>
    </Card>
  );
}

function DocumentDetail({ id, onChanged, onDeleted, confirm }: {
  id: number; onChanged: () => void; onDeleted: () => void;
  confirm: ReturnType<typeof useConfirm>['confirm'];
}) {
  const detail = useAsync<AiDocumentDetail>(async () => (await aiApi.document(id)).data.data, [id]);
  const task = useAiTask(() => { void detail.reload(); onChanged(); });
  const [compareWith, setCompareWith] = useState('');
  const [error, setError] = useState<string | null>(null);
  const versionInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const d = detail.data;
  // Default comparison target: the newest other version.
  const otherVersions = d ? d.versions.filter((v) => v.id !== d.document.id) : [];
  const compareTarget = compareWith || (otherVersions.length ? String(otherVersions[otherVersions.length - 1].id) : '');

  const run = async (fn: () => Promise<{ data: { data: unknown } }>) => {
    setError(null);
    try {
      task.track((await fn()).data.data as never);
    } catch (err) {
      setError(apiError(err));
    }
  };

  const uploadVersion = async (file: File | undefined) => {
    if (!file || !d) return;
    setUploading(true);
    setError(null);
    try {
      await aiApi.uploadDocument(file, { documentKey: d.document.documentKey });
      onChanged();
      void detail.reload();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setUploading(false);
      if (versionInput.current) versionInput.current.value = '';
    }
  };

  const remove = async () => {
    if (!d || !(await confirm({ title: 'Delete this version?', message: `v${d.document.version} of "${d.document.title}" and its analyses will be deleted.`, confirmLabel: 'Delete' }))) return;
    try {
      await aiApi.deleteDocument(d.document.id);
      onDeleted();
    } catch (err) {
      setError(apiError(err));
    }
  };

  const pdf = async (a: AiDocumentAnalysis) => {
    try {
      const res = await aiApi.analysisPdf(a.id);
      downloadBlob(res.data, `analysis-${a.id}.pdf`);
    } catch (err) {
      setError(apiError(err));
    }
  };

  if (detail.loading && !d) return <Card title="Details"><Spinner /></Card>;
  if (detail.error || !d) return <Card title="Details"><Notice kind="error">{apiError(detail.error, 'Document not found')}</Notice></Card>;

  return (
    <Card
      title={`${d.document.title} · v${d.document.version}`} icon={FileSearch}
      action={<Button variant="ghost" size="sm" icon={Trash2} onClick={() => void remove()}>Delete</Button>}
    >
      <div className="ai-section-head"><FactLabel /></div>
      <KeyValue rows={[
        ['SHA-256', <span key="h" className="ai-mono">{d.document.sha256}</span>],
        ['Uploaded', formatDate(d.document.createdAt)],
        ['Versions', d.versions.map((v) => `v${v.version}`).join(', ')],
        ...(d.proof ? [[
          'Linked delivery',
          <span key="p">
            <ShieldCheck size={13} /> {d.proof.delivery.deliveryReference} · {d.proof.delivery.status} · blockchain {d.proof.delivery.blockchainStatus}
            {d.proof.proofs.length ? ` · proof ${d.proof.proofs[d.proof.proofs.length - 1].verificationStatus}` : ''}
          </span>,
        ] as [string, React.ReactNode]] : []),
      ]} />

      <div className="ai-row" style={{ margin: '12px 0' }}>
        <Button icon={FileSearch} loading={task.running && task.task?.type === 'document_analysis'} disabled={task.running} onClick={() => void run(() => aiApi.analyzeDocument(d.document.id))}>Analyse</Button>
        {d.versions.length > 1 && (
          <>
            <Select className="form-input" value={compareTarget} onChange={(e) => setCompareWith(e.target.value)} aria-label="Compare with">
              {otherVersions.map((v) => <option key={v.id} value={v.id}>v{v.version} · {v.fileName}</option>)}
            </Select>
            <Button variant="secondary" icon={GitCompare} disabled={task.running || !compareTarget} onClick={() => void run(() => aiApi.compareDocuments(d.document.id, Number(compareTarget)))}>Compare</Button>
          </>
        )}
        <input ref={versionInput} type="file" accept={ACCEPT} hidden onChange={(e) => void uploadVersion(e.target.files?.[0])} />
        <Button variant="secondary" icon={Upload} loading={uploading} onClick={() => versionInput.current?.click()}>New version</Button>
      </div>
      <TaskStatus task={task.task} />
      {error && <Notice kind="error">{error}</Notice>}

      {d.analyses.length === 0 && <p className="muted">No analysis yet.</p>}
      {d.analyses.map((a) => <AnalysisView key={a.id} a={a} onPdf={() => void pdf(a)} />)}
    </Card>
  );
}

function AnalysisView({ a, onPdf }: { a: AiDocumentAnalysis; onPdf: () => void }) {
  const f = a.findings ?? {};
  return (
    <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: 12, marginTop: 12 }}>
      <div className="ai-section-head">
        <strong>{a.kind === 'analysis' ? 'Analysis' : `Comparison with document #${a.comparedDocumentId}`}</strong>
        <AiLabel /> <span className="muted">Risk:</span> <RiskBadge level={a.riskLevel} />
        <span className="muted">{formatDate(a.createdAt)}</span>
        <Button variant="link" size="sm" icon={Download} onClick={onPdf}>PDF</Button>
      </div>
      {f.documentType && <p><span className="muted">Type:</span> {f.documentType}</p>}
      <AiText text={a.summary} />
      {f.extracted && Object.keys(f.extracted).length > 0 && (
        <details><summary>Extracted information</summary>
          <KeyValue rows={Object.entries(f.extracted).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)])} />
        </details>
      )}
      <List title="Missing information" items={f.missingInformation} />
      <List title="Suspicious items" items={f.suspiciousItems} warn />
      {f.differences && f.differences.length > 0 && (
        <DataTable bare compact serial={false} rowKey={(r) => r.field + r.before} rows={f.differences}
          columns={[{ header: 'Field', cell: (r) => r.field }, { header: 'Before', cell: (r) => r.before }, { header: 'After', cell: (r) => r.after }]} />
      )}
      <List title="Suspicious differences" items={f.suspiciousDifferences} warn />
      {f.identicalFiles && <p className="muted">The two files are byte-for-byte identical (same SHA-256).</p>}
      {f.truncated && <p className="muted">Only the first part of a long document was analysed.</p>}
    </div>
  );
}

function List({ title, items, warn }: { title: string; items?: string[]; warn?: boolean }) {
  if (!items?.length) return null;
  return (
    <div style={{ marginTop: 8 }}>
      <strong style={warn ? { color: 'var(--color-danger)' } : undefined}>{title}</strong>
      <ul className="ai-list">{items.map((s, i) => <li key={i}>{s}</li>)}</ul>
    </div>
  );
}
