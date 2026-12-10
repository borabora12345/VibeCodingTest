export function createClient(credentials) {
  const bytes = new TextEncoder().encode(credentials.username + ':' + credentials.password);
  const authorization = 'Basic ' + btoa(String.fromCharCode(...bytes));
  let csrf;

  async function request(path, { method = 'GET', body, token } = {}) {
    const headers = { Authorization: authorization };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers[token.headerName] = token.token;
    let response;
    try {
      response = await fetch('/api' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (cause) {
      throw new Error('The server could not be reached. Check the connection and try again.', { cause });
    }
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(result?.message || ({
        401: 'The demo account or password is incorrect.',
        403: 'Your group cannot perform this action.',
        404: 'This record is unavailable to your group.',
      })[response.status] || 'The server could not complete the request.');
      error.status = response.status;
      throw error;
    }
    return result;
  }

  return {
    get: path => request(path),
    post: async (path, body) => {
      csrf ||= await request('/csrf');
      return request(path, { method: 'POST', body, token: csrf });
    },
  };
}

export const marketNames = { NL: 'Netherlands', UK: 'United Kingdom', GLOBAL: 'Global' };
export const statusNames = {
  DRAFT: 'Draft', MANAGER_REVIEW: 'Manager review', DECLINED: 'Declined',
  SCOPING: 'Scoping', ASSESSMENTS: 'Risk assessment', READY_FOR_LAUNCH: 'Ready for launch',
  LAUNCHED: 'Launched', REQUESTER: 'With requester', OWNERS: 'Owner review',
  MANAGER: 'Final approval', APPROVED: 'Approved', PENDING: 'In review',
  CHALLENGED: 'Challenged', SKIPPED: 'Review not required',
};

export function formatDate(date) {
  return date ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date)) : '—';
}
