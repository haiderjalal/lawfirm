import { label } from '@/lib/format';

export function Flash({ msg, err }: { msg?: string; err?: string }) {
  if (msg) return <div className="flash ok">{msg}</div>;
  if (err) return <div className="flash err">{err}</div>;
  return null;
}

const TONE: Record<string, string> = {
  active: 'blue',
  pending: 'amber',
  closed: 'gray',
  urgent: 'red',
  high: 'amber',
  medium: 'blue',
  low: 'gray',
  scheduled: 'blue',
  held: 'green',
  adjourned: 'amber',
  cancelled: 'gray',
  completed: 'green',
  overdue: 'red',
  new: 'blue',
  contacted: 'amber',
  consultation_booked: 'violet',
  converted: 'green',
  lost: 'gray',
  no_match: 'green',
  potential_match: 'amber',
  cleared: 'green',
  conflict: 'red',
  draft: 'gray',
  pending_review: 'amber',
  approved: 'green',
};

export function Badge({ value, text }: { value: string; text?: string }) {
  return <span className={`badge ${TONE[value] ?? 'gray'}`}>{text ?? label(value)}</span>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function PageHeader({ title, actions, children }: { title: string; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {children}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </div>
  );
}

export function Stat({ label: l, value, href, tone }: { label: string; value: number | string; href?: string; tone?: string }) {
  const inner = (
    <>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{l}</div>
    </>
  );
  return href ? (
    <a className={`stat ${tone ?? ''}`} href={href}>
      {inner}
    </a>
  ) : (
    <div className={`stat ${tone ?? ''}`}>{inner}</div>
  );
}
