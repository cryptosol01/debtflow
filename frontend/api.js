// ============================================
// DebtFlow — API Client Layer
// Handles all HTTP requests, auth tokens, and auto-refresh
// ============================================
const API = (() => {
  const BASE_URL = ''; // Same origin — relative URLs

  function getAccessToken() {
    return localStorage.getItem('debtflow_access_token');
  }

  function getRefreshToken() {
    return localStorage.getItem('debtflow_refresh_token');
  }

  function setTokens(access, refresh) {
    localStorage.setItem('debtflow_access_token', access);
    localStorage.setItem('debtflow_refresh_token', refresh);
  }

  function clearAuth() {
    localStorage.removeItem('debtflow_access_token');
    localStorage.removeItem('debtflow_refresh_token');
    localStorage.removeItem('debtflow_user');
  }

  function getUser() {
    try {
      return JSON.parse(localStorage.getItem('debtflow_user'));
    } catch { return null; }
  }

  function setUser(user) {
    localStorage.setItem('debtflow_user', JSON.stringify(user));
  }

  function isLoggedIn() {
    return !!getAccessToken();
  }

  function logout() {
    // Fire and forget the server logout
    fetch(BASE_URL + '/api/auth/logout', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + getAccessToken() },
    }).catch(() => {});
    clearAuth();
    window.location.href = '/';
  }

  // Core request function with auto-refresh
  async function request(method, url, body = null, isRetry = false) {
    const headers = { 'Content-Type': 'application/json' };
    const token = getAccessToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;

    const options = { method, headers };
    if (body && method !== 'GET') {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(BASE_URL + url, options);
    const data = await response.json();

    // Handle token expiry — try refresh once
    if (response.status === 401 && data.code === 'TOKEN_EXPIRED' && !isRetry) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        return request(method, url, body, true);
      } else {
        clearAuth();
        window.location.href = '/';
        throw new Error('Session expired. Please log in again.');
      }
    }

    if (!response.ok) {
      const err = new Error(data.message || 'Request failed');
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  async function refreshAccessToken() {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return false;

    try {
      const response = await fetch(BASE_URL + '/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (!response.ok) return false;

      const data = await response.json();
      if (data.success && data.data) {
        setTokens(data.data.accessToken, data.data.refreshToken);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  // Convenience methods
  function get(url) { return request('GET', url); }
  function post(url, body) { return request('POST', url, body); }
  function put(url, body) { return request('PUT', url, body); }
  function del(url, body) { return request('DELETE', url, body); }

  return { get, post, put, del, getUser, setUser, isLoggedIn, logout, clearAuth };
})();
