async function request(url, options = {}) {
    const res = await fetch(url, {
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...options.headers },
        ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
    return data;
}

window.Api = {
    me: () => request('/api/me'),
    login: (username, password) => request('/api/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
    register: (username, password) => request('/api/register', { method: 'POST', body: JSON.stringify({ username, password }) }),
    logout: () => request('/api/logout', { method: 'POST' }),
    getTasks: () => request('/api/tasks'),
    saveIcalUrl: (icalUrl) => request('/api/settings/ical', { method: 'PUT', body: JSON.stringify({ icalUrl }) }),
    syncMoodle: () => request('/api/sync', { method: 'POST' }),
    createDiscordCode: () => request('/api/discord/link-code', { method: 'POST' }),
    saveDiscordChannel: (channelId) => request('/api/settings/discord-channel', { method: 'PUT', body: JSON.stringify({ channelId }) }),
    sendDiscordTest: () => request('/api/discord/test', { method: 'POST' }),
    addTask: (payload) => request('/api/tasks', { method: 'POST', body: JSON.stringify(payload) }),
    toggleTask: (id) => request(`/api/tasks/${encodeURIComponent(id)}/toggle`, { method: 'PATCH' }),
    deleteTask: (id) => request(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
