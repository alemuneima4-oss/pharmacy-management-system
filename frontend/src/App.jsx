
import './App.css'
import { BrowserRouter, Routes, Route } from 'react-router-dom'

import Login from './pages/Login'
import ChangePassword from './pages/ChangePassword'
import Dashboard from './pages/Dashboard'
import DashboardLayout from './layouts/DashboardLayout'
import Medicines from './pages/Medicines'
import Batches from './pages/Batches'
import Sales from './pages/Sales'
import HeldSales from './pages/HeldSales'
import Notifications from './pages/Notifications'
import Employees from './pages/Employees'
import Reports from './pages/Reports'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/change-password" element={<ChangePassword />} />

        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/medicines" element={<Medicines />} />
          <Route path="/batches" element={<Batches />} />
          <Route path="/sales" element={<Sales />} />
          <Route path="held-sales" element={<HeldSales />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="employees" element={<Employees />} />
          <Route path="reports" element={<Reports />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App
