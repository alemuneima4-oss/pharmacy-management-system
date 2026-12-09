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

  return (
    <div>
      <h1>Held Sales</h1>
      <p>Manage sales that have been reserved and are awaiting completion.</p>
    </div>
  )
}

export default HeldSales