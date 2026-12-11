import axios from 'axios';

const MUTATING_METHODS = new Set(['post', 'put', 'patch', 'delete']);

function attachGlobalSuccessToast(client) {
  client.interceptors.response.use((response) => {
    const method = String(response.config?.method || '').toLowerCase();
    const url = String(response.config?.url || '').toLowerCase();
    if (typeof window !== 'undefined'
      && MUTATING_METHODS.has(method)
      && !response.config?.skipGlobalSuccessToast
      && !window.__suppressGlobalSuccessToast
      && !/(^|\/)(login|logout|refresh)$/.test(url)) {
      const fallback = { post: 'Saved successfully.', put: 'Changes saved successfully.', patch: 'Changes saved successfully.', delete: 'Deleted successfully.' }[method];
      const message = typeof response.data?.message === 'string' && response.data.message.trim()
        ? response.data.message
        : fallback;
      window.dispatchEvent(new CustomEvent('app:success-toast', { detail: { message } }));
    }
    return response;
  });
}

const api = axios.create({
  baseURL: '/api/auth',
});

export const adminApi = axios.create({ baseURL: '/api/admin' });
export const coordinatorApi = axios.create({ baseURL: '/api/coordinator' });
export const advisorApi = axios.create({ baseURL: '/api/advisor' });
export const schedulesApi = axios.create({ baseURL: '/api/schedules' });
export const preferencesApi = axios.create({ baseURL: '/api/preferences' });
export const calendarApi = axios.create({ baseURL: '/api/calendar' });
export const faqApi = axios.create({ baseURL: '/api/faq' });
export const chatApi = axios.create({ baseURL: '/api/chat' });

adminApi.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('authToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
export const studentsApi = axios.create({
  baseURL: '/api/students'
});

coordinatorApi.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('authToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('authToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export default api;
[studentsApi, coordinatorApi, advisorApi, schedulesApi, preferencesApi, calendarApi, faqApi, chatApi].forEach((client) => {
  client.interceptors.request.use((config) => {
    const token = sessionStorage.getItem('authToken');

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  });
  attachGlobalSuccessToast(client);
});

attachGlobalSuccessToast(api);
attachGlobalSuccessToast(adminApi);
attachGlobalSuccessToast(coordinatorApi);
