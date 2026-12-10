import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initializeProjectStorage } from './lib/storage'
import { parseProject } from './lib/project'
import { initializeLibraryCache } from './lib/library'

await Promise.all([
  initializeProjectStorage((value) => parseProject(value) !== null),
  initializeLibraryCache(),
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
