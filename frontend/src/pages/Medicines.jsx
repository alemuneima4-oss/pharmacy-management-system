
import { useEffect, useState } from 'react'
import api from '../services/api'
import { Search, Pill, RefreshCw, Plus, X } from 'lucide-react'

function Medicines() {
  const user = JSON.parse(sessionStorage.getItem('user') || '{}')
  const isAdmin = user.role === 'Admin'

  const [medicines, setMedicines] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [showForm, setShowForm] = useState(false)
  const [formData, setFormData] = useState({
    name: '',
    barcode: '',
    selling_price: '',
  })
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState(null)

  // Fetch medicines
  const fetchMedicines = async () => {
    try {
      setLoading(true)
      setError('')

      const response = await api.get('/medicines')
      setMedicines(response.data.medicines)
    } catch (error) {
      setError(
        error.response?.data?.message ||
        'Unable to load medicines.'
      )
    } finally {
      setLoading(false)
    }
  }

  // Reset form
  const resetForm = () => {
    setFormData({
      name: '',
      barcode: '',
      selling_price: '',
    })
    setEditingId(null)
    setFormError('')
  }

  // Add medicine
  const handleAddMedicine = async (event) => {
    event.preventDefault()

    try {
      setSaving(true)
      setFormError('')

      await api.post('/medicines', {
        name: formData.name.trim(),
        barcode: formData.barcode.trim() || null,
        selling_price: Number(formData.selling_price),
      })

      resetForm()
      setShowForm(false)
      await fetchMedicines()
    } catch (error) {
      setFormError(
        error.response?.data?.message ||
        'Unable to register medicine.'
      )
    } finally {
      setSaving(false)
    }
  }

  // Edit medicine
  const handleEditMedicine = async (event) => {
    event.preventDefault()

    try {
      setSaving(true)
      setFormError('')

      await api.put(`/medicines/${editingId}`, {
        name: formData.name.trim(),
        barcode: formData.barcode.trim() || null,
        selling_price: Number(formData.selling_price),
      })

      resetForm()
      setShowForm(false)
      await fetchMedicines()
    } catch (error) {
      setFormError(
        error.response?.data?.message ||
        'Unable to update medicine.'
      )
    } finally {
      setSaving(false)
    }
  }

  // Activate or deactivate a medicine
const handleToggleMedicineStatus = async (medicine) => {
  const action = medicine.is_active ? 'deactivate' : 'reactivate'

  const confirmed = window.confirm(
    `Are you sure you want to ${action} ${medicine.name}?`
  )

  if (!confirmed) return

  try {
    await api.patch(
      `/medicines/${medicine.id}/${action}`
    )

    await fetchMedicines()
  } catch (error) {
    setError(
      error.response?.data?.message ||
      `Unable to ${action} medicine.`
    )
  }
}
  // Load medicines when page opens
  useEffect(() => {
    fetchMedicines()
  }, [])

  // Search medicines
  const filteredMedicines = medicines.filter((medicine) => {
    const searchTerm = search.toLowerCase()

    return (
      medicine.name.toLowerCase().includes(searchTerm) ||
      (medicine.barcode || '').toLowerCase().includes(searchTerm)
    )
  })

  return (
    <div className="medicines-page">

      {/* Page Heading */}
      <div className="medicines-heading">
        <div>
          <h1>Medicines</h1>
          <p>View and manage your pharmacy medicines.</p>
        </div>

        <div className="medicines-heading-actions">
          <button
            className="refresh-button"
            onClick={fetchMedicines}
            disabled={loading}
          >
            <RefreshCw size={17} />
            Refresh
          </button>

          {isAdmin && (
            <button
              className="add-medicine-button"
              onClick={() => {
                if (showForm) {
                  setShowForm(false)
                  resetForm()
                } else {
                  resetForm()
                  setShowForm(true)
                }
              }}
            >
              {showForm ? <X size={18} /> : <Plus size={18} />}
              {showForm ? 'Close Form' : 'Add Medicine'}
            </button>
          )}
        </div>
      </div>

      {/* Add / Edit Medicine Form */}
      {showForm && isAdmin && (
        <div className="add-medicine-form-card">
          <h2>
            {editingId ? 'Edit Medicine' : 'Register New Medicine'}
          </h2>

          <p>Enter the medicine information below.</p>

          {formError && (
            <div className="medicines-error">{formError}</div>
          )}

          <form
            onSubmit={
              editingId ? handleEditMedicine : handleAddMedicine
            }
          >
            <div className="medicine-form-grid">

              <div className="medicine-form-group">
                <label htmlFor="medicine-name">Medicine Name *</label>
                <input
                  id="medicine-name"
                  type="text"
                  placeholder="Enter medicine name"
                  value={formData.name}
                  onChange={(event) =>
                    setFormData({
                      ...formData,
                      name: event.target.value,
                    })
                  }
                  required
                />
              </div>

              <div className="medicine-form-group">
                <label htmlFor="medicine-barcode">Barcode</label>
                <input
                  id="medicine-barcode"
                  type="text"
                  placeholder="Enter barcode (optional)"
                  value={formData.barcode}
                  onChange={(event) =>
                    setFormData({
                      ...formData,
                      barcode: event.target.value,
                    })
                  }
                />
              </div>

              <div className="medicine-form-group">
                <label htmlFor="medicine-price">Selling Price *</label>
                <input
                  id="medicine-price"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Enter selling price"
                  value={formData.selling_price}
                  onChange={(event) =>
                    setFormData({
                      ...formData,
                      selling_price: event.target.value,
                    })
                  }
                  required
                />
              </div>

            </div>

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
                disabled={saving}
              >
                {saving
                  ? 'Saving...'
                  : editingId
                    ? 'Update Medicine'
                    : 'Save Medicine'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Medicine Summary */}
      <div className="medicines-summary">
        <div className="medicine-summary-icon">
          <Pill size={23} />
        </div>

        <div>
          <p>Total Medicines</p>
          <h2>{medicines.length}</h2>
        </div>
      </div>

      {/* Medicine Table */}
      <div className="medicines-table-card">
        <div className="medicines-toolbar">
          <h2>Medicine List</h2>

          <div className="medicine-search">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search by name or barcode..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>

        {error && <p className="medicines-error">{error}</p>}

        {loading ? (
          <p className="medicines-message">Loading medicines...</p>
        ) : filteredMedicines.length === 0 ? (
          <p className="medicines-message">
            {search
              ? 'No matching medicines found.'
              : 'No medicines found.'}
          </p>
        ) : (
          <div className="medicines-table-wrapper">
            <table className="medicines-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Medicine Name</th>
                  <th>Barcode</th>
                  <th>Selling Price</th>
                  <th>Status</th>
                  {isAdmin && <th>Actions</th>}
                </tr>
              </thead>

              <tbody>
                {filteredMedicines.map((medicine) => (
                  <tr key={medicine.id}>
                    <td>{medicine.id}</td>
                    <td>{medicine.name}</td>
                    <td>{medicine.barcode || '—'}</td>
                    <td>
                      {Number(medicine.selling_price).toFixed(2)}
                    </td>
                    <td>
                      <span
                        className={
                          medicine.is_active
                            ? 'medicine-status active'
                            : 'medicine-status inactive'
                        }
                      >
                        {medicine.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>

                    {isAdmin && (
                      <td>
                        <div className="medicine-action-buttons">
                            <button
                                className="edit-medicine-button"
                                onClick={() => {
                                setEditingId(medicine.id)
                                setFormData({
                                    name: medicine.name,
                                    barcode: medicine.barcode || '',
                                    selling_price: medicine.selling_price,
                                })
                                setFormError('')
                                setShowForm(true)
                                }}
                            >
                                Edit
                            </button>

                            <button
                                className={
                                medicine.is_active
                                    ? 'deactivate-medicine-button'
                                    : 'reactivate-medicine-button'
                                }
                                onClick={() => handleToggleMedicineStatus(medicine)}
                            >
                                {medicine.is_active ? 'Deactivate' : 'Reactivate'}
                            </button>
                            </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default Medicines
