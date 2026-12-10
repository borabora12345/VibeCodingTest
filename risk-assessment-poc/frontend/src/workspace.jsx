import React, { useEffect, useState } from 'react';
import { formatDate, marketNames, statusNames } from './api.js';

export function Status({ value }) {
  return <span className={'status status-' + value.toLowerCase()}><span aria-hidden="true">●</span> {statusNames[value] || value}</span>;
}

const detailFields = [
  ['name', 'Product name'], ['purpose', 'Purpose'], ['category', 'Category'], ['clientGroup', 'Client group'],
  ['summary', 'Product summary', 'textarea'], ['plannedLaunchDate', 'Planned launch date', 'date'],
];

function startTab(product) {
  if (['DRAFT', 'MANAGER_REVIEW', 'DECLINED'].includes(product.status)) return 'details';
  if (product.status === 'SCOPING') return 'scoping';
  return product.assessments.find(item => item.actions.length)?.id || product.assessments[0]?.id || 'details';
}

export function ProductWorkspace({ product, template, busy, command, saveDraft, refresh, onBack }) {
  const [tab, setTab] = useState(() => startTab(product));
  useEffect(() => {
    if (product.status === 'SCOPING' || product.status === 'ASSESSMENTS') setTab(startTab(product));
  }, [product.status]);
  const assessment = product.assessments.find(item => item.id === tab);
  const scopeAvailable = !['DRAFT', 'MANAGER_REVIEW', 'DECLINED'].includes(product.status);
  const revisionKey = product.revision;

  return <>
    <button className="text-button back" onClick={onBack}>← Products</button>
    <header className="page-heading workspace-heading">
      <div><h1>{product.details.name || 'Untitled product'}</h1>
        <div className="product-context"><Status value={product.status} />
          <span>{marketNames[product.market] || product.market}</span>
          {product.parentId && <span>Local variant</span>}</div>
      </div>
      <div className="actions"><button className="secondary" disabled={busy} onClick={refresh}>Refresh</button>
        {product.actions.includes('launch') && <button className="primary" disabled={busy} onClick={() => command('launch')}>Record launch</button>}
      </div>
    </header>
    {product.status === 'READY_FOR_LAUNCH' && <div className="feedback success">
      All required approvals are complete. The requester can record launch.
    </div>}
    <div className={'workspace-grid' + (assessment ? ' assessment-workspace' : '')}>
      <aside className="panel workflow-nav" aria-label="Product workflow">
        <h2>Workflow</h2>
        <button className={tab === 'details' ? 'tab-active' : ''} onClick={() => setTab('details')}>Product details</button>
        {scopeAvailable && <button className={tab === 'scoping' ? 'tab-active' : ''} onClick={() => setTab('scoping')}>Scoping questionnaire</button>}
        {product.assessments.map(item => <button key={item.id} className={tab === item.id ? 'tab-active' : ''}
          onClick={() => setTab(item.id)}>{template.riskAssessments.find(form => form.id === item.typeId)?.title || item.typeId}
          <small>{statusNames[item.status]}</small></button>)}
        <Routing routes={product.routing} />
      </aside>
      <div className="workspace-main">
        {tab === 'details' && <Details key={'details:' + revisionKey} product={product} command={command} saveDraft={saveDraft} busy={busy} />}
        {tab === 'scoping' && <Scoping key={'scoping:' + revisionKey} product={product} template={template}
          command={command} saveDraft={saveDraft} busy={busy} />}
        {assessment && <RiskAssessment key={assessment.id + ':' + revisionKey} assessment={assessment}
          form={template.riskAssessments.find(form => form.id === assessment.typeId)} template={template}
          command={command} saveDraft={saveDraft} busy={busy} />}
      </div>
    </div>
  </>;
}

function useDraft(original, fallback, saveDraft, assessmentId) {
  const [contents, setContents] = useState(() => original?.contents ?? fallback);
  const [revision, setRevision] = useState(original?.revision ?? 0);
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try {
      const result = await saveDraft(contents, revision, assessmentId);
      if (result) setRevision(result.revision);
    } finally {
      setSaving(false);
    }
  }
  return { contents, setContents, save, saving };
}

function Details({ product, command, saveDraft, busy }) {
  const editing = product.actions.includes('submit-intake');
  const reviewing = product.actions.includes('approve-intake');
  const draft = useDraft(product.draft, editing ? product.details : { note: '' }, saveDraft);
  const details = editing ? draft.contents : product.details;
  return <><section className="panel form-panel">
    <h2>Product details</h2>
    <form onSubmit={event => {
      event.preventDefault();
      if (editing) command('submit-intake', details);
    }}>
      <div className="field-grid">
        {detailFields.map(([name, label, type]) => <label key={name} className={type === 'textarea' ? 'full' : ''}>{label}
          {editing ? type === 'textarea'
            ? <textarea required value={details[name] || ''} onChange={event => draft.setContents({ ...details, [name]: event.target.value })} />
            : <input type={type || 'text'} required={type !== 'date'} value={details[name] || ''}
                onChange={event => draft.setContents({ ...details, [name]: event.target.value })} />
            : <span className="readonly">{details[name] || '—'}</span>}</label>)}
      </div>
      {reviewing && <label>Manager note <span className="muted">(required to decline)</span>
        <textarea value={draft.contents.note || ''} onChange={event => draft.setContents({ note: event.target.value })} /></label>}
      {(editing || reviewing) && <div className="actions form-actions">
        <button className="secondary" type="button" disabled={busy || draft.saving} onClick={draft.save}>Save shared draft</button>
        {reviewing && <>
          <button type="button" className="secondary danger" disabled={busy || !draft.contents.note?.trim()}
            onClick={() => command('decline-intake', draft.contents)}>Decline proposal</button>
          <button type="button" className="primary" disabled={busy} onClick={() => command('approve-intake', draft.contents)}>Approve proposal</button>
        </>}
        {editing && <button className="primary" disabled={busy}>Submit for manager approval</button>}
      </div>}
    </form>
  </section><History events={product.events} /></>;
}

function Scoping({ product, template, command, saveDraft, busy }) {
  const editing = product.actions.includes('submit-scoping');
  const draft = useDraft(product.draft, product.scopeAnswers, saveDraft);
  const answers = editing ? draft.contents : product.scopeAnswers;

  function choose(question, option, checked) {
    if (question.type !== 'multipleChoice') {
      draft.setContents({ ...answers, [question.id]: option });
      return;
    }
    const current = answers[question.id] || [];
    const exclusive = question.exclusiveOptions || [];
    const next = !checked ? current.filter(value => value !== option)
      : exclusive.includes(option) ? [option]
        : [...current.filter(value => !exclusive.includes(value)), option];
    draft.setContents({ ...answers, [question.id]: next });
  }

  return <section className="panel form-panel"><h2>Scoping questionnaire</h2>
    <form onSubmit={event => { event.preventDefault(); if (editing) command('submit-scoping', answers); }}>
      {template.scopingQuestionnaire.questions.map(question => {
        const choices = template.categorySets[question.categorySet];
        const multiple = question.type === 'multipleChoice';
        const selected = answers[question.id];
        return <fieldset className="question" key={question.id} disabled={!editing || busy}>
          <legend>{question.prompt}</legend>
          {multiple && <small className="muted">Select all that apply.</small>}
          <div className="choices">{Object.entries(choices).map(([id, title]) => {
            const checked = multiple ? (selected || []).includes(id) : selected === id;
            return <label className="choice" key={id}><input type={multiple ? 'checkbox' : 'radio'}
              name={question.id} checked={checked} required={!multiple}
              onChange={event => choose(question, id, event.target.checked)} />{title}</label>;
          })}</div>
        </fieldset>;
      })}
      {editing && <div className="actions form-actions">
        <button type="button" className="secondary" disabled={busy || draft.saving} onClick={draft.save}>Save shared draft</button>
        <button className="primary" disabled={busy}>Submit scoping</button>
      </div>}
    </form>
  </section>;
}

function RiskAssessment({ assessment, form, template, command, saveDraft, busy }) {
  const resubmitting = assessment.actions.includes('resubmit-rows');
  const entering = assessment.actions.includes('submit-assessment');
  const answering = entering || resubmitting;
  const canApprove = assessment.actions.find(action => action.startsWith('approve'));
  const canChallenge = assessment.actions.find(action => action.startsWith('challenge'));
  const drafting = answering || canChallenge;
  const responseTemplate = template.assessmentResponseTemplate;
  const labels = Object.fromEntries(responseTemplate.fields.map(field => [field.id, field.label]));
  const supportedFields = new Set(responseTemplate.fields.map(field => field.id === 'applicability' ? 'applicable' : field.id));
  const supportedValues = values => Object.fromEntries(Object.entries(values || {}).filter(([field]) => supportedFields.has(field)));
  const savedAnswers = assessment.draft?.contents.answers;
  const initialDraft = savedAnswers ? {
    ...assessment.draft,
    contents: { answers: Object.fromEntries(Object.entries(savedAnswers).map(([row, values]) => [row, supportedValues(values)])) },
  } : assessment.draft;
  const draft = useDraft(initialDraft, answering ? { answers: {} } : { comments: {} }, saveDraft, assessment.id);
  const comments = draft.contents.comments || {};
  const feedback = challengeFeedback(assessment.events);
  const rows = form.rows.filter(row => !assessment.visibleOwner || row.ownerFunction === assessment.visibleOwner);
  const answers = Object.fromEntries(rows.map(row => [
    row.id, supportedValues({ ...assessment.answers[row.id], ...draft.contents.answers?.[row.id] }),
  ]));
  const editableRows = rows.filter(row => entering || (resubmitting && Object.hasOwn(assessment.challengedRows, row.id)));
  const errors = new Map(editableRows.map(row => [
    row.id, riskErrors(row, answers[row.id], responseTemplate.riskRatingOrder),
  ]));
  const invalidFields = [...errors.values()].reduce((count, rowErrors) => count + Object.keys(rowErrors).length, 0);
  const owners = [...new Set(rows.map(row => row.ownerFunction))];
  const required = assessment.sections.filter(section => section.status !== 'SKIPPED');
  const completed = required.filter(section => section.status === 'APPROVED').length;
  const ratings = template.categorySets.riskRating;
  const highlightAbove = responseTemplate.riskRatingOrder.indexOf(responseTemplate.residualRatingRules.highlightAbove);
  const showFeedback = Boolean(canChallenge) || rows.some(row => feedback[row.id]);
  const columns = [
    ['id', 'ID'], ['name', 'Name'], ['description', 'Description'], ['applicability', labels.applicability],
    ['inherentRating', labels.inherentRating], ['inherentRationale', labels.inherentRationale],
    ['existingControls', labels.existingControls], ['residualRating', labels.residualRating],
    ...(showFeedback ? [['feedback', 'Owner-group feedback'], ['feedback', 'Overall-approver feedback']] : []),
    ...(canChallenge ? [['challenge', 'Challenge']] : []),
  ];

  function updateAnswer(rowId, patch) {
    draft.setContents({ answers: { ...draft.contents.answers, [rowId]: { ...answers[rowId], ...patch } } });
  }

  function toggleChallenge(rowId, selected, comment = '') {
    const next = { ...comments };
    if (selected) next[rowId] = comment;
    else delete next[rowId];
    draft.setContents({ comments: next });
  }

  function submitAnswers() {
    if (invalidFields) return;
    const payload = Object.fromEntries(editableRows.map(row => [row.id, answers[row.id]]));
    command(entering ? 'submit-assessment' : 'resubmit-rows', payload, assessment.id);
  }

  return <>
    <section className="panel form-panel assessment-heading">
      <div className="section-title"><h2>{form.title}</h2><Status value={assessment.status} /></div>
      <p className="muted">{assessment.status === 'REQUESTER' ? 'Complete the applicable risk rows before submitting.' :
        completed + ' of ' + required.length + ' required sections approved'}</p>
      {assessment.inherited && <p className="muted">Answers prefilled from the Global parent.</p>}
      <Routing routes={assessment.routing} />
    </section>
    {resubmitting && <div className="feedback attention">Revise the challenged rows. Each affected group will review its section again.</div>}
    <div className="panel table-scroll risk-table-scroll" role="region" aria-label="Risk assessment rows" tabIndex={0}>
      <table className={'risk-table' + (showFeedback ? ' risk-table-feedback' : '') + (canChallenge ? ' risk-table-challenge' : '')}
        aria-label={form.title + ' risks'}>
        <colgroup>{columns.map(([field, label]) => <col key={label} className={'risk-col-' + field} />)}</colgroup>
        <thead><tr>{columns.map(([, label]) => <th key={label} scope="col">{label}</th>)}</tr></thead>
        {owners.map(owner => <tbody key={owner}>
          <tr className="risk-group"><th scope="rowgroup" colSpan={columns.length}>
            <div className="section-title"><h3>{owner}</h3>
              <Status value={assessment.sections.find(section => section.owner === owner)?.status || 'REQUESTER'} /></div>
          </th></tr>
          {rows.filter(row => row.ownerFunction === owner).map(row => <RiskRow key={row.id} row={row} response={answers[row.id]} labels={labels}
            ratings={ratings} errors={errors.get(row.id)}
            residualAlert={responseTemplate.riskRatingOrder.indexOf(answers[row.id].residualRating) > highlightAbove}
            challenged={Object.hasOwn(assessment.challengedRows, row.id)} showFeedback={showFeedback} feedback={feedback[row.id]}
            editable={!busy && errors.has(row.id)} editableChallenge={Boolean(canChallenge)}
            selected={Object.hasOwn(comments, row.id)} comment={comments[row.id] || ''}
            update={patch => updateAnswer(row.id, patch)}
            toggle={(selected, text) => toggleChallenge(row.id, selected, text)} />)}
        </tbody>)}
      </table>
    </div>
    {drafting && <div className="panel actions sticky-actions">
      {invalidFields > 0 && <span className="risk-validation-summary" role="status">
        {invalidFields} required {invalidFields === 1 ? 'field needs' : 'fields need'} attention.
      </span>}
      <button className="secondary" disabled={busy || draft.saving} onClick={draft.save}>Save shared draft</button>
      {answering && <button className="primary" disabled={busy || invalidFields > 0} onClick={submitAnswers}>
        {resubmitting ? 'Resubmit challenged rows' : 'Submit assessment'}</button>}
      {canChallenge && <button className="secondary danger"
        disabled={busy || !Object.keys(comments).length || Object.values(comments).some(value => !value.trim())}
        onClick={() => command(canChallenge, { comments }, assessment.id)}>Return selected rows</button>}
      {canApprove && <button className="primary" disabled={busy || Boolean(Object.keys(comments).length)}
        onClick={() => command(canApprove, {}, assessment.id)}>{canApprove === 'approve-section' ? 'Approve section' : 'Approve assessment'}</button>}
    </div>}
    <History events={assessment.events} />
  </>;
}

function riskErrors(row, response, ratingOrder) {
  const errors = {};
  if (!response.applicable) {
    if (row.defaultApplicable && !containsText(response.optOutRationale)) {
      errors.optOutRationale = 'Enter a reason.';
    }
    return errors;
  }
  const inherent = ratingOrder.indexOf(response.inherentRating);
  const residual = ratingOrder.indexOf(response.residualRating);
  if (inherent < 0) errors.inherentRating = 'Select inherent risk.';
  if (!containsText(response.inherentRationale)) errors.inherentRationale = 'Enter a rationale.';
  if (residual < 0) errors.residualRating = 'Select residual risk.';
  else if (inherent >= 0 && residual > inherent) errors.residualRating = 'Must be at or below inherent risk.';
  else if (inherent >= 0 && residual !== inherent && !containsText(response.existingControls)) {
    errors.residualRating = 'Must equal inherent risk when controls and mitigations are blank.';
  }
  return errors;
}

function containsText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function RiskRow({ row, response, labels, ratings, errors, residualAlert, challenged, showFeedback, feedback,
  editable, editableChallenge, selected, comment, update, toggle }) {
  function field(key, options, alert) {
    return <RiskField id={row.id + '-' + key} label={labels[key] + ' ' + row.id} value={response[key]}
      options={options} alert={alert} error={errors?.[key]} editable={editable}
      required={key !== 'existingControls'} onChange={value => update({ [key]: value })} />;
  }
  return <tr className={'risk-row' + (challenged ? ' challenged' : '')}>
    <th scope="row" className="risk-id">{row.id}</th>
    <td className="risk-name">{row.name}{challenged && <span className="row-flag">Challenged</span>}</td>
    <td className="risk-description">{row.description}</td>
    <td>
      <label className="choice"><input type="checkbox" checked={Boolean(response.applicable)} disabled={!editable}
        aria-label={labels.applicability + ' ' + row.id}
        onChange={event => update({ applicable: event.target.checked })} />
        {response.applicable ? 'Yes' : 'No'}</label>
      {!response.applicable && row.defaultApplicable && <div className="risk-opt-out">
        <label htmlFor={editable ? row.id + '-optOutRationale' : undefined}>{labels.optOutRationale}</label>
        {field('optOutRationale')}
      </div>}
      {!response.applicable && !row.defaultApplicable && <small className="muted">Unchecked by default.</small>}
    </td>
    <td>{response.applicable ? field('inherentRating', ratings) : '—'}</td>
    <td>{response.applicable ? field('inherentRationale') : '—'}</td>
    <td>{response.applicable ? field('existingControls') : '—'}</td>
    <td>{response.applicable ? field('residualRating', ratings, residualAlert) : '—'}</td>
    {showFeedback && <><td className="risk-answer">{feedback?.owner || '—'}</td>
      <td className="risk-answer">{feedback?.manager || '—'}</td></>}
    {editableChallenge && <td>
      <label className="choice"><input type="checkbox" checked={selected}
        aria-label={'Challenge ' + row.id} onChange={event => toggle(event.target.checked, comment)} />Challenge</label>
      {selected && <textarea className="challenge-feedback" aria-label={'Challenge feedback ' + row.id} value={comment}
        onChange={event => toggle(true, event.target.value)} />}
    </td>}
  </tr>;
}

function RiskField({ id, label, value, options, alert, error, editable, required, onChange }) {
  const className = [alert && 'rating-alert', error && 'risk-invalid'].filter(Boolean).join(' ');
  const text = typeof value === 'string' ? value : '';
  if (!editable) {
    return <span className={'risk-answer' + (alert ? ' rating-alert' : '')}>{(options ? options[text] : text) || '—'}</span>;
  }
  const props = {
    id, className, value: text, 'aria-label': label, 'aria-required': required,
    'aria-invalid': error ? true : undefined, 'aria-describedby': error ? id + '-error' : undefined,
    onChange: event => onChange(event.target.value),
  };
  return <>
    {options ? <select {...props}><option value="">Select</option>
      {Object.entries(options).map(([key, name]) => <option value={key} key={key}>{name}</option>)}</select>
      : <textarea {...props} rows="2" />}
    {error && <small className="risk-field-error" id={id + '-error'}>{error}</small>}
  </>;
}

function challengeFeedback(events) {
  const feedback = {};
  for (const event of events) {
    if (!['OWNER_CHALLENGED', 'MANAGER_CHALLENGED'].includes(event.type)) continue;
    const source = event.type === 'OWNER_CHALLENGED' ? 'owner' : 'manager';
    for (const [row, message] of Object.entries(event.payload)) {
      feedback[row] ||= {};
      feedback[row][source] ||= message;
    }
  }
  return feedback;
}

function Routing({ routes }) {
  if (!routes?.length) return null;
  return <div className="routing"><strong>Next in workflow</strong>{routes.map(route =>
    <div key={route.role} className={route.members.length ? '' : 'routing-error'}>
      <span>{route.role} · {marketNames[route.market] || route.market}</span>
      <small>{route.members.length ? route.members.map(member => member.username).join(', ')
        : 'There are no members in this group.'}</small>
    </div>)}</div>;
}

function History({ events }) {
  if (!events.length) return null;
  return <details className="panel history">
    <summary>Workflow history <span className="muted">({events.length})</span></summary>
    <ol>{events.map(event => <li key={event.id}>
      <strong>{event.type.toLowerCase().replaceAll('_', ' ')}</strong>
      <span>{event.actor}{event.owner ? ' · ' + event.owner : ''} · {formatDate(event.timestamp)}</span>
      {event.payload.note && <p>{event.payload.note}</p>}
      {event.reviewedRevision != null && <small>Reviewed revision {event.reviewedRevision}</small>}
    </li>)}</ol>
  </details>;
}
