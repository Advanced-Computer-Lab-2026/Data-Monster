import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:5001/api/auth',
});

export const adminApi = axios.create({ baseURL: 'http://localhost:5001/api/admin' });
export const advisorApi = axios.create({ baseURL: 'http://localhost:5001/api/advising' });

adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('authToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

advisorApi.interceptors.request.use((config) => {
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
