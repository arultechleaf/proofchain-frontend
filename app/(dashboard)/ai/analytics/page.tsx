'use client';

/**
 * VIEW — AI business analytics and predictions.
 *  - Metrics: numbers computed from ProofChain records (facts).
 *  - Insights: AI narrative and recommendations written from those numbers.
 *  - Predictions: rule-based risk scores from the records, explained by AI (predictions, not facts).
 */
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, Lightbulb, RefreshCw, Sparkles, TrendingUp } from 'lucide-react';
import { aiApi } from '@/lib/api';
import { apiError, formatDate, formatMoney } from '@/lib/utils';
import {
  Button, Card, Column, DataTable, Grid, Notice, Page, PageHeader, Select, StatCard, Tabs, useAsync,
} from '@/components/ui';
import { AiDisabledNotice, AiLabel, AiText, FactLabel, RiskBadge, ScoreBar, TaskStatus } from '@/components/ai/AiBits';
import { useAiTask } from '@/controllers/useAiTask';
import {
  INSIGHT_KINDS, PREDICTION_LABELS, type AiInsight, type AiPrediction, type AiStatus, type BusinessMetrics,
} from '@/models/ai';

type Tab = 'metrics' | 'insights' | 'predictions';

export default function AiAnalyticsPage() {
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'metrics');
  const status = useAsync<AiStatus>(async () => (await aiApi.health()).data.data, []);
  return (
    <Page>
      <PageHeader title="AI analytics & predictions" />
      <AiDisabledNotice enabled={status.data?.enabled} />
      <div style={{ marginBottom: 16 }}>
        <Tabs<Tab> value={tab} onChange={setTab} options={[
          { key: 'metrics', label: 'Business metrics' },
          { key: 'insights', label: 'AI insights' },
          { key: 'predictions', label: 'Predictions' },
        ]} />
      </div>
      {tab === 'metrics' && <MetricsTab />}
      {tab === 'insights' && <InsightsTab />}
      {tab === 'predictions' && <PredictionsTab />}
    </Page>
  );
}

function MetricsTab() {
  const [days, setDays] = useState(30);
  const m = useAsync<BusinessMetrics>(async () => (await aiApi.metrics(days)).data.data, [days]);
  const d = m.data;
  const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v}%`);
  return (
    <>
      <div className="ai-row" style={{ marginBottom: 12 }}>
        <FactLabel />
        <Select className="form-input" value={String(days)} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
          {[1, 7, 30, 90, 365].map((n) => <option key={n} value={n}>{n === 1 ? 'Last 24 hours' : `Last ${n} days`}</option>)}
        </Select>
      </div>
      {m.error ? <Notice kind="error">{apiError(m.error)}</Notice> : null}
      <Grid cols={4}>
        <StatCard label="Sales" loading={m.loading} value={formatMoney(d?.sales.sales)} hint={`${d?.sales.invoices ?? 0} invoices · ${formatMoney(d?.sales.collected)} collected`} />
        <StatCard label="Outstanding" color="#f5a524" loading={m.loading} value={formatMoney(d?.sales.outstanding)} hint={`${d?.sales.openInvoices ?? 0} open invoices`} />
        <StatCard label="Received" loading={m.loading} value={formatMoney(d?.payments.received)} hint={`${d?.payments.receivedCount ?? 0} payments in · ${formatMoney(d?.payments.paidOut)} paid out`} />
        <StatCard label="New customers" loading={m.loading} value={d?.newCustomers ?? 0} />
        <StatCard label="Online payment success" loading={m.loading} value={pct(d?.payments.online.successRate)} hint={`${d?.payments.online.ordersPaid ?? 0} of ${d?.payments.online.ordersCreated ?? 0} Razorpay orders paid`} />
        <StatCard label="Subscription payments" loading={m.loading} value={pct(d?.payments.subscriptionPayments.successRate)} hint={`${d?.payments.subscriptionPayments.paid ?? 0} paid · ${d?.payments.subscriptionPayments.failed ?? 0} failed · ${d?.payments.subscriptionPayments.abandoned ?? 0} not completed`} />
        <StatCard label="Active subscriptions" loading={m.loading} value={d?.subscriptions.active ?? 0} hint={`${d?.subscriptions.expiringIn7Days ?? 0} end within 7 days · ${d?.subscriptions.newInRange ?? 0} new`} />
        <StatCard label="Pending approvals" color="#f5a524" loading={m.loading} value={d?.approvals.pending ?? 0} hint={`${d?.approvals.pendingOver3Days ?? 0} waiting over 3 days`} />
      </Grid>
      <Card title="Sales and collections by month" icon={BarChart3} style={{ marginTop: 16 }}>
        <div style={{ width: '100%', height: 280 }}>
          <ResponsiveContainer>
            <BarChart data={d?.revenueByMonth ?? []} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(40, 56, 48,0.4)" vertical={false} />
              <XAxis dataKey="month" stroke="#7b8a82" fontSize={11} tickLine={false} />
              <YAxis stroke="#7b8a82" fontSize={11} tickLine={false} axisLine={false} width={56}
                tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
              <Tooltip
                cursor={{ fill: 'rgba(34, 197, 94,0.08)' }}
                contentStyle={{ background: '#0f1512', border: '1px solid rgba(34, 197, 94,0.25)', borderRadius: 8, fontSize: 12, color: '#fff' }}
                formatter={(v, name) => [formatMoney(Number(v)), name === 'sales' ? 'Sales' : 'Collected']}
              />
              <Legend formatter={(v) => (v === 'sales' ? 'Sales' : 'Collected')} wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="sales" fill="#15803d" radius={[4, 4, 0, 0]} />
              <Bar dataKey="collected" fill="#93e02e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </>
  );
}

function InsightsTab() {
  const [kind, setKind] = useState<string>(INSIGHT_KINDS[0].key);
  const [days, setDays] = useState('');
  const [filter, setFilter] = useState('');
  const list = useAsync<AiInsight[]>(async () => (await aiApi.insights(filter || undefined)).data.data, [filter]);
  const task = useAiTask(() => void list.reload());
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    setError(null);
    try {
      task.track((await aiApi.requestInsight(kind, Number(days) || undefined)).data.data);
    } catch (err) {
      setError(apiError(err));
    }
  };

  return (
    <>
      <Card title="Generate an insight" icon={Lightbulb}>
        <div className="ai-form-row">
          <Select className="form-input" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Insight type">
            {INSIGHT_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </Select>
          <input className="form-input" type="number" min={1} max={365} placeholder="Days (default 30; daily = 1)" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Days" />
          <Button icon={Sparkles} loading={task.running} onClick={() => void generate()}>Generate</Button>
        </div>
        <TaskStatus task={task.task} />
        {error && <Notice kind="error">{error}</Notice>}
      </Card>

      <div className="ai-row" style={{ margin: '16px 0 8px' }}>
        <Select className="form-input" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter">
          <option value="">All insights</option>
          {INSIGHT_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          <option value="predictions_overview">Predictions overview</option>
        </Select>
      </div>
      {list.error ? <Notice kind="error">{apiError(list.error)}</Notice> : null}
      {!list.loading && !list.data?.length && <p className="muted">No insights yet.</p>}
      {list.data?.map((i) => (
        <Card key={i.id} title={i.title} icon={TrendingUp} style={{ marginBottom: 12 }}>
          <div className="ai-section-head"><AiLabel /><span className="muted">{formatDate(i.createdAt)}</span></div>
          <AiText text={i.narrative} />
          {i.recommendations?.length ? (
            <>
              <strong>Recommendations</strong>
              <ul className="ai-list">{i.recommendations.map((r, n) => <li key={n}>{r}</li>)}</ul>
            </>
          ) : null}
          {i.metrics && (
            <details style={{ marginTop: 8 }}>
              <summary>Figures used <FactLabel /></summary>
              <pre className="ai-mono" style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(i.metrics, null, 2)}</pre>
            </details>
          )}
        </Card>
      ))}
    </>
  );
}

function PredictionsTab() {
  const [kind, setKind] = useState('');
  const list = useAsync<AiPrediction[]>(async () => (await aiApi.predictions(kind || undefined)).data.data, [kind]);
  const task = useAiTask(() => void list.reload());
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setError(null);
    try {
      task.track((await aiApi.runPredictions()).data.data);
    } catch (err) {
      setError(apiError(err));
    }
  };

  const columns: Column<AiPrediction>[] = [
    { header: 'Type', cell: (p) => PREDICTION_LABELS[p.kind] ?? p.kind, nowrap: true },
    { header: 'Subject', cell: (p) => String(p.evidence?.label ?? '—') },
    { header: 'Score', cell: (p) => <ScoreBar score={p.score} level={p.level} />, width: 130 },
    { header: 'Level', cell: (p) => <RiskBadge level={p.level} /> },
    {
      header: 'Why', cell: (p) => (
        <div>
          {p.explanation && <div><AiText text={p.explanation} /></div>}
          <details><summary className="muted">Evidence</summary>
            <pre className="ai-mono" style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify({ ...p.evidence, label: undefined }, null, 2)}</pre>
          </details>
        </div>
      ),
    },
  ];

  return (
    <>
      <Notice kind="info">
        Predictions are risk scores from fixed rules applied to your records, with AI explanations. They are estimates, not verified facts.
      </Notice>
      <div className="ai-row" style={{ margin: '12px 0' }}>
        <Button icon={RefreshCw} loading={task.running} onClick={() => void run()}>Recalculate</Button>
        <Select className="form-input" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Prediction type">
          <option value="">All predictions</option>
          {Object.entries(PREDICTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <AiLabel prediction />
      </div>
      <TaskStatus task={task.task} />
      {error && <Notice kind="error">{error}</Notice>}
      {list.error ? <Notice kind="error">{apiError(list.error)}</Notice> : null}
      <Card>
        <DataTable rowKey={(p) => p.id} rows={list.data ?? []} loading={list.loading} columns={columns} bare
          empty="No predictions yet. Press Recalculate." />
      </Card>
    </>
  );
}
