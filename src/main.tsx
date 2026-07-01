import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './styles/theme.css'
import './styles/app.css'
import { App } from './App'
import { ConfigProvider } from './context/ConfigContext'
import { TransfersProvider } from './context/TransfersContext'
import { PopupInventoryProvider } from './context/PopupInventoryContext'
import { ChatProvider } from './context/ChatContext'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* HashRouter keeps deep links working on GitHub Pages (no server rewrites). */}
    <HashRouter>
      <ConfigProvider>
        {/* Transfers/ops sits above inventory: stocking + sales + returns overlay it. */}
        <TransfersProvider>
          <PopupInventoryProvider>
            <ChatProvider>
              <App />
            </ChatProvider>
          </PopupInventoryProvider>
        </TransfersProvider>
      </ConfigProvider>
    </HashRouter>
  </StrictMode>,
)
