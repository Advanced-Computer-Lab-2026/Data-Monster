import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:5001/api/auth',
});

export const adminApi = axios.create({ baseURL: 'http://localhost:5001/api/admin' });
export const coordinatorApi = axios.create({ baseURL: 'http://localhost:5001/api/coordinator' });
export const advisorApi = axios.create({ baseURL: 'http://localhost:5001/api/advisor' });
export const schedulesApi = axios.create({ baseURL: 'http://localhost:5001/api/schedules' });
export const preferencesApi = axios.create({ baseURL: 'http://localhost:5001/api/preferences' });

adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('authToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
export const studentsApi = axios.create({
  baseURL: 'http://localhost:5001/api/students'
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
[studentsApi, coordinatorApi, schedulesApi, preferencesApi].forEach((client) => {
[studentsApi, coordinatorApi, advisorApi, schedulesApi].forEach((client) => {
  client.interceptors.request.use((config) => {
    const token = localStorage.getItem('authToken');

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  });
});