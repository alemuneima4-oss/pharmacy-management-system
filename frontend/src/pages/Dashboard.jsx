
import { useEffect, useState } from 'react'
import api from '../services/api'
import {
  Pill,
  ShoppingCart,
  AlertTriangle,
  Receipt,
} from 'lucide-react'

function Dashboard() {
  const user = JSON.parse(sessionStorage.getItem('user') || '{}')
  const role = user.role

  const [medicineCount, setMedicineCount] = useState(0)
  const [lowStockCount, setLowStockCount] = useState(null)
  const [todaySales, setTodaySales] = useState(null)
  const [todayTransactions, setTodayTransactions] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const medicineResponse = await api.get('/medicines')
        setMedicineCount(medicineResponse.data.count)

        if (role === 'Admin' || role === 'Pharmacist') {
          const stockResponse = await api.get('/batches?status=low_stock')
          setLowStockCount(stockResponse.data.count)
        }

        // Only Admin and Cashier can access sales history
        if (role === 'Admin' || role === 'Cashier') {
          const now = new Date()

          // Get today's date using local time
          const today = [
            now.getFullYear(),
            String(now.getMonth() + 1).padStart(2, '0'),
            String(now.getDate()).padStart(2, '0'),
          ].join('-')

          const salesResponse = await api.get('/sales', {
            params: {
              start_date: today,
              end_date: today,
            },
          })

          const validSales = salesResponse.data.sales.filter(
            (sale) => sale.status !== 'Reversed'
          )

          const total = validSales.reduce(
            (sum, sale) => sum + Number(sale.total_amount),
            0
          )

          setTodaySales(total)
          setTodayTransactions(validSales.length)
        }
      } catch (error) {
        setError(
          error.response?.data?.message ||
          'Unable to load dashboard information.'
        )
      } finally {
        setLoading(false)
      }
    }

    fetchDashboardData()
  }, [role])

  const stats = [
    {
      title: 'Total Medicines',
      value: loading ? '...' : medicineCount,
      icon: Pill,
    },
    {
      title: "Today's Sales",
      value:
        loading
          ? '...'
          : todaySales !== null
            ? todaySales.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })
            : '—',
      icon: ShoppingCart,
    },
    ...(role === 'Admin' || role === 'Pharmacist'
      ? [{
          title: 'Low Stock Batches',
          value: loading ? '...' : lowStockCount ?? '—',
          icon: AlertTriangle,
        }]
      : []),
    {
      title: "Today's Transactions",
      value: loading ? '...' : todayTransactions ?? '—',
      icon: Receipt,
    },
  ]

  return (
    <div className="dashboard-overview">
      <div className="dashboard-heading">
        <div>
          <h1>Dashboard Overview</h1>
          <p>Welcome back! Here's what's happening in your pharmacy.</p>
        </div>
      </div>

      {error && <div className="dashboard-error">{error}</div>}

      <div className="dashboard-stats">
        {stats.map((stat) => {
          const Icon = stat.icon

          return (
            <div className="stat-card" key={stat.title}>
              <div className="stat-info">
                <p>{stat.title}</p>
                <h2>{stat.value}</h2>
              </div>

              <div className="stat-icon">
                <Icon size={23} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default Dashboard
