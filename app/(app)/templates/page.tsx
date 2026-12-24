import { getSessionProfile, can } from '@/lib/auth';
import { SENIOR_ROLES } from '@/lib/constants';
import { fmtDate } from '@/lib/format';
import { PLACEHOLDERS } from '@/lib/template';
import { Empty, Flash, PageHeader } from '@/components/ui';
import { createTemplate, deleteTemplate } from './actions';

export const dynamic = 'force-dynamic';

export default async function TemplatesPage({ searchParams }: { searchParams: { msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  const { data: templates } = await supabase.from('document_templates').select('id, name, practice_area, language, body, created_at').order('name');
  const senior = can(profile, SENIOR_ROLES);

  return (
    <>
      <PageHeader title="Firm templates">
        <p>Standard notices, applications and letters. Placeholders are filled from the case record when a draft is created.</p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      <div className="card">
        <h2>Placeholders you can use</h2>
        <p className="small">
          {PLACEHOLDERS.map((p) => (
            <span key={p.key} style={{ display: 'inline-block', marginRight: 14, marginBottom: 6 }}>
              <code>{`{{${p.key}}}`}</code> <span className="muted">{p.help}</span>
            </span>
          ))}
        </p>
      </div>

      {(templates ?? []).length === 0 ? (
        <div className="card">
          <Empty>No templates yet.</Empty>
        </div>
      ) : (
        (templates as any[]).map((t) => (
          <div className="card" key={t.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <strong>{t.name}</strong>{' '}
                <span className="small muted">
                  · {t.practice_area ?? 'General'} · {t.language === 'ur' ? 'Urdu' : 'English'} · added {fmtDate(t.created_at)}
                </span>
              </div>
              {senior && (
                <form action={deleteTemplate.bind(null, t.id)}>
                  <button type="submit" className="danger small-btn">
                    Delete
                  </button>
                </form>
              )}
            </div>
            <div className="doc-body" dir={t.language === 'ur' ? 'rtl' : 'ltr'} style={{ marginTop: 10, fontSize: '.88rem', maxHeight: 180, overflow: 'auto' }}>
              {t.body}
            </div>
          </div>
        ))
      )}

      {senior && (
        <details className="card">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>+ Add a template</summary>
          <form action={createTemplate} className="stack" style={{ marginTop: 14 }}>
            <div className="form-grid">
              <label>
                <span>Name *</span>
                <input name="name" required />
              </label>
              <label>
                <span>Practice area</span>
                <input name="practice_area" />
              </label>
              <label>
                <span>Language</span>
                <select name="language" defaultValue="en">
                  <option value="en">English</option>
                  <option value="ur">Urdu (right-to-left)</option>
                </select>
              </label>
            </div>
            <label>
              <span>Body *</span>
              <textarea name="body" className="big" required />
            </label>
            <div>
              <button type="submit">Save template</button>
            </div>
          </form>
        </details>
      )}
    </>
  );
}
