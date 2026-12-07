import React, { useEffect, useState } from 'react';

const triggers = {
  PERSONAL_DATA: 'Processes personal data',
  PAYMENTS: 'Handles consumer payments',
};
const owners = ['Data', 'Compliance', 'Risk'];
const ratings = ['Low', 'Medium', 'High', 'Critical'];
const defaults = { applicable: true, inherent: '', rationale: '', controls: '', impact: '', residual: '', reason: '' };
const blankVersion = { name: '', trigger: 'PERSONAL_DATA', questions: [] };

export default function QuestionnaireLibrary() {
  const [items, setItems] = useState([]);
  const [entry, setEntry] = useState(null);
  const [version, setVersion] = useState(null);
  const [view, setView] = useState('draft');
  const [expanded, setExpanded] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  const headers = { 'X-Demo-Role': 'Form owner', 'Content-Type': 'application/json' };

  async function load() {
    setLoading(true);
    setError('');
    try {
      const result = await fetch('/api/questionnaires', { headers });
      if (!result.ok) throw new Error('Could not load questionnaires.');
      setItems(await result.json());
    } catch (issue) {
      setError(issue.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function open(template) {
    if (dirty && !window.confirm('Discard unsaved questionnaire changes?')) return;
    setError('');
    setMessage('');
    setDirty(false);
    setExpanded(null);
    setEntry(template);
    setView('draft');
    setVersion(template ? template.draft || template.versions.at(-1) || blankVersion : null);
  }

  function edit(patch) {
    setMessage('');
    setDirty(true);
    setVersion(current => ({ ...current, ...patch }));
  }

  function updateQuestion(id, patch) {
    edit({ questions: version.questions.map(question => question.id === id ? { ...question, ...patch } : question) });
  }

  function addQuestion() {
    const id = globalThis.crypto?.randomUUID?.() || 'risk-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    edit({ questions: [...version.questions, { id, title: '', description: '', owner: 'Risk', defaults }] });
    setExpanded(id);
  }

  function moveQuestion(index, step) {
    const questions = [...version.questions];
    const next = index + step;
    [questions[index], questions[next]] = [questions[next], questions[index]];
    edit({ questions });
  }

  async function save(publish) {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (!version.name.trim()) throw new Error('Questionnaire name is required.');
      const response = await fetch(entry.id ? '/api/questionnaires/' + entry.id : '/api/questionnaires', {
        headers,
        method: entry.id ? 'PUT' : 'POST',
        body: JSON.stringify({ revision: entry.revision || 0, publish, draft: version }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not save questionnaire.');
      setItems(current => [...current.filter(item => item.id !== result.id), result]);
      setEntry(result);
      setVersion(result.draft || result.versions.at(-1));
      setView(publish ? String(result.versions.at(-1).number) : 'draft');
      setDirty(false);
      setMessage(publish ? 'Version published. New matching assessments will use it.' : 'Draft saved.');
    } catch (issue) {
      setError(issue.message);
    } finally {
      setBusy(false);
    }
  }

  const editable = view === 'draft';
  const display = editable ? version : entry?.versions.find(item => String(item.number) === view);
  return <>
    {error && <div className="error" role="alert">{error}</div>}
    {!entry ? <>
      <div className="heading"><div><h1>Questionnaires</h1><p className="subtitle">Manage risk questions, defaults, and published versions.</p></div>
        <button className="primary" onClick={() => open({ versions: [] })}>＋ New questionnaire</button></div>
      <section className="panel portfolio">
        <div className="table-scroll"><table><thead><tr><th>Questionnaire</th><th>Classification trigger</th><th>Published version</th><th>Draft</th></tr></thead>
          <tbody>{[...items].sort((a, b) => label(a).localeCompare(label(b))).map(item => {
            const published = item.versions.at(-1);
            return <tr key={item.id}><td><button className="row-link" onClick={() => open(item)}>{label(item)}</button></td>
              <td>{triggers[(published || item.draft).trigger]}</td><td>{published ? 'v' + published.number + ' · ' + published.questions.length + ' risks' : '—'}</td>
              <td>{item.draft ? 'Unpublished changes' : '—'}</td></tr>;
          })}</tbody></table></div>
        {loading && <div className="empty">Loading questionnaires…</div>}
        {error && <div className="empty"><button className="secondary" onClick={load}>Retry loading</button></div>}
      </section>
    </> : <>
      <button className="back" disabled={busy} onClick={() => { if (!dirty || window.confirm('Discard unsaved questionnaire changes?')) { setDirty(false); setEntry(null); load(); } }}>← Questionnaires</button>
      <div className="heading"><div><h1>{entry.id ? label(entry) : 'New questionnaire'}</h1>
        <p className="subtitle">{editable ? 'Edit the draft that will become version ' + (entry.versions.length + 1) + '.' : 'Published version ' + display.number}</p></div>
        <label className="version-picker">Version<select aria-label="Questionnaire version" value={view} disabled={busy} onChange={event => { setExpanded(null); setView(event.target.value); }}>
          <option value="draft">{entry.versions.length ? 'Draft v' + (entry.versions.length + 1) : 'Draft v1'}</option>
          {[...entry.versions].reverse().map(item => <option key={item.number} value={item.number}>Published v{item.number}</option>)}
        </select></label>
      </div>
      {message && <p className="success" role="status">{message}</p>}
      <form className="panel form-panel" onSubmit={event => {
        event.preventDefault();
        save(event.nativeEvent.submitter?.value === 'publish');
      }}>
        <div className="template-meta">
          <label>Questionnaire name<input readOnly={!editable} required maxLength={120} value={display.name} onChange={event => edit({ name: event.target.value })} /></label>
          <label>Classification trigger<select aria-label="Classification trigger" disabled={!editable} value={display.trigger} onChange={event => edit({ trigger: event.target.value })}>
            {Object.entries(triggers).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select></label>
        </div>
        <div className="section-title"><h2>Risk questions <span className="muted">({display.questions.length})</span></h2>
          {editable && <button className="secondary" type="button" disabled={busy || version.questions.length >= 100} onClick={addQuestion}>＋ Add risk</button>}
        </div>
        {display.questions.length === 0 && <p className="muted">Add risk questions to this draft before publishing.</p>}
        <ol className="question-list">
          {display.questions.map((question, index) => <li key={question.id}>
            <div className="question-heading">
              <button type="button" className="row-link" aria-expanded={expanded === question.id} onClick={() => setExpanded(expanded === question.id ? null : question.id)}>
                <span aria-hidden="true">{expanded === question.id ? '▾' : '▸'}</span> {question.title || 'Untitled risk'}
              </button>
              <span className="muted">{question.owner}</span>
            </div>
            {expanded === question.id && <QuestionEditor question={question} editable={editable} update={patch => updateQuestion(question.id, patch)}
              controls={editable && <div className="actions">
                <button className="secondary" type="button" disabled={!index || busy} onClick={() => moveQuestion(index, -1)}>Move up</button>
                <button className="secondary" type="button" disabled={index === version.questions.length - 1 || busy} onClick={() => moveQuestion(index, 1)}>Move down</button>
                <button className="secondary" type="button" disabled={busy} onClick={() => edit({ questions: version.questions.filter(item => item.id !== question.id) })}>Remove risk</button>
              </div>} />}
          </li>)}
        </ol>
        {editable && <div className="actions">
          <button className="secondary" formNoValidate disabled={busy || !dirty}>Save draft</button>
          <button className="primary" value="publish" disabled={busy || !version.questions.length || (!dirty && !entry.draft)}>Publish v{entry.versions.length + 1}</button>
        </div>}
      </form>
    </>}
  </>;
}

function label(entry) {
  return entry.draft?.name || entry.versions.at(-1)?.name || 'Untitled questionnaire';
}

function QuestionEditor({ question, editable, update, controls }) {
  const changeDefault = (key, value) => update({ defaults: { ...question.defaults, [key]: value } });
  return <div className="question-editor">
    <div className="template-meta">
      <label>Risk title<input readOnly={!editable} maxLength={140} required value={question.title} onChange={event => update({ title: event.target.value })} /></label>
      <label>Risk owner<select aria-label="Risk owner" disabled={!editable} value={question.owner} onChange={event => update({ owner: event.target.value })}>
        {owners.map(owner => <option key={owner}>{owner}</option>)}
      </select></label>
    </div>
    <label>Risk description<textarea aria-label="Risk description" readOnly={!editable} maxLength={1600} required value={question.description} onChange={event => update({ description: event.target.value })} /></label>
    <h3>Default responses</h3>
    <label className="checkbox-label"><input type="checkbox" disabled={!editable} checked={question.defaults.applicable} onChange={event => changeDefault('applicable', event.target.checked)} /> Applicable</label>
    <div className="template-meta">
      {[['inherent', 'Inherent risk'], ['residual', 'Residual risk']].map(([key, title]) =>
        <label key={key}>{title}<select aria-label={'Default ' + title.toLowerCase()} disabled={!editable} value={question.defaults[key] || ''} onChange={event => changeDefault(key, event.target.value)}>
          <option value="">No default</option>{ratings.map(rating => <option key={rating}>{rating}</option>)}
        </select></label>)}
    </div>
    {[['rationale', 'Inherent risk rationale'], ['controls', 'Existing controls and mitigations'], ['impact', 'How controls reduce risk'], ['reason', 'Reason when not applicable']].map(([key, title]) =>
      <label key={key}>{title}<textarea aria-label={title} readOnly={!editable} maxLength={4000} value={question.defaults[key] || ''} onChange={event => changeDefault(key, event.target.value)} /></label>)}
    {controls}
  </div>;
}
