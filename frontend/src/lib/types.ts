// Shared data contract between the frontend, the in-browser demo engine and the FastAPI backend.
export type Role = 'epid' | 'cdc_mo' | 'ppka' | 'dho' | 'sysadmin';
export type Lang = 'ms' | 'en';
export type Sex = 'M' | 'F' | 'U';
export type RegStatus = 'pending' | 'registered' | 'rejected' | 'duplicate' | 'referred' | 'unknown';
export type InvStatus = 'not_started' | 'in_progress' | 'completed' | 'unknown';
export type ActionDoc = 'documented' | 'no_documented' | 'confirmed_none';
export type CaseClass = 'suspected' | 'probable' | 'clinical' | 'epi_linked' | 'confirmed' | 'other' | 'unknown';
export type Priority = 'critical' | 'high' | 'medium' | 'low';
export type CoordSource = 'source_gps' | 'field_investigation' | 'address_geocode' | 'premise' | 'locality_centroid';
export type CaseCategory =
  | 'pending_registration' | 'pending_investigation' | 'in_progress' | 'overdue' | 'completed'
  | 'closed' | 'referred' | 'rejected_duplicate' | 'unknown';
export type DateField = 'onset' | 'diagnosis' | 'notification' | 'receipt' | 'registration';
export type PeriodKey = 'today' | 'yesterday' | '7d' | '14d' | '30d' | 'this_week' | 'prev_week' | 'this_month' | 'ytd' | 'custom' | 'all';
export type StatusKey =
  | 'all' | 'new' | 'pending_registration' | 'registered' | 'pending_investigation' | 'in_progress' | 'no_action'
  | 'confirmed_no_action' | 'overdue' | 'completed' | 'closed' | 'referred' | 'rejected_duplicate' | 'unknown'
  | 'incomplete' | 'pending_geocode' | 'late' | 'outbreak';
export type SortKey = 'priority' | 'longest' | 'recent' | 'disease' | 'locality' | 'officer';
export type Scope = 'today' | '7d' | '30d';

export interface CaseNote {
  at: string;
  by: string;
  role: Role | 'system';
  action: string;
  from?: string | null;
  to?: string | null;
  note?: string | null;
}

/** Case record. Fields marked [S] come from the source system (eNotifikasi / import); [L] are maintained locally in EpiWatch. */
export interface CaseRecord {
  id: string;
  notification_id: string; // [S]
  case_ref: string; // [L] pseudonymised case ID
  registration_no: string | null; // [S]
  disease: string; // [S] rule code
  case_classification: CaseClass; // [S]
  age: number | null; // [S]
  sex: Sex; // [S]
  nationality: string | null; // [S]
  onset_date: string | null; // [S] YYYY-MM-DD
  diagnosis_date: string | null; // [S]
  notified_at: string | null; // [S] ISO
  received_at: string | null; // [S] ISO
  facility: string | null; // [S]
  facility_type: string | null;
  lab_confirmed: boolean | null; // [S]
  admitted: boolean | null; // [S]
  outcome: string | null; // [S]
  registration_status: RegStatus; // [S]
  registered_at: string | null; // [S]
  investigation_status: InvStatus; // [S]/[L]
  first_action_at: string | null; // [S]/[L]
  action_documentation: ActionDoc; // [L]
  assigned_officer: string | null; // [L]
  assigned_unit: string | null; // [L]
  investigation_completed_at: string | null; // [S]/[L]
  closed: boolean; // [S]/[L]
  closed_at: string | null;
  outbreak_id: string | null; // [L]
  district: string;
  mukim: string | null; // [S]
  locality: string | null; // [S]
  premise_category: string | null; // [S]
  institution: string | null; // [S]
  lat: number | null; // [L] WGS84
  lng: number | null;
  coord_source: CoordSource | null;
  geocode_confidence: number | null; // 0..1
  geocode_verified: boolean;
  source: 'enotifikasi' | 'import' | 'demo';
  first_seen_at: string; // [L] first synchronisation that retrieved the record
  first_seen_sync_id: string | null;
  last_updated_at: string;
  probable_duplicate_of: string | null; // [L] flagged, never auto-deleted
  local_fields: string[]; // names of fields overridden locally
  notes: CaseNote[]; // [L] audit trail of local workflow
}

export interface CaseView extends CaseRecord {
  disease_name: string;
  priority: Priority;
  age_group: string;
  action_deadline: string | null;
  elapsed_hours: number | null;
  overdue: boolean;
  late_notification: boolean | null; // null = cannot be assessed (missing timestamps or no verified deadline)
  category: CaseCategory;
  is_new: boolean; // received within last 24 h
  new_since_sync: boolean; // first retrieved in the latest successful synchronisation
  dq_flags: string[];
}

export interface CaseFilter {
  period?: PeriodKey;
  from?: string;
  to?: string;
  dateField?: DateField;
  disease?: string;
  mukim?: string;
  locality?: string;
  facility?: string;
  officer?: string;
  status?: StatusKey;
  search?: string;
  newSinceSync?: boolean;
  sort?: SortKey;
  page?: number;
  pageSize?: number;
  ids?: string[];
}

export interface Page<T> { items: T[]; total: number }

export interface WorkflowPatch {
  registration_status?: RegStatus;
  investigation_status?: InvStatus;
  action?: 'document_action' | 'confirm_no_action' | 'close' | 'reopen';
  assigned_officer?: string | null;
  assigned_unit?: string | null;
  geocode_verified?: boolean;
  note?: string;
}

export interface ClusterCfg { enabled: boolean; min_cases: number; window_days: number; group_by: 'locality' | 'institution' | 'radius'; radius_m: number; require_linkage: boolean }
export interface StatCfg { enabled: boolean; method: 'poisson' | 'ears_c2' | 'moving_average' | 'historical_limits' | 'farrington'; threshold: number; min_cases: number; level: 'district' | 'mukim' }

export interface DiseaseRule {
  code: string;
  name_ms: string;
  name_en: string;
  short: string;
  priority: Priority;
  status: 'draft' | 'active' | 'retired';
  verification: 'pending_verification' | 'verified';
  demo_only: boolean;
  case_definition: string;
  notification_deadline_hours: number | null;
  investigation_deadline_hours: number | null;
  single_case_alert: boolean;
  cluster: ClusterCfg;
  statistical: StatCfg;
  outbreak_verification: string;
  recommended_actions: string[];
  guideline_title: string;
  guideline_edition: string;
  effective_date: string | null;
  reference_url: string;
  approved_by: string | null;
  approved_at: string | null;
  updated_at: string | null;
}

export type AlertStatus = 'new' | 'acknowledged' | 'under_verification' | 'confirmed' | 'dismissed' | 'resolved';
export type AlertSeverity = 'critical' | 'high' | 'moderate' | 'information';
export type AlertMethod = 'rule_single' | 'rule_cluster' | 'statistical' | 'spatial';
export interface AlertEvent { at: string; by: string; from: AlertStatus | null; to: AlertStatus; note: string | null }
export interface Alert {
  id: string;
  code: string;
  disease: string;
  disease_name: string;
  severity: AlertSeverity;
  status: AlertStatus;
  method: AlertMethod;
  rule_code: string;
  trigger: string;
  group_key: string;
  locality: string | null;
  mukim: string | null;
  case_ids: string[];
  case_count: number;
  window_hours: number;
  detected_at: string;
  updated_at: string;
  evidence: string[];
  recommended_actions: string[];
  assigned_officer: string | null;
  outbreak_id: string | null;
  new_cases_since_review: number;
  center: { lat: number; lng: number; radius_m: number } | null;
  demo_rule: boolean;
  events: AlertEvent[];
}

export interface SyncRun {
  id: string;
  trigger: 'scheduled' | 'manual' | 'retry';
  slot: string | null; // 0800 | 1300 | 1700 | 2330
  mode: 'A' | 'B' | 'C' | 'D';
  started_at: string;
  finished_at: string | null;
  status: 'success' | 'failed' | 'skipped' | 'running';
  new_records: number;
  updated_records: number;
  duplicates: number;
  duration_ms: number;
  error: string | null;
  alerts_created: number;
}

export interface SyncStatus {
  data_mode: 'demo' | 'api';
  source_mode: 'A' | 'B' | 'C' | 'D';
  integration_verified: boolean;
  last_success: SyncRun | null;
  last_run: SyncRun | null;
  next_scheduled: string;
  stale: boolean;
  stale_reason: string | null;
  schedule: string[];
  timezone: string;
}

export interface User {
  id: string;
  username: string;
  full_name: string;
  role: Role;
  unit: string | null;
  active: boolean;
  mfa_enabled: boolean;
  last_login: string | null;
}

export type KpiColor = 'blue' | 'green' | 'amber' | 'red' | 'purple' | 'grey' | 'navy';
export interface Kpi { key: string; value: number; color: KpiColor; filter: CaseFilter | null; link: string | null; scope: string }

export interface DashboardSummary {
  generated_at: string;
  today: string;
  scope: Scope;
  kpis: Kpi[];
  today_by_disease: { key: string; name: string; count: number }[];
  trend: { date: string; count: number; baseline: number | null }[];
  baseline_note: string;
  active_alerts: Alert[];
  data_quality_score: number | null;
}

export interface AnalyticsQuery { period: PeriodKey; from?: string; to?: string; dateField: DateField; disease?: string; mukim?: string }
export interface CountItem { key: string; label: string; count: number }
export interface AnalyticsResult {
  range: { from: string; to: string };
  date_field: DateField;
  total: number;
  previous_total: number;
  pct_change: number | null;
  pct_change_note: string | null;
  undated: number;
  series: { date: string; count: number; rolling7: number | null; baseline: number | null }[];
  epicurve: { bin: string; [disease: string]: number | string }[];
  epicurve_keys: { key: string; label: string }[];
  epicurve_bin: 'day' | 'week';
  weekly: { label: string; count: number; last_year: number | null }[];
  top_diseases: CountItem[];
  by_age: CountItem[];
  by_sex: CountItem[];
  by_mukim: CountItem[];
  by_locality: CountItem[];
  by_facility: CountItem[];
  by_classification: CountItem[];
  by_status: CountItem[];
  timeliness: TimelinessSummary;
  incidence: { available: boolean; note: string; rows: { key: string; cases: number; population: number; rate: number }[] };
  baseline: { method: string; note: string };
}

export interface DelayStat { key: string; label: string; unit: 'h' | 'd'; median: number | null; p75: number | null; n: number; missing: number }
export interface TimelinessSummary {
  delays: DelayStat[];
  notification_on_time: { on_time: number; late: number; not_assessable: number; pct_on_time: number | null };
  response_on_time: { on_time: number; late: number; pending_within: number; not_assessable: number; pct_on_time: number | null };
  definitions: string[];
}

export interface FacilityRow {
  facility: string;
  facility_type: string | null;
  notifications: number;
  assessable: number;
  on_time: number;
  late: number;
  pct_on_time: number | null;
  median_diag_to_notif_d: number | null;
  median_notif_to_receipt_h: number | null;
  incomplete: number;
  duplicates: number;
}
export interface FacilityPerformance {
  range: { from: string; to: string };
  rows: FacilityRow[];
  trend: { label: string; pct_on_time: number | null; pct_complete: number | null }[];
  timeliness: TimelinessSummary;
  definitions: string[];
}

export interface DQComponent { key: string; label: string; count: number; weight: number; pct: number }
export interface DataQualityResult { score: number | null; n: number; components: DQComponent[]; method: string; flagged: CaseView[] }

export interface GeoPoint {
  id: string; case_ref: string; disease: string; disease_name: string; date: string | null; mukim: string | null; locality: string | null;
  lat: number; lng: number; coord_source: CoordSource | null; confidence: number | null; verified: boolean; approximate: boolean; category: CaseCategory;
}
export interface GeoResult {
  mode: 'points' | 'aggregate';
  points: GeoPoint[];
  aggregates: { mukim: string; lat: number; lng: number; count: number }[];
  excluded: { no_coords: number; outside_district: number; invalid: number; approximate: number };
  needs_verification: GeoPoint[];
  alerts: Alert[];
  district: { name: string; center: [number, number]; bbox: [number, number, number, number] };
}

export interface DailyReport {
  date: string;
  epiweek: string;
  generated_at: string;
  sync_time: string | null;
  slot: string | null;
  provisional: boolean;
  stale: boolean;
  text: string;
  whatsapp: string;
  table: { disease: string; today: number; yesterday: number; week: number; ytd: number }[];
}
export interface WeeklyReport { year: number; week: number; start: string; end: string; generated_at: string; text: string; table: { disease: string; this_week: number; prev_week: number; same_week_last_year: number | null; cumulative: number }[] }
export interface ReportArchiveEntry { id: string; type: 'daily' | 'weekly' | 'whatsapp'; date: string; epiweek: string; slot: string | null; provisional: boolean; generated_at: string; title: string }

export interface ImportError { row: number; field: string; message: string }
export interface ImportPreview {
  file_name: string;
  columns: string[];
  mapping: Record<string, string | null>;
  ignored_identifier_columns: string[];
  total: number;
  valid: number;
  errors: ImportError[];
  duplicates_in_file: number;
  duplicates_existing: number;
  sample: Partial<CaseRecord>[];
  records: CaseRecord[];
}

export interface AuditEntry { at: string; user: string; action: string; entity: string; entity_id: string | null; detail: string | null }
