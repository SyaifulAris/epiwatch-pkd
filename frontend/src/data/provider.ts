import type {
  Alert, AlertStatus, AnalyticsQuery, AnalyticsResult, AuditEntry, CaseFilter, CaseView, DailyReport, DashboardSummary,
  DataQualityResult, DiseaseRule, FacilityPerformance, GeoResult, ImportPreview, Page, PeriodKey, ReportArchiveEntry, Role, Scope,
  SyncRun, SyncStatus, User, WeeklyReport, WorkflowPatch
} from '../lib/types';

export interface LoginInput { username?: string; password?: string; otp?: string; role?: Role }

/** One contract: DemoProvider (in-browser; synthetic demo or local real-data mode) and ApiProvider (FastAPI backend). */
export interface DataProvider {
  mode: 'demo' | 'local' | 'api';
  login(input: LoginInput): Promise<User>;
  logout(): Promise<void>;
  me(): Promise<User | null>;
  syncStatus(): Promise<SyncStatus>;
  dashboard(scope: Scope): Promise<DashboardSummary>;
  listCases(f: CaseFilter): Promise<Page<CaseView>>;
  getCase(id: string): Promise<CaseView | null>;
  updateWorkflow(id: string, patch: WorkflowPatch): Promise<CaseView>;
  exportCases(f: CaseFilter, format: 'xlsx' | 'csv'): Promise<Blob>;
  analytics(q: AnalyticsQuery): Promise<AnalyticsResult>;
  facilityPerformance(q: AnalyticsQuery): Promise<FacilityPerformance>;
  dataQuality(): Promise<DataQualityResult>;
  geo(q: { period: PeriodKey; from?: string; to?: string; disease?: string }): Promise<GeoResult>;
  listAlerts(): Promise<Alert[]>;
  transitionAlert(id: string, input: { to?: AlertStatus; note?: string; assigned_officer?: string | null }): Promise<Alert>;
  rerunEws(): Promise<{ created: Alert[] }>;
  listRules(): Promise<DiseaseRule[]>;
  saveRule(rule: DiseaseRule): Promise<DiseaseRule>;
  approveRule(code: string, activate: boolean): Promise<DiseaseRule>;
  runSync(): Promise<{ run: SyncRun; created: Alert[] }>;
  syncRuns(): Promise<SyncRun[]>;
  dailyReport(date?: string, at?: number): Promise<DailyReport>;
  weeklyReport(year: number, week: number): Promise<WeeklyReport>;
  reportArchive(): Promise<ReportArchiveEntry[]>;
  importPreview(file: File, mapping?: Record<string, string | null>): Promise<ImportPreview>;
  importCommit(preview: ImportPreview): Promise<{ inserted: number; updated: number; duplicates: number }>;
  listUsers(): Promise<User[]>;
  saveUser(u: Partial<User> & { password?: string }): Promise<User>;
  auditLog(): Promise<AuditEntry[]>;
  officers(): Promise<string[]>;
  lookups(): Promise<{ mukims: string[]; facilities: string[] }>;
  demoSetFailure?(on: boolean): Promise<void>;
  demoReset?(): Promise<void>;
  clearLocalData?(): Promise<void>;
}
