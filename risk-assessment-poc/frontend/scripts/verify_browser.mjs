import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const origin = process.env.RISK_WEB_ORIGIN || 'http://127.0.0.1:5173';
const password = process.env.RISK_DEMO_PASSWORD ?? 'password';

const browser = await chromium.launch({
  executablePath: process.env.RISK_CHROME_EXECUTABLE || undefined,
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const browserErrors = [];
page.on('pageerror', error => browserErrors.push(error.message));
const name = 'Browser Travel Cover ' + randomUUID().slice(0, 8);

async function signIn(account) {
  await page.getByRole('combobox', { name: 'Account', exact: true }).selectOption(account);
  await page.getByLabel('Demo password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Products', exact: true }).waitFor();
}

try {
  await page.goto(origin);
  await signIn('requester-nl');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'New product' }).click();
  await page.getByRole('button', { name: 'Open product form' }).click();
  await page.getByLabel('Product name').fill(name);
  await page.getByLabel('Purpose', { exact: true }).fill('Cover eligible emergency travel costs.');
  await page.getByLabel('Category', { exact: true }).fill('Insurance');
  await page.getByLabel('Client group').fill('Adult leisure travellers');
  await page.getByLabel('Product summary').fill('A single-trip partner policy.');
  await page.getByRole('button', { name: 'Save shared draft' }).click();
  await page.getByText('Shared draft saved.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Submit for manager approval' }).click();
  await page.getByRole('heading', { name, exact: true }).waitFor();
  await page.getByText('Manager review', { exact: false }).first().waitFor();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn('manager-nl');
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Approve proposal' }).click();
  await page.getByRole('heading', { name: 'Scoping questionnaire' }).waitFor();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn('requester-nl');
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByLabel('A partner', { exact: true }).check();
  await page.getByLabel('Internal', { exact: true }).check();
  await page.getByLabel('Sensitive personal data', { exact: true }).check();
  await page.getByLabel('IT service critical to product delivery', { exact: true }).check();
  await page.getByLabel('None of these', { exact: true }).check();
  assert.equal(await page.getByLabel('IT service critical to product delivery', { exact: true }).isChecked(), false);
  await page.getByLabel('No', { exact: true }).check();
  await page.getByRole('button', { name: 'Submit scoping' }).click();
  await page.getByRole('button', { name: 'Third-party and Conduct Risk', exact: false }).click();
  await page.getByRole('heading', { name: 'Third-party and Conduct Risk', exact: true }).waitFor();
  const table = page.getByRole('table', { name: 'Third-party and Conduct Risk risks' });
  assert.deepEqual(await table.locator('thead th').allTextContents(), [
    'ID', 'Name', 'Description', 'Applicable?', 'Inherent risk', 'Inherent risk rationale',
    'Existing controls and mitigations', 'Residual risk',
  ]);
  assert.equal(await table.locator('tbody').count(), 3);
  assert.equal(await table.locator('.risk-row').count(), 20);
  assert.equal(await table.locator('details').count(), 0);
  assert.equal(await table.getByLabel(/how the controls reduce/i).count(), 0);

  const submit = page.getByRole('button', { name: 'Submit assessment', exact: true });
  const rationale = table.getByLabel('Inherent risk rationale TP-01', { exact: true });
  const residual = table.getByLabel('Residual risk TP-01', { exact: true });
  const controls = table.getByLabel('Existing controls and mitigations TP-01', { exact: true });
  assert.equal(await rationale.getAttribute('aria-invalid'), 'true');
  assert.equal(await rationale.evaluate(field => getComputedStyle(field).backgroundColor), 'rgb(255, 242, 189)');
  assert.equal(await submit.isDisabled(), true);
  await rationale.fill('   ');
  assert.equal(await rationale.getAttribute('aria-invalid'), 'true');
  await rationale.fill('The partner must have suitable authorisation.');
  assert.equal(await rationale.getAttribute('aria-invalid'), null);
  await residual.selectOption('MEDIUM');
  assert.equal(await residual.getAttribute('aria-invalid'), 'true');
  assert.equal(await residual.evaluate(field => getComputedStyle(field).color), 'rgb(164, 47, 57)');
  await controls.fill('Independent supplier review.');
  assert.equal(await residual.getAttribute('aria-invalid'), null);

  await table.getByLabel('Applicable? TP-01', { exact: true }).uncheck();
  const optOut = table.getByLabel('Reason for not applicable TP-01', { exact: true });
  assert.equal(await optOut.getAttribute('aria-invalid'), 'true');
  assert.equal(await rationale.count(), 0);
  await optOut.fill('The partner does not perform regulated activity.');
  assert.equal(await optOut.getAttribute('aria-invalid'), null);
  await page.getByRole('button', { name: 'Save shared draft' }).click();
  await page.getByText('Shared draft saved.', { exact: true }).waitFor();
  assert.equal(await submit.isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Record launch' }).count(), 0);
  if (process.env.RISK_SMOKE_SCREENSHOT) {
    await page.screenshot({ path: process.env.RISK_SMOKE_SCREENSHOT });
  }

  for (const row of await table.locator('.risk-row').all()) {
    if (!await row.getByRole('checkbox', { name: /^Applicable\?/ }).isChecked()) continue;
    const id = await row.getByRole('rowheader').textContent();
    const inherent = await row.getByLabel('Inherent risk ' + id, { exact: true }).inputValue();
    await row.getByLabel('Inherent risk rationale ' + id, { exact: true }).fill('Worked example rationale.');
    await row.getByLabel('Residual risk ' + id, { exact: true }).selectOption(inherent);
  }
  assert.equal(await submit.isEnabled(), true);
  await submit.click();
  await submit.waitFor({ state: 'detached' });

  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn('compliance-nl');
  await page.getByRole('button', { name, exact: true }).click();
  await table.getByRole('columnheader', { name: 'Owner-group feedback', exact: true }).waitFor();
  await table.getByRole('columnheader', { name: 'Overall-approver feedback', exact: true }).waitFor();
  await table.getByLabel('Challenge TP-02', { exact: true }).check();
  await table.getByLabel('Challenge feedback TP-02', { exact: true }).fill('Clarify supplier oversight.');
  const returnRows = page.getByRole('button', { name: 'Return selected rows' });
  await returnRows.click();
  await returnRows.waitFor({ state: 'detached' });

  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn('requester-nl');
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Third-party and Conduct Risk', exact: false }).click();
  await table.getByText('Clarify supplier oversight.', { exact: true }).waitFor();
  const challengedRationale = table.getByLabel('Inherent risk rationale TP-02', { exact: true });
  await challengedRationale.fill('');
  assert.equal(await challengedRationale.getAttribute('aria-invalid'), 'true');
  assert.equal(await page.getByRole('button', { name: 'Resubmit challenged rows' }).isDisabled(), true);
  await challengedRationale.fill('Supplier oversight includes monthly reviews.');
  assert.equal(await challengedRationale.getAttribute('aria-invalid'), null);
  assert.equal(await page.getByRole('button', { name: 'Resubmit challenged rows' }).isEnabled(), true);
  assert.deepEqual(browserErrors, []);
  console.log('Browser smoke test passed intake, scoping, the risk table, inline validation, drafts, and challenge rework.');
} finally {
  await browser.close();
}
