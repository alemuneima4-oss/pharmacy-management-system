
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Pill,
  Boxes,
  ShoppingCart,
  ClipboardList,
  Truck,
  RotateCcw,
  BarChart3,
  Users,
  Settings,
  LogOut,
  Bell,
} from 'lucide-react'

function DashboardLayout() {
  const navigate = useNavigate()

  const user = JSON.parse(sessionStorage.getItem('user') || '{}')
  const role = user.role

  const allLinks = [
    { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, roles: ['Admin', 'Cashier', 'Pharmacist'] },
    { name: 'Medicines', path: '/medicines', icon: Pill, roles: ['Admin', 'Pharmacist'] },
    { name: 'Batches', path: '/batches', icon: Boxes, roles: ['Admin', 'Pharmacist'] },
    { name: 'Inventory', path: '/inventory', icon: Boxes, roles: ['Admin', 'Pharmacist'] },
    { name: 'Sales', path: '/sales', icon: ShoppingCart, roles: ['Admin', 'Cashier'] },
    { name: 'Held Sales', path: '/held-sales', icon: ClipboardList, roles: ['Admin', 'Cashier'] },
    { name: 'Purchases', path: '/purchases', icon: Truck, roles: ['Admin'] },
    { name: 'Returns', path: '/returns', icon: RotateCcw, roles: ['Admin', 'Cashier'] },
    { name: 'Reports', path: '/reports', icon: BarChart3, roles: ['Admin'] },
    { name: 'Employees', path: '/employees', icon: Users, roles: ['Admin'] },
    { name: 'Notifications', path: '/notifications', icon: Bell, roles: ['Admin', 'Pharmacist'] },
    { name: 'Settings', path: '/settings', icon: Settings, roles: ['Admin'] },
  ]

  const links = allLinks.filter((link) => link.roles.includes(role))

  const handleLogout = () => {
    sessionStorage.clear()
    navigate('/')
  }

  return (
    <div className="dashboard-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <h2>Zebidar Pharmacy</h2>
          <span>Management System</span>
        </div>

        <nav className="sidebar-nav">
          {links.map((link) => {
            const Icon = link.icon

            return (
              <NavLink
                key={link.path}
                to={link.path}
                end={link.path === '/dashboard'}
                className={({ isActive }) =>
                  isActive ? 'nav-link active' : 'nav-link'
                }
              >
                <Icon size={19} />
                <span>{link.name}</span>
              </NavLink>
            )
          })}
        </nav>

        <div className="sidebar-user">
          <div>
            <strong>{user.fullName || 'User'}</strong>
            <span>{role || 'Employee'}</span>
          </div>

          <button onClick={handleLogout} title="Log out">
            <LogOut size={18} />
          </button>
        </div>
      </aside>

      <main className="dashboard-main">
        <Outlet />
      </main>
    </div>
  )
}

export default DashboardLayout
