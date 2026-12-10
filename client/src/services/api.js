const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim();

function isLocalAddress(urlOrHost) {
  return /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(urlOrHost);
}

function buildApiUrl(path) {
  if (!API_BASE) {
    return path;
  }

  if (typeof window !== 'undefined') {
    const { hostname, port } = window.location;
    const isHostedAiStudio = hostname.endsWith('.run.app');
    const isUnifiedLocalServer = port === '3000';
    const isRemoteHostWithLocalApi =
      hostname !== 'localhost' && hostname !== '127.0.0.1' && isLocalAddress(API_BASE);

    if (isHostedAiStudio || isUnifiedLocalServer || isRemoteHostWithLocalApi) {
      return path;
    }
  }

  return `${API_BASE.replace(/\/$/, '')}${path}`;
}

async function fetchAuthorized(path, idToken) {
  const headers = {
    Accept: 'application/json',
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const response = await fetch(buildApiUrl(path), {
    method: 'GET',
    headers,
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.message || `Request failed with HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }

  return payload;
}

async function postAuthorized(path, idToken, body) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const response = await fetch(buildApiUrl(path), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.message || `Request failed with HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }

  return payload;
}

export async function fetchHealthStatus() {
  const startedAt = performance.now();
  const data = await fetchAuthorized('/api/health');
  return {
    httpStatus: 200,
    latencyMs: Math.round(performance.now() - startedAt),
    data,
  };
}

export function fetchVerifiedProfile(idToken) {
  return fetchAuthorized('/api/auth/me', idToken);
}

export function fetchDriverAssignment(idToken) {
  return fetchAuthorized('/api/driver/assignment', idToken);
}

export function postDriverGps(idToken, payload) {
  return postAuthorized('/api/driver/gps', idToken, payload);
}

export function fetchAdminOverview(idToken) {
  return fetchAuthorized('/api/admin/overview', idToken);
}

export function verifyAdminServerAction(idToken, payload) {
  return postAuthorized('/api/admin/authorize-mutation', idToken, payload);
}

export function createStaffAccount(idToken, payload) {
  return postAuthorized('/api/admin/users', idToken, payload);
}
