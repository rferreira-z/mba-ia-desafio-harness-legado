// Única leitura de import.meta.env do front (G5).
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'
