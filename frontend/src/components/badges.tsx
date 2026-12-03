import type { AlertSeverity, AlertStatus, CaseCategory, CaseView, Priority } from '../lib/types';
import { Badge, type Tone } from './ui';
import { useApp } from '../state/app';

export const CAT_TONE: Record<CaseCategory, Tone> = {
  pending_registration: 'amber', pending_investigation: 'amber', in_progress: 'purple', overdue: 'red', completed: 'green',
  closed: 'green', referred: 'grey', rejected_duplicate: 'grey', unknown: 'grey'
};
export const SEV_TONE: Record<AlertSeverity, Tone> = { critical: 'red', high: 'red', moderate: 'amber', information: 'blue' };
export const AST_TONE: Record<AlertStatus, Tone> = { new: 'blue', acknowledged: 'amber', under_verification: 'purple', confirmed: 'red', dismissed: 'grey', resolved: 'green' };
export const PRI_TONE: Record<Priority, Tone> = { critical: 'red', high: 'amber', medium: 'blue', low: 'grey' };

export function CategoryBadge({ c }: { c: CaseView }) {
  const { t } = useApp();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {c.is_new && <Badge tone="blue">{t('status.new')}</Badge>}
      <Badge tone={CAT_TONE[c.category]}>{t(`cat.${c.category}`)}</Badge>
    </span>
  );
}
export function PriorityBadge({ p }: { p: Priority }) {
  const { t } = useApp();
  return <Badge tone={PRI_TONE[p]}>{t(`pri.${p}`)}</Badge>;
}
export function SeverityBadge({ s }: { s: AlertSeverity }) {
  const { t } = useApp();
  return <Badge tone={SEV_TONE[s]} className={s === 'critical' ? 'font-bold' : ''}>{t(`sev.${s}`)}</Badge>;
}
export function AlertStatusBadge({ s }: { s: AlertStatus }) {
  const { t } = useApp();
  return <Badge tone={AST_TONE[s]}>{t(`ast.${s}`)}</Badge>;
}
