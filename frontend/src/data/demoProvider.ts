/* In-browser provider with two personalities:
 *  - Mode D (demo): SYNTHETIC records; simulates the backend scheduler (0800H, 1300H, 1700H, 2330H
 *    Asia/Kuala_Lumpur), manual refresh, failures, the Early Warning Engine and the workflow audit trail.
 *  - Local real-data mode ("Mod Data Sebenar"): no synthetic data. The officer exports the notification list from
 *    eNotifikasi with their own account and loads the file here. Records are processed in THIS device's memory only:
 *    never uploaded, never written to browser storage, discarded when the app is closed. Only non-sensitive settings
 *    (disease rules, chosen role) are persisted. Each file load counts as an update run; a reminder is raised when a
 *    0800H / 1300H / 1700H / 2330H slot passes without a newer file.
 */
import type { DataProvider, LoginInput } from './provider';
import type {
  Alert, AlertStatus, AnalyticsQuery, AuditEntry, CaseFilter, CaseNote, CaseRecord, CaseView, DailyReport, DiseaseRule,
  GeoPoint, GeoResult, ImportPreview, PeriodKey, ReportArchiveEntry, Scope, SyncRun, SyncStatus, User, WorkflowPatch
} from '../lib/types';
import { BaseRecord, firstSeenFor, generateBase, toCaseRecord } from '../demo/generator';
import { demoRules, ruleTemplates } from '../demo/rules';
import { DISTRICT, FACILITIES, MUKIMS, OFFICERS } from '../demo/geo';
import { deriveCase } from '../engine/derive';
import { applyFilter } from '../engine/filter';
import { buildDashboard, sortAlerts } from '../engine/dashboard';
import { buildAnalytics, dataQuality, facilityPerformance } from '../engine/analytics';
import { detectSignals, mergeAlerts, TRANSITIONS } from '../engine/ews';
import { buildDailyReport, buildWeeklyReport } from '../engine/reports';
import { autoMap, buildPreview, readTable } from './importer';
import { HOUR, addDays, epiWeek, fmtDate, klAt, klDate, klHourLabel, klMidnight, nextSlotAfter, periodRange, slotsBetween } from '../lib/time';
import { hashString, toCsv } from '../lib/utils';
import { can, type Permission } from '../lib/permissions';

const DEMO_KEY = 'epiwatch-demo-v1';
const LOCAL_KEY = 'epiwatch-local-v1';
const iso = (ms: number) => new Date(ms).toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const DEMO_USERS: User[] = [
  { id: 'u-epid', username: 'epid.demo', full_name: 'Dr. Demo (Pakar Epidemiologi)', role: 'epid', unit: 'Unit Epidemiologi', active: true, mfa_enabled: true, last_login: null },
  { id: 'u-mo', username: 'cdc.demo', full_name: 'Dr. Demo (MO CDC)', role: 'cdc_mo', unit: 'Unit CDC', active: true, mfa_enabled: true, last_login: null },
  { id: 'u-ppka', username: 'ppka.demo', full_name: 'Pegawai Demo B (PPKA)', role: 'ppka', unit: 'Unit CDC', active: true, mfa_enabled: false, last_login: null },
  { id: 'u-dho', username: 'pkd.demo', full_name: 'Dr. Demo (Pegawai Kesihatan Daerah)', role: 'dho', unit: 'Pengurusan', active: true, mfa_enabled: true, last_login: null },
  { id: 'u-admin', username: 'admin.demo', full_name: 'Pentadbir Sistem Demo', role: 'sysadmin', unit: 'Unit ICT', active: true, mfa_enabled: true, last_login: null }
];

interface DemoState {
  day: string;
  user: User | null;
  edits: Record<string, Partial<CaseRecord>>;
  alerts: Alert[];
  manual: SyncRun[];
  failFrom: number | null;
  rules: DiseaseRule[] | null;
  users: User[] | null;
  audit: AuditEntry[];
  evaluatedFor: number;
}
const fresh = (day: string): DemoState => ({ day, user: null, edits: {}, alerts: [], manual: [], failFrom: null, rules: null, users: null, audit: [], evaluatedFor: -1 });

export const LOCAL_USER: User = { id: 'u-local', username: 'peranti', full_name: 'Pengguna peranti ini', role: 'epid', unit: 'PKD Segamat', active: true, mfa_enabled: false, last_login: null };

export class DemoProvider implements DataProvider {
  readonly mode: 'demo' | 'local';
  private readonly local: boolean;
  private readonly KEY: string;
  private s: DemoState;
  private imported: CaseRecord[] = [];
  private base: BaseRecord[] = [];
  private baseDay = '';
  private memoKey = '';
  private memo: CaseView[] = [];
  private runsKey = '';
  private runsMemo: SyncRun[] = [];
  private version = 0;
  private syncing = false;

  constructor(opts: { local?: boolean } = {}) {
    this.local = !!opts.local;
    this.mode = this.local ? 'local' : 'demo';
    this.KEY = this.local ? LOCAL_KEY : DEMO_KEY;
    this.s = this.load();
    if (this.local) Object.assign(this, { demoSetFailure: undefined, demoReset: undefined });
  }

  /* ---------------- persistence ---------------- */
  private load(): DemoState {
    const day = klDate(Date.now());
    try {
      const raw = localStorage.getItem(this.KEY);
      if (raw) {
        const s = JSON.parse(raw) as DemoState;
        if (this.local) return { ...fresh(day), user: s.user ?? null, rules: s.rules ?? null };
        if (s.day !== day) return { ...fresh(day), user: s.user, rules: s.rules, users: s.users, edits: s.edits ?? {}, audit: (s.audit ?? []).slice(0, 200) };
        return { ...fresh(day), ...s };
      }
    } catch {
      /* ignore corrupt state */
    }
    return fresh(day);
  }
  private save() {
    const imp = new Set(this.imported.map((r) => r.id));
    const alerts = this.s.alerts.filter((a) => !a.case_ids.some((id) => imp.has(id)));
    const edits = Object.fromEntries(Object.entries(this.s.edits).filter(([k]) => !imp.has(k)));
    try {
      // Real-data mode: persist ONLY non-sensitive settings. Case records, edits, alerts and audit stay in memory.
      if (this.local) localStorage.setItem(this.KEY, JSON.stringify({ day: this.s.day, user: this.s.user, rules: this.s.rules }));
      else localStorage.setItem(this.KEY, JSON.stringify({ ...this.s, alerts, edits }));
    } catch {
      /* storage full or unavailable: keep in memory */
    }
  }
  private log(action: string, entity: string, entity_id: string | null, detail: string | null) {
    this.s.audit.unshift({ at: iso(Date.now()), user: this.s.user?.username ?? 'sistem', action, entity, entity_id, detail });
    this.s.audit = this.s.audit.slice(0, 300);
  }
  private need(p: Permission) {
    if (!can(this.s.user?.role, p)) throw new Error('Akses ditolak: peranan anda tidak dibenarkan untuk tindakan ini.');
  }
  private rules(): DiseaseRule[] {
    const base = this.local ? ruleTemplates() : demoRules();
    if (!this.s.rules) return base;
    // rules saved before a disease template was added: append the new templates (as drafts in real-data mode)
    const have = new Set(this.s.rules.map((r) => r.code));
    const missing = base.filter((r) => !have.has(r.code));
    return missing.length ? [...this.s.rules, ...missing] : this.s.rules;
  }
  private ensureDay(today: string) {
    if (this.s.day !== today && this.local) this.s.day = today; // real data: imports, alerts and edits survive midnight
    else if (this.s.day !== today) {
      this.s = { ...fresh(today), user: this.s.user, rules: this.s.rules, users: this.s.users, edits: this.s.edits, audit: this.s.audit };
      this.save();
    }
    if (this.baseDay !== today) {
      this.base = this.local ? [] : generateBase(today);
      this.baseDay = today;
      this.memoKey = '';
      this.runsKey = '';
    }
  }

  /* ---------------- simulated synchronisation ---------------- */
  private countBetween(a: number, b: number) {
    let n = 0, u = 0, d = 0;
    for (const r of this.base) {
      if (r.received_at > b) break;
      if (r.received_at > a) {
        n++;
        if (r.probable_duplicate_of) d++;
      } else if ([r.reg_at, r.action_at, r.completed_at, r.closed_at].some((t) => t != null && t > a && t <= b)) u++;
    }
    return { n, u, d };
  }
  private runs(): SyncRun[] {
    const now = Date.now();
    const today = klDate(now);
    this.ensureDay(today);
    if (this.local) return [...this.s.manual].sort((x, y) => y.started_at.localeCompare(x.started_at));
    const key = `${Math.floor(now / 60000)}|${this.s.failFrom}|${this.s.manual.length}|${this.s.manual.map((m) => m.alerts_created).join(',')}`;
    if (key === this.runsKey) return this.runsMemo;
    const from = klMidnight(addDays(today, -7));
    type Ev = { ms: number; slot?: string; run?: SyncRun };
    const evs: Ev[] = [...slotsBetween(from, now).map((s) => ({ ms: s.ms, slot: s.slot })), ...this.s.manual.map((r) => ({ ms: Date.parse(r.started_at), run: r }))].sort((x, y) => x.ms - y.ms);
    const out: SyncRun[] = [];
    let prev = from - 30 * 60000;
    for (const ev of evs) {
      if (ev.run) {
        out.push(ev.run);
        if (ev.run.status === 'success') prev = ev.ms;
        continue;
      }
      const base = { trigger: 'scheduled' as const, slot: ev.slot!, mode: 'D' as const, alerts_created: 0 };
      if (this.s.failFrom != null && ev.ms >= this.s.failFrom) {
        const err = 'Simulasi demo: sambungan ke sistem sumber tamat masa (timeout 30s). Data terakhir yang berjaya dikekalkan.';
        out.push({ ...base, id: `sch-${ev.ms}`, started_at: iso(ev.ms), finished_at: iso(ev.ms + 30000), status: 'failed', new_records: 0, updated_records: 0, duplicates: 0, duration_ms: 30000, error: err });
        if (ev.ms + 15 * 60000 <= now)
          out.push({ ...base, trigger: 'retry', id: `rty-${ev.ms}`, started_at: iso(ev.ms + 15 * 60000), finished_at: iso(ev.ms + 15 * 60000 + 30000), status: 'failed', new_records: 0, updated_records: 0, duplicates: 0, duration_ms: 30000, error: 'Cubaan semula terkawal (1/1) gagal. Tiada log masuk berulang bagi mengelakkan akaun dikunci; menunggu slot seterusnya.' });
        continue;
      }
      const dur = 2500 + (hashString(String(ev.ms)) % 9000);
      const c = this.countBetween(prev, ev.ms);
      const running = ev.ms + dur > now;
      out.push({ ...base, id: `sch-${ev.ms}`, started_at: iso(ev.ms), finished_at: running ? null : iso(ev.ms + dur), status: running ? 'running' : 'success', new_records: c.n, updated_records: c.u, duplicates: c.d, duration_ms: dur, error: null });
      if (!running) prev = ev.ms;
    }
    this.runsMemo = out.sort((x, y) => y.started_at.localeCompare(x.started_at));
    this.runsKey = key;
    return this.runsMemo;
  }
  private successes(upTo = Infinity) {
    return this.runs()
      .filter((r) => r.status === 'success' && Date.parse(r.started_at) <= upTo)
      .map((r) => ({ ms: Date.parse(r.started_at), id: r.id }))
      .sort((a, b) => a.ms - b.ms);
  }
  private lastT(): number {
    const s = this.successes();
    return s.length ? s[s.length - 1].ms : 0;
  }

  /* ---------------- case snapshot ---------------- */
  private applyEdits(r: CaseRecord): CaseRecord {
    const e = this.s.edits[r.id];
    return e ? { ...r, ...e, notes: e.notes ?? r.notes } : r;
  }
  private snapshot(T: number, now: number): CaseView[] {
    const succ = this.successes(T);
    const rules = this.rules();
    const ctx = { now, rules: new Map(rules.map((r) => [r.code, r])), bbox: DISTRICT.bbox, lastSyncId: succ.length ? succ[succ.length - 1].id : null };
    const recs: CaseRecord[] = [];
    for (const b of this.base) {
      if (b.received_at > T) break;
      recs.push(this.applyEdits(toCaseRecord(b, T, firstSeenFor(b.received_at, succ))));
    }
    this.imported.forEach((r) => {
      if (this.local && T && r.received_at && Date.parse(r.received_at) > T + 60000) return;
      recs.push(this.applyEdits(r));
    });
    return recs.map((r) => deriveCase(r, ctx));
  }
  private cases(): CaseView[] {
    const now = Date.now();
    this.ensureDay(klDate(now));
    const T = this.lastT();
    const key = `${T}|${this.version}|${Math.floor(now / 60000)}|${this.imported.length}`;
    if (key !== this.memoKey) {
      this.memo = this.snapshot(T, now);
      this.memoKey = key;
    }
    return this.memo;
  }
  private nameOf = (code: string) => this.rules().find((r) => r.code === code)?.name_ms ?? code;

  /* ---------------- early warning ---------------- */
  private seedOutbreak(cs: CaseView[]) {
    if (this.local || this.s.alerts.some((a) => a.id === 'seed-fp')) return;
    const fp = cs.filter((c) => c.id.includes('-FP'));
    if (fp.length < 2) return;
    const t0 = Date.parse(fp[fp.length - 1].received_at!) + HOUR;
    const by = 'Dr. Demo (Pakar Epidemiologi)';
    const rule = this.rules().find((r) => r.code === 'FOOD_POISONING')!;
    this.s.alerts.push({
      id: 'seed-fp',
      code: `EWS-${klDate(t0).replace(/-/g, '')}-001`,
      disease: 'FOOD_POISONING',
      disease_name: rule.name_ms,
      severity: 'high',
      status: 'confirmed',
      method: 'rule_cluster',
      rule_code: 'FOOD_POISONING',
      trigger: `${fp.length} notifikasi berkaitan institusi yang sama dalam 48 jam`,
      group_key: `institution:${fp[0].institution}`,
      locality: fp[0].institution,
      mukim: fp[0].mukim,
      case_ids: fp.map((c) => c.id),
      case_count: fp.length,
      window_hours: 48,
      detected_at: iso(t0),
      updated_at: iso(t0 + 10 * HOUR),
      evidence: [`${fp.length} kes keracunan makanan dari asrama yang sama dalam tempoh 5 jam.`, 'Pautan epidemiologi: makanan dari dewan makan yang sama (disahkan semasa siasatan).'],
      recommended_actions: rule.recommended_actions,
      assigned_officer: 'Pegawai Demo E (PKP)',
      outbreak_id: fp[0].outbreak_id,
      new_cases_since_review: 0,
      center: fp[0].lat ? { lat: fp[0].lat!, lng: fp[0].lng!, radius_m: 500 } : null,
      demo_rule: true,
      events: [
        { at: iso(t0), by: 'Sistem', from: null, to: 'new', note: 'Isyarat dikesan selepas synchronisation.' },
        { at: iso(t0 + HOUR), by, from: 'new', to: 'acknowledged', note: null },
        { at: iso(t0 + 2 * HOUR), by, from: 'acknowledged', to: 'under_verification', note: 'RAT dihantar untuk siasatan awal.' },
        { at: iso(t0 + 10 * HOUR), by, from: 'under_verification', to: 'confirmed', note: 'Disahkan sebagai wabak keracunan makanan (DEMO).' }
      ]
    });
  }
  private evaluate(cs: CaseView[], at: number): Alert[] {
    const { alerts, created } = mergeAlerts(this.s.alerts, detectSignals(cs, this.rules(), Date.now()), iso(at || Date.now()));
    this.s.alerts = alerts;
    return created;
  }
  private ensureEvaluated() {
    const cs = this.cases();
    this.seedOutbreak(cs);
    const T = this.lastT();
    if (this.s.evaluatedFor !== T) {
      this.evaluate(cs, T);
      this.s.evaluatedFor = T;
      this.save();
    }
    return cs;
  }

  /* ---------------- DataProvider ---------------- */
  async login(i: LoginInput) {
    if (this.local) {
      this.s.user = { ...LOCAL_USER, last_login: iso(Date.now()) };
      this.log('login', 'user', LOCAL_USER.id, 'Mod Data Sebenar (peranti)');
      this.save();
      return this.s.user;
    }
    const users = this.s.users ?? DEMO_USERS;
    const u = users.find((x) => x.role === i.role && x.active) ?? users.find((x) => x.username === i.username);
    if (!u) throw new Error('Pengguna demo tidak dijumpai atau tidak aktif.');
    this.s.user = { ...u, last_login: iso(Date.now()) };
    this.log('login', 'user', u.id, `Log masuk demo sebagai ${u.role}`);
    this.save();
    return this.s.user;
  }
  async logout() {
    this.log('logout', 'user', this.s.user?.id ?? null, null);
    this.s.user = null;
    this.save();
  }
  async me() {
    return this.s.user;
  }
  async syncStatus(): Promise<SyncStatus> {
    if (this.local) return this.localStatus();
    const runs = this.runs();
    const lastRun = runs.find((r) => r.status !== 'running') ?? null;
    const lastSuccess = runs.find((r) => r.status === 'success') ?? null;
    const now = Date.now();
    const stale = !lastSuccess || lastRun?.status === 'failed' || now - Date.parse(lastSuccess.started_at) > 9 * HOUR;
    return {
      data_mode: 'demo',
      source_mode: 'D',
      integration_verified: false,
      last_success: lastSuccess,
      last_run: lastRun,
      next_scheduled: iso(nextSlotAfter(now)),
      stale,
      stale_reason: !stale ? null : lastRun?.status === 'failed' ? lastRun.error : 'Tiada synchronisation berjaya dalam tempoh dijangka.',
      schedule: ['0800H', '1300H', '1700H', '2330H'],
      timezone: 'Asia/Kuala_Lumpur'
    };
  }
  private localStatus(): SyncStatus {
    const now = Date.now();
    const last = this.runs().find((r) => r.status === 'success') ?? null;
    const slots = slotsBetween(now - 24 * HOUR, now);
    const lastSlot = slots.length ? slots[slots.length - 1] : null;
    const lastMs = last ? Date.parse(last.started_at) : 0;
    const missed = !!last && !!lastSlot && lastMs < lastSlot.ms;
    const stale = !last || missed;
    return {
      data_mode: 'demo', // in-browser provider; callers distinguish real-data mode via provider.mode === 'local'
      source_mode: 'C',
      integration_verified: false,
      last_success: last,
      last_run: last,
      next_scheduled: iso(nextSlotAfter(now)),
      stale,
      stale_reason: !last
        ? 'Tiada data dimuat naik. Eksport senarai notifikasi dari eNotifikasi dan muat naik melalui Import.'
        : missed ? `Slot kemas kini ${lastSlot!.slot} telah berlalu — muat naik fail eksport eNotifikasi terkini.` : null,
      schedule: ['0800H', '1300H', '1700H', '2330H'],
      timezone: 'Asia/Kuala_Lumpur'
    };
  }
  async dashboard(scope: Scope) {
    const cs = this.ensureEvaluated();
    return buildDashboard(cs, this.s.alerts, this.nameOf, { now: Date.now(), today: klDate(Date.now()), scope });
  }
  async listCases(f: CaseFilter) {
    this.need('view_cases');
    const all = applyFilter(this.cases(), f, klDate(Date.now()));
    const size = f.pageSize ?? 25;
    const page = Math.max(1, f.page ?? 1);
    return { items: all.slice((page - 1) * size, page * size), total: all.length };
  }
  async getCase(id: string) {
    this.need('view_cases');
    return this.cases().find((c) => c.id === id) ?? null;
  }
  async updateWorkflow(id: string, p: WorkflowPatch) {
    this.need('edit_workflow');
    const c = this.cases().find((x) => x.id === id);
    if (!c) throw new Error('Kes tidak dijumpai');
    const u = this.s.user!;
    const now = iso(Date.now());
    const e: Partial<CaseRecord> = { ...(this.s.edits[id] ?? {}) };
    const notes: CaseNote[] = [...(e.notes ?? c.notes)];
    const fields = new Set(e.local_fields ?? []);
    const note = (action: string, from: string | null, to: string | null) => notes.push({ at: now, by: u.full_name, role: u.role, action, from, to, note: p.note ?? null });
    if (p.registration_status && p.registration_status !== c.registration_status) {
      note('registration_status', c.registration_status, p.registration_status);
      e.registration_status = p.registration_status;
      if (p.registration_status === 'registered' && !c.registered_at) e.registered_at = now;
      fields.add('registration_status');
    }
    if (p.investigation_status && p.investigation_status !== c.investigation_status) {
      note('investigation_status', c.investigation_status, p.investigation_status);
      e.investigation_status = p.investigation_status;
      if (p.investigation_status !== 'not_started' && !c.first_action_at) {
        e.first_action_at = now;
        e.action_documentation = 'documented';
      }
      if (p.investigation_status === 'completed') e.investigation_completed_at = now;
      fields.add('investigation_status');
    }
    if (p.action === 'document_action') {
      note('document_action', c.action_documentation, 'documented');
      e.first_action_at = c.first_action_at ?? now;
      e.action_documentation = 'documented';
      fields.add('first_action_at');
    } else if (p.action === 'confirm_no_action') {
      note('confirm_no_action', c.action_documentation, 'confirmed_none');
      e.action_documentation = 'confirmed_none';
      fields.add('action_documentation');
    } else if (p.action === 'close') {
      note('close', 'open', 'closed');
      e.closed = true;
      e.closed_at = now;
      fields.add('closed');
    } else if (p.action === 'reopen') {
      note('reopen', 'closed', 'open');
      e.closed = false;
      e.closed_at = null;
      fields.add('closed');
    }
    if (p.assigned_officer !== undefined && p.assigned_officer !== c.assigned_officer) {
      note('assign', c.assigned_officer, p.assigned_officer);
      e.assigned_officer = p.assigned_officer;
      e.assigned_unit = OFFICERS.find((o) => o.name === p.assigned_officer)?.unit ?? c.assigned_unit;
      fields.add('assigned_officer');
    }
    if (p.geocode_verified !== undefined) {
      note('geocode_verified', String(c.geocode_verified), String(p.geocode_verified));
      e.geocode_verified = p.geocode_verified;
      fields.add('geocode_verified');
    }
    if (p.note && notes.length === (e.notes ?? c.notes).length) note('note', null, null);
    e.notes = notes;
    e.local_fields = [...fields];
    this.s.edits[id] = e;
    this.version++;
    this.log('workflow_update', 'case', id, JSON.stringify(p));
    this.save();
    return this.cases().find((x) => x.id === id)!;
  }
  async exportCases(f: CaseFilter, format: 'xlsx' | 'csv') {
    this.need('export_line_list');
    const rows = applyFilter(this.cases(), f, klDate(Date.now()));
    const header = ['ID kes', 'ID notifikasi', 'No. daftar', 'Penyakit', 'Klasifikasi', 'Umur', 'Kumpulan umur', 'Jantina', 'Mukim', 'Lokaliti', 'Institusi', 'Fasiliti', 'Tarikh onset', 'Masa notifikasi', 'Masa diterima', 'Status daftar', 'Status siasatan', 'Dokumentasi tindakan', 'Pegawai', 'Tarikh akhir tindakan', 'Melebihi tempoh', 'ID wabak', 'Isu kualiti data'];
    const body = rows.map((c) => [c.case_ref, c.notification_id, c.registration_no, c.disease_name, c.case_classification, c.age, c.age_group, c.sex, c.mukim, c.locality, c.institution, c.facility, c.onset_date, c.notified_at, c.received_at, c.registration_status, c.investigation_status, c.action_documentation, c.assigned_officer, c.action_deadline, c.overdue ? 'Ya' : 'Tidak', c.outbreak_id, c.dq_flags.join('; ')]);
    const title = `EpiWatch PKD Segamat — Senarai Kes — ${this.local ? 'SULIT: DATA SEBENAR eNotifikasi' : 'DATA SINTETIK DEMO'} — dijana ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur' })}`;
    this.log('export', 'cases', null, `${format} ${rows.length} rekod`);
    this.save();
    if (format === 'csv') return new Blob(['﻿' + toCsv([[title], header, ...body])], { type: 'text/csv;charset=utf-8' });
    const { default: writeXlsxFile } = await import('write-excel-file/browser');
    const data = [[{ value: title, fontWeight: 'bold' as const }], header.map((h) => ({ value: h, fontWeight: 'bold' as const })), ...body.map((r) => r.map((v) => ({ value: v == null ? '' : typeof v === 'number' ? v : String(v) })))];
    return (writeXlsxFile as any)(data).toBlob();
  }
  async analytics(q: AnalyticsQuery) {
    this.need('view_analytics');
    return buildAnalytics(this.cases(), q, klDate(Date.now()), this.rules(), null, Date.now());
  }
  async facilityPerformance(q: AnalyticsQuery) {
    this.need('view_analytics');
    return facilityPerformance(this.cases(), q, klDate(Date.now()), Date.now());
  }
  async dataQuality() {
    return dataQuality(applyFilter(this.cases(), { period: '30d' }, klDate(Date.now())));
  }
  async geo(q: { period: PeriodKey; from?: string; to?: string; disease?: string }): Promise<GeoResult> {
    const today = klDate(Date.now());
    const r = periodRange(q.period, today, q.from, q.to);
    const cs = applyFilter(this.cases(), { period: q.period, from: r.from, to: r.to, disease: q.disease }, today).filter((c) => c.registration_status !== 'duplicate' && !c.probable_duplicate_of);
    const points: GeoPoint[] = [];
    const ex = { no_coords: 0, outside_district: 0, invalid: 0, approximate: 0 };
    const nv: GeoPoint[] = [];
    cs.forEach((c) => {
      if (c.dq_flags.includes('pending_geocode')) return void ex.no_coords++;
      if (c.dq_flags.includes('invalid_coordinates')) return void ex.invalid++;
      const p: GeoPoint = { id: c.id, case_ref: c.case_ref, disease: c.disease, disease_name: c.disease_name, date: c.notified_at ? klDate(c.notified_at) : null, mukim: c.mukim, locality: c.locality, lat: c.lat!, lng: c.lng!, coord_source: c.coord_source, confidence: c.geocode_confidence, verified: c.geocode_verified, approximate: c.coord_source === 'locality_centroid', category: c.category };
      if (c.dq_flags.includes('outside_district')) { ex.outside_district++; nv.push(p); return; }
      if (p.approximate) ex.approximate++;
      if (c.dq_flags.includes('low_confidence_geocode')) nv.push(p);
      points.push(p);
    });
    const counts = new Map<string, number>();
    cs.forEach((c) => c.mukim && counts.set(c.mukim, (counts.get(c.mukim) ?? 0) + 1));
    const aggregates = this.local ? this.localAggregates(cs, counts) : MUKIMS.map((m) => ({ mukim: m.name, lat: m.lat, lng: m.lng, count: counts.get(m.name) ?? 0 })).filter((a) => a.count > 0);
    const pts = can(this.s.user?.role, 'view_gis_points');
    const alerts = this.s.alerts.filter((a) => a.center && ['new', 'acknowledged', 'under_verification', 'confirmed'].includes(a.status) && (!q.disease || a.disease === q.disease));
    return { mode: pts ? 'points' : 'aggregate', points: pts ? points : [], aggregates, excluded: ex, needs_verification: pts ? nv : [], alerts, district: DISTRICT };
  }
  // Mukim aggregates for real data: centroid of the mukim's precise case coordinates, else the reference mukim centroid.
  private localAggregates(cs: CaseView[], counts: Map<string, number>) {
    const out: { mukim: string; lat: number; lng: number; count: number }[] = [];
    counts.forEach((count, mukim) => {
      const pts = cs.filter((c) => c.mukim === mukim && c.lat != null && c.lng != null && !c.dq_flags.includes('outside_district') && !c.dq_flags.includes('invalid_coordinates'));
      if (pts.length) out.push({ mukim, count, lat: pts.reduce((a, c) => a + c.lat!, 0) / pts.length, lng: pts.reduce((a, c) => a + c.lng!, 0) / pts.length });
      else {
        const ref = MUKIMS.find((m) => m.name.toLowerCase() === mukim.toLowerCase());
        if (ref) out.push({ mukim, count, lat: ref.lat, lng: ref.lng });
      }
    });
    return out;
  }
  async listAlerts() {
    this.ensureEvaluated();
    return sortAlerts(this.s.alerts);
  }
  async transitionAlert(id: string, input: { to?: AlertStatus; note?: string; assigned_officer?: string | null }) {
    const a = this.s.alerts.find((x) => x.id === id);
    if (!a) throw new Error('Amaran tidak dijumpai');
    const u = this.s.user!;
    const now = iso(Date.now());
    if (input.to) {
      const perm: Record<string, Permission> = { acknowledged: 'ack_alert', under_verification: 'verify_alert', dismissed: 'verify_alert', confirmed: 'confirm_outbreak', resolved: 'resolve_alert' };
      this.need(perm[input.to] ?? 'ack_alert');
      if (!TRANSITIONS[a.status].includes(input.to)) throw new Error(`Peralihan ${a.status} → ${input.to} tidak dibenarkan.`);
      a.events.push({ at: now, by: u.full_name, from: a.status, to: input.to, note: input.note ?? null });
      a.status = input.to;
      if (input.to === 'confirmed') {
        const yr = klDate(Date.now()).slice(0, 4);
        const n = this.s.alerts.filter((x) => x.outbreak_id?.includes(`WBK-SGT-${yr}`)).length + 1;
        a.outbreak_id = `WBK-SGT-${yr}-${String(n).padStart(3, '0')}`;
        a.case_ids.forEach((cid) => (this.s.edits[cid] = { ...(this.s.edits[cid] ?? {}), outbreak_id: a.outbreak_id }));
        this.version++;
      }
    } else {
      this.need('ack_alert');
      if (input.note) a.events.push({ at: now, by: u.full_name, from: a.status, to: a.status, note: input.note });
    }
    if (input.assigned_officer !== undefined) a.assigned_officer = input.assigned_officer;
    a.new_cases_since_review = 0;
    a.updated_at = now;
    this.log('alert_transition', 'alert', id, JSON.stringify(input));
    this.save();
    return a;
  }
  async rerunEws() {
    this.need('ack_alert');
    const created = this.evaluate(this.cases(), Date.now());
    this.log('ews_evaluate', 'alerts', null, `${created.length} amaran baharu`);
    this.save();
    return { created };
  }
  async listRules() {
    return this.rules();
  }
  async saveRule(rule: DiseaseRule) {
    this.need('edit_rules');
    const list = this.rules().map((r) => (r.code === rule.code ? { ...rule, updated_at: iso(Date.now()), status: can(this.s.user?.role, 'approve_rules') ? rule.status : r.status } : r));
    if (!list.some((r) => r.code === rule.code)) list.push({ ...rule, status: 'draft', verification: 'pending_verification', updated_at: iso(Date.now()) });
    this.s.rules = list;
    this.version++;
    this.s.evaluatedFor = -1;
    this.log('rule_update', 'rule', rule.code, null);
    this.save();
    return list.find((r) => r.code === rule.code)!;
  }
  async approveRule(code: string, activate: boolean) {
    this.need('approve_rules');
    const u = this.s.user!;
    this.s.rules = this.rules().map((r) => (r.code === code ? { ...r, verification: 'verified', status: activate ? 'active' : 'draft', approved_by: u.full_name, approved_at: iso(Date.now()), demo_only: this.local ? false : r.demo_only } : r));
    this.version++;
    this.s.evaluatedFor = -1;
    this.log('rule_approve', 'rule', code, activate ? 'aktif' : 'draf');
    this.save();
    return this.s.rules.find((r) => r.code === code)!;
  }
  async runSync(): Promise<{ run: SyncRun; created: Alert[] }> {
    this.need('trigger_sync');
    if (this.local) throw new Error('Mod Data Sebenar: kemas kini dibuat dengan memuat naik fail eksport eNotifikasi terkini (menu Import).');
    const t0 = Date.now();
    if (this.syncing) {
      const skipped: SyncRun = { id: `skip-${t0}`, trigger: 'manual', slot: null, mode: 'D', started_at: iso(t0), finished_at: iso(t0), status: 'skipped', new_records: 0, updated_records: 0, duplicates: 0, duration_ms: 0, error: 'Synchronisation lain sedang berjalan — dielakkan pertindihan.', alerts_created: 0 };
      return { run: skipped, created: [] };
    }
    this.syncing = true;
    try {
      await sleep(1200);
      const prev = this.lastT();
      const failed = this.s.failFrom != null;
      const c = failed ? { n: 0, u: 0, d: 0 } : this.countBetween(prev, t0);
      const run: SyncRun = {
        id: `man-${t0}`, trigger: 'manual', slot: null, mode: 'D', started_at: iso(t0), finished_at: iso(Date.now()),
        status: failed ? 'failed' : 'success', new_records: c.n, updated_records: c.u, duplicates: c.d, duration_ms: Date.now() - t0,
        error: failed ? 'Simulasi demo: sistem sumber tidak dapat dihubungi. Data terakhir dikekalkan; tiada kiraan sifar dilaporkan.' : null, alerts_created: 0
      };
      this.s.manual.push(run);
      this.runsKey = '';
      this.memoKey = '';
      let created: Alert[] = [];
      if (!failed) {
        const cs = this.cases();
        this.seedOutbreak(cs);
        created = this.evaluate(cs, t0);
        this.s.evaluatedFor = this.lastT();
        run.alerts_created = created.length;
      }
      this.log('sync_manual', 'sync', run.id, `${run.status}; baharu ${run.new_records}`);
      this.save();
      return { run, created };
    } finally {
      this.syncing = false;
    }
  }
  async syncRuns() {
    return this.runs();
  }
  async dailyReport(date?: string, at?: number): Promise<DailyReport> {
    const now = Date.now();
    const today = klDate(now);
    const d = date ?? today;
    const status = await this.syncStatus();
    let cases: CaseView[];
    let T: number;
    let stale = status.stale;
    if (d === today && !at) {
      cases = this.ensureEvaluated();
      T = this.lastT();
    } else {
      T = at ?? Math.min(klAt(d, '23:30'), this.lastT());
      cases = this.snapshot(T, T + 60000);
      stale = false;
    }
    const reconciled = klHourLabel(T) === '0800H'
      ? cases.filter((c) => c.notified_at && Date.parse(c.notified_at) >= klAt(addDays(d, -1), '23:30') && Date.parse(c.notified_at) < klMidnight(d)).length
      : null;
    const dq = dataQuality(applyFilter(cases, { period: '30d' }, d)).score;
    return buildDailyReport(cases, this.s.alerts.filter((a) => Date.parse(a.detected_at) <= T + 60000), {
      date: d, now: d === today && !at ? now : T, syncAt: T || null, stale, staleReason: status.stale_reason, rules: this.rules(), dqScore: dq, demo: !this.local, reconciledLateNight: reconciled
    });
  }
  async weeklyReport(year: number, week: number) {
    return buildWeeklyReport(this.cases(), this.s.alerts, year, week, this.rules(), Date.now(), !this.local);
  }
  async reportArchive(): Promise<ReportArchiveEntry[]> {
    const out: ReportArchiveEntry[] = this.runs()
      .filter((r) => r.status === 'success')
      .map((r) => {
        const ms = Date.parse(r.started_at);
        const w = epiWeek(klDate(ms));
        const slot = klHourLabel(ms);
        return { id: r.id, type: 'daily' as const, date: klDate(ms), epiweek: `ME ${w.week}/${w.year}`, slot, provisional: slot === '2330H', generated_at: r.finished_at ?? r.started_at, title: `Laporan Harian ${fmtDate(klDate(ms))} — ${slot}${r.trigger === 'manual' ? ' (manual)' : ''}` };
      });
    const cw = epiWeek(klDate(Date.now()));
    for (let i = 1; i <= 4; i++) {
      const w = epiWeek(addDays(cw.start, -7 * i));
      out.push({ id: `wk-${w.year}-${w.week}`, type: 'weekly', date: w.end, epiweek: `ME ${w.week}/${w.year}`, slot: null, provisional: false, generated_at: iso(klAt(addDays(w.end, 1), '08:00')), title: `Laporan Mingguan ME ${w.week}/${w.year}` });
    }
    return out;
  }
  async importPreview(file: File, mapping?: Record<string, string | null>): Promise<ImportPreview> {
    this.need('import_data');
    const { columns, rows } = await readTable(file);
    const ids = new Set(this.cases().map((c) => c.notification_id));
    return buildPreview(file.name, columns, rows, mapping ?? autoMap(columns), ids);
  }
  async importCommit(p: ImportPreview) {
    this.need('import_data');
    const t0 = Date.now();
    const runId = `imp-${t0}`;
    const synthetic = new Set(this.base.map((b) => b.notification_id));
    const byId = new Map(this.imported.map((r, i) => [r.notification_id, i]));
    let inserted = 0, updated = 0, duplicates = 0;
    p.records.forEach((r) => {
      if (synthetic.has(r.notification_id)) return void duplicates++;
      const i = byId.get(r.notification_id);
      if (i != null) {
        const prev = this.imported[i];
        this.imported[i] = { ...r, case_ref: prev.case_ref, first_seen_at: prev.first_seen_at, first_seen_sync_id: prev.first_seen_sync_id };
        updated++;
      } else {
        byId.set(r.notification_id, this.imported.length);
        // real-data mode shows the eNotifikasi notification ID so the officer can find the case in eNotifikasi
        this.imported.push({ ...r, case_ref: this.local ? r.notification_id : r.case_ref, first_seen_at: iso(t0), first_seen_sync_id: runId });
        inserted++;
      }
    });
    if (this.local) {
      const run: SyncRun = { id: runId, trigger: 'manual', slot: null, mode: 'C', started_at: iso(t0), finished_at: iso(Date.now()), status: 'success', new_records: inserted, updated_records: updated, duplicates: duplicates + p.duplicates_in_file, duration_ms: Date.now() - t0, error: null, alerts_created: 0 };
      this.s.manual.push(run);
      this.memoKey = '';
      const created = this.evaluate(this.cases(), t0);
      this.s.evaluatedFor = this.lastT();
      run.alerts_created = created.length;
    } else {
      this.version++;
      this.evaluate(this.cases(), Date.now());
    }
    this.version++;
    this.log('import', 'cases', null, `${p.file_name}: ${inserted} baharu, ${updated} dikemas kini (memori peranti sahaja)`);
    this.save();
    return { inserted, updated, duplicates };
  }
  /** Real-data mode: wipe every record, edit and alert from memory (settings are kept). */
  async clearLocalData() {
    this.imported = [];
    this.s = { ...fresh(klDate(Date.now())), user: this.s.user, rules: this.s.rules };
    this.version++;
    this.memoKey = '';
    this.save();
  }
  async listUsers() {
    this.need('manage_users');
    return this.s.users ?? DEMO_USERS;
  }
  async saveUser(u: Partial<User> & { password?: string }) {
    this.need('manage_users');
    const list = [...(this.s.users ?? DEMO_USERS)];
    const i = list.findIndex((x) => x.id === u.id);
    const rec: User = { ...(i >= 0 ? list[i] : { id: `u-${Date.now().toString(36)}`, last_login: null, mfa_enabled: false, active: true, unit: null, full_name: '', username: '', role: 'ppka' as const }), ...u } as User;
    delete (rec as { password?: string }).password;
    if (i >= 0) list[i] = rec;
    else list.push(rec);
    this.s.users = list;
    this.log(i >= 0 ? 'user_update' : 'user_create', 'user', rec.id, `${rec.username} (${rec.role}${rec.active ? '' : ', nyahaktif'})`);
    this.save();
    return rec;
  }
  async auditLog() {
    this.need('view_audit');
    return this.s.audit;
  }
  async officers() {
    if (this.local) return [...new Set(this.imported.map((r) => r.assigned_officer).filter(Boolean) as string[])].sort();
    return OFFICERS.map((o) => o.name);
  }
  async lookups() {
    if (this.local) {
      const uniq = (k: 'mukim' | 'facility') => [...new Set(this.imported.map((r) => r[k]).filter(Boolean) as string[])].sort();
      return { mukims: uniq('mukim'), facilities: uniq('facility') };
    }
    return { mukims: MUKIMS.map((m) => m.name), facilities: FACILITIES.map((f) => f.name) };
  }
  async demoSetFailure(on: boolean) {
    if (on) {
      const now = Date.now();
      const slots = slotsBetween(now - 24 * HOUR, now);
      this.s.failFrom = slots.length ? slots[slots.length - 1].ms : now;
    } else this.s.failFrom = null;
    this.runsKey = '';
    this.memoKey = '';
    this.log('demo_failure_toggle', 'sync', null, on ? 'on' : 'off');
    this.save();
  }
  async demoReset() {
    try {
      localStorage.removeItem(this.KEY);
    } catch {
      /* ignore */
    }
    const user = this.s.user;
    this.s = { ...fresh(klDate(Date.now())), user };
    this.imported = [];
    this.version++;
    this.runsKey = '';
    this.memoKey = '';
    this.save();
  }
}
