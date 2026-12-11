'use client';

/** Small shared pieces for the AI pages: the "AI-generated" label, risk badges and task status. */
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Loader2, Sparkles, XCircle } from 'lucide-react';
import type { AiTask, RiskLevel } from '@/models/ai';
import { TASK_LABELS } from '@/models/ai';

export function AiLabel({ prediction }: { prediction?: boolean }) {
  return (
    <span className="ai-label" title={prediction ? 'Prediction from rules and AI. Not a verified fact.' : 'Written by AI. Check it before relying on it.'}>
      <Sparkles size={12} /> {prediction ? 'AI prediction' : 'AI-generated'}
    </span>
  );
}

export function FactLabel() {
  return <span className="ai-label ai-label-fact" title="Computed from ProofChain records">Verified data</span>;
}

export function RiskBadge({ level }: { level: RiskLevel | null | undefined }) {
  if (!level) return <span className="muted">—</span>;
  return <span className={`ai-risk ai-risk-${level}`}>{level}</span>;
}

export function ScoreBar({ score, level }: { score: number; level: RiskLevel }) {
  return (
    <div className="ai-score" aria-label={`Score ${score} of 100`}>
      <div className={`ai-score-fill ai-risk-${level}`} style={{ width: `${Math.max(3, score)}%` }} />
      <span>{score}</span>
    </div>
  );
}

export function TaskStatus({ task }: { task: AiTask | null }) {
  if (!task) return null;
  const label = TASK_LABELS[task.type] ?? task.type;
  if (task.status === 'queued' || task.status === 'running') {
    return <div className="ai-task ai-task-running"><Loader2 size={14} className="spin" /> {label} {task.status === 'queued' ? 'queued' : 'in progress'}…</div>;
  }
  if (task.status === 'failed') {
    return <div className="ai-task ai-task-failed"><XCircle size={14} /> {label} failed: {task.error ?? 'unknown error'}</div>;
  }
  return <div className="ai-task ai-task-done"><CheckCircle2 size={14} /> {label} finished.</div>;
}

export function AiDisabledNotice({ enabled }: { enabled: boolean | undefined }) {
  if (enabled !== false) return null;
  return (
    <div className="ai-disabled">
      <AlertTriangle size={16} />
      <span>
        AI features are switched off on the server (set <code>AI_ENABLED=true</code> and <code>OPENAI_API_KEY</code>).
        Pages that only show stored data still work. <Link href="/settings">Settings</Link>
      </span>
    </div>
  );
}

/** Renders plain text with line breaks and simple "• " / "- " bullets. AI text is shown as text, never as HTML. */
export function AiText({ text }: { text: string | null | undefined }) {
  if (!text) return <p className="muted">—</p>;
  return (
    <div className="ai-text">
      {text.split('\n').map((line, i) => (line.trim() ? <p key={i}>{line}</p> : <br key={i} />))}
    </div>
  );
}
