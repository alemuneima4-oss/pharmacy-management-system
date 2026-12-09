
import { useEffect, useState } from 'react'
import api from '../services/api'
import {
  Package,
  RefreshCw,
  Search,
  AlertTriangle,
  Plus,
  X,
  ClipboardList,
} from 'lucide-react'

function Batches() {
  const user = JSON.parse(sessionStorage.getItem('user') || '{}')
  const isAdmin = user.role === 'Admin'

  const [batches, setBatches] = useState([])
  const [medicines, setMedicines] = useState([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Batch registration state
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const [formData, setFormData] = useState({
    medicine_id: '',
    batch_number: '',
    expiry_date: '',
    purchase_cost: '',
    quantity: '',
    notes: '',
  })

  // Stock adjustment state
  const [showAdjustForm, setShowAdjustForm] = useState(false)
  const [selectedBatch, setSelectedBatch] = useState(null)
  const [adjusting, setAdjusting] = useState(false)

  const [adjustData, setAdjustData] = useState({
    quantity_change: '',
    reason: '',
  })

  // Load batches
  const fetchBatches = async () => {
    try {
      setLoading(true)
      setError('')

      const response = await api.get('/batches')
      setBatches(response.data.batches || [])
    } catch (error) {
      setError(
        error.response?.data?.message ||
        'Unable to load batches.'
      )
    } finally {
      setLoading(false)
    }
  }

  // Load medicines for batch registration
  const fetchMedicines = async () => {
    try {
      const response = await api.get('/medicines')

      const medicineList =
        response.data.medicines || response.data

      const activeMedicines = medicineList.filter(
        (medicine) =>
          medicine.is_active !== false &&
          medicine.status !== 'Inactive'
      )

      setMedicines(activeMedicines)
    } catch (error) {
      setFormError(
        error.response?.data?.message ||
        'Unable to load medicines.'
      )
    }
  }

  useEffect(() => {
    fetchBatches()

    if (isAdmin) {
      fetchMedicines()
    }
  }, [])

  // Handle batch registration inputs
  const handleInputChange = (event) => {
    const { name, value } = event.target

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }))
  }

  // Reset batch registration form
  const resetForm = () => {
    setFormData({
      medicine_id: '',
      batch_number: '',
      expiry_date: '',
      purchase_cost: '',
      quantity: '',
      notes: '',
    })

    setFormError('')
  }

  // Register a new batch
  const handleRegisterBatch = async (event) => {
    event.preventDefault()

    try {
      setSaving(true)
      setFormError('')
      setSuccessMessage('')

      const payload = {
        medicine_id: Number(formData.medicine_id),
        batch_number: formData.batch_number.trim(),
        expiry_date: formData.expiry_date,
        purchase_cost: Number(formData.purchase_cost),
        quantity: Number(formData.quantity),
        notes: formData.notes.trim(),
      }

      if (
        !payload.medicine_id ||
        !payload.batch_number ||
        !payload.expiry_date ||
        !Number.isFinite(payload.purchase_cost) ||
        payload.purchase_cost < 0 ||
        !Number.isInteger(payload.quantity) ||
        payload.quantity <= 0
      ) {
        setFormError(
          'Please enter valid information in all required fields.'
        )
        return
      }

      await api.post('/batches', payload)

      setSuccessMessage('Batch registered successfully.')
      resetForm()
      setShowForm(false)

      await fetchBatches()
    } catch (error) {
      setFormError(
        error.response?.data?.message ||
        'Unable to register batch.'
      )
    } finally {
      setSaving(false)
    }
  }

  // Reset stock adjustment form
  const resetAdjustForm = () => {
    setShowAdjustForm(false)
    setSelectedBatch(null)
    setFormError('')

    setAdjustData({
      quantity_change: '',
      reason: '',
    })
  }

  // Adjust batch stock
  const handleAdjustStock = async (event) => {
    event.preventDefault()

    if (!selectedBatch) {
      setFormError('Please select a batch first.')
      return
    }

    try {
      setAdjusting(true)
      setFormError('')
      setSuccessMessage('')

      const quantityChange = Number(adjustData.quantity_change)

      if (
        !Number.isInteger(quantityChange) ||
        quantityChange === 0 ||
        !adjustData.reason.trim()
      ) {
        setFormError(
          'Enter a non-zero whole quantity and a reason.'
        )
        return
      }

      await api.patch(
        `/batches/${selectedBatch.id}/adjust`,
        {
          quantity_change: quantityChange,
          reason: adjustData.reason.trim(),
        }
      )

      setSuccessMessage('Stock adjusted successfully.')

      resetAdjustForm()

      await fetchBatches()
    } catch (error) {
      setFormError(
        error.response?.data?.message ||
        'Unable to adjust stock.'
      )
    } finally {
      setAdjusting(false)
    }
  }

  // Search and filter batches
  const filteredBatches = batches.filter((batch) => {
    const searchTerm = search.toLowerCase()

    const medicineName = (
      batch.medicine_name || ''
    ).toLowerCase()

    const batchNumber = (
      batch.batch_number || ''
    ).toLowerCase()

    const matchesSearch =
      medicineName.includes(searchTerm) ||
      batchNumber.includes(searchTerm)

    const available = Number(batch.available_quantity || 0)
    const expiryDate = new Date(batch.expiry_date)

    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const daysUntilExpiry = Math.ceil(
      (expiryDate - today) / (1000 * 60 * 60 * 24)
    )

    let matchesStatus = true

    if (statusFilter === 'low_stock') {
      matchesStatus = available > 0 && available <= 10
    } else if (statusFilter === 'out_of_stock') {
      matchesStatus = available === 0
    } else if (statusFilter === 'expired') {
      matchesStatus = daysUntilExpiry < 0
    } else if (statusFilter === 'near_expiry') {
      matchesStatus =
        daysUntilExpiry >= 0 && daysUntilExpiry <= 90
    }

    return matchesSearch && matchesStatus
  })

  // Summary calculations
  const totalAvailable = batches.reduce(
    (total, batch) =>
      total + Number(batch.available_quantity || 0),
    0
  )

  const totalReserved = batches.reduce(
    (total, batch) =>
      total + Number(batch.quantity_reserved || 0),
    0
  )

  const totalDamaged = batches.reduce(
    (total, batch) =>
      total + Number(batch.quantity_damaged || 0),
    0
  )

  // Get expiry status
  const getExpiryStatus = (expiryDate) => {
    const expiry = new Date(expiryDate)

    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const days = Math.ceil(
      (expiry - today) / (1000 * 60 * 60 * 24)
    )

    if (days < 0) {
      return {
        label: 'Expired',
        className: 'expired',
      }
    }

    if (days <= 90) {
      return {
        label: 'Near Expiry',
        className: 'near-expiry',
      }
    }

    return {
      label: 'Good',
      className: 'good',
    }
  }

  // Open stock adjustment form for a selected batch
  const openAdjustForm = (batch) => {
    setSelectedBatch(batch)
    setShowAdjustForm(true)
    setShowForm(false)
    setFormError('')
    setSuccessMessage('')

    setAdjustData({
      quantity_change: '',
      reason: '',
    })
  }

  return (
    <div className="batches-page">

      {/* Page Heading */}
      <div className="batches-heading">
        <div>
          <h1>Medicine Batches</h1>
          <p>
            Monitor batch quantities, stock availability, and expiry dates.
          </p>
        </div>

        <div className="medicines-heading-actions">
          {isAdmin && (
            <button
              className="add-medicine-button"
              onClick={() => {
                setShowForm(!showForm)
                setShowAdjustForm(false)
                setSelectedBatch(null)
                setFormError('')
                setSuccessMessage('')
              }}
            >
              {showForm ? (
                <X size={17} />
              ) : (
                <Plus size={17} />
              )}

              {showForm ? 'Close Form' : 'Register Batch'}
            </button>
          )}

          <button
            className="refresh-button"
            onClick={fetchBatches}
            disabled={loading}
          >
            <RefreshCw size={17} />
            Refresh
          </button>
        </div>
      </div>

      {/* Success Message */}
      {successMessage && (
        <p className="success-message">
          {successMessage}
        </p>
      )}

      {/* Registration Form */}
      {isAdmin && showForm && (
        <div className="add-medicine-form-card">
          <h2>Register New Batch</h2>

          <p>
            Enter the purchase and expiry details for the new batch.
          </p>

          <form onSubmit={handleRegisterBatch}>
            <div className="medicine-form-grid">

              <div className="medicine-form-group">
                <label htmlFor="medicine_id">
                  Medicine *
                </label>

                <select
                  id="medicine_id"
                  name="medicine_id"
                  value={formData.medicine_id}
                  onChange={handleInputChange}
                  required
                >
                  <option value="">
                    Select medicine
                  </option>

                  {medicines.map((medicine) => (
                    <option
                      key={medicine.id}
                      value={medicine.id}
                    >
                      {medicine.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="medicine-form-group">
                <label htmlFor="batch_number">
                  Batch Number *
                </label>

                <input
                  id="batch_number"
                  name="batch_number"
                  type="text"
                  value={formData.batch_number}
                  onChange={handleInputChange}
                  placeholder="e.g. PCM-2026-002"
                  required
                />
              </div>

              <div className="medicine-form-group">
                <label htmlFor="expiry_date">
                  Expiry Date *
                </label>

                <input
                  id="expiry_date"
                  name="expiry_date"
                  type="date"
                  value={formData.expiry_date}
                  onChange={handleInputChange}
                  required
                />
              </div>

              <div className="medicine-form-group">
                <label htmlFor="purchase_cost">
                  Purchase Cost *
                </label>

                <input
                  id="purchase_cost"
                  name="purchase_cost"
                  type="number"
                  min="0"
                  step="0.01"
                  value={formData.purchase_cost}
                  onChange={handleInputChange}
                  placeholder="Enter cost per unit"
                  required
                />
              </div>

              <div className="medicine-form-group">
                <label htmlFor="quantity">
                  Quantity *
                </label>

                <input
                  id="quantity"
                  name="quantity"
                  type="number"
                  min="1"
                  step="1"
                  value={formData.quantity}
                  onChange={handleInputChange}
                  placeholder="Enter quantity"
                  required
                />
              </div>

              <div className="medicine-form-group">
                <label htmlFor="notes">
                  Notes (Optional)
                </label>

                <input
                  id="notes"
                  name="notes"
                  type="text"
                  value={formData.notes}
                  onChange={handleInputChange}
                  placeholder="Additional information"
                />
              </div>

            </div>

            {formError && (
              <p className="medicines-error">
                {formError}
              </p>
            )}

            <div className="medicine-form-actions">
              <button
                type="button"
                className="cancel-medicine-button"
                onClick={() => {
                  setShowForm(false)
                  resetForm()
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="add-medicine-button"
                disabled={saving || medicines.length === 0}
              >
                {saving ? 'Registering...' : 'Register Batch'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjustment Form */}
      {isAdmin && showAdjustForm && selectedBatch && (
        <div className="adjust-stock-card">

          <div className="adjust-stock-heading">
            <div>
              <h2>Adjust Batch Stock</h2>
              <p>
                Record a stock increase or decrease and explain the reason.
              </p>
            </div>

            <span className="adjust-stock-icon">
              <Package size={22} />
            </span>
          </div>

          {/* Selected Batch Information */}
          <div className="adjust-batch-info">

            <div>
              <span>Medicine</span>
              <strong>
                {selectedBatch.medicine_name}
              </strong>
            </div>

            <div>
              <span>Batch Number</span>
              <strong>
                {selectedBatch.batch_number}
              </strong>
            </div>

            <div>
              <span>Current Available Stock</span>
              <strong>
                {Number(selectedBatch.available_quantity || 0)} units
              </strong>
            </div>

          </div>

          <form onSubmit={handleAdjustStock}>

            <div className="adjust-stock-fields">

              <div className="medicine-form-group">
                <label htmlFor="quantity_change">
                  Quantity Change *
                </label>

                <input
                  id="quantity_change"
                  name="quantity_change"
                  type="number"
                  step="1"
                  value={adjustData.quantity_change}
                  onChange={(event) =>
                    setAdjustData((previous) => ({
                      ...previous,
                      quantity_change: event.target.value,
                    }))
                  }
                  placeholder="e.g. 10 or -5"
                  required
                />

                <small>
                  Use a positive number to increase stock and a negative number to decrease it.
                </small>
              </div>

              <div className="medicine-form-group">
                <label htmlFor="adjust_reason">
                  Reason for Adjustment *
                </label>

                <input
                  id="adjust_reason"
                  name="reason"
                  type="text"
                  value={adjustData.reason}
                  onChange={(event) =>
                    setAdjustData((previous) => ({
                      ...previous,
                      reason: event.target.value,
                    }))
                  }
                  placeholder="e.g. Physical stock count correction"
                  maxLength={255}
                  required
                />

                <small>
                  Explain why the batch quantity needs to be changed.
                </small>
              </div>

            </div>

            {formError && (
              <p className="medicines-error">
                {formError}
              </p>
            )}

            <div className="adjust-stock-note">
              <ClipboardList size={17} />
              <span>
                This adjustment will be recorded in the stock movement history.
              </span>
            </div>

            <div className="medicine-form-actions">
              <button
                type="button"
                className="cancel-medicine-button"
                onClick={resetAdjustForm}
                disabled={adjusting}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="add-medicine-button"
                disabled={adjusting}
              >
                {adjusting ? 'Adjusting...' : 'Save Adjustment'}
              </button>
            </div>

          </form>
        </div>
      )}

      {/* Batch Summary */}
      <div className="batches-summary">

        <div className="batch-summary-card">
          <div className="batch-summary-icon">
            <Package size={22} />
          </div>

          <div>
            <p>Total Batches</p>
            <h2>{batches.length}</h2>
          </div>
        </div>

        <div className="batch-summary-card">
          <div className="batch-summary-icon">
            <Package size={22} />
          </div>

          <div>
            <p>Available Stock</p>
            <h2>{totalAvailable}</h2>
          </div>
        </div>

        <div className="batch-summary-card">
          <div className="batch-summary-icon">
            <Package size={22} />
          </div>

          <div>
            <p>Reserved Stock</p>
            <h2>{totalReserved}</h2>
          </div>
        </div>

        <div className="batch-summary-card">
          <div className="batch-summary-icon">
            <AlertTriangle size={22} />
          </div>

          <div>
            <p>Damaged Stock</p>
            <h2>{totalDamaged}</h2>
          </div>
        </div>

      </div>

      {/* Batch Table */}
      <div className="batches-table-card">

        <div className="batches-toolbar">
          <h2>Batch List</h2>

          <div className="batches-filters">

            <div className="batch-search">
              <Search size={18} />

              <input
                type="text"
                placeholder="Search medicine or batch number..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">All Batches</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">Out of Stock</option>
              <option value="near_expiry">Near Expiry</option>
              <option value="expired">Expired</option>
            </select>

          </div>
        </div>

        {error && (
          <p className="medicines-error">
            {error}
          </p>
        )}

        {loading ? (
          <p className="medicines-message">
            Loading batches...
          </p>
        ) : filteredBatches.length === 0 ? (
          <p className="medicines-message">
            No batches found.
          </p>
        ) : (
          <div className="medicines-table-wrapper">
            <table className="medicines-table">

              <thead>
                <tr>
                  <th>ID</th>
                  <th>Medicine</th>
                  <th>Batch Number</th>
                  <th>Expiry Date</th>
                  <th>Purchase Cost</th>
                  <th>On Hand</th>
                  <th>Reserved</th>
                  <th>Damaged</th>
                  <th>Available</th>
                  <th>Expiry Status</th>

                  {isAdmin && <th>Actions</th>}
                </tr>
              </thead>

              <tbody>
                {filteredBatches.map((batch) => {
                  const expiry = getExpiryStatus(batch.expiry_date)

                  return (
                    <tr key={batch.id}>
                      <td>{batch.id}</td>

                      <td>{batch.medicine_name}</td>

                      <td>{batch.batch_number}</td>

                      <td>
                        {new Date(batch.expiry_date).toLocaleDateString()}
                      </td>

                      <td>
                        {Number(batch.purchase_cost).toFixed(2)}
                      </td>

                      <td>{batch.quantity_on_hand}</td>

                      <td>{batch.quantity_reserved}</td>

                      <td>{batch.quantity_damaged}</td>

                      <td>
                        <strong>
                          {batch.available_quantity}
                        </strong>
                      </td>

                      <td>
                        <span
                          className={`batch-expiry-status ${expiry.className}`}
                        >
                          {expiry.label}
                        </span>
                      </td>

                      {isAdmin && (
                        <td>
                          <button
                            type="button"
                            className="edit-medicine-button"
                            onClick={() => openAdjustForm(batch)}
                          >
                            Adjust
                          </button>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>

            </table>
          </div>
        )}

      </div>
    </div>
  )
}

export default Batches
