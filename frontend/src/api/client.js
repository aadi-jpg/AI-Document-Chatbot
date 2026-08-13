import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000',
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token')
      if (window.location.pathname !== '/login') window.location.href = '/login'
    }
    return Promise.reject(error)
  },
)

// Backend always replies {status, message, data}. Surface `message` on errors.
export function errorMessage(error, fallback = 'Something went wrong') {
  const detail = error.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((d) => d.msg).join(', ')
  return error.response?.data?.message || error.message || fallback
}

export async function login(email, password) {
  const { data } = await api.post('/auth/login', { email, password })
  localStorage.setItem('token', data.data.access_token)
}

export async function signup(username, email, password) {
  await api.post('/auth/signup', { username, email, password })
  await login(email, password)
}

export function logout() {
  localStorage.removeItem('token')
}

export async function listChats() {
  const { data } = await api.get('/chat/list')
  return data.data
}

export async function createChat(title = 'New Chat') {
  const { data } = await api.post('/chat/create', { title })
  return data.data
}

export async function deleteChat(chatId) {
  await api.delete(`/chat/${chatId}`)
}

export async function updateChatTitle(chatId, title) {
  const { data } = await api.patch(`/chat/${chatId}`, { title })
  return data.data
}

export async function getHistory(chatId) {
  const { data } = await api.get(`/chat/${chatId}/history`)
  return data.data
}

export async function uploadDocument(chatId, file) {
  const form = new FormData()
  form.append('file', file)
  form.append('chat_id', chatId)
  const { data } = await api.post('/document/upload', form)
  return { ...data.data, chunks_stored: data.data.chunk_count }
}

export async function filterFilenames(filenames, purpose) {
  const { data } = await api.post('/document/filter-filenames', { filenames, purpose })
  return data.data.results
}

export async function ask(chatId, question) {
  const { data } = await api.post('/ai/ask', { chat_id: chatId, question })
  return data.data
}

export default api
