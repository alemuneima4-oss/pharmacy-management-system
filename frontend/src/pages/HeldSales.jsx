import { useEffect, useState } from 'react'
import api from '../services/api'
import {
  ClipboardList,
  RefreshCw,
  Search,
  Eye,
  X,
  ArrowRightLeft,
  Ban,
} from 'lucide-react'

function HeldSales() {
  const user = JSON.parse(sessionStorage.getItem('user') || '{}')
  const isAdmin = user.role === 'Admin'

  const [heldSales, setHeldSales] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [selectedSale, setSelectedSale] = useState(null)
  const [showDetails, setShowDetails] = useState(false)

  const [showTransfer, setShowTransfer] = useState(false)
  const [selectedCashier, setSelectedCashier] = useState('')
  const [cashiers, setCashiers] = useState([])
    const fetchHeldSales = async (showRefresh = false) => {
    try {
      setError('')

      if (showRefresh) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }

      const response = await api.get('/held-sales')

      setHeldSales(response.data.heldSales || [])
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to load held sales.'
      )
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    fetchHeldSales()
  }, [])

    const viewDetails = async (id) => {
    try {
      setError('')

      const response = await api.get(`/held-sales/${id}`)

      setSelectedSale(response.data.heldSale)
      setShowDetails(true)
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to load held sale details.'
      )
    }
  }

    const fetchCashiers = async () => {
    try {
      const response = await api.get(
        '/employees?role=Cashier&active=true'
      )

      setCashiers(response.data.employees || [])
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to load active cashiers.'
      )
    }
  }


    const transferSale = async () => {
    if (!selectedSale || !selectedCashier) {
      setError('Please select a cashier.')
      return
    }

    try {
      setError('')
      setSuccess('')

      const response = await api.patch(
        `/held-sales/${selectedSale.id}/transfer`,
        {
          new_cashier_id: Number(selectedCashier),
        }
      )

      setSuccess(response.data.message || 'Held sale transferred successfully.')
      setShowTransfer(false)
      setShowDetails(false)
      setSelectedSale(null)
      setSelectedCashier('')

      await fetchHeldSales()
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to transfer held sale.'
      )
    }
  }

  const cancelSale = async (id) => {
  const confirmed = window.confirm(
    'Are you sure you want to cancel this held sale?'
  )

  if (!confirmed) return

  try {
    setError('')
    setSuccess('')

    const response = await api.patch(`/held-sales/${id}/cancel`)

    setSuccess(response.data.message || 'Held sale cancelled successfully.')

    setShowDetails(false)
    setSelectedSale(null)

    await fetchHeldSales()
  } catch (err) {
    setError(
      err.response?.data?.message || 'Failed to cancel held sale.'
    )
  }
}

const filteredSales = heldSales.filter((sale) => {
  const searchValue = search.toLowerCase()

  return (
    String(sale.id).includes(searchValue) ||
    sale.created_by_name?.toLowerCase().includes(searchValue) ||
    sale.assigned_to_name?.toLowerCase().includes(searchValue) ||
    sale.status?.toLowerCase().includes(searchValue)
  )
})

  return (
  <div className="page-container">
    <div className="page-header">
      <div>
        <h1>Held Sales</h1>
        <p>Manage sales that are awaiting completion.</p>
      </div>

      <button
        className="btn btn-secondary"
        onClick={() => fetchHeldSales(true)}
        disabled={refreshing}
      >
        <RefreshCw size={16} />
        {refreshing ? 'Refreshing...' : 'Refresh'}
      </button>
    </div>

    {error && <div className="alert alert-error">{error}</div>}
    {success && <div className="alert alert-success">{success}</div>}

    <div className="content-card">
      <div className="search-container">
        <Search size={18} />
        <input
          type="text"
          placeholder="Search by sale ID, cashier or status..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <p className="loading-text">Loading held sales...</p>
      ) : filteredSales.length === 0 ? (
        <div className="empty-state">
          <ClipboardList size={36} />
          <h3>No held sales found</h3>
          <p>There are no held sales matching your search.</p>
        </div>
      ) : (
        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Sale ID</th>
                <th>Created By</th>
                <th>Assigned To</th>
                <th>Items</th>
                <th>Total Amount</th>
                <th>Status</th>
                <th>Held At</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredSales.map((sale) => (
                <tr key={sale.id}>
                  <td>#{sale.id}</td>
                  <td>{sale.created_by_name}</td>
                  <td>{sale.assigned_to_name}</td>
                  <td>{sale.total_items}</td>
                  <td>{Number(sale.total_amount).toFixed(2)} ETB</td>
                  <td>
                    <span
                      className={`status-badge status-${sale.status.toLowerCase()}`}
                    >
                      {sale.status}
                    </span>
                  </td>
                  <td>
                    {new Date(sale.held_at).toLocaleString()}
                  </td>
                  <td>
                    <div className="action-buttons">
                      <button
                        className="icon-btn"
                        title="View details"
                        onClick={() => viewDetails(sale.id)}
                      >
                        <Eye size={17} />
                      </button>

                      <button
                        className="icon-btn danger"
                        title="Cancel held sale"
                        onClick={() => cancelSale(sale.id)}
                      >
                        <Ban size={17} />
                      </button>

                      {isAdmin && (
                        <button
                          className="icon-btn"
                          title="Transfer to another cashier"
                          onClick={async () => {
                            await viewDetails(sale.id)
                            await fetchCashiers()
                            setShowTransfer(true)
                          }}
                        >
                          <ArrowRightLeft size={17} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>

            {showDetails && selectedSale && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h2>Held Sale #{selectedSale.id}</h2>
                <p>Sale details and item information</p>
              </div>

              <button
                className="icon-btn"
                onClick={() => {
                  setShowDetails(false)
                  setSelectedSale(null)
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="details-grid">
              <div>
                <span>Created By</span>
                <strong>{selectedSale.created_by_name}</strong>
              </div>

              <div>
                <span>Assigned To</span>
                <strong>{selectedSale.assigned_to_name}</strong>
              </div>

              <div>
                <span>Status</span>
                <strong>{selectedSale.status}</strong>
              </div>

              <div>
                <span>Total Amount</span>
                <strong>
                  {Number(selectedSale.total_amount).toFixed(2)} ETB
                </strong>
              </div>
            </div>

            <h3>Sale Items</h3>

            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Batch</th>
                    <th>Quantity</th>
                    <th>Unit Price</th>
                    <th>Line Total</th>
                  </tr>
                </thead>

                <tbody>
                  {selectedSale.items?.map((item) => (
                    <tr key={item.id}>
                      <td>{item.medicine_name}</td>
                      <td>{item.batch_number}</td>
                      <td>{item.quantity}</td>
                      <td>{Number(item.unit_price).toFixed(2)} ETB</td>
                      <td>{Number(item.line_total).toFixed(2)} ETB</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="modal-actions">
              <button
                className="btn btn-secondary"
                onClick={() => {
                  setShowDetails(false)
                  setSelectedSale(null)
                }}
              >
                Close
              </button>

              <button
                className="btn btn-danger"
                onClick={() => cancelSale(selectedSale.id)}
              >
                <Ban size={16} />
                Cancel Held Sale
              </button>
            </div>
          </div>
        </div>
      )}

            {showTransfer && selectedSale && (
        <div className="modal-overlay">
          <div className="modal-content transfer-modal">
            <div className="modal-header">
              <div>
                <h2>Transfer Held Sale</h2>
                <p>Sale #{selectedSale.id}</p>
              </div>

              <button
                className="icon-btn"
                onClick={() => {
                  setShowTransfer(false)
                  setSelectedCashier('')
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="form-group">
              <label>Current Cashier</label>
              <input
                type="text"
                value={selectedSale.assigned_to_name || ''}
                disabled
              />
            </div>

            <div className="form-group">
              <label>Transfer To</label>
              <select
                value={selectedCashier}
                onChange={(e) => setSelectedCashier(e.target.value)}
              >
                <option value="">Select a cashier</option>

                {cashiers
                  .filter(
                    (cashier) =>
                      Number(cashier.id) !== Number(selectedSale.assigned_to)
                  )
                  .map((cashier) => (
                    <option key={cashier.id} value={cashier.id}>
                      {cashier.full_name} ({cashier.username})
                    </option>
                  ))}
              </select>
            </div>

            <div className="modal-actions">
              <button
                className="btn btn-secondary"
                onClick={() => {
                  setShowTransfer(false)
                  setSelectedCashier('')
                }}
              >
                Cancel
              </button>

              <button
                className="btn btn-primary"
                onClick={transferSale}
                disabled={!selectedCashier}
              >
                <ArrowRightLeft size={16} />
                Transfer Sale
              </button>
            </div>
          </div>
        </div>
      )}

  </div>
)
}

export default HeldSales