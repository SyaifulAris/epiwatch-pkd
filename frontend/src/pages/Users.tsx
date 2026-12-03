import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import type { Role, User } from '../lib/types';
import { useApp, useData } from '../state/app';
import { Badge, Button, Card, Input, Loading, Modal, Select } from '../components/ui';
import { ROLE_LABEL, ROLE_PERMS, type Permission } from '../lib/permissions';
import { klDateTime } from '../lib/time';

const ROLES: Role[] = ['epid', 'cdc_mo', 'ppka', 'dho', 'sysadmin'];
const PERMS: Permission[] = ['view_cases', 'edit_workflow', 'ack_alert', 'verify_alert', 'confirm_outbreak', 'resolve_alert', 'export_line_list', 'export_aggregate', 'view_reports', 'view_analytics', 'view_gis_points', 'view_ews', 'import_data', 'trigger_sync', 'edit_rules', 'approve_rules', 'manage_users', 'view_audit'];

export default function Users() {
  const { provider, t, lang, bump, notify } = useApp();
  const en = lang === 'en';
  const i = en ? 1 : 0;
  const { data, loading } = useData(() => provider.listUsers(), []);
  const [edit, setEdit] = useState<(Partial<User> & { password?: string }) | null>(null);
  const save = async () => {
    if (!edit) return;
    try {
      await provider.saveUser(edit);
      setEdit(null);
      bump();
      notify(t('c.save'));
    } catch (e) {
      notify((e as Error).message);
    }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-navy-800 dark:text-white">{t('nav.users')}</h1>
          <p className="text-xs muted">{en ? 'Role-based access control. Least-privilege by default.' : 'Kawalan akses berasaskan peranan. Keistimewaan minimum secara lalai.'}</p>
        </div>
        <Button onClick={() => setEdit({ role: 'ppka', active: true, mfa_enabled: true })}><Plus size={14} /> {en ? 'Add user' : 'Tambah pengguna'}</Button>
      </div>
      <Card bodyClass="p-0">
        {loading && !data ? <Loading /> : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 dark:bg-slate-900/60"><tr><th className="th">{en ? 'Username' : 'Nama pengguna'}</th><th className="th">{en ? 'Name' : 'Nama'}</th><th className="th">{en ? 'Role' : 'Peranan'}</th><th className="th">{t('c.unit')}</th><th className="th">MFA</th><th className="th">Status</th><th className="th">{en ? 'Last login' : 'Log masuk terakhir'}</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data ?? []).map((u) => (
                  <tr key={u.id} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50" onClick={() => setEdit(u)}>
                    <td className="td font-mono text-xs">{u.username}</td><td className="td">{u.full_name}</td><td className="td">{ROLE_LABEL[u.role][i]}</td><td className="td">{u.unit ?? '—'}</td>
                    <td className="td">{u.mfa_enabled ? <Badge tone="green">{en ? 'On' : 'Aktif'}</Badge> : <Badge tone="amber">{en ? 'Off' : 'Tidak'}</Badge>}</td>
                    <td className="td">{u.active ? <Badge tone="green">{en ? 'Active' : 'Aktif'}</Badge> : <Badge>{en ? 'Disabled' : 'Nyahaktif'}</Badge>}</td>
                    <td className="td text-xs">{u.last_login ? klDateTime(u.last_login) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title={en ? 'Role permission matrix' : 'Matriks kebenaran peranan'} bodyClass="p-0">
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead><tr><th className="th">{en ? 'Permission' : 'Kebenaran'}</th>{ROLES.map((r) => <th key={r} className="th">{ROLE_LABEL[r][i]}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{PERMS.map((p) => <tr key={p}><td className="td font-mono">{p}</td>{ROLES.map((r) => <td key={r} className="td">{ROLE_PERMS[r].includes(p) ? <Check size={14} className="text-emerald-600" /> : ''}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? (en ? 'Edit user' : 'Kemas kini pengguna') : (en ? 'New user' : 'Pengguna baharu')} footer={<><Button variant="secondary" onClick={() => setEdit(null)}>{t('c.cancel')}</Button><Button onClick={save} disabled={!edit?.username || !edit?.full_name}>{t('c.save')}</Button></>}>
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={en ? 'Username' : 'Nama pengguna'} value={edit.username ?? ''} onChange={(e) => setEdit({ ...edit, username: e.target.value.trim() })} />
            <Input label={en ? 'Full name' : 'Nama penuh'} value={edit.full_name ?? ''} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} />
            <Select label={en ? 'Role' : 'Peranan'} value={edit.role ?? 'ppka'} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })} options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r][i] }))} />
            <Input label={t('c.unit')} value={edit.unit ?? ''} onChange={(e) => setEdit({ ...edit, unit: e.target.value })} />
            {!edit.id && <Input label={en ? 'Temporary password (API mode)' : 'Kata laluan sementara (mod API)'} type="password" value={edit.password ?? ''} onChange={(e) => setEdit({ ...edit, password: e.target.value })} />}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.mfa_enabled} onChange={(e) => setEdit({ ...edit, mfa_enabled: e.target.checked })} /> MFA</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.active !== false} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> {en ? 'Active' : 'Aktif'}</label>
          </div>
        )}
      </Modal>
    </div>
  );
}
