
import { useEffect, useState } from 'react'
import api from '../services/api'
import {
  BarChart3,
  ShoppingCart,
  Package,
  Receipt,
  TrendingUp,
  RefreshCw,
  CalendarDays,
  AlertTriangle,
  Wallet,
  CircleDollarSign,
} from 'lucide-react'
import './Reports.css'

function formatMoney(value) {
  return `ETB ${Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function SummaryCard({ icon: Icon, label, value, description }) {
  return (
    <div className="report-card">
      <div className="report-card-icon">
        <Icon size={21} />
      </div>

      <div className="report-card-content">
        <span>{label}</span>
        <h3>{value}</h3>
        {description && <small>{description}</small>}
      </div>
    </div>
  )
}

function ReportSection({ title, icon: Icon, children }) {
  return (
    <section className="report-section">
      <div className="report-section-header">
        <div className="report-section-icon">
          <Icon size={20} />
        </div>
        <h2>{title}</h2>
      </div>

      <div className="report-cards">
        {children}
      </div>
    </section>
  )
}

function Reports() {
  const [reports, setReports] = useState({
    sales: null,
    purchases: null,
    expenses: null,
    profit: null,
  })

  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchReports = async (filters = {}) => {
    try {
      setLoading(true)
      setError('')

      const params = {}

      if (filters.start_date) {
        params.start_date = filters.start_date
      }

      if (filters.end_date) {
        params.end_date = filters.end_date
      }

      const [sales, purchases, expenses, profit] = await Promise.all([
        api.get('/reports/sales', { params }),
        api.get('/reports/purchases', { params }),
        api.get('/reports/expenses', { params }),
        api.get('/reports/profit', { params }),
      ])

      setReports({
        sales: sales.data.sales_summary,
        purchases: purchases.data.purchase_summary,
        expenses: expenses.data.expense_summary,
        profit: profit.data.profit_summary,
      })
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Failed to load reports. Please try again.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchReports()
  }, [])

  const handleApplyFilters = () => {
    if (startDate && endDate && startDate > endDate) {
      setError('Start date cannot be later than end date.')
      return
    }

    fetchReports({
      start_date: startDate,
      end_date: endDate,
    })
  }

  const handleClearFilters = () => {
    setStartDate('')
    setEndDate('')
    fetchReports({})
  }

  const sales = reports.sales
  const purchases = reports.purchases
  const expenses = reports.expenses
  const profit = reports.profit

  return (
    <div className="reports-page">
      <div className="reports-header">
        <div>
          <h1>Reports & Analytics</h1>
          <p>
            Monitor pharmacy sales, purchases, expenses and profitability.
          </p>
        </div>

        <button
          className="report-refresh-btn"
          onClick={() =>
            fetchReports({
              start_date: startDate,
              end_date: endDate,
            })
          }
          disabled={loading}
        >
          <RefreshCw size={17} className={loading ? 'report-spinning' : ''} />
          Refresh
        </button>
      </div>

      <div className="report-filter-panel">
        <div className="report-filter-heading">
          <CalendarDays size={20} />
          <div>
            <h3>Filter Reports</h3>
            <p>Select a date range to view specific financial records.</p>
          </div>
        </div>

        <div className="report-filter-controls">
          <div className="report-date-field">
            <label htmlFor="report-start-date">Start Date</label>
            <input
              id="report-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>

          <div className="report-date-field">
            <label htmlFor="report-end-date">End Date</label>
            <input
              id="report-end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          <button
            className="report-apply-btn"
            onClick={handleApplyFilters}
            disabled={loading}
          >
            Apply Filters
          </button>

          <button
            className="report-clear-btn"
            onClick={handleClearFilters}
            disabled={loading}
          >
            Clear
          </button>
        </div>
      </div>

      {error && (
        <div className="report-error">
          <AlertTriangle size={19} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="report-loading">
          <RefreshCw size={30} className="report-spinning" />
          <p>Loading financial reports...</p>
        </div>
      ) : reports.sales ? (
        <>
          <ReportSection title="Sales Overview" icon={ShoppingCart}>
            <SummaryCard
              icon={Receipt}
              label="Total Transactions"
              value={Number(sales.total_transactions || 0).toLocaleString()}
              description="Completed and corrected sales"
            />

            <SummaryCard
              icon={CircleDollarSign}
              label="Gross Sales"
              value={formatMoney(sales.gross_sales)}
              description="Total sales before refunds"
            />

            <SummaryCard
              icon={Wallet}
              label="Total Refunds"
              value={formatMoney(sales.total_refunds)}
              description="Refunded sales amount"
            />

            <SummaryCard
              icon={TrendingUp}
              label="Net Sales"
              value={formatMoney(sales.net_sales)}
              description="Sales after refunds"
            />
          </ReportSection>

          <ReportSection title="Purchases Overview" icon={Package}>
            <SummaryCard
              icon={Receipt}
              label="Total Purchases"
              value={Number(purchases?.total_purchases || 0).toLocaleString()}
              description="Recorded purchase transactions"
            />

            <SummaryCard
              icon={CircleDollarSign}
              label="Purchase Amount"
              value={formatMoney(purchases?.total_purchase_amount)}
              description="Total purchase cost"
            />

            <SummaryCard
              icon={Wallet}
              label="Amount Paid"
              value={formatMoney(purchases?.total_paid)}
              description="Payments made to suppliers"
            />

            <SummaryCard
              icon={AlertTriangle}
              label="Outstanding Balance"
              value={formatMoney(purchases?.outstanding_balance)}
              description="Remaining supplier payments"
            />
          </ReportSection>

          <ReportSection title="Expenses Overview" icon={Receipt}>
            <SummaryCard
              icon={Receipt}
              label="Total Expenses"
              value={Number(expenses?.total_expenses || 0).toLocaleString()}
              description="Recorded expense entries"
            />

            <SummaryCard
              icon={CircleDollarSign}
              label="Expense Amount"
              value={formatMoney(expenses?.total_expense_amount)}
              description="Total recorded expenses"
            />
          </ReportSection>

          <ReportSection title="Profit Overview" icon={TrendingUp}>
            <SummaryCard
              icon={CircleDollarSign}
              label="Net Sales"
              value={formatMoney(profit?.net_sales)}
            />

            <SummaryCard
              icon={Wallet}
              label="Total Refunds"
              value={formatMoney(profit?.total_refunds)}
            />

            <SummaryCard
              icon={ShoppingCart}
              label="Cost of Goods Sold"
              value={formatMoney(profit?.cost_of_goods_sold)}
              description="Cost of medicines sold"
            />

            <SummaryCard
              icon={TrendingUp}
              label="Gross Profit"
              value={formatMoney(profit?.gross_profit)}
            />

            <SummaryCard
              icon={Receipt}
              label="Total Expenses"
              value={formatMoney(profit?.total_expenses)}
            />

            <SummaryCard
              icon={BarChart3}
              label="Net Profit"
              value={formatMoney(profit?.net_profit)}
              description="Profit after expenses"
            />
          </ReportSection>

          <div className="report-note">
            <AlertTriangle size={18} />
            <p>
              Profit is calculated from net sales, cost of goods sold and
              recorded expenses. Purchase payments are shown separately
              and are not deducted again as expenses.
            </p>
          </div>
        </>
      ) : (
        <div className="report-empty">
          <BarChart3 size={38} />
          <h3>No report data available</h3>
          <p>Try refreshing the reports or changing the date range.</p>
        </div>
      )}
    </div>
  )
}

export default Reports
