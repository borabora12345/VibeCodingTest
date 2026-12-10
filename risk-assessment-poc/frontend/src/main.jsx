import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient, formatDate, marketNames, statusNames } from './api.js';
import { ProductWorkspace, Status } from './workspace.jsx';
import './style.css';

const sessionKey = 'risk-assessment-demo-account';

function storedCredentials() {
  try {
    return JSON.parse(sessionStorage.getItem(sessionKey));
  } catch {
    return null;
  }
}

function Brand() {
  return <div className="brand"><span className="brand-icon" aria-hidden="true">▰</span><strong>Product Risk</strong></div>;
}

function Login({ onLogin, message }) {
  const [username, setUsername] = useState('requester-nl');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(message);

  async function signIn(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onLogin({ username: username.trim(), password });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="login-layout">
    <aside className="login-brand"><Brand /><div className="login-copy">
      <h1>Consumer product<br />risk assessment</h1>
      <p>Review product proposals, complete risk assessments, and record your launch decision.</p>
    </div><span className="login-mark" aria-hidden="true">▰</span></aside>
    <main className="login-main">
      <form className="login-form" onSubmit={signIn}>
        <h2>Sign in</h2>
        <p className="muted">Use your local demo account.</p>
        <label>Account<select value={username} onChange={event => setUsername(event.target.value)}>
          {Object.entries(marketNames).map(([market, name]) => <optgroup key={market} label={name}>
            {Object.entries({ requester: 'Requester', manager: 'Manager', compliance: 'Compliance', compliance2: 'Compliance colleague',
              privacy: 'Data Protection', orm: 'ORM', infosec: 'InfoSec', itrisk: 'ITRisk', nfr: 'NFR' })
              .map(([account, label]) => <option key={account} value={account + '-' + market.toLowerCase()}>{label} · {name}</option>)}
          </optgroup>)}
        </select></label>
        <label>Demo password<input type="password" autoComplete="current-password" value={password}
          onChange={event => setPassword(event.target.value)} required /></label>
        {error && <div className="feedback error" role="alert">{error}</div>}
        <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  </div>;
}

function App() {
  const [credentials, setCredentials] = useState(storedCredentials);
  const [me, setMe] = useState(null);
  const [template, setTemplate] = useState(null);
  const [products, setProducts] = useState([]);
  const [product, setProduct] = useState(null);
  const [mode, setMode] = useState('list');
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const api = useMemo(() => credentials ? createClient(credentials) : null, [credentials]);

  useEffect(() => {
    if (message) document.getElementById('workspace-error')?.focus();
  }, [message]);

  useEffect(() => {
    if (!api) return undefined;
    let active = true;
    Promise.all([api.get('/me'), api.get('/templates'), api.get('/products')])
      .then(([actor, definition, items]) => {
        if (active) {
          setMe(actor);
          setTemplate(definition);
          setProducts(items);
        }
      })
      .catch(error => {
        if (active) {
          sessionStorage.removeItem(sessionKey);
          setCredentials(null);
          setMessage(error.message);
        }
      });
    return () => { active = false; };
  }, [api]);

  async function login(value) {
    await createClient(value).get('/me');
    sessionStorage.setItem(sessionKey, JSON.stringify(value));
    setMessage('');
    setCredentials(value);
  }

  function logout() {
    sessionStorage.removeItem(sessionKey);
    setCredentials(null);
    setMe(null);
    setProduct(null);
    setMessage('');
    setNotice('');
    setMode('list');
  }

  async function loadList() {
    setMode('list');
    setProduct(null);
    setNotice('');
    setMessage('');
    try {
      setProducts(await api.get('/products'));
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function open(id, preserveNotice = false) {
    if (!preserveNotice) setNotice('');
    setBusy(true);
    setMessage('');
    try {
      setProduct(await api.get('/products/' + id));
      setMode('product');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function command(action, data = {}, assessmentId = null) {
    setBusy(true);
    setMessage('');
    setNotice('');
    const payload = { requestId: crypto.randomUUID(), expectedRevision: product.revision, action, assessmentId, data };
    try {
      const path = '/products/' + product.id + '/actions';
      let result;
      try {
        result = await api.post(path, payload);
      } catch (error) {
        if (!error.cause) throw error;
        result = await api.post(path, payload);
      }
      setProduct(result);
      setNotice(action === 'launch' ? 'Launch recorded.' : 'Workflow updated.');
      return true;
    } catch (error) {
      setMessage(error.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft(contents, expectedRevision, assessmentId = null) {
    setMessage('');
    setNotice('');
    try {
      const draft = await api.post('/products/' + product.id + '/draft', { contents, expectedRevision, assessmentId });
      setNotice('Shared draft saved.');
      return draft;
    } catch (error) {
      setMessage(error.message);
      return null;
    }
  }

  if (!credentials) return <Login onLogin={login} message={message} />;
  if (!me || !template) return <main className="loading">Opening Product Risk…</main>;

  const requester = me.role === 'business-group-requester';

  return <div className="shell">
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Main navigation">
        <button className={mode === 'list' || mode === 'product' ? 'nav-active' : ''} onClick={loadList}>▤ <span>Products</span></button>
        {requester && <button className={mode === 'create' ? 'nav-active' : ''} onClick={() => {
          setProduct(null); setMessage(''); setNotice(''); setMode('create');
        }}>＋ <span>New product</span></button>}
      </nav>
      <div className="sidebar-account"><span className="avatar">{me.name.slice(0, 1)}</span>
        <div><strong>{me.name.split(' (')[0]}</strong><small>{marketNames[me.market] || me.market}</small></div>
        <button className="sign-out" onClick={logout}>Sign out</button>
      </div>
    </aside>
    <main className="content">
      {message && <div id="workspace-error" className="feedback error" role="alert" tabIndex={-1}>{message}</div>}
      {notice && <div className="feedback success" role="status">{notice}</div>}
      {mode === 'list' && <ProductList products={products} requester={requester} busy={busy} onOpen={open}
        onCreate={() => setMode('create')} />}
      {mode === 'create' && <CreateProduct api={api} local={me.market !== 'GLOBAL'} onCancel={loadList} onCreated={value => {
        setProduct(value); setMode('product');
      }} />}
      {mode === 'product' && product && <ProductWorkspace key={product.id} product={product} template={template}
        busy={busy} command={command} saveDraft={saveDraft} refresh={() => open(product.id)} onBack={loadList} />}
    </main>
  </div>;
}

function ProductList({ products, requester, onOpen, onCreate, busy }) {
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const visible = products.filter(product => (filter === 'ALL'
    || (filter === 'ACTIVE' && !['LAUNCHED', 'DECLINED'].includes(product.status))
    || product.status === filter) && product.name.toLowerCase().includes(search.trim().toLowerCase()));
  const active = products.filter(product => !['LAUNCHED', 'DECLINED'].includes(product.status)).length;
  return <>
    <header className="page-heading"><div><h1>Products</h1><p>Track proposals from intake through launch.</p></div>
      {requester && <button className="primary" onClick={onCreate}>＋ New product</button>}</header>
    <div className="metrics">
      <div><span>In progress</span><strong>{active}</strong></div>
      <div><span>Ready for launch</span><strong>{products.filter(product => product.status === 'READY_FOR_LAUNCH').length}</strong></div>
      <div><span>Launched</span><strong>{products.filter(product => product.status === 'LAUNCHED').length}</strong></div>
    </div>
    <section className="panel product-table">
      <div className="table-bar"><h2>Product register</h2><div className="filters">
        <input aria-label="Find product" placeholder="Find a product" value={search} onChange={event => setSearch(event.target.value)} />
        <select aria-label="Filter by status" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="ALL">All statuses</option><option value="ACTIVE">In progress</option>
          <option value="READY_FOR_LAUNCH">Ready for launch</option><option value="LAUNCHED">Launched</option><option value="DECLINED">Declined</option>
        </select>
      </div></div>
      <div className="table-scroll"><table><thead><tr><th>Product</th><th>Market</th><th>Status</th><th>Last updated</th></tr></thead>
        <tbody>{visible.map(item => <tr key={item.id}>
          <td><button className="text-button" disabled={busy} onClick={() => onOpen(item.id)}>{item.name}</button></td>
          <td>{marketNames[item.market] || item.market}</td><td><Status value={item.status} /></td><td>{formatDate(item.updatedAt)}</td>
        </tr>)}</tbody></table>
        {!visible.length && <div className="empty"><strong>{products.length ? 'No matching products' : 'No products yet'}</strong>
          <p>{products.length ? 'Try another name or status.' : requester ? 'Create a product to start its approval workflow.' : 'Products for your group will appear here.'}</p></div>}
      </div>
    </section>
  </>;
}

function CreateProduct({ api, local, onCancel, onCreated }) {
  const [type, setType] = useState('NEW');
  const [parents, setParents] = useState([]);
  const [parent, setParent] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingParents, setLoadingParents] = useState(false);
  const [createId, setCreateId] = useState(() => crypto.randomUUID());
  useEffect(() => {
    if (type !== 'VARIANT') return undefined;
    let active = true;
    setLoadingParents(true);
    api.get('/parents').then(items => { if (active) setParents(items); })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoadingParents(false); });
    return () => { active = false; };
  }, [api, type]);

  async function create(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onCreated(await api.post('/products', { id: createId, creationType: type, parentId: type === 'VARIANT' ? parent : null }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <><button className="text-button back" onClick={onCancel}>← Products</button>
    <header className="page-heading"><div><h1>New product</h1><p>Choose how to start the proposal.</p></div></header>
    <form className="panel form-panel" onSubmit={create}>
      <fieldset><legend>Creation type</legend>
        {[['NEW', 'New product', 'Enter a product definition from scratch.'],
          ...(local ? [['VARIANT', 'Local variant', 'Start with answers from a launched Global product.']] : [])]
          .map(([value, name, description]) => <label key={value} className={'radio-card ' + (type === value ? 'selected' : '')}>
            <input type="radio" name="creationType" checked={type === value} onChange={() => {
              setType(value); setError(''); setCreateId(crypto.randomUUID());
            }} /><span><strong>{name}</strong><small>{description}</small></span></label>)}
      </fieldset>
      {type === 'VARIANT' && <label>Global parent<select required value={parent} onChange={event => {
        setParent(event.target.value); setCreateId(crypto.randomUUID());
      }}><option value="">{loadingParents ? 'Loading Global products…' : 'Select a launched Global product'}</option>
        {parents.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        {!loadingParents && !parents.length && <small className="muted">There are no launched Global products yet.</small>}
      </label>}
      {error && <div className="feedback error" role="alert">{error}</div>}
      <div className="actions"><button type="button" className="secondary" onClick={onCancel}>Cancel</button>
        <button className="primary" disabled={busy || (type === 'VARIANT' && !parent)}>Open product form →</button></div>
    </form>
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
