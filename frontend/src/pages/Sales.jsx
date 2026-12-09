
import { useEffect, useState } from 'react'
import api from '../services/api'
import {
  RefreshCw,
  Search,
  Receipt,
  Eye,
  X,
  Plus,
  Minus,
  ShoppingCart,
  Trash2,
  CheckCircle,
} from 'lucide-react'

function Sales() {
  const user = JSON.parse(sessionStorage.getItem('user') || '{}')
  const isCashier = user.role === 'Cashier'

  const [sales, setSales] = useState([])
  const [search, setSearch] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedSale, setSelectedSale] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)

  // New sale states
  const [showNewSale, setShowNewSale] = useState(false)
  const [medicineSearch, setMedicineSearch] = useState('')
  const [medicines, setMedicines] = useState([])
  const [medicineLoading, setMedicineLoading] = useState(false)
  const [cart, setCart] = useState([])
  const [saleWorkflowError, setSaleWorkflowError] = useState('')
  const [creatingSale, setCreatingSale] = useState(false)

  // Held sale and payment states
  const [heldSale, setHeldSale] = useState(null)
  const [paymentMethod, setPaymentMethod] = useState('Cash')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [completingSale, setCompletingSale] = useState(false)
  const [completedReceipt, setCompletedReceipt] = useState(null)

  const fetchSales = async () => {
    try {
      setLoading(true)
      setError('')

      const response = await api.get('/sales', {
        params: {
          search,
          start_date: startDate,
          end_date: endDate,
        },
      })

      setSales(response.data.sales || [])
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to load sales.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSales()
  }, [])

  const handleSearch = (e) => {
    e.preventDefault()
    fetchSales()
  }

  const viewSaleDetails = async (saleId) => {
    try {
      setDetailsLoading(true)
      setSelectedSale(null)

      const response = await api.get(`/sales/${saleId}`)
      setSelectedSale(response.data.sale)
    } catch (err) {
      alert(
        err.response?.data?.message ||
        'Failed to load sale details.'
      )
    } finally {
      setDetailsLoading(false)
    }
  }

  const formatDate = (date) => {
    return new Date(date).toLocaleString()
  }

  const formatMoney = (amount) => {
    return Number(amount || 0).toFixed(2)
  }

  const totalSales = sales.reduce(
    (total, sale) => total + Number(sale.total_amount || 0),
    0
  )

  // Open the new sale form
  const openNewSale = () => {
    setShowNewSale(true)
    setMedicineSearch('')
    setMedicines([])
    setCart([])
    setHeldSale(null)
    setCompletedReceipt(null)
    setSaleWorkflowError('')
    setPaymentMethod('Cash')
    setPaymentAmount('')
  }

  // Close and reset the new sale form
  const closeNewSale = () => {
    setShowNewSale(false)
    setMedicineSearch('')
    setMedicines([])
    setCart([])
    setHeldSale(null)
    setCompletedReceipt(null)
    setSaleWorkflowError('')
    setPaymentAmount('')
  }

  // Search active medicines
  const searchMedicines = async (e) => {
    e.preventDefault()

    try {
      setMedicineLoading(true)
      setSaleWorkflowError('')

      const response = await api.get('/medicines', {
        params: {
          search: medicineSearch,
          active: 'true',
        },
      })

      setMedicines(response.data.medicines || [])
    } catch (err) {
      setSaleWorkflowError(
        err.response?.data?.message ||
        'Failed to search medicines.'
      )
    } finally {
      setMedicineLoading(false)
    }
  }

  // Add a medicine to the cart
  const addToCart = (medicine) => {
    setCart((currentCart) => {
      const existingItem = currentCart.find(
        (item) => item.medicine_id === medicine.id
      )

      if (existingItem) {
        return currentCart.map((item) =>
          item.medicine_id === medicine.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        )
      }

      return [
        ...currentCart,
        {
          medicine_id: medicine.id,
          name: medicine.name,
          barcode: medicine.barcode,
          selling_price: Number(medicine.selling_price),
          quantity: 1,
        },
      ]
    })
  }

  // Change a cart item's quantity
  const updateCartQuantity = (medicineId, quantity) => {
    const parsedQuantity = Number(quantity)

    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
      return
    }

    setCart((currentCart) =>
      currentCart.map((item) =>
        item.medicine_id === medicineId
          ? { ...item, quantity: parsedQuantity }
          : item
      )
    )
  }

  // Remove an item from the cart
  const removeFromCart = (medicineId) => {
    setCart((currentCart) =>
      currentCart.filter(
        (item) => item.medicine_id !== medicineId
      )
    )
  }

  const cartTotal = cart.reduce(
    (total, item) =>
      total + item.selling_price * item.quantity,
    0
  )

  // Create a held sale and load its allocated batches
  const createSale = async () => {
    if (cart.length === 0) {
      setSaleWorkflowError('Please add at least one medicine.')
      return
    }

    try {
      setCreatingSale(true)
      setSaleWorkflowError('')

      const response = await api.post('/held-sales', {
        items: cart.map((item) => ({
          medicine_id: item.medicine_id,
          quantity: item.quantity,
        })),
      })

      const heldSaleId = response.data.heldSale.id

      const detailsResponse = await api.get(
        `/held-sales/${heldSaleId}`
      )

      const createdHeldSale = detailsResponse.data.heldSale

      setHeldSale(createdHeldSale)
      setPaymentAmount(
        Number(createdHeldSale.total_amount).toFixed(2)
      )
    } catch (err) {
      setSaleWorkflowError(
        err.response?.data?.message ||
        'Failed to create the sale. Please check available stock.'
      )
    } finally {
      setCreatingSale(false)
    }
  }

  // Complete the sale with payment
  const completeSale = async () => {
    if (!heldSale) return

    const amount = Number(paymentAmount)
    const total = Number(heldSale.total_amount)

    if (!Number.isFinite(amount) || amount <= 0) {
      setSaleWorkflowError('Enter a valid payment amount.')
      return
    }

    if (Math.round(amount * 100) !== Math.round(total * 100)) {
      setSaleWorkflowError(
        'Payment amount must exactly match the sale total.'
      )
      return
    }

    try {
      setCompletingSale(true)
      setSaleWorkflowError('')

      const response = await api.post(
        `/held-sales/${heldSale.id}/complete`,
        {
          payments: [
            {
              amount: amount.toFixed(2),
              payment_method: paymentMethod,
            },
          ],
        }
      )

      setCompletedReceipt(response.data.receipt)
      setHeldSale(null)
      setCart([])
      setMedicines([])

      await fetchSales()
    } catch (err) {
      setSaleWorkflowError(
        err.response?.data?.message ||
        'Failed to complete the sale.'
      )
    } finally {
      setCompletingSale(false)
    }
  }

  // Cancel the held sale and release its reserved stock
  const cancelHeldSale = async () => {
    if (!heldSale) return

    const confirmed = window.confirm(
      'Are you sure you want to cancel this sale?'
    )

    if (!confirmed) return

    try {
      setSaleWorkflowError('')

      await api.patch(
        `/held-sales/${heldSale.id}/cancel`
      )

      setHeldSale(null)
      setCart([])
      setMedicines([])
      setPaymentAmount('')
      setSaleWorkflowError(
        'Sale cancelled. Reserved stock has been released.'
      )
    } catch (err) {
      setSaleWorkflowError(
        err.response?.data?.message ||
        'Failed to cancel the held sale.'
      )
    }
  }

  return (
    <div className="sales-page">
      <div className="page-header">
        <div>
          <h1>Sales</h1>
          <p>View and manage sales history.</p>
        </div>

        <div className="page-header-actions">
          {isCashier && (
            <button
              className="btn btn-primary"
              onClick={openNewSale}
            >
              <Plus size={16} />
              New Sale
            </button>
          )}

          <button
            className="btn btn-secondary"
            onClick={fetchSales}
            disabled={loading}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">
            <Receipt size={22} />
          </div>
          <div>
            <p>Total Sales Records</p>
            <h2>{sales.length}</h2>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            <Receipt size={22} />
          </div>
          <div>
            <p>Total Sales Amount</p>
            <h2>{formatMoney(totalSales)}</h2>
          </div>
        </div>
      </div>

      <div className="content-card">
        <form className="search-filter-bar" onSubmit={handleSearch}>
          <div className="search-input-wrapper">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search receipt number..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />

          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />

          <button className="btn btn-primary" type="submit">
            Search
          </button>
        </form>

        {error && <div className="error-message">{error}</div>}

        {loading ? (
          <p className="loading-text">Loading sales...</p>
        ) : sales.length === 0 ? (
          <div className="empty-state">
            <Receipt size={40} />
            <h3>No Sales Found</h3>
            <p>Sales records will appear here when sales are completed.</p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Receipt Number</th>
                  <th>Cashier</th>
                  <th>Total Amount</th>
                  <th>Payment</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {sales.map((sale) => (
                  <tr key={sale.id}>
                    <td>{sale.receipt_number}</td>
                    <td>{sale.cashier_name}</td>
                    <td>{formatMoney(sale.total_amount)}</td>
                    <td>
                      {(sale.payments || [])
                        .map((payment) => payment.payment_method)
                        .join(', ') || '—'}
                    </td>
                    <td>{formatDate(sale.sale_date)}</td>
                    <td>
                      <span className={`status-badge ${sale.status?.toLowerCase()}`}>
                        {sale.status}
                      </span>
                    </td>
                    <td>
                      <button
                        className="icon-button"
                        title="View details"
                        onClick={() => viewSaleDetails(sale.id)}
                      >
                        <Eye size={17} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detailsLoading && (
        <div className="loading-text">Loading sale details...</div>
      )}

      {selectedSale && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <div>
                <h2>Sale Details</h2>
                <p>{selectedSale.receipt_number}</p>
              </div>

              <button
                className="icon-button"
                onClick={() => setSelectedSale(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="sale-detail-info">
              <p><strong>Cashier:</strong> {selectedSale.cashier_name}</p>
              <p><strong>Date:</strong> {formatDate(selectedSale.sale_date)}</p>
              <p><strong>Status:</strong> {selectedSale.status}</p>
            </div>

            <h3>Sold Items</h3>

            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Batch</th>
                    <th>Quantity</th>
                    <th>Unit Price</th>
                    <th>Total</th>
                  </tr>
                </thead>

                <tbody>
                  {selectedSale.items?.map((item) => (
                    <tr key={item.id}>
                      <td>{item.medicine_name}</td>
                      <td>{item.batch_number}</td>
                      <td>{item.quantity}</td>
                      <td>{formatMoney(item.unit_price)}</td>
                      <td>{formatMoney(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3>Payments</h3>

            {selectedSale.payments?.map((payment) => (
              <p key={payment.id}>
                {payment.payment_method}: {formatMoney(payment.amount)}
              </p>
            ))}

            <div className="sale-total">
              Total: {formatMoney(selectedSale.total_amount)}
            </div>
          </div>
        </div>
      )}

      {/* New Sale Modal */}
      {showNewSale && (
        <div className="modal-overlay">
          <div className="modal-card new-sale-modal">
            <div className="modal-header">
              <div>
                <h2>New Sale</h2>
                <p>Create and complete a customer sale.</p>
              </div>

              <button
                className="icon-button"
                onClick={closeNewSale}
                disabled={creatingSale || completingSale}
              >
                <X size={20} />
              </button>
            </div>

            {saleWorkflowError && (
              <div className="error-message">
                {saleWorkflowError}
              </div>
            )}

            {/* Completed receipt */}
            {completedReceipt ? (
              <div className="completed-sale">
                <CheckCircle size={42} />
                <h3>Sale Completed Successfully</h3>

                <p>
                  Receipt Number: <strong>{completedReceipt.receipt_number}</strong>
                </p>

                <p>
                  Total Amount: <strong>{formatMoney(completedReceipt.total_amount)}</strong>
                </p>

                <p>
                  Status: <strong>{completedReceipt.status}</strong>
                </p>

                <button
                  className="btn btn-primary"
                  onClick={closeNewSale}
                >
                  Done
                </button>
              </div>
            ) : heldSale ? (
              /* Payment section */
              <div className="payment-section">
                <h3>Review Sale</h3>

                <div className="table-responsive">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Medicine</th>
                        <th>Batch</th>
                        <th>Quantity</th>
                        <th>Unit Price</th>
                        <th>Total</th>
                      </tr>
                    </thead>

                    <tbody>
                      {heldSale.items?.map((item) => (
                        <tr key={item.id}>
                          <td>{item.medicine_name}</td>
                          <td>{item.batch_number}</td>
                          <td>{item.quantity}</td>
                          <td>{formatMoney(item.unit_price)}</td>
                          <td>{formatMoney(item.line_total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="sale-total">
                  Total: {formatMoney(heldSale.total_amount)}
                </div>

                <h3>Payment</h3>

                <div className="payment-form">
                  <label>
                    Payment Method
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    >
                      <option value="Cash">Cash</option>
                      <option value="Digital">Digital</option>
                    </select>
                  </label>

                  <label>
                    Amount
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(e.target.value)}
                    />
                  </label>
                </div>

                <div className="new-sale-actions">
                  <button
                    className="btn btn-secondary"
                    onClick={cancelHeldSale}
                    disabled={completingSale}
                  >
                    Cancel Sale
                  </button>

                  <button
                    className="btn btn-primary"
                    onClick={completeSale}
                    disabled={completingSale}
                  >
                    {completingSale
                      ? 'Completing...'
                      : 'Complete Sale'}
                  </button>
                </div>
              </div>
            ) : (
              /* Medicine selection and cart */
              <div className="new-sale-section">
                <h3>Search Medicines</h3>

                <form
                  className="search-filter-bar"
                  onSubmit={searchMedicines}
                >
                  <div className="search-input-wrapper">
                    <Search size={18} />
                    <input
                      type="text"
                      placeholder="Search by medicine name or barcode..."
                      value={medicineSearch}
                      onChange={(e) => setMedicineSearch(e.target.value)}
                    />
                  </div>

                  <button
                    className="btn btn-primary"
                    type="submit"
                    disabled={medicineLoading}
                  >
                    {medicineLoading ? 'Searching...' : 'Search'}
                  </button>
                </form>

                <div className="medicine-search-results">
                  {medicines.length > 0 ? (
                    <div className="table-responsive">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Medicine</th>
                            <th>Barcode</th>
                            <th>Price</th>
                            <th>Action</th>
                          </tr>
                        </thead>

                        <tbody>
                          {medicines.map((medicine) => (
                            <tr key={medicine.id}>
                              <td>{medicine.name}</td>
                              <td>{medicine.barcode}</td>
                              <td>{formatMoney(medicine.selling_price)}</td>
                              <td>
                                <button
                                  className="btn btn-secondary"
                                  onClick={() => addToCart(medicine)}
                                >
                                  <Plus size={15} />
                                  Add
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="loading-text">
                      Search for a medicine to add it to the sale.
                    </p>
                  )}
                </div>

                <div className="cart-section">
                  <h3>
                    <ShoppingCart size={19} />
                    Sale Cart ({cart.length} items)
                  </h3>

                  {cart.length === 0 ? (
                    <p className="loading-text">
                      No medicines added yet.
                    </p>
                  ) : (
                    <div className="table-responsive">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Medicine</th>
                            <th>Price</th>
                            <th>Quantity</th>
                            <th>Total</th>
                            <th>Action</th>
                          </tr>
                        </thead>

                        <tbody>
                          {cart.map((item) => (
                            <tr key={item.medicine_id}>
                              <td>{item.name}</td>
                              <td>{formatMoney(item.selling_price)}</td>
                              <td>
                                <div className="cart-quantity-control">
                                  <button
                                    className="icon-button"
                                    onClick={() =>
                                      updateCartQuantity(
                                        item.medicine_id,
                                        item.quantity - 1
                                      )
                                    }
                                    disabled={item.quantity <= 1}
                                  >
                                    <Minus size={14} />
                                  </button>

                                  <span>{item.quantity}</span>

                                  <button
                                    className="icon-button"
                                    onClick={() =>
                                      updateCartQuantity(
                                        item.medicine_id,
                                        item.quantity + 1
                                      )
                                    }
                                  >
                                    <Plus size={14} />
                                  </button>
                                </div>
                              </td>
                              <td>
                                {formatMoney(
                                  item.selling_price * item.quantity
                                )}
                              </td>
                              <td>
                                <button
                                  className="icon-button"
                                  title="Remove medicine"
                                  onClick={() =>
                                    removeFromCart(item.medicine_id)
                                  }
                                >
                                  <Trash2 size={16} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="sale-total">
                    Cart Total: {formatMoney(cartTotal)}
                  </div>
                </div>

                <div className="new-sale-actions">
                  <button
                    className="btn btn-primary"
                    onClick={createSale}
                    disabled={cart.length === 0 || creatingSale}
                  >
                    {creatingSale
                      ? 'Preparing Sale...'
                      : 'Continue to Payment'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default Sales
