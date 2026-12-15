
import { useEffect, useState } from 'react'
import api from '../services/api'
import {
  Bell,
  RefreshCw,
  Check,
  AlertTriangle,
  Package,
  Clock,
  Info,
  Search,
  CheckCircle,
  XCircle,
} from 'lucide-react'

function Notifications() {
  const user = JSON.parse(sessionStorage.getItem('user') || '{}')
  const canAccess = ['Admin', 'Pharmacist'].includes(user.role)

  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [markingId, setMarkingId] = useState(null)

  const fetchNotifications = async (showRefresh = false) => {
    try {
      setError('')

      if (showRefresh) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }

      const params = {}

      if (typeFilter !== 'all') {
        params.type = typeFilter
      }

      if (unreadOnly) {
        params.unread_only = 'true'
      }

      const response = await api.get('/notifications', { params })

      setNotifications(response.data.notifications || [])
    } catch (err) {
      setError(
        err.response?.data?.message ||
          'Failed to load notifications.'
      )
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    fetchNotifications()
  }, [typeFilter, unreadOnly])

  const markAsRead = async (id) => {
    try {
      setError('')
      setSuccess('')
      setMarkingId(id)

      const response = await api.patch(`/notifications/${id}/read`)

      setNotifications((previous) =>
        previous.map((notification) =>
          notification.id === id
            ? {
                ...notification,
                is_read: true,
                read_at: response.data.notification.read_at,
              }
            : notification
        )
      )

      setSuccess('Notification marked as read.')
    } catch (err) {
      setError(
        err.response?.data?.message ||
          'Failed to mark notification as read.'
      )
    } finally {
      setMarkingId(null)
    }
  }

  const getNotificationIcon = (type) => {
    switch (type) {
      case 'Low Stock':
        return <Package size={21} />

      case 'Out of Stock':
        return <XCircle size={21} />

      case 'Near Expiry':
        return <Clock size={21} />

      case 'Expired':
        return <AlertTriangle size={21} />

      default:
        return <Info size={21} />
    }
  }

  const getNotificationClass = (type) => {
    switch (type) {
      case 'Low Stock':
        return 'notification-icon-low'

      case 'Out of Stock':
        return 'notification-icon-out'

      case 'Near Expiry':
        return 'notification-icon-near'

      case 'Expired':
        return 'notification-icon-expired'

      default:
        return 'notification-icon-default'
    }
  }

  const filteredNotifications = notifications.filter((notification) => {
    const searchValue = search.toLowerCase()

    return (
      notification.title?.toLowerCase().includes(searchValue) ||
      notification.message?.toLowerCase().includes(searchValue) ||
      notification.notification_type?.toLowerCase().includes(searchValue)
    )
  })

  const unreadCount = notifications.filter(
    (notification) => !notification.is_read
  ).length

  const readCount = notifications.filter(
    (notification) => notification.is_read
  ).length

  if (!canAccess) {
    return (
      <div className="notifications-page">
        <div className="notification-access-denied">
          <Bell size={40} />
          <h2>Access Restricted</h2>
          <p>Only Admin and Pharmacist users can view notifications.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="notifications-page">
      <div className="notifications-header">
        <div>
          <h1>Notifications</h1>
          <p>Monitor stock levels and medicine expiry alerts.</p>
        </div>

        <button
          className="notification-refresh-btn"
          onClick={() => fetchNotifications(true)}
          disabled={refreshing}
        >
          <RefreshCw
            size={17}
            className={refreshing ? 'notification-spinning' : ''}
          />
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="notification-alert notification-alert-error">
          <AlertTriangle size={18} />
          {error}
        </div>
      )}

      {success && (
        <div className="notification-alert notification-alert-success">
          <CheckCircle size={18} />
          {success}
        </div>
      )}

      <div className="notification-summary">
        <div className="notification-summary-card">
          <div className="notification-summary-icon total">
            <Bell size={21} />
          </div>
          <div>
            <span>Total Notifications</span>
            <h2>{notifications.length}</h2>
          </div>
        </div>

        <div className="notification-summary-card">
          <div className="notification-summary-icon unread">
            <AlertTriangle size={21} />
          </div>
          <div>
            <span>Unread</span>
            <h2>{unreadCount}</h2>
          </div>
        </div>

        <div className="notification-summary-card">
          <div className="notification-summary-icon read">
            <Check size={21} />
          </div>
          <div>
            <span>Read</span>
            <h2>{readCount}</h2>
          </div>
        </div>
      </div>

      <div className="notifications-panel">
        <div className="notifications-toolbar">
          <div className="notification-search">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search notifications..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="notification-filters">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="all">All Types</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
              <option value="Near Expiry">Near Expiry</option>
              <option value="Expired">Expired</option>
            </select>

            <label className="notification-unread-filter">
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => setUnreadOnly(e.target.checked)}
              />
              Unread only
            </label>
          </div>
        </div>

        <div className="notifications-list-header">
          <h3>Recent Notifications</h3>
          <span>{filteredNotifications.length} notifications</span>
        </div>

        {loading ? (
          <div className="notification-empty">
            <RefreshCw size={28} className="notification-spinning" />
            <p>Loading notifications...</p>
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="notification-empty">
            <Bell size={38} />
            <h3>No notifications found</h3>
            <p>
              There are no notifications matching your current filters.
            </p>
          </div>
        ) : (
          <div className="notifications-list">
            {filteredNotifications.map((notification) => (
              <div
                key={notification.id}
                className={`notification-item ${
                  notification.is_read ? 'is-read' : 'is-unread'
                }`}
              >
                <div
                  className={`notification-item-icon ${getNotificationClass(
                    notification.notification_type
                  )}`}
                >
                  {getNotificationIcon(notification.notification_type)}
                </div>

                <div className="notification-item-content">
                  <div className="notification-item-heading">
                    <h4>{notification.title}</h4>

                    <span
                      className={`notification-type-badge ${getNotificationClass(
                        notification.notification_type
                      )}`}
                    >
                      {notification.notification_type}
                    </span>
                  </div>

                  <p>{notification.message}</p>

                  <div className="notification-item-footer">
                    <span>
                      {new Date(notification.created_at).toLocaleString()}
                    </span>

                    <span
                      className={`notification-read-label ${
                        notification.is_read ? 'read' : 'unread'
                      }`}
                    >
                      {notification.is_read ? 'Read' : 'Unread'}
                    </span>
                  </div>
                </div>

                {!notification.is_read && (
                  <button
                    className="notification-mark-read"
                    title="Mark as read"
                    onClick={() => markAsRead(notification.id)}
                    disabled={markingId === notification.id}
                  >
                    {markingId === notification.id ? (
                      <RefreshCw
                        size={17}
                        className="notification-spinning"
                      />
                    ) : (
                      <Check size={18} />
                    )}
                    <span>Mark read</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default Notifications
