/** MODEL — AI Automation types (mirror the backend's src/ai entities). */

export type AiTaskStatus = 'queued' | 'running' | 'completed' | 'failed';
export type RiskLevel = 'low' | 'medium' | 'high';

export interface AiTask {
  id: number;
  companyId: number | null;
  userId: number | null;
  type: 'document_analysis' | 'document_compare' | 'analytics' | 'predictions' | 'report' | 'workflow';
  status: AiTaskStatus;
  input: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
  error: string | null;
  attempts: number;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface AiStatus {
  enabled: boolean;
  provider: string;
  configured: boolean;
  model: string;
  maxTokens: number;
  dailyTokenLimit: number;
  queue: 'bullmq' | 'in-process';
}

export interface AiUsageRow {
  feature: string;
  calls: number;
  tokens: number;
  errors: number;
}

export interface AiConversation {
  id: number;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessage {
  id: number;
  conversationId: number;
  role: 'user' | 'assistant' | 'tool';
  content: string | null;
  toolCalls: Array<{ name: string; arguments: unknown; rows?: number; error?: string }> | null;
  totalTokens: number;
  createdAt: string;
}

export interface AiDocument {
  id: number;
  companyId: number;
  documentKey: string;
  version: number;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  deliveryId: number | null;
  createdAt: string;
}

export interface AiDocumentAnalysis {
  id: number;
  documentId: number;
  comparedDocumentId: number | null;
  kind: 'analysis' | 'comparison';
  summary: string | null;
  findings: {
    documentType?: string | null;
    extracted?: Record<string, unknown>;
    missingInformation?: string[];
    suspiciousItems?: string[];
    differences?: Array<{ field: string; before: string; after: string }>;
    suspiciousDifferences?: string[];
    identicalFiles?: boolean;
    truncated?: boolean;
  } | null;
  integrity: Record<string, unknown> | null;
  riskLevel: RiskLevel | null;
  createdAt: string;
}

export interface AiDocumentDetail {
  document: AiDocument;
  versions: AiDocument[];
  analyses: AiDocumentAnalysis[];
  proof: {
    delivery: { id: number; deliveryReference: string; status: string; blockchainStatus: string };
    proofs: Array<{ id: number; payloadHash: string; verificationStatus: string; blockchainTransaction?: { transactionHash: string | null } | null }>;
  } | null;
}

export interface AiInsight {
  id: number;
  kind: string;
  title: string;
  metrics: Record<string, unknown> | null;
  narrative: string | null;
  recommendations: string[] | null;
  periodStart: string | null;
  periodEnd: string | null;
  createdAt: string;
}

export interface AiPrediction {
  id: number;
  kind: string;
  subjectType: string | null;
  subjectId: number | null;
  score: number;
  level: RiskLevel;
  evidence: (Record<string, unknown> & { label?: string }) | null;
  explanation: string | null;
  createdAt: string;
}

export interface BusinessMetrics {
  period: { from: string; to: string };
  sales: { invoices: number; sales: number; collected: number; openInvoices: number; outstanding: number };
  payments: {
    received: number; receivedCount: number; paidOut: number; paidOutCount: number;
    online: { ordersCreated: number; ordersPaid: number; unpaidOrders: number; successRate: number | null };
    subscriptionPayments: { total: number; paid: number; failed: number; abandoned: number; successRate: number | null; revenue: number };
  };
  subscriptions: { active: number; newInRange: number; expiredInRange: number; expiringIn7Days: number; byPlan: Array<{ plan: string; count: number; revenue: number }> };
  approvals: { pending: number; pendingOver3Days: number; oldestPendingDays: number };
  deliveries: Record<string, number>;
  newCustomers: number;
  revenueByMonth: Array<{ month: string; invoices: number; sales: number; collected: number }>;
}

export const AI_EVENTS = [
  'CUSTOMER_CREATED', 'SUBSCRIPTION_CREATED', 'SUBSCRIPTION_EXPIRING', 'PAYMENT_SUCCESSFUL', 'PAYMENT_FAILED',
  'DOCUMENT_UPLOADED', 'DOCUMENT_VERSION_UPDATED', 'APPROVAL_REQUESTED', 'APPROVAL_COMPLETED', 'APPROVAL_PENDING',
] as const;

export const AI_STEP_ACTIONS = [
  { key: 'ai_summary', label: 'AI summary of the event' },
  { key: 'notify_users', label: 'Notify the team' },
  { key: 'request_approval', label: 'Propose an action for human approval' },
  { key: 'analyze_document', label: 'Analyse the uploaded document' },
] as const;

export interface AiWorkflowStep {
  id?: number;
  stepOrder?: number;
  action: string;
  config: Record<string, unknown> | null;
}

export interface AiWorkflow {
  id: number;
  companyId: number | null;
  name: string;
  event: string;
  isActive: boolean;
  steps: AiWorkflowStep[];
  createdAt: string;
}

export interface AiWorkflowLog {
  id: number;
  workflowId: number;
  workflow?: { id: number; name: string };
  event: string;
  eventPayload: Record<string, unknown> | null;
  status: 'running' | 'completed' | 'failed';
  stepResults: Array<{ step: number; action: string; ok: boolean; output?: unknown; error?: string }> | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface AiApproval {
  id: number;
  action: string;
  title: string;
  payload: Record<string, unknown> | null;
  status: 'pending' | 'approved' | 'rejected' | 'executed' | 'failed';
  decidedAt: string | null;
  note: string | null;
  createdAt: string;
}

export interface AiDashboard {
  status: AiStatus;
  usage: AiUsageRow[];
  tasks: Partial<Record<AiTaskStatus, number>>;
  pendingApprovals: number;
  insights: AiInsight[];
  risks: AiPrediction[];
}

export const INSIGHT_KINDS = [
  { key: 'daily_summary', label: 'Daily summary' },
  { key: 'monthly_revenue', label: 'Monthly revenue' },
  { key: 'customer_activity', label: 'Customer activity' },
  { key: 'subscription_performance', label: 'Subscription performance' },
  { key: 'payment_performance', label: 'Payment success & failures' },
  { key: 'business_insights', label: 'Business insights' },
] as const;

export const PREDICTION_LABELS: Record<string, string> = {
  renewal_risk: 'Subscription renewal risk',
  customer_inactivity: 'Customer inactivity',
  payment_failures: 'Payment failure pattern',
  approval_delay: 'Approval delay',
  workflow_bottleneck: 'Workflow bottleneck',
  business_trend: 'Business trend',
};

export const REPORT_TYPES = [
  { key: 'customers', label: 'Customers' },
  { key: 'payments', label: 'Payments' },
  { key: 'subscriptions', label: 'Subscriptions' },
  { key: 'documents', label: 'Documents' },
  { key: 'approvals', label: 'Approvals' },
  { key: 'business', label: 'Business performance' },
] as const;

export const TASK_LABELS: Record<AiTask['type'], string> = {
  document_analysis: 'Document analysis',
  document_compare: 'Version comparison',
  analytics: 'Business insight',
  predictions: 'Predictions',
  report: 'Report',
  workflow: 'Workflow run',
};
