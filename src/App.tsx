import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { PopupEventsPage } from './pages/PopupEvents'
import { EventDetailPage } from './pages/EventDetail'
import { NewPopupPage } from './pages/NewPopup'
import { TransfersPage } from './pages/Transfers'
import { TemplatesPage } from './pages/Templates'
import { SetupPage } from './pages/Setup'

export function App() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<PopupEventsPage />} />
        <Route path="/event/:eventId" element={<EventDetailPage />} />
        <Route path="/new" element={<NewPopupPage />} />
        <Route path="/new/:eventId" element={<NewPopupPage />} />
        <Route path="/transfers" element={<TransfersPage />} />
        <Route path="/templates" element={<TemplatesPage />} />
        <Route path="/setup" element={<SetupPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  )
}
