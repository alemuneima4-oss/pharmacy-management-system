
import { useEffect, useState } from 'react'
import api from '../services/api'
import {
  Users,
  Search,
  RefreshCw,
  Plus,
  Pencil,
  UserX,
  UserCheck,
  X,
  AlertTriangle,
  CheckCircle,
  KeyRound,
  Lock,
  Unlock,
} from 'lucide-react'

function Employees() {
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const emptyForm = {
    full_name: '',
    username: '',
    password: '',
    role_id: '2',
  }

  const [formData, setFormData] = useState(emptyForm)

  const fetchEmployees = async () => {
    try {
      setError('')
      setLoading(true)

      const response = await api.get('/employees')
      setEmployees(response.data.employees || [])
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load employees.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchEmployees()
  }, [])

  const handleInputChange = (e) => {
    const { name, value } = e.target

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }))
  }

  const openAddForm = () => {
    setEditingId(null)
    setFormData(emptyForm)
    setError('')
    setSuccess('')
    setShowForm(true)
  }

  const openEditForm = (employee) => {
    setEditingId(employee.id)

    setFormData({
      full_name: employee.full_name || '',
      username: employee.username || '',
      password: '',
      role_id: String(
        employee.role_id || (employee.role === 'Pharmacist' ? 3 : 2)
      ),
    })

    setError('')
    setSuccess('')
    setShowForm(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    try {
      setSaving(true)
      setError('')
      setSuccess('')

      if (editingId) {
        await api.put(`/employees/${editingId}`, {
          full_name: formData.full_name.trim(),
          username: formData.username.trim(),
          role_id: Number(formData.role_id),
        })

        setSuccess('Employee updated successfully.')
      } else {
        await api.post('/employees', {
          full_name: formData.full_name.trim(),
          username: formData.username.trim(),
          password: formData.password,
          role_id: Number(formData.role_id),
        })

        setSuccess(
          'Employee created successfully. They must change their password at first login.'
        )
      }

      setShowForm(false)
      setFormData(emptyForm)
      setEditingId(null)

      await fetchEmployees()
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save employee.')
    } finally {
      setSaving(false)
    }
  }

  const deactivateEmployee = async (employee) => {
    const confirmed = window.confirm(
      `Are you sure you want to deactivate ${employee.full_name}?`
    )

    if (!confirmed) return

    try {
      setError('')
      setSuccess('')

      await api.patch(`/employees/${employee.id}/deactivate`)

      setSuccess(`${employee.full_name} has been deactivated.`)
      await fetchEmployees()
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to deactivate employee.'
      )
    }
  }

  const reactivateEmployee = async (employee) => {
    const confirmed = window.confirm(
      `Are you sure you want to reactivate ${employee.full_name}?`
    )

    if (!confirmed) return

    try {
      setError('')
      setSuccess('')

      const response = await api.patch(
        `/employees/${employee.id}/reactivate`
      )

      setSuccess(
        response.data.message ||
        `${employee.full_name} has been reactivated successfully.`
      )

      await fetchEmployees()
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to reactivate employee.'
      )
    }
  }

  const resetPassword = async (employee) => {
    const newPassword = window.prompt(
      `Enter a new temporary password for ${employee.full_name}:`
    )

    if (newPassword === null) return

    if (newPassword.length < 8) {
      setError('Password must contain at least 8 characters.')
      return
    }

    try {
      setError('')
      setSuccess('')

      const response = await api.patch(
        `/employees/${employee.id}/reset-password`,
        { new_password: newPassword }
      )

      setSuccess(response.data.message)
      await fetchEmployees()
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Failed to reset employee password.'
      )
    }
  }

  const unlockEmployee = async (employee) => {
    const confirmed = window.confirm(
      `Are you sure you want to unlock ${employee.full_name}'s account?`
    )

    if (!confirmed) return

    try {
      setError('')
      setSuccess('')

      const response = await api.patch(
        `/employees/${employee.id}/unlock`
      )

      setSuccess(
        response.data.message ||
        `${employee.full_name}'s account has been unlocked.`
      )

      await fetchEmployees()
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to unlock employee account.'
      )
    }
  }

  const filteredEmployees = employees.filter((employee) => {
    const searchValue = search.toLowerCase()

    return (
      employee.full_name?.toLowerCase().includes(searchValue) ||
      employee.username?.toLowerCase().includes(searchValue) ||
      employee.role?.toLowerCase().includes(searchValue)
    )
  })

  const activeCount = employees.filter(
    (employee) => employee.is_active
  ).length

  const inactiveCount = employees.length - activeCount

  const lockedCount = employees.filter(
    (employee) => employee.locked_at
  ).length

  return (
    <div className="employees-page">
      <div className="employees-header">
        <div>
          <h1>Employee Management</h1>
          <p>Manage pharmacy staff accounts and access.</p>
        </div>

        <button className="employee-primary-btn" onClick={openAddForm}>
          <Plus size={18} />
          Add Employee
        </button>
      </div>

      {error && (
        <div className="employee-alert employee-alert-error">
          <AlertTriangle size={18} />
          {error}
        </div>
      )}

      {success && (
        <div className="employee-alert employee-alert-success">
          <CheckCircle size={18} />
          {success}
        </div>
      )}

      <div className="employee-summary">
        <div className="employee-summary-card">
          <Users size={23} />
          <div>
            <span>Total Employees</span>
            <h2>{employees.length}</h2>
          </div>
        </div>

        <div className="employee-summary-card">
          <CheckCircle size={23} />
          <div>
            <span>Active Employees</span>
            <h2>{activeCount}</h2>
          </div>
        </div>

        <div className="employee-summary-card">
          <UserX size={23} />
          <div>
            <span>Inactive Employees</span>
            <h2>{inactiveCount}</h2>
          </div>
        </div>

        <div className="employee-summary-card">
          <Lock size={23} />
          <div>
            <span>Locked Accounts</span>
            <h2>{lockedCount}</h2>
          </div>
        </div>
      </div>

      <div className="employees-panel">
        <div className="employees-toolbar">
          <div className="employee-search">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search by name, username or role..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <button
            className="employee-refresh-btn"
            onClick={fetchEmployees}
            disabled={loading}
          >
            <RefreshCw size={17} />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="employee-empty">
            <RefreshCw size={28} className="employee-spinning" />
            <p>Loading employees...</p>
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div className="employee-empty">
            <Users size={38} />
            <h3>No employees found</h3>
            <p>
              {employees.length === 0
                ? 'There are no employee records to display.'
                : 'No employees match your search.'}
            </p>
          </div>
        ) : (
          <div className="employee-table-wrapper">
            <table className="employee-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Employment Status</th>
                  <th>Login Access</th>
                  <th>Password</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredEmployees.map((employee) => {
                  const isLocked = Boolean(employee.locked_at)

                  return (
                    <tr key={employee.id}>
                      <td>
                        <strong>{employee.full_name}</strong>
                        <small>Employee ID: {employee.id}</small>
                      </td>

                      <td>{employee.username}</td>

                      <td>
                        <span className="employee-role">
                          {employee.role}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`employee-status ${
                            employee.is_active ? 'active' : 'inactive'
                          }`}
                        >
                          {employee.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`employee-status ${
                            isLocked ? 'inactive' : 'active'
                          }`}
                        >
                          {isLocked ? 'Locked' : 'Unlocked'}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`employee-password-status ${
                            employee.must_change_password
                              ? 'required'
                              : 'changed'
                          }`}
                        >
                          {employee.must_change_password
                            ? 'Change required'
                            : 'Updated'}
                        </span>
                      </td>

                      <td>
                        <div className="employee-actions">
                          <button
                            className="employee-edit-btn"
                            title="Edit employee"
                            onClick={() => openEditForm(employee)}
                          >
                            <Pencil size={16} />
                          </button>

                          <button
                            className="employee-edit-btn"
                            title="Reset password"
                            onClick={() => resetPassword(employee)}
                          >
                            <KeyRound size={16} />
                          </button>

                          {isLocked && (
                            <button
                              className="employee-edit-btn"
                              title="Unlock account"
                              onClick={() => unlockEmployee(employee)}
                            >
                              <Unlock size={16} />
                            </button>
                          )}

                          {employee.is_active ? (
                            <button
                              className="employee-deactivate-btn"
                              title="Deactivate employee"
                              onClick={() => deactivateEmployee(employee)}
                            >
                              <UserX size={16} />
                            </button>
                          ) : (
                            <button
                              className="employee-edit-btn"
                              title="Reactivate employee"
                              onClick={() => reactivateEmployee(employee)}
                            >
                              <UserCheck size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showForm && (
        <div className="employee-modal-overlay">
          <div className="employee-modal">
            <div className="employee-modal-header">
              <div>
                <h2>
                  {editingId ? 'Edit Employee' : 'Add New Employee'}
                </h2>
                <p>Enter the employee account information.</p>
              </div>

              <button
                className="employee-close-btn"
                onClick={() => setShowForm(false)}
              >
                <X size={21} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="employee-form-group">
                <label>Full Name</label>
                <input
                  type="text"
                  name="full_name"
                  value={formData.full_name}
                  onChange={handleInputChange}
                  placeholder="Enter full name"
                  required
                />
              </div>

              <div className="employee-form-group">
                <label>Username</label>
                <input
                  type="text"
                  name="username"
                  value={formData.username}
                  onChange={handleInputChange}
                  placeholder="Enter username"
                  required
                />
              </div>

              {!editingId && (
                <div className="employee-form-group">
                  <label>Temporary Password</label>
                  <input
                    type="password"
                    name="password"
                    value={formData.password}
                    onChange={handleInputChange}
                    placeholder="Enter temporary password"
                    minLength={8}
                    required
                  />
                  <small>
                    The employee will be required to change this password
                    at first login.
                  </small>
                </div>
              )}

              <div className="employee-form-group">
                <label>Role</label>
                <select
                  name="role_id"
                  value={formData.role_id}
                  onChange={handleInputChange}
                  required
                >
                  <option value="2">Cashier</option>
                  <option value="3">Pharmacist</option>
                </select>
              </div>

              <div className="employee-form-actions">
                <button
                  type="button"
                  className="employee-cancel-btn"
                  onClick={() => setShowForm(false)}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="employee-primary-btn"
                  disabled={saving}
                >
                  {saving
                    ? 'Saving...'
                    : editingId
                      ? 'Save Changes'
                      : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default Employees
