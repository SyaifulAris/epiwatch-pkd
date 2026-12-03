import type { Role } from './types';

export type Permission =
  | 'view_cases' | 'edit_workflow' | 'ack_alert' | 'verify_alert' | 'confirm_outbreak' | 'resolve_alert'
  | 'export_line_list' | 'export_aggregate' | 'view_reports' | 'manage_users' | 'edit_rules' | 'approve_rules'
  | 'trigger_sync' | 'import_data' | 'view_gis_points' | 'view_analytics' | 'view_ews' | 'view_audit';

export const ROLE_PERMS: Record<Role, Permission[]> = {
  epid: [
    'view_cases', 'edit_workflow', 'ack_alert', 'verify_alert', 'confirm_outbreak', 'resolve_alert', 'export_line_list',
    'export_aggregate', 'view_reports', 'edit_rules', 'approve_rules', 'trigger_sync', 'import_data', 'view_gis_points',
    'view_analytics', 'view_ews', 'view_audit'
  ],
  cdc_mo: [
    'view_cases', 'edit_workflow', 'ack_alert', 'verify_alert', 'export_line_list', 'export_aggregate', 'view_reports',
    'trigger_sync', 'import_data', 'view_gis_points', 'view_analytics', 'view_ews'
  ],
  ppka: ['view_cases', 'edit_workflow', 'view_reports', 'view_gis_points', 'view_analytics', 'view_ews'],
  dho: ['export_aggregate', 'view_reports', 'view_analytics', 'view_ews'],
  sysadmin: ['manage_users', 'edit_rules', 'trigger_sync', 'view_audit']
};

export const ROLE_LABEL: Record<Role, [string, string]> = {
  epid: ['Pakar Epidemiologi Daerah', 'District Epidemiologist'],
  cdc_mo: ['Pegawai Perubatan CDC', 'CDC Medical Officer'],
  ppka: ['PPKA / Inspektor Kesihatan', 'PPKA / Health Inspector'],
  dho: ['Pegawai Kesihatan Daerah', 'District Health Officer'],
  sysadmin: ['Pentadbir Sistem', 'System Administrator']
};

export const ROLE_SCOPE: Record<Role, [string, string]> = {
  epid: ['Akses penuh surveilans daerah dan pengesahan amaran wabak', 'Full district surveillance access and outbreak alert verification'],
  cdc_mo: ['Pemantauan kes, aliran kerja siasatan dan laporan', 'Case monitoring, investigation workflow and reports'],
  ppka: ['Pemantauan kes yang ditugaskan dan siasatan lapangan', 'Assigned case monitoring and field investigation'],
  dho: ['Dashboard pengurusan dan laporan agregat sahaja', 'Management dashboard and aggregated reports only'],
  sysadmin: ['Konfigurasi teknikal & akses pengguna, tanpa data individu pesakit', 'Technical configuration & user access, no patient-level data']
};

export function can(role: Role | undefined | null, perm: Permission): boolean {
  return !!role && ROLE_PERMS[role].includes(perm);
}
