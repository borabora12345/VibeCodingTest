import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import './style.css';
import QuestionnaireLibrary from './QuestionnaireLibrary.jsx';

const roles = ['Requester', 'Manager', 'Data', 'Compliance', 'Risk', 'Form owner', 'Regional owner'];
const stages = {
  MANAGER: ['Manager review', 'amber'],
  RETURNED: ['Returned', 'rose'],
  CLASSIFICATION: ['Classification', 'blue'],
  ASSESSMENTS: ['Risk assessment', 'amber'],
  READY: ['Ready to launch', 'green'],
  LAUNCHED: ['Launched', 'green'],
  DRAFT: ['Draft', 'neutral'],
  PENDING: ['In review', 'amber'],
  CHALLENGED: ['Challenged', 'rose'],
  APPROVED: ['Approved', 'green'],
  ROW_REVIEW: ['Risk review', 'amber'],
  APPROVAL: ['Final approvals', 'blue'],
};
const levels = ['Low', 'Medium', 'High', 'Critical'];
const countries = ['Netherlands', 'United Kingdom'];

function Status({ value }) {
  const [label, tone] = stages[value];
  return <span className={'status ' + tone}><i />{label}</span>;
}

function App() {
  const [items, setItems] = useState([]);
  const [role, setRole] = useState('Requester');
  const [page, setPage] = useState('Products');
  const [active, setActive] = useState(null);
  const [filter, setFilter] = useState('All products');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const product = items.find(item => item.id === active);
  const navigate = (next, id = null) => {
    setError('');
    setPage(next);
    setActive(id);
  };

  async function refresh() {
    try {
      const response = await fetch('/api/proposals');
      if (!response.ok) throw new Error('Could not load products');
      setItems(await response.json());
    } catch (issue) {
      setError(issue.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { refresh(); }, []);

  async function send(data, current = product) {
    setError('');
    setBusy(true);
    try {
      const url = current ? '/api/proposals/' + current.id + '/actions' : '/api/proposals';
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Demo-Role': role },
        body: JSON.stringify({ ...data, revision: current?.revision }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) await refresh();
        throw new Error(result.message || 'The action could not be completed.');
      }
      setItems(existing => [result, ...existing.filter(item => item.id !== result.id)]);
      if (!current) navigate('Detail', result.id);
      return true;
    } catch (issue) {
      setError(issue.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const taskCount = items.filter(item => hasTask(item, role)).length;
  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">◈</div><div>Risk Desk<small>PRODUCT GOVERNANCE</small></div></div>
      <div className="nav-caption">WORKSPACE</div>
      <nav aria-label="Workspace">
        <button className={!['Queue', 'Questionnaires'].includes(page) ? 'selected' : ''} onClick={() => navigate('Products')}><span aria-hidden="true">▦</span> Products</button>
        <button className={page === 'Queue' ? 'selected' : ''} onClick={() => navigate('Queue')}><span aria-hidden="true">◷</span> My queue {taskCount > 0 && <b>{taskCount}</b>}</button>
        {role === 'Form owner' && <button className={page === 'Questionnaires' ? 'selected' : ''} onClick={() => navigate('Questionnaires')}><span aria-hidden="true">▤</span> Questionnaires</button>}
      </nav>
      <div className="environment"><i /> Demo workspace</div>
    </aside>
    <div className="main">
      <header className="top"><div><span className="muted">Workspace</span><span className="slash">/</span>{page === 'Queue' ? 'My queue' : page === 'Questionnaires' ? 'Questionnaires' : 'Products'}</div>
        <label className="role"><span className="avatar">{role.slice(0, 1)}</span><span className="muted">Demo role</span>
          <select aria-label="Demo role" value={role} onChange={event => {setRole(event.target.value); setError(''); if (['New', 'Questionnaires'].includes(page)) navigate('Products');}}>
            {roles.map(entry => <option key={entry}>{entry}</option>)}
          </select>
        </label>
      </header>
      <main className="content" aria-busy={busy || loading}>
        {error && <div className="error" role="alert">{error}</div>}
        {page === 'Questionnaires' && role === 'Form owner' ? <QuestionnaireLibrary /> : page === 'New' ? <>
          <button className="back" onClick={() => navigate('Products')}>← Products</button>
          <h1>New product</h1><p className="subtitle">Submit the proposal to your manager for approval.</p>
          <Intake submit={data => send(data, null)} busy={busy} />
        </> : page === 'Detail' && product ? <>
          <button className="back" onClick={() => navigate('Products')}>← All products</button>
          <Detail key={product.id} product={product} role={role} send={data => send(data)} busy={busy} />
        </> : <>
          <div className="heading">
            <div><h1>{page === 'Queue' ? 'My queue' : 'Product portfolio'}</h1>
              <p className="subtitle">{page === 'Queue' ? 'Products with an action assigned to your current demo role.' : 'Track product proposals, risk assessments, and launch decisions.'}</p>
            </div>
            {role === 'Requester' && <button className="primary" onClick={() => navigate('New')}>＋ New product</button>}
          </div>
          {page !== 'Queue' && <div className="metrics">
            <Metric icon="▦" label="Total products" value={items.length} tone="green" />
            <Metric icon="◷" label="In progress" value={items.filter(item => !['LAUNCHED', 'READY'].includes(item.stage)).length} tone="amber" />
            <Metric icon="◇" label="Ready to launch" value={items.filter(item => item.stage === 'READY').length} tone="blue" />
            <Metric icon="✓" label="Launched" value={items.filter(item => item.stage === 'LAUNCHED').length} tone="green" />
          </div>}
          <section className="panel portfolio">
            <div className="table-heading"><div><h2>{page === 'Queue' ? 'Assigned products' : 'Products'}</h2><p className="muted"> {page === 'Queue' ? role : 'All proposals in your workspace'}</p></div>
              <label className="search"><span aria-hidden="true">⌕</span><input aria-label="Search products" placeholder="Search products" value={search} onChange={event => setSearch(event.target.value)} /></label>
            </div>
            {page !== 'Queue' && <div className="filters" aria-label="Filter products">
              {['All products', 'In progress', 'Ready to launch', 'Launched'].map(entry => <button key={entry} className={filter === entry ? 'current' : ''} onClick={() => setFilter(entry)}>{entry}</button>)}
            </div>}
            <ProductTable loading={loading} open={id => navigate('Detail', id)} items={items.filter(item => {
              const matches = (item.name + ' ' + item.country).toLowerCase().includes(search.trim().toLowerCase());
              if (page === 'Queue') return matches && hasTask(item, role);
              return matches && (filter === 'All products' ||
                (filter === 'In progress' && !['READY', 'LAUNCHED'].includes(item.stage)) ||
                (filter === 'Ready to launch' && item.stage === 'READY') ||
                (filter === 'Launched' && item.stage === 'LAUNCHED'));
            })} />
          </section>
        </>}
      </main>
    </div>
  </div>;
}

function hasTask(product, role) {
  if (role === 'Manager' && product.stage === 'MANAGER') return true;
  if (role === 'Requester' && ['RETURNED', 'CLASSIFICATION', 'READY'].includes(product.stage)) return true;
  return product.assessments.some(assessment =>
    (assessment.status === 'APPROVAL' && assessment.route[assessment.step] === role) ||
    (role === 'Requester' && (assessment.status === 'DRAFT' || assessment.rows.some(row => row.status === 'CHALLENGED'))) ||
    assessment.rows.some(row => row.owner === role && row.status === 'PENDING'));
}

function Metric({ icon, label, value, tone }) {
  return <div className="metric panel"><div className={'metric-icon ' + tone} aria-hidden="true">{icon}</div>
    <div className="metric-caption">{label}</div><strong>{value}</strong></div>;
}

function ProductTable({ items, loading, open }) {
  return <div className="table-scroll"><table><thead><tr><th>Product</th><th>Market</th><th>Status</th><th>Assessments</th><th><span className="sr-only">Open</span></th></tr></thead>
    <tbody>{items.map((item, index) => <tr key={item.id}>
      <td><button className="product-link" onClick={() => open(item.id)}><span className={'product-icon shade-' + index % 3}>{item.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}</span>
        <span><strong>{item.name}</strong><small>{item.description}</small></span></button></td>
      <td>{item.country}</td><td><Status value={item.stage} /></td>
      <td>{item.assessments.length ? item.assessments.filter(entry => entry.status === 'APPROVED').length + ' of ' + item.assessments.length + ' approved' : item.classification ? 'None required' : '—'}</td>
      <td><button className="arrow" aria-label={'Open ' + item.name} onClick={() => open(item.id)}>→</button></td>
    </tr>)}</tbody></table>
    {!items.length && <div className="empty">{loading ? 'Loading products…' : 'No products match this view.'}</div>}
  </div>;
}

function Intake({ product, submit, busy }) {
  return <form className="panel form-panel" onSubmit={event => {event.preventDefault(); submit({ ...Object.fromEntries(new FormData(event.currentTarget)), action: 'resubmit' });}}>
    <h2>Product details</h2>
    <label>Product name<input name="name" required maxLength={100} defaultValue={product?.name} placeholder="e.g. Pocket Rewards" /></label>
    <label>Description<textarea name="description" required maxLength={1000} defaultValue={product?.description} placeholder="Describe the product and its target consumers." /></label>
    <label>Market and requester country<select aria-label="Market and requester country" name="country" defaultValue={product?.country || countries[0]}>{countries.map(country => <option key={country}>{country}</option>)}</select></label>
    <button className="primary" disabled={busy}>{product ? 'Resubmit to manager' : 'Submit to manager'}</button>
  </form>;
}

function Decision({ approve, reject, busy, approveLabel = 'Approve', rejectLabel = 'Return', placeholder = 'Explain what needs to change' }) {
  const [reason, setReason] = useState('');
  return <div className="decision"><label>{rejectLabel} reason<textarea value={reason} onChange={event => setReason(event.target.value)} placeholder={placeholder} /></label>
    <div className="actions"><button className="secondary" disabled={busy || !reason.trim()} onClick={() => reject(reason)}>{rejectLabel}</button>
      <button className="primary" disabled={busy} onClick={approve}>{approveLabel}</button></div></div>;
}

function Detail({ product, role, send, busy }) {
  const { stage } = product;
  const step = ['MANAGER', 'RETURNED'].includes(stage) ? 0 : stage === 'CLASSIFICATION' ? 1 : stage === 'ASSESSMENTS' ? 2 : 3;
  const returned = product.history.findLast(event => event.action === 'Proposal returned');
  return <>
    <div className="heading"><div><h1>{product.name}</h1><p className="subtitle">{product.description}</p></div><Status value={stage} /></div>
    <div className="progress panel" aria-label="Workflow progress">{['Manager review', 'Classification', 'Risk assessments', 'Launch'].map((label, index) =>
      <div key={label} className={index <= step ? 'reached' : ''} aria-current={index === step ? 'step' : undefined}>
        <span>{index < step || stage === 'LAUNCHED' ? '✓' : index + 1}</span>{label}</div>)}</div>
    {product.assessments.length > 0 && <div className="assessment-stack">
      {product.assessments.map(assessment => <Assessment key={assessment.id} assessment={assessment} role={role} busy={busy}
        send={data => send({...data, assessment: assessment.id})} />)}
    </div>}
    <div className="detail-grid">
      <div className="detail-main">
        {stage === 'MANAGER' && <section className="panel form-panel"><h2>Manager review</h2><p className="muted">Review the proposal to open classification.</p>
          {role === 'Manager' ? <Decision busy={busy} approve={() => send({action:'manager-approve'})} reject={reason => send({action:'manager-return', reason})} /> : <p>Awaiting the requester’s manager.</p>}</section>}
        {stage === 'RETURNED' && <><div className="notice"><strong>Manager feedback</strong><p>{returned?.detail}</p></div>
          {role === 'Requester' && <Intake product={product} submit={send} busy={busy} />}</>}
        {stage === 'CLASSIFICATION' && <section className="panel form-panel"><h2>Product classification</h2><p className="muted">Your answers determine which assessments are required.</p>
          {role === 'Requester' ? <form className="classification" onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            send({action: 'classify', personalData: data.get('data') === 'yes', payments: data.get('payments') === 'yes'});
          }}>
            <Question name="data" text="Will the product process personal data?" />
            <Question name="payments" text="Will the product handle consumer payments?" />
            <button className="primary" disabled={busy}>Submit classification</button>
          </form> : <p>Awaiting the requester’s answers.</p>}</section>}
        {stage === 'READY' && <section className="panel form-panel"><h2>Ready to launch</h2>
          <p>{product.assessments.length ? 'All required assessments are approved.' : 'Classification found no required assessments.'}</p>
          {role === 'Requester' && <button className="primary" disabled={busy} onClick={() => send({action:'launch'})}>Record product launch</button>}</section>}
        {stage === 'LAUNCHED' && <section className="panel form-panel"><h2>Launch recorded</h2><p className="muted">The product workflow is complete.</p></section>}
      </div>
      <aside className="detail-main"><section className="panel form-panel"><h2>Product information</h2>
        <dl><dt>Market and requester country</dt><dd>{product.country}</dd>{product.classification && <>
          <dt>Processes personal data</dt><dd>{product.classification.personalData ? 'Yes' : 'No'}</dd>
          <dt>Handles consumer payments</dt><dd>{product.classification.payments ? 'Yes' : 'No'}</dd>
        </>}</dl></section>
        <section className="panel form-panel"><h2>Activity</h2><ol className="history">{[...product.history].reverse().map((entry, index) =>
          <li key={index}><strong>{entry.action}</strong><small>{entry.actor} · {new Date(entry.at).toLocaleString('en-GB', {dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Amsterdam'})}</small>
            {entry.detail && <div>{entry.detail}</div>}</li>)}</ol></section>
      </aside>
    </div>
  </>;
}

function Question({ name, text }) {
  return <fieldset><legend>{text}</legend><div className="radio-options">
    <label><input required type="radio" name={name} value="yes" /> Yes</label>
    <label><input required type="radio" name={name} value="no" /> No</label>
  </div></fieldset>;
}

function Assessment({ assessment, role, send, busy }) {
  const [edits, setEdits] = useState({});
  const [group, setGroup] = useState('All owners');
  const [message, setMessage] = useState('');
  const [invalid, setInvalid] = useState('');
  const canSubmit = assessment.status === 'DRAFT' && role === 'Requester';
  const owners = [...new Set(assessment.rows.map(row => row.owner))];
  const visible = group === 'All owners' ? owners : [group];
  const changedRows = assessment.rows.filter(row => row.status === 'DRAFT' && edits[row.id]);
  const complete = assessment.rows.filter(row => isComplete({ ...row, ...edits[row.id] })).length;
  const titleId = React.useId();

  function change(row, field, value) {
    setMessage('');
    setInvalid('');
    setEdits(current => ({ ...current, [row]: { ...current[row], [field]: value } }));
  }

  function clear(ids) {
    setEdits(current => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.includes(id))));
  }

  async function save(submit) {
    setInvalid('');
    setMessage('');
    if (submit) {
      const firstIncomplete = assessment.rows.find(row => !isComplete({ ...row, ...edits[row.id] }));
      if (firstIncomplete) {
        setGroup(firstIncomplete.owner);
        setInvalid(firstIncomplete.title + ' needs a complete response and a residual rating at or below inherent risk.');
        return;
      }
    }
    const changes = changedRows.map(row => payload({ ...row, ...edits[row.id] }));
    if (await send({ action: submit ? 'submit-assessment' : 'save-assessment', changes })) {
      clear(changedRows.map(row => row.id));
      setMessage(submit ? 'Assessment sent for group review.' : 'Draft saved.');
    }
  }

  async function resubmit(row, response) {
    const data = payload({ ...row, ...edits[row.id] });
    if (await send({ ...data, action: 'save-row', reason: response, rationale: data.applicable ? data.rationale : data.reason })) {
      clear([row.id]);
    }
  }

  return <section className="panel form-panel assessment">
    <div className="section-title"><div><h2 id={titleId}>{assessment.name}</h2>
      <p className="muted assessment-version">{assessment.questionnaireVersion == null ? 'Legacy questionnaire' : 'Version ' + assessment.questionnaireVersion} · {assessment.rows.length} risks</p>
    </div><Status value={assessment.status} /></div>
    {assessment.returnReason && <div className="notice"><strong>Assessment return feedback</strong><p>{assessment.returnReason}</p></div>}
    <div className="assessment-toolbar">
      <label className="owner-filter">Risk group <select aria-label={'Risk group for ' + assessment.name} value={group} onChange={event => setGroup(event.target.value)}>
        <option>All owners</option>{owners.map(owner => <option key={owner}>{owner}</option>)}
      </select></label>
      {canSubmit && <p className="muted">{complete} of {assessment.rows.length} responses complete{changedRows.length ? ' · ' + changedRows.length + ' unsaved' : ''}</p>}
    </div>
    <div className="table-scroll risk-sheet" tabIndex={0} role="region" aria-labelledby={titleId}>
      <table className="risk-table"><thead><tr><th scope="col">Risk</th><th scope="col">Applies</th><th scope="col">Inherent risk</th>
        <th scope="col">Risk rationale</th><th scope="col">Existing controls</th><th scope="col">Control rationale</th>
        <th scope="col">Residual risk</th><th scope="col">Review</th></tr></thead>
        {visible.map(owner => {
          const rows = assessment.rows.filter(row => row.owner === owner);
          return <tbody key={owner}><tr className="risk-group"><th scope="rowgroup" colSpan="8">{owner} <span>{rows.length} risks</span></th></tr>
            {rows.map(row => <RiskTableRow key={row.id + row.status} row={role === 'Requester' && ['DRAFT', 'CHALLENGED'].includes(row.status) ? { ...row, ...edits[row.id] } : row} role={role} busy={busy}
              change={(field, value) => change(row.id, field, value)} send={data => send({ ...data, row: row.id })} resubmit={response => resubmit(row, response)} />)}
          </tbody>;
        })}
      </table>
    </div>
    {invalid && <div className="error" role="alert">{invalid}</div>}
    {message && <p className="success" role="status">{message}</p>}
    {canSubmit && <div className="actions">
      <button className="secondary" disabled={busy || !changedRows.length} onClick={() => save(false)}>Save assessment draft</button>
      <button className="primary" disabled={busy} onClick={() => save(true)}>Submit assessment for review</button>
    </div>}
    {['APPROVAL', 'APPROVED'].includes(assessment.status) && <div className="route"><h3>Approval sequence</h3><ol>
      {assessment.route.map((owner, index) => <li key={owner}>{owner} <span>{index < assessment.step ? 'Approved' : index === assessment.step ? 'Awaiting approval' : 'Queued'}</span></li>)}
    </ol></div>}
    {assessment.status === 'APPROVAL' && role === assessment.route[assessment.step] && <Decision busy={busy}
      approveLabel="Approve assessment" rejectLabel="Return assessment" approve={() => send({ action: 'approve-assessment' })}
      reject={reason => send({ action: 'return-assessment', reason })} />}
  </section>;
}

function payload(row) {
  return { row: row.id, applicable: row.applicable, reason: row.reason, inherent: row.inherent, rationale: row.rationale,
    controls: row.controls, impact: row.impact, residual: row.residual };
}

function isComplete(row) {
  if (!row.applicable) return Boolean(row.reason?.trim());
  return levels.includes(row.inherent) && levels.includes(row.residual) &&
    levels.indexOf(row.residual) <= levels.indexOf(row.inherent) &&
    Boolean(row.rationale?.trim() && row.controls?.trim() && row.impact?.trim());
}

function RiskTableRow({ row, role, busy, change, send, resubmit }) {
  const [feedback, setFeedback] = useState('');
  const [challenging, setChallenging] = useState(false);
  const editable = role === 'Requester' && ['DRAFT', 'CHALLENGED'].includes(row.status);
  const reviewable = role === row.owner && row.status === 'PENDING';
  const responding = role === 'Requester' && row.status === 'CHALLENGED';

  function rating(field, label) {
    if (!row.applicable || !editable) return row.applicable ? row[field] || '—' : '—';
    return <select aria-label={label + ' for ' + row.title} value={row[field] || ''} disabled={busy}
      onChange={event => change(field, event.target.value)}>
      <option value="">Select</option>{levels.map(level => <option key={level}>{level}</option>)}
    </select>;
  }

  function answer(field, label) {
    if (!editable) return row[field] || '—';
    return <textarea aria-label={label + ' for ' + row.title} value={row[field] || ''} disabled={busy}
      onChange={event => change(field, event.target.value)} placeholder={field === 'reason' ? 'Why does this risk not apply?' : undefined} />;
  }

  return <tr>
    <th scope="row" className="risk-title">
      {row.description ? <RiskDescription title={row.title} description={row.description} /> : row.title}
    </th>
    <td className="risk-check"><input type="checkbox" aria-label={'Applies: ' + row.title} checked={Boolean(row.applicable)} disabled={!editable || busy}
      onChange={event => change('applicable', event.target.checked)} /></td>
    <td className="risk-rating">{rating('inherent', 'Inherent risk')}</td>
    <td className="risk-answer">{row.applicable ? answer('rationale', 'Risk rationale') : answer('reason', 'Applicability rationale')}</td>
    <td className="risk-answer">{row.applicable ? answer('controls', 'Existing controls') : '—'}</td>
    <td className="risk-answer">{row.applicable ? answer('impact', 'Control rationale') : '—'}</td>
    <td className="risk-rating">{rating('residual', 'Residual risk')}</td>
    <td className="risk-review"><Status value={row.status} />
      {row.challenge && <p className="challenge-note">{row.challenge}</p>}
      {reviewable && <div className="review-actions">
        {challenging ? <>
          <textarea aria-label={'Challenge for ' + row.title} value={feedback} onChange={event => setFeedback(event.target.value)} placeholder="Explain what needs to change" />
          <button className="secondary" disabled={busy || !feedback.trim()} onClick={() => send({ action: 'challenge-row', reason: feedback })}>Send challenge</button>
          <button className="row-link" disabled={busy} onClick={() => setChallenging(false)}>Cancel</button>
        </> : <>
          <button className="secondary" disabled={busy} onClick={() => send({ action: 'approve-row' })}>Approve risk</button>
          <button className="row-link" disabled={busy} onClick={() => setChallenging(true)}>Challenge</button>
        </>}
      </div>}
      {responding && <div className="review-actions">
        <textarea aria-label={'Response to challenge for ' + row.title} value={feedback} onChange={event => setFeedback(event.target.value)} placeholder="Respond to the reviewer" />
        <button className="secondary" disabled={busy || !feedback.trim()} onClick={() => resubmit(feedback)}>Resubmit response</button>
      </div>}
    </td>
  </tr>;
}

function RiskDescription({ title, description }) {
  const [anchor, setAnchor] = useState(null);

  function show(event) {
    if (event.currentTarget.parentElement.open) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const width = Math.min(290, window.innerWidth - 24);
    setAnchor({
      left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
      width,
      ...(rect.bottom > window.innerHeight * .65
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
    });
  }

  return <details className="risk-description" onToggle={() => setAnchor(null)}>
    <summary onMouseEnter={show} onMouseLeave={() => setAnchor(null)} onFocus={show} onBlur={() => setAnchor(null)}
      onKeyDown={event => { if (event.key === 'Escape') setAnchor(null); }} onClick={() => setAnchor(null)}>{title}</summary>
    <p>{description}</p>
    {anchor && createPortal(<div className="risk-tooltip" aria-hidden="true" style={anchor}>{description}</div>, document.body)}
  </details>;
}

createRoot(document.getElementById('root')).render(<App />);
