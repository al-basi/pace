import '@fontsource-variable/inter'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { StoreProvider } from './store'
import './styles/tokens.css'
import './styles/app.css'
import './styles/home.css'
import './styles/calendar.css'
import './styles/classes.css'
import './styles/chat.css'
import './styles/canvas.css'
import './styles/notes.css'
import './styles/overlays.css'
import './styles/settings.css'
import './styles/responsive.css'

createRoot(document.getElementById('root')!).render(
  <StoreProvider>
    <App />
  </StoreProvider>
)
