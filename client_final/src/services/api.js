import axios from 'axios';

const api = axios.create({
  baseURL: '/api/auth',
});

export const adminApi = axios.create({ baseURL: '/api/admin' });
export const coordinatorApi = axios.create({ baseURL: '/api/coordinator' });
export const advisorApi = axios.create({ baseURL: '/api/advisor' });
export const schedulesApi = axios.create({ baseURL: '/api/schedules' });
export const preferencesApi = axios.create({ baseURL: '/api/preferences' });
export const calendarApi = axios.create({ baseURL: '/api/calendar' });

adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('authToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
export const studentsApi = axios.create({
  baseURL: '/api/students'
});

coordinatorApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('authToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('authToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export default api;
[studentsApi, coordinatorApi, advisorApi, schedulesApi, preferencesApi, calendarApi].forEach((client) => {
  client.interceptors.request.use((config) => {
    const token = localStorage.getItem('authToken');

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  });
});
