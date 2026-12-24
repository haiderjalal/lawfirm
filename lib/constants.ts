export const ROLES = [
  'admin',
  'partner',
  'lawyer',
  'researcher',
  'reception',
  'auditor',
  'client',
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrator',
  partner: 'Partner',
  lawyer: 'Lawyer',
  researcher: 'Legal researcher',
  reception: 'Reception',
  auditor: 'Auditor',
  client: 'Client (no portal yet)',
};

export const CASE_STATUSES = ['active', 'pending', 'closed'] as const;
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export const PARTY_ROLES = [
  'petitioner',
  'respondent',
  'plaintiff',
  'defendant',
  'witness',
  'opposing_counsel',
  'related_entity',
  'other',
] as const;
export const INQUIRY_SOURCES = ['website', 'whatsapp', 'phone', 'walk_in', 'referral'] as const;
export const INQUIRY_STATUSES = ['new', 'contacted', 'consultation_booked', 'converted', 'lost'] as const;
export const HEARING_STATUSES = ['scheduled', 'held', 'adjourned', 'cancelled'] as const;
export const DEADLINE_TYPES = ['filing', 'appeal', 'evidence', 'notice', 'limitation', 'other'] as const;

/** Roles allowed to write to matters (open/edit cases, add parties, etc.). */
export const CASE_WRITE_ROLES: Role[] = ['admin', 'partner', 'lawyer'];
export const SENIOR_ROLES: Role[] = ['admin', 'partner'];
/** Roles that may run conflict checks. */
export const CONFLICT_ROLES: Role[] = ['admin', 'partner', 'lawyer', 'researcher', 'reception'];
export const DRAFT_ROLES: Role[] = ['admin', 'partner', 'lawyer', 'researcher'];

export const HEARING_CHECKLIST_DEFAULT = [
  'Case file and pleadings reviewed',
  'Client briefed on next step',
  'Exhibits and documents bundled',
  'Witness availability confirmed',
  'Adjournment application drafted (if needed)',
];
