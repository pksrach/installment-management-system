'use client'

import Image from 'next/image'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
} from 'react'
import { signOut, useSession } from 'next-auth/react'
import ConfirmDialog from '@/components/ConfirmDialog'
import ScrollArea from '@/components/ScrollArea'
import { calculateInstallments, CalculationResult } from '@/lib/calculator'
import { formatDecimal } from '@/lib/format-number'
import {
  exportCustomerScheduleToPDF,
  exportCustomerInvoiceToPDF,
  exportInternalAccountingToPDF,
  exportToExcel,
  type ExportPaymentStatus,
} from '@/lib/exporter'
import {
  Smartphone,
  CarFront,
  Monitor,
  Bike,
  ShoppingBag,
  FileSpreadsheet,
  FileText,
  LogOut,
  Plus,
  Copy,
  Save,
  Pencil,
  Trash2,
} from 'lucide-react'

type ItemCategory = {
  id: string
  name: string
  planCount: number
  sortOrder: number
}
type SavedScheduleEntry = {
  id: string
  monthIndex: number
  monthLabel: string
  paymentDate: string | null
  startingBalance: number
  totalPayment: number
  principalPaid: number
  interestPaid: number
  totalMonthCost: number
  endingBalance: number
  isPaid: boolean
  paidAt: string | null
}
type InstallmentPayment = {
  id: string
  scheduleEntryId: string | null
  amount: number
  paymentDate: string
  paymentType: 'INSTALLMENT' | 'PAYOFF'
}
type SavedInstallment = {
  id: string
  itemCategory: string
  itemDescription: string
  fullPrice: number
  downPayment: number
  financedPrincipal: number
  monthlyInterestRate: number
  totalMonths: number
  monthlyPayment: number
  customMonthlyPayment: number | null
  paymentStartDate: string | null
  invoiceIssueDate: string | null
  payerName: string | null
  payerIdCardNumber: string | null
  createdAt: string
  scheduleEntries: SavedScheduleEntry[]
  payments: InstallmentPayment[]
}
type InstallmentSummary = {
  id: string
  itemCategory: string
  itemDescription: string
  fullPrice: number
  totalMonths: number
  monthlyPayment: number
  createdAt: string
  paidCount: number
  remainingCount: number
}
type PendingConfirmation = {
  title: string
  message: string
  confirmLabel: string
  variant: 'primary' | 'danger'
  onCancel: () => void
  onConfirm: () => void
}

const toInstallmentSummary = (
  installment: SavedInstallment
): InstallmentSummary => {
  const paymentEntries = installment.scheduleEntries.filter(
    (entry) => entry.totalPayment > 0
  )
  return {
    id: installment.id,
    itemCategory: installment.itemCategory,
    itemDescription: installment.itemDescription,
    fullPrice: installment.fullPrice,
    totalMonths: installment.totalMonths,
    monthlyPayment: installment.monthlyPayment,
    createdAt: installment.createdAt,
    paidCount: paymentEntries.filter((entry) => entry.isPaid).length,
    remainingCount: paymentEntries.filter((entry) => !entry.isPaid).length,
  }
}

const installmentDetailsCache = new Map<
  string,
  { installment: SavedInstallment; cachedAt: number }
>()
const pendingInstallmentDetailRequests = new Map<
  string,
  Promise<SavedInstallment>
>()
const dashboardCacheDuration = 30_000
const cachedInstallmentSummaries = new Map<
  string,
  {
    summaries: InstallmentSummary[]
    cachedAt: number
  }
>()
const pendingInstallmentSummariesRequests = new Map<
  string,
  Promise<InstallmentSummary[]>
>()
const cachedItemCategories = new Map<
  string,
  { categories: ItemCategory[]; cachedAt: number }
>()
const pendingItemCategoryRequests = new Map<string, Promise<ItemCategory[]>>()

const getInstallmentCacheKey = (cacheScope: string, installmentId: string) =>
  `${cacheScope}:${installmentId}`

const invalidateInstallmentSummariesCache = (cacheScope: string) => {
  cachedInstallmentSummaries.delete(cacheScope)
}

const invalidateItemCategoriesCache = (cacheScope: string) => {
  cachedItemCategories.delete(cacheScope)
}

const fetchItemCategories = async (
  cacheScope: string
): Promise<ItemCategory[]> => {
  const cached = cachedItemCategories.get(cacheScope)
  if (cached && Date.now() - cached.cachedAt < dashboardCacheDuration) {
    return cached.categories
  }
  const pendingRequest = pendingItemCategoryRequests.get(cacheScope)
  if (pendingRequest) return pendingRequest

  const request = (async () => {
    const response = await fetch('/api/item-categories')
    const data: unknown = await response.json()
    if (!response.ok) {
      const errorMessage =
        typeof data === 'object' &&
        data !== null &&
        'error' in data &&
        typeof data.error === 'string'
          ? data.error
          : 'Unable to load categories'
      throw new Error(errorMessage)
    }

    const categories = data as ItemCategory[]
    cachedItemCategories.set(cacheScope, {
      categories,
      cachedAt: Date.now(),
    })
    return categories
  })()
  pendingItemCategoryRequests.set(cacheScope, request)

  try {
    return await request
  } finally {
    if (pendingItemCategoryRequests.get(cacheScope) === request) {
      pendingItemCategoryRequests.delete(cacheScope)
    }
  }
}

const cacheInstallmentDetails = (
  installment: SavedInstallment,
  cacheScope: string
) => {
  const cachedAt = Date.now()
  for (const [cacheKey, cached] of installmentDetailsCache) {
    if (cachedAt - cached.cachedAt >= dashboardCacheDuration) {
      installmentDetailsCache.delete(cacheKey)
    }
  }
  installmentDetailsCache.set(
    getInstallmentCacheKey(cacheScope, installment.id),
    {
      installment,
      cachedAt,
    }
  )
}

const fetchInstallmentDetails = async (
  installmentId: string,
  cacheScope: string
): Promise<SavedInstallment> => {
  const cacheKey = getInstallmentCacheKey(cacheScope, installmentId)
  const cached = installmentDetailsCache.get(cacheKey)
  if (cached && Date.now() - cached.cachedAt < dashboardCacheDuration) {
    return cached.installment
  }
  installmentDetailsCache.delete(cacheKey)

  const pendingRequest = pendingInstallmentDetailRequests.get(cacheKey)
  if (pendingRequest) return pendingRequest

  const request = (async () => {
    const response = await fetch(
      `/api/installments/${encodeURIComponent(installmentId)}`
    )
    const responseData: unknown = await response.json()
    if (!response.ok) {
      const errorMessage =
        typeof responseData === 'object' &&
        responseData !== null &&
        'error' in responseData &&
        typeof responseData.error === 'string'
          ? responseData.error
          : 'Unable to load installment details'
      throw new Error(errorMessage)
    }

    const installment = responseData as SavedInstallment
    cacheInstallmentDetails(installment, cacheScope)
    return installment
  })()
  const trackedRequest = request.finally(() => {
    if (pendingInstallmentDetailRequests.get(cacheKey) === trackedRequest) {
      pendingInstallmentDetailRequests.delete(cacheKey)
    }
  })
  pendingInstallmentDetailRequests.set(cacheKey, trackedRequest)
  return trackedRequest
}

const fetchInstallmentSummaries = async (
  cacheScope: string
): Promise<InstallmentSummary[]> => {
  const cached = cachedInstallmentSummaries.get(cacheScope)
  if (cached && Date.now() - cached.cachedAt < dashboardCacheDuration) {
    return cached.summaries
  }
  const pendingRequest = pendingInstallmentSummariesRequests.get(cacheScope)
  if (pendingRequest) {
    return pendingRequest
  }

  const request = (async () => {
    const response = await fetch('/api/installments')
    const data: unknown = await response.json()
    if (!response.ok) {
      const errorMessage =
        typeof data === 'object' &&
        data !== null &&
        'error' in data &&
        typeof data.error === 'string'
          ? data.error
          : 'Unable to load installments'
      throw new Error(errorMessage)
    }
    const summaries = data as InstallmentSummary[]
    cachedInstallmentSummaries.set(cacheScope, {
      summaries,
      cachedAt: Date.now(),
    })
    return summaries
  })()
  pendingInstallmentSummariesRequests.set(cacheScope, request)

  try {
    return await request
  } finally {
    if (pendingInstallmentSummariesRequests.get(cacheScope) === request) {
      pendingInstallmentSummariesRequests.delete(cacheScope)
    }
  }
}

const categoryIcons = {
  Phone: Smartphone,
  Computer: Monitor,
  Vehicle: CarFront,
  Motorcycle: Bike,
  Bike,
  Other: ShoppingBag,
}
const selectedInstallmentStorageKey =
  'installment-management-system:selected-installment'

const getLocalDateString = () => {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default function DashboardPage() {
  const { data: session } = useSession()
  const cacheScope = session?.user?.id ?? 'anonymous'
  const lastClickedInput = useRef<HTMLInputElement | null>(null)
  const selectionIsActive = useRef(false)
  const draggedCategoryId = useRef<string | null>(null)
  const [categories, setCategories] = useState<ItemCategory[]>([])
  const [savedInstallments, setSavedInstallments] = useState<
    InstallmentSummary[]
  >([])
  const [selectedInstallmentId, setSelectedInstallmentId] = useState<
    string | null
  >(null)
  const [selectedInstallment, setSelectedInstallment] =
    useState<SavedInstallment | null>(null)
  const [isLoadingSelectedInstallment, setIsLoadingSelectedInstallment] =
    useState(false)
  const [selectedInstallmentError, setSelectedInstallmentError] = useState('')
  const selectionRequestId = useRef(0)
  const [copyingInstallmentId, setCopyingInstallmentId] = useState<
    string | null
  >(null)
  const [installmentsLoading, setInstallmentsLoading] = useState(true)
  const [installmentsError, setInstallmentsError] = useState('')
  const [installmentActionMessage, setInstallmentActionMessage] = useState('')
  const [installmentActionError, setInstallmentActionError] = useState(false)
  const [deletingInstallmentId, setDeletingInstallmentId] = useState<
    string | null
  >(null)
  const [categoryToAdd, setCategoryToAdd] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [categoryMessage, setCategoryMessage] = useState('')
  const [categoryLoading, setCategoryLoading] = useState(true)
  const [dragOverCategoryId, setDragOverCategoryId] = useState<string | null>(
    null
  )
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null
  )
  const [editedCategoryName, setEditedCategoryName] = useState('')
  const [busyCategoryId, setBusyCategoryId] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(
    null
  )
  const [saveMessage, setSaveMessage] = useState('')
  const [saveError, setSaveError] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [paymentDate, setPaymentDate] = useState(getLocalDateString())
  const [paymentMessage, setPaymentMessage] = useState('')
  const [paymentError, setPaymentError] = useState(false)
  const [isRecordingPayment, setIsRecordingPayment] = useState(false)
  const [savingScheduleDateEntryId, setSavingScheduleDateEntryId] = useState<
    string | null
  >(null)
  const [scheduleDateDrafts, setScheduleDateDrafts] = useState<
    Record<string, string>
  >({})

  const handleInputClick = (event: MouseEvent<HTMLDivElement>) => {
    const input = event.target
    if (!(input instanceof HTMLInputElement)) return

    if (lastClickedInput.current === input && selectionIsActive.current) {
      selectionIsActive.current = false
      return
    }

    input.select()
    lastClickedInput.current = input
    selectionIsActive.current = true
  }

  const handleInputBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement) {
      lastClickedInput.current = null
      selectionIsActive.current = false
    }
  }

  // Inputs
  const [itemCategory, setItemCategory] = useState<string>('Phone')
  const [itemDescription, setItemDescription] = useState<string>('')
  const [fullPrice, setFullPrice] = useState<number>(0)
  const [downPayment, setDownPayment] = useState<number>(0)
  const [monthlyInterestRate, setMonthlyInterestRate] = useState<number>(3) // 3%
  const [totalMonths, setTotalMonths] = useState<number>(1)
  const [customMonthlyPayment, setCustomMonthlyPayment] = useState<string>('')
  const [paymentStartDate, setPaymentStartDate] = useState<string>('')
  const [invoiceIssueDate, setInvoiceIssueDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  )
  const [payerName, setPayerName] = useState<string>('')
  const [payerIdCardNumber, setPayerIdCardNumber] = useState<string>('')

  const selectInstallment = useCallback(
    async (installmentOrId: SavedInstallment | string) => {
      const requestId = ++selectionRequestId.current
      setIsLoadingSelectedInstallment(true)
      setSelectedInstallmentError('')
      try {
        const installment =
          typeof installmentOrId === 'string'
            ? await fetchInstallmentDetails(installmentOrId, cacheScope)
            : installmentOrId
        if (requestId !== selectionRequestId.current) return

        cacheInstallmentDetails(installment, cacheScope)
        setSelectedInstallmentId(installment.id)
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(
            selectedInstallmentStorageKey,
            installment.id
          )
        }
        setSelectedInstallment(installment)
        setScheduleDateDrafts({})
        setItemCategory(installment.itemCategory)
        setItemDescription(installment.itemDescription)
        setFullPrice(installment.fullPrice)
        setDownPayment(installment.downPayment)
        setMonthlyInterestRate(
          Number((installment.monthlyInterestRate * 100).toFixed(1))
        )
        setTotalMonths(installment.totalMonths)
        setCustomMonthlyPayment(
          installment.customMonthlyPayment?.toString() ?? ''
        )
        setPaymentStartDate(installment.paymentStartDate?.slice(0, 10) ?? '')
        setInvoiceIssueDate(installment.invoiceIssueDate?.slice(0, 10) ?? '')
        setPayerName(installment.payerName ?? '')
        setPayerIdCardNumber(installment.payerIdCardNumber ?? '')
        setPaymentDate(getLocalDateString())
        setPaymentMessage('')
        setPaymentError(false)
        setSaveMessage('')
        setSaveError(false)
      } catch (error) {
        if (requestId === selectionRequestId.current) {
          setSelectedInstallmentError(
            error instanceof Error
              ? error.message
              : 'Unable to load installment details'
          )
        }
      } finally {
        if (requestId === selectionRequestId.current) {
          setIsLoadingSelectedInstallment(false)
        }
      }
    },
    [cacheScope]
  )

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const data = await fetchItemCategories(cacheScope)
        setCategories(data)
        setItemCategory((current) =>
          data.some((category) => category.name === current)
            ? current
            : (data[0]?.name ?? '')
        )
      } catch (error) {
        setCategoryError(
          error instanceof Error ? error.message : 'Unable to load categories'
        )
      } finally {
        setCategoryLoading(false)
      }
    }

    void loadCategories()
  }, [cacheScope])

  useEffect(() => {
    const loadInstallments = async () => {
      try {
        const installmentSummaries = await fetchInstallmentSummaries(cacheScope)
        setSavedInstallments(installmentSummaries)
        const rememberedId = window.localStorage.getItem(
          selectedInstallmentStorageKey
        )
        const rememberedInstallment = installmentSummaries.find(
          (installment) => installment.id === rememberedId
        )
        if (rememberedInstallment) {
          void selectInstallment(rememberedInstallment.id)
        } else if (rememberedId) {
          window.localStorage.removeItem(selectedInstallmentStorageKey)
        }
      } catch (error) {
        setInstallmentsError(
          error instanceof Error ? error.message : 'Unable to load installments'
        )
      } finally {
        setInstallmentsLoading(false)
      }
    }

    void loadInstallments()
  }, [cacheScope, selectInstallment])

  const reorderCategories = async (targetId: string) => {
    const sourceId = draggedCategoryId.current
    const sourceIndex = categories.findIndex(
      (category) => category.id === sourceId
    )
    const targetIndex = categories.findIndex(
      (category) => category.id === targetId
    )
    if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) {
      return
    }

    const previousCategories = categories
    const reordered = [...categories]
    const [draggedCategory] = reordered.splice(sourceIndex, 1)
    reordered.splice(targetIndex, 0, draggedCategory)
    const orderedCategories = reordered.map((category, sortOrder) => ({
      ...category,
      sortOrder,
    }))

    setCategories(orderedCategories)
    setCategoryError('')
    setCategoryMessage('')
    try {
      const response = await fetch('/api/item-categories/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryIds: orderedCategories.map((category) => category.id),
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Unable to save category order')
      }
      invalidateItemCategoriesCache(cacheScope)
      setCategoryMessage('Category order saved.')
    } catch (error) {
      setCategories(previousCategories)
      setCategoryError(
        error instanceof Error ? error.message : 'Unable to save category order'
      )
    } finally {
      draggedCategoryId.current = null
      setDragOverCategoryId(null)
    }
  }

  const activeCategory = itemCategory

  // Calculation state
  const calculation: CalculationResult = calculateInstallments(
    fullPrice,
    downPayment,
    monthlyInterestRate / 100,
    totalMonths,
    customMonthlyPayment ? parseFloat(customMonthlyPayment) : undefined,
    paymentStartDate
  )

  const savedSchedule = selectedInstallment?.scheduleEntries ?? []
  const outstandingPrincipal =
    Math.round(
      (savedSchedule
        .filter((entry) => !entry.isPaid)
        .reduce((total, entry) => total + entry.principalPaid, 0) +
        Number.EPSILON) *
        100
    ) / 100
  const hasRecordedPayments = (selectedInstallment?.payments.length ?? 0) > 0
  const hasInstallmentChanges = selectedInstallment
    ? itemCategory !== selectedInstallment.itemCategory ||
      itemDescription !== selectedInstallment.itemDescription ||
      fullPrice !== selectedInstallment.fullPrice ||
      downPayment !== selectedInstallment.downPayment ||
      monthlyInterestRate !==
        Number((selectedInstallment.monthlyInterestRate * 100).toFixed(1)) ||
      totalMonths !== selectedInstallment.totalMonths ||
      (customMonthlyPayment.trim() ? Number(customMonthlyPayment) : null) !==
        selectedInstallment.customMonthlyPayment ||
      paymentStartDate !==
        (selectedInstallment.paymentStartDate?.slice(0, 10) ?? '') ||
      invoiceIssueDate !==
        (selectedInstallment.invoiceIssueDate?.slice(0, 10) ?? '') ||
      payerName !== (selectedInstallment.payerName ?? '') ||
      payerIdCardNumber !== (selectedInstallment.payerIdCardNumber ?? '')
    : false
  const scheduledTotals = savedSchedule.reduce(
    (totals, entry) => ({
      payment: totals.payment + entry.totalPayment,
      principal: totals.principal + entry.principalPaid,
      interest: totals.interest + entry.interestPaid,
    }),
    { payment: 0, principal: 0, interest: 0 }
  )

  const paymentStatus = (entry: SavedScheduleEntry) => {
    if (entry.totalPayment <= 0) return 'No payment due'
    if (!entry.isPaid) return 'Unpaid'
    const recordedPayment = selectedInstallment?.payments.find(
      (payment) => payment.scheduleEntryId === entry.id
    )
    if (recordedPayment) {
      return `Paid ${recordedPayment.paymentDate.slice(0, 10)}`
    }
    const payoff = selectedInstallment?.payments.find(
      (payment) => payment.paymentType === 'PAYOFF'
    )
    if (payoff) return `Settled ${payoff.paymentDate.slice(0, 10)}`
    const paidDate = entry.paidAt?.slice(0, 10) ?? ''
    return entry.monthIndex === 0
      ? `Down payment paid ${paidDate}`
      : `Paid ${paidDate}`
  }
  const scheduleDateValue = (entry: SavedScheduleEntry) =>
    scheduleDateDrafts[entry.id] ?? entry.paymentDate?.slice(0, 10) ?? ''

  const exportPaymentStatuses: ExportPaymentStatus[] = selectedInstallment
    ? savedSchedule.map((entry) => ({
        isPaid: entry.isPaid,
        paymentDate: entry.paymentDate?.slice(0, 10) ?? '',
      }))
    : calculation.mainSchedule.map(() => ({ isPaid: false }))

  const startNewInstallment = () => {
    selectionRequestId.current += 1
    setSelectedInstallmentId(null)
    setSelectedInstallment(null)
    setIsLoadingSelectedInstallment(false)
    setSelectedInstallmentError('')
    window.localStorage.removeItem(selectedInstallmentStorageKey)
    setScheduleDateDrafts({})
    setItemCategory(
      categories.find((category) => category.name === 'Phone')?.name ??
        categories[0]?.name ??
        ''
    )
    setPaymentDate(getLocalDateString())
    setItemDescription('')
    setFullPrice(0)
    setDownPayment(0)
    setMonthlyInterestRate(3)
    setTotalMonths(1)
    setCustomMonthlyPayment('')
    setPaymentStartDate('')
    setInvoiceIssueDate(new Date().toISOString().slice(0, 10))
    setPayerName('')
    setPayerIdCardNumber('')
    setPaymentMessage('')
    setPaymentError(false)
    setSaveMessage('')
    setSaveError(false)
  }

  const startNewInstallmentFromHeader = () => {
    startNewInstallment()
    document
      .getElementById('installment-form')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const copyInstallmentToNewDraft = async (installment: InstallmentSummary) => {
    setCopyingInstallmentId(installment.id)
    setInstallmentActionMessage('')
    setInstallmentActionError(false)
    try {
      const details = await fetchInstallmentDetails(installment.id, cacheScope)
      startNewInstallment()
      setItemCategory(details.itemCategory)
      setItemDescription(details.itemDescription)
      setFullPrice(details.fullPrice)
      setDownPayment(details.downPayment)
      setMonthlyInterestRate(
        Number((details.monthlyInterestRate * 100).toFixed(1))
      )
      setTotalMonths(details.totalMonths)
      setCustomMonthlyPayment(details.customMonthlyPayment?.toString() ?? '')
      setPaymentStartDate(details.paymentStartDate?.slice(0, 10) ?? '')
      setInvoiceIssueDate(details.invoiceIssueDate?.slice(0, 10) ?? '')
      setPayerName(details.payerName ?? '')
      setPayerIdCardNumber(details.payerIdCardNumber ?? '')
      setSaveMessage(
        'Copied installment details to a new draft. Payment history was not copied.'
      )
      document
        .getElementById('installment-form')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch (error) {
      setInstallmentActionError(true)
      setInstallmentActionMessage(
        error instanceof Error
          ? error.message
          : 'Unable to load installment details'
      )
    } finally {
      setCopyingInstallmentId(null)
    }
  }

  const performInstallmentDelete = async (installment: InstallmentSummary) => {
    setDeletingInstallmentId(installment.id)
    setInstallmentActionMessage('')
    setInstallmentActionError(false)
    try {
      const response = await fetch(
        `/api/installments/${encodeURIComponent(installment.id)}`,
        { method: 'DELETE' }
      )
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Unable to delete installment')
      }

      invalidateInstallmentSummariesCache(cacheScope)
      invalidateItemCategoriesCache(cacheScope)
      setSavedInstallments((current) =>
        current.filter((item) => item.id !== installment.id)
      )
      installmentDetailsCache.delete(
        getInstallmentCacheKey(cacheScope, installment.id)
      )
      setCategories((current) =>
        current.map((category) =>
          category.name === installment.itemCategory
            ? { ...category, planCount: Math.max(0, category.planCount - 1) }
            : category
        )
      )
      if (selectedInstallmentId === installment.id) {
        startNewInstallment()
      }
      setInstallmentActionMessage(
        'Installment and its payment history deleted.'
      )
    } catch (error) {
      setInstallmentActionError(true)
      setInstallmentActionMessage(
        error instanceof Error ? error.message : 'Unable to delete installment'
      )
    } finally {
      setDeletingInstallmentId(null)
    }
  }

  const confirmInstallmentDelete = (installment: InstallmentSummary) => {
    setConfirmation({
      title: 'Delete installment?',
      message: `Permanently delete "${installment.itemDescription}", its schedule, and all recorded payment history? This cannot be undone.`,
      confirmLabel: 'Delete installment',
      variant: 'danger',
      onCancel: () =>
        setInstallmentActionMessage('Installment deletion canceled.'),
      onConfirm: () => {
        void performInstallmentDelete(installment)
      },
    })
  }

  const recordPayment = async (
    paymentType: InstallmentPayment['paymentType'],
    scheduleEntryId?: string
  ) => {
    if (!selectedInstallmentId || isLoadingSelectedInstallment) return

    const recordedPaymentDate =
      paymentType === 'INSTALLMENT' ? getLocalDateString() : paymentDate
    if (!recordedPaymentDate) return

    setIsRecordingPayment(true)
    setPaymentDate(recordedPaymentDate)
    setPaymentMessage('')
    setPaymentError(false)
    try {
      const response = await fetch(
        `/api/installments/${encodeURIComponent(selectedInstallmentId)}/payments`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paymentType,
            paymentDate: recordedPaymentDate,
            ...(scheduleEntryId ? { scheduleEntryId } : {}),
          }),
        }
      )
      const responseData: unknown = await response.json()
      if (!response.ok) {
        const errorMessage =
          typeof responseData === 'object' &&
          responseData !== null &&
          'error' in responseData &&
          typeof responseData.error === 'string'
            ? responseData.error
            : 'Unable to record payment'
        throw new Error(errorMessage)
      }

      const data = responseData as SavedInstallment
      invalidateInstallmentSummariesCache(cacheScope)
      setSavedInstallments((current) =>
        current.map((installment) =>
          installment.id === data.id ? toInstallmentSummary(data) : installment
        )
      )
      void selectInstallment(data)
      setPaymentMessage(
        paymentType === 'PAYOFF'
          ? 'Full payoff recorded. Remaining schedule entries are settled.'
          : 'Installment payment recorded.'
      )
    } catch (error) {
      setPaymentError(true)
      setPaymentMessage(
        error instanceof Error ? error.message : 'Unable to record payment'
      )
    } finally {
      setIsRecordingPayment(false)
    }
  }

  const saveSchedulePaymentDate = async (
    entryId: string,
    paymentDateValue: string
  ) => {
    if (
      !selectedInstallmentId ||
      !selectedInstallment ||
      isLoadingSelectedInstallment
    ) {
      return
    }
    const entry = selectedInstallment.scheduleEntries.find(
      (scheduleEntry) => scheduleEntry.id === entryId
    )
    if (
      !entry ||
      (entry.paymentDate?.slice(0, 10) ?? '') === paymentDateValue
    ) {
      return
    }

    const installmentId = selectedInstallmentId
    const paymentDate = paymentDateValue || null
    const updateScheduleDate = (date: string | null) => {
      setSelectedInstallment((current) =>
        current?.id === installmentId
          ? {
              ...current,
              scheduleEntries: current.scheduleEntries.map((scheduleEntry) =>
                scheduleEntry.id === entryId
                  ? { ...scheduleEntry, paymentDate: date }
                  : scheduleEntry
              ),
            }
          : current
      )
    }

    setSavingScheduleDateEntryId(entryId)
    setPaymentMessage('')
    setPaymentError(false)
    updateScheduleDate(paymentDate)
    try {
      const response = await fetch(
        `/api/installments/${encodeURIComponent(installmentId)}/schedule/${encodeURIComponent(entryId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentDate }),
        }
      )
      const responseData: unknown = await response.json()
      if (!response.ok) {
        const errorMessage =
          typeof responseData === 'object' &&
          responseData !== null &&
          'error' in responseData &&
          typeof responseData.error === 'string'
            ? responseData.error
            : 'Unable to update payment date'
        throw new Error(errorMessage)
      }

      const data = responseData as SavedInstallment
      cacheInstallmentDetails(data, cacheScope)
      setSelectedInstallment(data)
      setScheduleDateDrafts((current) => {
        const remaining = { ...current }
        delete remaining[entryId]
        return remaining
      })
      setPaymentMessage('Scheduled payment date updated.')
    } catch (error) {
      updateScheduleDate(entry.paymentDate?.slice(0, 10) ?? null)
      setPaymentError(true)
      setPaymentMessage(
        error instanceof Error ? error.message : 'Unable to update payment date'
      )
    } finally {
      setSavingScheduleDateEntryId(null)
    }
  }

  const confirmPayoff = () => {
    if (
      !selectedInstallment ||
      isLoadingSelectedInstallment ||
      outstandingPrincipal <= 0
    ) {
      return
    }

    setConfirmation({
      title: 'Confirm full payoff',
      message: `Record a payoff of $${formatDecimal(outstandingPrincipal)} for the outstanding principal? Future interest will be waived and all remaining schedule entries will be settled.`,
      confirmLabel: 'Record payoff',
      variant: 'primary',
      onCancel: () => setPaymentMessage('Full payoff canceled.'),
      onConfirm: () => {
        void recordPayment('PAYOFF')
      },
    })
  }

  const addCategory = async () => {
    setCategoryError('')
    setCategoryMessage('')
    try {
      const response = await fetch('/api/item-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: categoryToAdd }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Unable to add category')
      }
      invalidateItemCategoriesCache(cacheScope)
      setCategories((current) =>
        [...current, data].sort((a, b) => a.sortOrder - b.sortOrder)
      )
      setItemCategory(data.name)
      setCategoryToAdd('')
    } catch (error) {
      setCategoryError(
        error instanceof Error ? error.message : 'Unable to add category'
      )
    }
  }

  const startEditingCategory = (category: ItemCategory) => {
    setCategoryError('')
    setCategoryMessage('')
    setEditingCategoryId(category.id)
    setEditedCategoryName(category.name)
  }

  const saveCategoryUpdate = async (category: ItemCategory, name: string) => {
    setBusyCategoryId(category.id)
    setCategoryError('')
    setCategoryMessage('')
    try {
      const response = await fetch(
        `/api/item-categories/${encodeURIComponent(category.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        }
      )
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Unable to update category')
      }

      invalidateInstallmentSummariesCache(cacheScope)
      invalidateItemCategoriesCache(cacheScope)
      setCategories((current) =>
        current.map((item) =>
          item.id === category.id
            ? {
                ...item,
                name: data.name,
                planCount: data.updatedPlanCount,
              }
            : item
        )
      )
      setSavedInstallments((current) =>
        current.map((installment) =>
          installment.itemCategory === category.name
            ? { ...installment, itemCategory: data.name }
            : installment
        )
      )
      for (const [cacheKey, cached] of installmentDetailsCache) {
        if (!cacheKey.startsWith(`${cacheScope}:`)) continue
        if (cached.installment.itemCategory === category.name) {
          cacheInstallmentDetails(
            { ...cached.installment, itemCategory: data.name },
            cacheScope
          )
        }
      }
      setSelectedInstallment((current) =>
        current?.itemCategory === category.name
          ? { ...current, itemCategory: data.name }
          : current
      )
      setItemCategory((current) =>
        current === category.name ? data.name : current
      )
      setCategoryMessage(
        data.updatedPlanCount > 0
          ? `Category updated. ${data.updatedPlanCount} saved installment plan(s) were updated too.`
          : 'Category updated.'
      )
      setEditingCategoryId(null)
    } catch (error) {
      setCategoryError(
        error instanceof Error ? error.message : 'Unable to update category'
      )
    } finally {
      setBusyCategoryId(null)
    }
  }

  const updateCategory = (category: ItemCategory) => {
    const name = editedCategoryName.trim()
    if (name === category.name) {
      setEditingCategoryId(null)
      setCategoryMessage('No category changes to save.')
      return
    }

    setConfirmation({
      title: 'Confirm category update',
      message: `Save "${category.name}" as "${name}"? ${category.planCount} existing installment plan(s) will also be updated.`,
      confirmLabel: 'Save changes',
      variant: 'primary',
      onCancel: () => setCategoryMessage('Category update canceled.'),
      onConfirm: () => {
        void saveCategoryUpdate(category, name)
      },
    })
  }

  const performCategoryDelete = async (
    category: ItemCategory,
    confirmUsed: boolean
  ) => {
    setBusyCategoryId(category.id)
    setCategoryError('')
    setCategoryMessage('')
    try {
      const url = `/api/item-categories/${encodeURIComponent(category.id)}`
      const response = await fetch(
        confirmUsed ? `${url}?confirmUsed=true` : url,
        { method: 'DELETE' }
      )
      const data = await response.json()

      if (response.status === 409 && data.confirmationRequired) {
        setConfirmation({
          title: 'Category is in use',
          message: `${data.error} Existing installment plans will keep "${category.name}" as their saved category.`,
          confirmLabel: 'Delete category',
          variant: 'danger',
          onCancel: () => setCategoryMessage('Category deletion canceled.'),
          onConfirm: () => {
            void performCategoryDelete(category, true)
          },
        })
        return
      }

      if (!response.ok) {
        throw new Error(data.error || 'Unable to delete category')
      }

      invalidateItemCategoriesCache(cacheScope)
      const remainingCategories = categories.filter(
        (item) => item.id !== category.id
      )
      setCategories(remainingCategories)
      setItemCategory((current) =>
        current === category.name
          ? (remainingCategories[0]?.name ?? '')
          : current
      )
      setCategoryMessage(
        data.planCount > 0
          ? `Category deleted. ${data.planCount} existing plan(s) still show "${category.name}" in saved history.`
          : 'Category deleted.'
      )
    } catch (error) {
      setCategoryError(
        error instanceof Error ? error.message : 'Unable to delete category'
      )
    } finally {
      setBusyCategoryId(null)
    }
  }

  const deleteCategory = (category: ItemCategory) => {
    const message =
      category.planCount > 0
        ? `This category is used by ${category.planCount} installment plan(s). Existing plans will keep "${category.name}" as their saved category.`
        : `Delete the "${category.name}" category?`

    setConfirmation({
      title: 'Confirm category deletion',
      message,
      confirmLabel: 'Delete category',
      variant: 'danger',
      onCancel: () => setCategoryMessage('Category deletion canceled.'),
      onConfirm: () => {
        void performCategoryDelete(category, category.planCount > 0)
      },
    })
  }

  const saveInstallment = async () => {
    if (isLoadingSelectedInstallment) return
    const editingInstallmentId = selectedInstallmentId
    const previousCategory = selectedInstallment?.itemCategory
    setIsSaving(true)
    setSaveMessage('')
    setSaveError(false)
    try {
      const response = await fetch(
        editingInstallmentId
          ? `/api/installments/${encodeURIComponent(editingInstallmentId)}`
          : '/api/installments',
        {
          method: editingInstallmentId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemCategory,
            itemDescription,
            fullPrice,
            downPayment,
            monthlyInterestRate,
            totalMonths,
            customMonthlyPayment: customMonthlyPayment
              ? parseFloat(customMonthlyPayment)
              : null,
            paymentStartDate: paymentStartDate || null,
            invoiceIssueDate: invoiceIssueDate || null,
            payerName,
            payerIdCardNumber,
          }),
        }
      )
      const responseData: unknown = await response.json()
      if (!response.ok) {
        const errorMessage =
          typeof responseData === 'object' &&
          responseData !== null &&
          'error' in responseData &&
          typeof responseData.error === 'string'
            ? responseData.error
            : `Unable to ${editingInstallmentId ? 'update' : 'create'} installment`
        throw new Error(errorMessage)
      }
      const data = responseData as SavedInstallment

      invalidateInstallmentSummariesCache(cacheScope)
      invalidateItemCategoriesCache(cacheScope)
      setSavedInstallments((current) =>
        [
          toInstallmentSummary(data),
          ...current.filter((installment) => installment.id !== data.id),
        ]
          .slice()
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      )
      if (!editingInstallmentId || previousCategory !== data.itemCategory) {
        setCategories((current) =>
          current.map((category) => {
            if (category.name === previousCategory) {
              return {
                ...category,
                planCount: Math.max(0, category.planCount - 1),
              }
            }
            if (category.name === data.itemCategory) {
              return { ...category, planCount: category.planCount + 1 }
            }
            return category
          })
        )
      }
      void selectInstallment(data)
      setSaveMessage(
        editingInstallmentId
          ? 'Installment updated.'
          : 'Installment created and saved.'
      )
    } catch (error) {
      setSaveError(true)
      setSaveMessage(
        error instanceof Error ? error.message : 'Unable to save installment'
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 px-2 py-4 text-slate-100 sm:p-4 md:p-8">
      {/* Header Bar */}
      <header className="sticky top-0 z-40 mx-auto flex w-full max-w-7xl flex-col items-stretch justify-between gap-4 border-b border-slate-800 bg-slate-900/95 py-3 backdrop-blur md:flex-row md:items-center">
        <div className="min-w-0 md:w-auto">
          <h1 className="flex min-w-0 items-center gap-2 text-xl font-bold leading-tight text-white sm:text-2xl">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/10">
              <Image
                src="/logo.ico"
                alt="Installment Management System logo"
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
            </span>
            <span className="min-w-0">Installment Payment System</span>
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-400 sm:text-sm">
            Manage installment plans, payments, and schedules.
          </p>
        </div>

        <div className="flex w-full flex-row items-center gap-2 sm:w-auto sm:gap-3 max-[350px]:flex-col">
          <button
            type="button"
            onClick={startNewInstallmentFromHeader}
            disabled={copyingInstallmentId !== null}
            className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-2.5 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-950/30 transition hover:from-blue-500 hover:to-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-60 max-[350px]:w-full max-[350px]:flex-none sm:w-auto sm:flex-none sm:px-4 sm:text-sm"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/15">
              <Plus className="h-4 w-4" />
            </span>
            New Installment
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 p-2 max-[350px]:w-full max-[350px]:flex-none sm:w-auto sm:flex-none sm:gap-4 sm:px-4">
            <Image
              src={
                session?.user?.image ||
                'https://api.dicebear.com/7.x/bottts/svg?seed=user'
              }
              alt="Profile"
              width={36}
              height={36}
              unoptimized
              className="h-8 w-8 shrink-0 rounded-full border border-blue-500 sm:h-9 sm:w-9"
            />
            <div className="min-w-0 flex-1 text-[10px] leading-tight sm:text-xs">
              <p className="truncate font-semibold text-white">
                {session?.user?.name || 'Store Admin'}
              </p>
              <p className="truncate text-slate-400">{session?.user?.email}</p>
            </div>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: '/login' })}
              aria-label="Sign out"
              className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-700 hover:text-red-400 sm:p-2"
              title="Sign Out"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <section className="max-w-7xl mx-auto mt-6 rounded-2xl border border-slate-700 bg-slate-800 px-3 py-5 shadow-xl sm:p-5">
        <div className="mb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Installments</h2>
            <p className="text-xs text-slate-400">
              Select a saved installment to view its details and schedules.
            </p>
          </div>
        </div>
        {installmentsLoading && (
          <p className="text-sm text-slate-400">Loading installments...</p>
        )}
        {installmentsError && (
          <p role="alert" className="mb-3 text-sm text-red-400">
            {installmentsError}
          </p>
        )}
        {isLoadingSelectedInstallment && (
          <p role="status" className="mb-3 text-sm text-blue-300">
            Loading selected installment details...
          </p>
        )}
        {selectedInstallmentError && (
          <p role="alert" className="mb-3 text-sm text-red-400">
            {selectedInstallmentError}
          </p>
        )}
        {installmentActionMessage && (
          <p
            role={installmentActionError ? 'alert' : 'status'}
            className={`mb-3 text-sm ${installmentActionError ? 'text-red-400' : 'text-emerald-400'}`}
          >
            {installmentActionMessage}
          </p>
        )}
        {!installmentsLoading && savedInstallments.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-700 p-4 text-sm text-slate-400">
            No saved installments yet. Complete the form below and create one.
          </p>
        )}
        {savedInstallments.length > 0 && (
          <ScrollArea
            ariaLabel="saved installment cards"
            className="grid max-h-96 grid-cols-1 gap-3 overflow-y-auto overscroll-contain pr-2 sm:grid-cols-2 xl:grid-cols-3"
          >
            {savedInstallments.map((installment) => {
              const paymentCount =
                installment.paidCount + installment.remainingCount
              const paymentProgress = paymentCount
                ? (installment.paidCount / paymentCount) * 100
                : 0

              return (
                <article
                  key={installment.id}
                  className={`rounded-xl border px-3 py-4 transition sm:p-4 ${
                    selectedInstallmentId === installment.id
                      ? 'border-blue-500 bg-blue-600/10'
                      : 'border-slate-700 bg-slate-900/50 hover:border-slate-500'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedInstallmentId !== installment.id) {
                        void selectInstallment(installment.id)
                      }
                    }}
                    disabled={
                      isLoadingSelectedInstallment ||
                      copyingInstallmentId !== null ||
                      deletingInstallmentId !== null
                    }
                    className="w-full text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-slate-700 px-2.5 py-1 text-[10px] font-semibold text-slate-200">
                        {installment.itemCategory}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {installment.createdAt.slice(0, 10)}
                      </span>
                    </div>
                    <p className="mt-3 truncate text-sm font-semibold text-white">
                      {installment.itemDescription}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                      <span>${formatDecimal(installment.fullPrice)}</span>
                      <span>{installment.totalMonths} months</span>
                      <span>
                        ${formatDecimal(installment.monthlyPayment)} / mo
                      </span>
                    </div>
                    <div className="mt-3 space-y-1.5">
                      <div className="flex justify-between gap-2 text-[10px] font-medium">
                        <span className="text-emerald-400">
                          Paid: {installment.paidCount}
                        </span>
                        <span className="text-amber-400">
                          Remaining: {installment.remainingCount}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-700">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${paymentProgress}%` }}
                        />
                      </div>
                    </div>
                  </button>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void copyInstallmentToNewDraft(installment)
                      }
                      disabled={
                        isLoadingSelectedInstallment ||
                        copyingInstallmentId !== null ||
                        deletingInstallmentId !== null
                      }
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-blue-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copyingInstallmentId === installment.id
                        ? 'Loading...'
                        : 'Copy to new'}
                    </button>
                    <button
                      type="button"
                      onClick={() => confirmInstallmentDelete(installment)}
                      disabled={
                        isLoadingSelectedInstallment ||
                        copyingInstallmentId !== null ||
                        deletingInstallmentId !== null
                      }
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-900/70 px-3 py-1.5 text-xs font-medium text-red-300 transition hover:border-red-500 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </article>
              )
            })}
          </ScrollArea>
        )}
      </section>

      {/* Main Grid Layout */}
      <main className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8">
        {/* Left Column: Input Panel */}
        <div className="lg:col-span-4 h-fit rounded-2xl border border-slate-700 bg-slate-800 px-3 py-6 shadow-xl sm:p-6">
          <ScrollArea
            id="installment-form"
            ariaLabel="installment parameters"
            className="max-h-[70vh] space-y-5 overflow-y-auto overscroll-contain lg:max-h-none lg:overflow-visible"
            onClick={handleInputClick}
            onBlur={handleInputBlur}
          >
            <h2 className="text-lg font-bold text-white flex items-center gap-2 border-b border-slate-700 pb-3">
              <span>Installment Parameters</span>
            </h2>

            {/* Item Category Selection */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300">
                Item Category (&quot;Installment pay for what?&quot;)
              </label>
              <p className="text-[10px] text-slate-500">
                Drag a category card to change and save its order.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {categories.map((category) => {
                  const Icon =
                    categoryIcons[
                      category.name as keyof typeof categoryIcons
                    ] ?? ShoppingBag
                  return (
                    <div
                      key={category.id}
                      draggable={editingCategoryId !== category.id}
                      onDragStart={(event) => {
                        draggedCategoryId.current = category.id
                        event.dataTransfer.effectAllowed = 'move'
                      }}
                      onDragOver={(event) => {
                        event.preventDefault()
                        event.dataTransfer.dropEffect = 'move'
                        setDragOverCategoryId(category.id)
                      }}
                      onDrop={(event) => {
                        event.preventDefault()
                        void reorderCategories(category.id)
                      }}
                      onDragEnd={() => {
                        draggedCategoryId.current = null
                        setDragOverCategoryId(null)
                      }}
                      className={`min-w-0 overflow-hidden rounded-xl border ${
                        itemCategory === category.name
                          ? 'border-blue-500 bg-blue-600/10'
                          : 'border-slate-700 bg-slate-900/50'
                      } ${
                        dragOverCategoryId === category.id
                          ? 'ring-2 ring-cyan-400'
                          : ''
                      } ${
                        editingCategoryId === category.id
                          ? 'cursor-default'
                          : 'cursor-grab active:cursor-grabbing'
                      }`}
                    >
                      {editingCategoryId === category.id ? (
                        <div className="space-y-2 p-2">
                          <input
                            type="text"
                            value={editedCategoryName}
                            maxLength={80}
                            onChange={(event) =>
                              setEditedCategoryName(event.target.value)
                            }
                            className="w-full rounded-lg border border-slate-600 bg-slate-900 p-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                            aria-label={`Rename ${category.name}`}
                          />
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => updateCategory(category)}
                              disabled={
                                !editedCategoryName.trim() ||
                                busyCategoryId === category.id
                              }
                              className="flex-1 rounded bg-blue-600 px-2 py-1 text-[10px] text-white disabled:opacity-50"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCategoryId(null)}
                              className="flex-1 rounded bg-slate-700 px-2 py-1 text-[10px] text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setItemCategory(category.name)}
                            className={`flex w-full flex-col items-center justify-center p-2.5 text-xs font-medium transition ${
                              itemCategory === category.name
                                ? 'text-white'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            <Icon className="mb-1 h-4 w-4" />
                            <span className="max-w-full truncate">
                              {category.name}
                            </span>
                          </button>
                          <div
                            className={`flex items-center justify-between border-t px-2 py-1 ${
                              itemCategory === category.name
                                ? 'border-blue-500/40'
                                : 'border-slate-700'
                            }`}
                          >
                            <span className="text-[9px] text-slate-500">
                              {category.planCount} plan
                              {category.planCount === 1 ? '' : 's'}
                            </span>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                title={`Edit ${category.name}`}
                                aria-label={`Edit ${category.name}`}
                                onClick={() => startEditingCategory(category)}
                                disabled={busyCategoryId === category.id}
                                className="rounded p-1 text-slate-400 hover:text-blue-400 disabled:opacity-50"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title={`Delete ${category.name}`}
                                aria-label={`Delete ${category.name}`}
                                onClick={() => deleteCategory(category)}
                                disabled={busyCategoryId === category.id}
                                className="rounded p-1 text-slate-400 hover:text-red-400 disabled:opacity-50"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
              {categoryLoading && (
                <p className="text-xs text-slate-400">Loading categories...</p>
              )}
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Add a category..."
                  value={categoryToAdd}
                  maxLength={80}
                  onChange={(e) => setCategoryToAdd(e.target.value)}
                  className="min-w-0 flex-1 bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={addCategory}
                  disabled={!categoryToAdd.trim()}
                  className="flex items-center gap-1 rounded-xl bg-slate-700 px-3 text-xs font-medium text-white hover:bg-slate-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Add
                </button>
              </div>
              {categoryError && (
                <p role="alert" className="text-xs text-red-400">
                  {categoryError}
                </p>
              )}
              {categoryMessage && (
                <p role="status" className="text-xs text-emerald-400">
                  {categoryMessage}
                </p>
              )}
            </div>

            {/* Item Description */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">
                Item Description / Model
              </label>
              <input
                type="text"
                value={itemDescription}
                maxLength={200}
                placeholder="e.g., iPhone 17 Pro Max 512GB"
                onChange={(e) => setItemDescription(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* Full Price & Down Payment */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">
                  Full Price ($)
                </label>
                <input
                  type="number"
                  value={fullPrice}
                  onChange={(e) =>
                    setFullPrice(parseFloat(e.target.value) || 0)
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">
                  Down Payment ($)
                </label>
                <input
                  type="number"
                  value={downPayment}
                  onChange={(e) =>
                    setDownPayment(parseFloat(e.target.value) || 0)
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">
                First Payment Date (Optional)
              </label>
              <input
                type="date"
                value={paymentStartDate}
                onChange={(e) => setPaymentStartDate(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* Invoice Details */}
            <div className="space-y-3 border-t border-slate-700 pt-4">
              <h3 className="text-sm font-bold text-white">Invoice Details</h3>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">
                  Invoice Issue Date
                </label>
                <input
                  type="date"
                  value={invoiceIssueDate}
                  onChange={(e) => setInvoiceIssueDate(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">
                  Payer Name
                </label>
                <input
                  type="text"
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="Enter payer's full name"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">
                  ID Card Number
                </label>
                <input
                  type="text"
                  value={payerIdCardNumber}
                  onChange={(e) => setPayerIdCardNumber(e.target.value)}
                  placeholder="Enter payer's ID card number"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Interest Rate & Total Months */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">
                  Interest Rate (% / Mo)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={monthlyInterestRate}
                  onChange={(e) =>
                    setMonthlyInterestRate(
                      Math.max(0, parseFloat(e.target.value) || 0)
                    )
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">
                  Total Months
                </label>
                <input
                  type="number"
                  value={totalMonths}
                  onChange={(e) =>
                    setTotalMonths(parseInt(e.target.value) || 1)
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Custom Rounded Override */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">
                Optional Rounded PMT Override ($)
              </label>
              <input
                type="number"
                min="0"
                placeholder={`Auto-calculated: $${calculation.roundedPmt}`}
                value={customMonthlyPayment}
                onChange={(e) => {
                  const value = e.target.value
                  setCustomMonthlyPayment(
                    value !== '' && Number(value) < 0 ? '0' : value
                  )
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:border-blue-500 placeholder:text-slate-600"
              />
              <p className="text-[10px] text-slate-500">
                Defaults to whole-dollar roundup (e.g. $143/mo for $142.46).
              </p>
            </div>

            {/* Quick Stats Box */}
            <div className="bg-slate-900/80 border border-slate-700/60 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Financed Amount:</span>
                <span className="font-bold text-blue-400">
                  ${formatDecimal(calculation.financedPrincipal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Monthly Payment:</span>
                <span className="font-bold text-amber-400">
                  ${formatDecimal(calculation.roundedPmt)} / mo
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Total Interest Earned:</span>
                <span className="font-bold text-emerald-400">
                  +${formatDecimal(calculation.totalInterestAccrued)}
                </span>
              </div>
            </div>

            {/* Export Buttons */}
            <div className="pt-2 flex flex-col gap-2">
              <button
                onClick={saveInstallment}
                disabled={
                  isSaving ||
                  isLoadingSelectedInstallment ||
                  hasRecordedPayments ||
                  (selectedInstallmentId !== null && !hasInstallmentChanges) ||
                  !itemCategory ||
                  !itemDescription.trim() ||
                  fullPrice <= 0 ||
                  downPayment > fullPrice
                }
                className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 text-white font-medium p-3 rounded-xl transition shadow-lg text-sm"
              >
                <Save className="w-4 h-4" />
                <span>
                  {isSaving
                    ? 'Saving...'
                    : selectedInstallmentId
                      ? hasRecordedPayments
                        ? 'Locked after payment'
                        : hasInstallmentChanges
                          ? 'Update Installment'
                          : 'No Changes'
                      : 'Create Installment'}
                </span>
              </button>
              {hasRecordedPayments && (
                <p className="text-xs text-amber-300">
                  Editing is locked after a payment is recorded to preserve its
                  payment history.
                </p>
              )}
              {saveMessage && (
                <p
                  role="status"
                  className={`text-xs ${saveError ? 'text-red-400' : 'text-emerald-400'}`}
                >
                  {saveMessage}
                </p>
              )}
              <button
                onClick={() =>
                  exportToExcel(
                    calculation,
                    activeCategory,
                    itemDescription,
                    exportPaymentStatuses
                  )
                }
                className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-medium p-3 rounded-xl transition shadow-lg text-sm"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Export to Excel (.XLSX)</span>
              </button>

              <button
                onClick={() =>
                  exportInternalAccountingToPDF(
                    calculation,
                    activeCategory,
                    itemDescription,
                    exportPaymentStatuses
                  )
                }
                className="w-full flex items-center justify-center gap-2 bg-violet-600 hover:bg-violet-500 text-white font-medium p-3 rounded-xl transition shadow-lg text-sm"
              >
                <FileText className="w-4 h-4" />
                <span>Export Internal Accounting PDF</span>
              </button>

              <button
                onClick={() =>
                  exportCustomerInvoiceToPDF(
                    calculation,
                    activeCategory,
                    itemDescription,
                    {
                      issueDate: invoiceIssueDate,
                      payerName,
                      payerIdCardNumber,
                      sellerName: 'RT Phone House',
                    },
                    exportPaymentStatuses
                  )
                }
                className="w-full flex items-center justify-center gap-2 bg-rose-600 hover:bg-rose-500 text-white font-medium p-3 rounded-xl transition shadow-lg text-sm"
              >
                <FileText className="w-4 h-4" />
                <span>Export Customer PDF Receipt</span>
              </button>

              <button
                onClick={() =>
                  exportCustomerScheduleToPDF(
                    calculation,
                    activeCategory,
                    itemDescription,
                    exportPaymentStatuses
                  )
                }
                className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-medium p-3 rounded-xl transition shadow-lg text-sm"
              >
                <FileText className="w-4 h-4" />
                <span>Export Customer Schedule PDF</span>
              </button>
            </div>
          </ScrollArea>
        </div>

        {/* Right Column: Calculations & Tables */}
        <div className="lg:col-span-8 space-y-8">
          {isLoadingSelectedInstallment && !selectedInstallment ? (
            <div
              role="status"
              className="rounded-2xl border border-slate-700 bg-slate-800 p-5 text-sm text-blue-300 shadow-xl"
            >
              Loading selected installment details and schedule...
            </div>
          ) : selectedInstallment ? (
            <>
              <div className="space-y-2 rounded-2xl border border-slate-700 bg-slate-800 px-3 py-5 shadow-xl sm:p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-400">
                  Selected installment
                </p>
                <h2 className="text-lg font-bold text-white">
                  {selectedInstallment.itemCategory} —{' '}
                  {selectedInstallment.itemDescription}
                </h2>
                <p className="text-xs text-slate-400">
                  Invoice date:{' '}
                  {selectedInstallment.invoiceIssueDate?.slice(0, 10) ||
                    'Not provided'}
                  {' · '}Payer:{' '}
                  {selectedInstallment.payerName || 'Not provided'}
                  {' · '}ID:{' '}
                  {selectedInstallment.payerIdCardNumber || 'Not provided'}
                </p>
              </div>
              <div className="flex flex-col gap-4 rounded-2xl border border-slate-700 bg-slate-800 px-3 py-5 shadow-xl sm:p-5 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-blue-400">
                    Payment tracking
                  </p>
                  <p className="text-sm text-slate-300">
                    Outstanding principal:{' '}
                    <span className="font-bold text-white">
                      ${formatDecimal(outstandingPrincipal)}
                    </span>
                  </p>
                  <p className="text-xs text-slate-400">
                    Scheduled payments are recorded in full. A payoff settles
                    the remaining principal and waives future interest.
                  </p>
                  {paymentMessage && (
                    <p
                      role={paymentError ? 'alert' : 'status'}
                      className={`text-xs ${paymentError ? 'text-red-400' : 'text-emerald-400'}`}
                    >
                      {paymentMessage}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-2 sm:items-end">
                  <label className="space-y-1 text-xs text-slate-300">
                    <span>Record payment date</span>
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={(event) => setPaymentDate(event.target.value)}
                      className="block rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={confirmPayoff}
                    disabled={
                      isRecordingPayment ||
                      isLoadingSelectedInstallment ||
                      outstandingPrincipal <= 0 ||
                      !paymentDate
                    }
                    className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isRecordingPayment
                      ? 'Recording payment...'
                      : `Pay off balance ($${formatDecimal(outstandingPrincipal)})`}
                  </button>
                </div>
              </div>
              {/* Table 1: Internal Store Accounting Table */}
              <div className="bg-slate-800 border border-slate-700 rounded-2xl px-3 py-6 shadow-xl space-y-4 sm:p-6">
                <div className="flex items-center justify-between border-b border-slate-700 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      1. Full Store Amortization Schedule (Internal Accounting)
                    </h2>
                    <p className="text-xs text-slate-400">
                      Includes principal breakdown,{' '}
                      {formatDecimal(
                        selectedInstallment.monthlyInterestRate * 100
                      )}
                      % interest profit, and ending balances.
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded-full">
                    Internal
                  </span>
                </div>

                <ScrollArea
                  ariaLabel="full store amortization schedule"
                  className="max-h-96 overflow-auto overscroll-contain"
                >
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="sticky top-0 z-10 border-b border-slate-700 bg-slate-900 font-semibold text-slate-200">
                      <tr>
                        <th className="p-3">Month</th>
                        <th className="p-3">Payment Date</th>
                        <th className="p-3">Starting Balance</th>
                        <th className="p-3">Total Payment</th>
                        <th className="p-3">Principal Paid</th>
                        <th className="p-3">
                          Interest (
                          {formatDecimal(
                            selectedInstallment.monthlyInterestRate * 100
                          )}
                          %)
                        </th>
                        <th className="p-3">Ending Balance</th>
                        <th className="p-3">Payment Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700/50">
                      {savedSchedule.map((row, idx) => (
                        <tr
                          key={row.id}
                          className={idx % 2 === 1 ? 'bg-slate-900/30' : ''}
                        >
                          <td className="p-3 font-semibold text-white">
                            {row.monthLabel}
                          </td>
                          <td className="p-3">
                            <input
                              type="date"
                              aria-label={`Payment date for ${row.monthLabel}`}
                              value={scheduleDateValue(row)}
                              onChange={(event) =>
                                setScheduleDateDrafts((current) => ({
                                  ...current,
                                  [row.id]: event.target.value,
                                }))
                              }
                              disabled={
                                isLoadingSelectedInstallment ||
                                savingScheduleDateEntryId !== null
                              }
                              className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 disabled:opacity-60"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                void saveSchedulePaymentDate(
                                  row.id,
                                  scheduleDateValue(row)
                                )
                              }
                              disabled={
                                savingScheduleDateEntryId !== null ||
                                isLoadingSelectedInstallment ||
                                scheduleDateValue(row) ===
                                  (row.paymentDate?.slice(0, 10) ?? '')
                              }
                              className="ml-1 rounded bg-blue-700 px-2 py-1 text-[10px] text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {savingScheduleDateEntryId === row.id
                                ? 'Saving...'
                                : 'Save'}
                            </button>
                          </td>
                          <td
                            className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3`}
                          >
                            ${formatDecimal(row.startingBalance)}
                          </td>
                          <td
                            className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3 text-amber-400 font-bold`}
                          >
                            ${formatDecimal(row.totalPayment)}
                          </td>
                          <td
                            className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3`}
                          >
                            ${formatDecimal(row.principalPaid)}
                          </td>
                          <td
                            className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3 text-emerald-400`}
                          >
                            ${formatDecimal(row.interestPaid)}
                          </td>
                          <td
                            className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3 text-white font-medium`}
                          >
                            ${formatDecimal(row.endingBalance)}
                          </td>
                          <td className="p-3">
                            {row.isPaid ? (
                              paymentStatus(row)
                            ) : row.totalPayment <= 0 ? (
                              'No payment due'
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void recordPayment('INSTALLMENT', row.id)
                                }
                                disabled={
                                  isRecordingPayment ||
                                  isLoadingSelectedInstallment
                                }
                                className="whitespace-nowrap rounded-md bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white no-underline hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isRecordingPayment
                                  ? 'Recording...'
                                  : 'Mark paid'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-900 font-bold text-white border-t-2 border-slate-700">
                        <td className="p-3">Total</td>
                        <td className="p-3">-</td>
                        <td className="p-3">-</td>
                        <td className="p-3 text-amber-400">
                          ${formatDecimal(scheduledTotals.payment)}
                        </td>
                        <td className="p-3">
                          ${formatDecimal(scheduledTotals.principal)}
                        </td>
                        <td className="p-3 text-emerald-400">
                          ${formatDecimal(scheduledTotals.interest)}
                        </td>
                        <td className="p-3">$0</td>
                        <td className="p-3">-</td>
                      </tr>
                    </tbody>
                  </table>
                </ScrollArea>
              </div>

              {/* Table 2: Simplified Customer Schedule Table (Requested explicitly below main) */}
              <div className="bg-slate-800 border border-slate-700 rounded-2xl px-3 py-6 shadow-xl space-y-4 sm:p-6">
                <div className="flex items-center justify-between border-b border-slate-700 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      2. Customer Payment Schedule (Simplified for Customer)
                    </h2>
                    <p className="text-xs text-slate-400">
                      Paid and settled entries are crossed out in this schedule.
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-full">
                    Customer View
                  </span>
                </div>

                <ScrollArea
                  ariaLabel="customer payment schedule"
                  className="max-h-96 overflow-auto overscroll-contain"
                >
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="sticky top-0 z-10 border-b border-slate-700 bg-slate-900 font-semibold text-slate-200">
                      <tr>
                        <th className="p-3">Month</th>
                        <th className="p-3">Payment Date</th>
                        <th className="p-3">Starting Balance</th>
                        <th className="p-3">Total Monthly Payment</th>
                        <th className="p-3">Payment Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700/50">
                      {savedSchedule.map((row, idx) => (
                        <tr
                          key={row.id}
                          className={idx % 2 === 1 ? 'bg-slate-900/30' : ''}
                        >
                          <td className="p-3 font-semibold text-white">
                            {row.monthIndex === 0
                              ? 'Upfront'
                              : `Month ${row.monthIndex}`}
                          </td>
                          <td className="p-3">
                            {row.paymentDate?.slice(0, 10) ?? '—'}
                          </td>
                          <td
                            className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3 text-slate-300`}
                          >
                            ${formatDecimal(row.startingBalance)}
                          </td>
                          <td
                            className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3 text-emerald-400 font-bold text-sm`}
                          >
                            ${formatDecimal(row.totalPayment)}
                          </td>
                          <td className="p-3">{paymentStatus(row)}</td>
                        </tr>
                      ))}
                      <tr className="bg-slate-900 font-bold text-white border-t-2 border-slate-700">
                        <td className="p-3">Total Paid by Customer</td>
                        <td className="p-3">-</td>
                        <td className="p-3">-</td>
                        <td className="p-3 text-emerald-400 text-base">
                          ${formatDecimal(scheduledTotals.payment)}
                        </td>
                        <td className="p-3">-</td>
                      </tr>
                    </tbody>
                  </table>
                </ScrollArea>
              </div>
            </>
          ) : (
            <div className="space-y-6">
              <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 text-sm text-blue-200">
                Live schedule preview. Both tables update as you change the
                installment details; payment tracking becomes available after
                you create the installment.
              </div>

              <div className="space-y-4 rounded-2xl border border-slate-700 bg-slate-800 px-3 py-6 shadow-xl sm:p-6">
                <div className="flex items-center justify-between border-b border-slate-700 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      1. Full Store Amortization Schedule (Internal Accounting)
                    </h2>
                    <p className="text-xs text-slate-400">
                      Includes principal breakdown,{' '}
                      {formatDecimal(monthlyInterestRate)}% interest profit, and
                      ending balances.
                    </p>
                  </div>
                  <span className="rounded-full border border-blue-500/30 bg-blue-500/20 px-2.5 py-1 text-xs font-semibold text-blue-400">
                    Preview
                  </span>
                </div>

                <ScrollArea
                  ariaLabel="full store amortization schedule preview"
                  className="max-h-96 overflow-auto overscroll-contain"
                >
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="sticky top-0 z-10 border-b border-slate-700 bg-slate-900 font-semibold text-slate-200">
                      <tr>
                        <th className="p-3">Month</th>
                        <th className="p-3">Payment Date</th>
                        <th className="p-3">Starting Balance</th>
                        <th className="p-3">Total Payment</th>
                        <th className="p-3">Principal Paid</th>
                        <th className="p-3">
                          Interest ({formatDecimal(monthlyInterestRate)}%)
                        </th>
                        <th className="p-3">Ending Balance</th>
                        <th className="p-3">Payment Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700/50">
                      {calculation.mainSchedule.map((row, idx) => (
                        <tr
                          key={`preview-${idx}`}
                          className={idx % 2 === 1 ? 'bg-slate-900/30' : ''}
                        >
                          <td className="p-3 font-semibold text-white">
                            {row.month}
                          </td>
                          <td className="p-3">{row.paymentDate || '—'}</td>
                          <td className="p-3">
                            ${formatDecimal(row.startingBalance)}
                          </td>
                          <td className="p-3 font-bold text-amber-400">
                            ${formatDecimal(row.totalPayment)}
                          </td>
                          <td className="p-3">
                            ${formatDecimal(row.principalPaid)}
                          </td>
                          <td className="p-3 text-emerald-400">
                            ${formatDecimal(row.interestPaid)}
                          </td>
                          <td className="p-3 font-medium text-white">
                            ${formatDecimal(row.endingBalance)}
                          </td>
                          <td className="p-3 text-blue-300">
                            {row.totalPayment > 0
                              ? 'Preview'
                              : 'No payment due'}
                          </td>
                        </tr>
                      ))}
                      <tr className="border-t-2 border-slate-700 bg-slate-900 font-bold text-white">
                        <td className="p-3">Total</td>
                        <td className="p-3">-</td>
                        <td className="p-3">-</td>
                        <td className="p-3 text-amber-400">
                          ${formatDecimal(calculation.grandTotalPaid)}
                        </td>
                        <td className="p-3">
                          ${formatDecimal(calculation.fullPrice)}
                        </td>
                        <td className="p-3 text-emerald-400">
                          ${formatDecimal(calculation.totalInterestAccrued)}
                        </td>
                        <td className="p-3">$0</td>
                        <td className="p-3">-</td>
                      </tr>
                    </tbody>
                  </table>
                </ScrollArea>
              </div>

              <div className="space-y-4 rounded-2xl border border-slate-700 bg-slate-800 px-3 py-6 shadow-xl sm:p-6">
                <div className="flex items-center justify-between border-b border-slate-700 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      2. Customer Payment Schedule (Simplified for Customer)
                    </h2>
                    <p className="text-xs text-slate-400">
                      Preview of payment dates and amounts for the customer.
                    </p>
                  </div>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-400">
                    Preview
                  </span>
                </div>

                <ScrollArea
                  ariaLabel="customer payment schedule preview"
                  className="max-h-96 overflow-auto overscroll-contain"
                >
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="sticky top-0 z-10 border-b border-slate-700 bg-slate-900 font-semibold text-slate-200">
                      <tr>
                        <th className="p-3">Month</th>
                        <th className="p-3">Payment Date</th>
                        <th className="p-3">Starting Balance</th>
                        <th className="p-3">Total Monthly Payment</th>
                        <th className="p-3">Payment Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700/50">
                      {calculation.customerSchedule.map((row, idx) => (
                        <tr
                          key={`customer-preview-${idx}`}
                          className={idx % 2 === 1 ? 'bg-slate-900/30' : ''}
                        >
                          <td className="p-3 font-semibold text-white">
                            {row.month}
                          </td>
                          <td className="p-3">{row.paymentDate || '—'}</td>
                          <td className="p-3">
                            ${formatDecimal(row.startingBalance)}
                          </td>
                          <td className="p-3 text-sm font-bold text-emerald-400">
                            ${formatDecimal(row.totalMonthlyPayment)}
                          </td>
                          <td className="p-3 text-blue-300">
                            {row.totalMonthlyPayment > 0
                              ? 'Preview'
                              : 'No payment due'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollArea>
              </div>
            </div>
          )}
        </div>
      </main>
      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          message={confirmation.message}
          confirmLabel={confirmation.confirmLabel}
          variant={confirmation.variant}
          onCancel={() => {
            const cancelAction = confirmation.onCancel
            setConfirmation(null)
            cancelAction()
          }}
          onConfirm={() => {
            const confirmAction = confirmation.onConfirm
            setConfirmation(null)
            confirmAction()
          }}
        />
      )}
    </div>
  )
}
