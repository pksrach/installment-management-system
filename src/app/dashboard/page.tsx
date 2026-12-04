'use client'

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
} from 'react'
import { useSession } from 'next-auth/react'
import ConfirmDialog from '@/components/ConfirmDialog'
import DashboardHeader from './components/DashboardHeader'
import InstallmentListSection from './components/InstallmentListSection'
import InstallmentForm from './components/InstallmentForm'
import SchedulePreview from './components/SchedulePreview'
import SelectedInstallmentSchedule from './components/SelectedInstallmentSchedule'
import useItemCategories from './hooks/useItemCategories'
import { calculateInstallments, type CalculationResult } from '@/lib/calculator'
import { formatDecimal } from '@/lib/format-number'
import { type ExportPaymentStatus } from '@/lib/exporter'
import {
  cacheInstallmentDetails,
  fetchInstallmentDetails,
  fetchInstallmentSummaries,
  getLocalDateString,
  invalidateInstallmentDetailsCache,
  invalidateInstallmentSummariesCache,
  invalidateItemCategoriesCache,
  selectedInstallmentStorageKey,
  toInstallmentSummary,
} from './data'
import type {
  InstallmentPayment,
  InstallmentSummary,
  PendingConfirmation,
  SavedInstallment,
  SavedScheduleEntry,
} from './types'

function formatScheduleDateForConfirmation(value: string) {
  if (!value) return 'Not set'

  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

export default function DashboardPage() {
  const { data: session } = useSession()
  const cacheScope = session?.user?.id ?? 'anonymous'
  const lastClickedInput = useRef<HTMLInputElement | null>(null)
  const selectionIsActive = useRef(false)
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

  const {
    categories,
    setCategories,
    draggedCategoryId,
    categoryToAdd,
    setCategoryToAdd,
    categoryError,
    categoryMessage,
    categoryLoading,
    dragOverCategoryId,
    setDragOverCategoryId,
    editingCategoryId,
    setEditingCategoryId,
    editedCategoryName,
    setEditedCategoryName,
    busyCategoryId,
    reorderCategories,
    addCategory,
    startEditingCategory,
    updateCategory,
    deleteCategory,
  } = useItemCategories({
    cacheScope,
    setItemCategory,
    setSavedInstallments,
    setSelectedInstallment,
    setConfirmation,
  })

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
      invalidateInstallmentDetailsCache(cacheScope, installment.id)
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
      setScheduleDateDrafts((current) => {
        const remaining = { ...current }
        delete remaining[entryId]
        return remaining
      })
      setPaymentError(true)
      setPaymentMessage(
        error instanceof Error ? error.message : 'Unable to update payment date'
      )
    } finally {
      setSavingScheduleDateEntryId(null)
    }
  }

  const confirmSchedulePaymentDate = (
    entry: SavedScheduleEntry,
    paymentDateValue: string
  ) => {
    const previousDate = entry.paymentDate?.slice(0, 10) ?? ''
    if (previousDate === paymentDateValue) return

    setScheduleDateDrafts((current) => ({
      ...current,
      [entry.id]: paymentDateValue,
    }))
    setConfirmation({
      title: 'Update payment date?',
      message: `Update the payment date for ${entry.monthLabel} from ${formatScheduleDateForConfirmation(previousDate)} to ${formatScheduleDateForConfirmation(paymentDateValue)}?`,
      confirmLabel: 'Update payment date',
      variant: 'warning',
      onCancel: () =>
        setScheduleDateDrafts((current) => {
          const remaining = { ...current }
          delete remaining[entry.id]
          return remaining
        }),
      onConfirm: () => {
        void saveSchedulePaymentDate(entry.id, paymentDateValue)
      },
    })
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
      <DashboardHeader
        onStartNewInstallment={startNewInstallmentFromHeader}
        isCopyingInstallment={copyingInstallmentId !== null}
      />

      <InstallmentListSection
        installmentsLoading={installmentsLoading}
        installmentsError={installmentsError}
        isLoadingSelectedInstallment={isLoadingSelectedInstallment}
        selectedInstallmentError={selectedInstallmentError}
        installmentActionMessage={installmentActionMessage}
        installmentActionError={installmentActionError}
        savedInstallments={savedInstallments}
        selectedInstallmentId={selectedInstallmentId}
        copyingInstallmentId={copyingInstallmentId}
        deletingInstallmentId={deletingInstallmentId}
        onSelectInstallment={(installmentId) =>
          void selectInstallment(installmentId)
        }
        onCopyInstallment={(installment) =>
          void copyInstallmentToNewDraft(installment)
        }
        onDeleteInstallment={confirmInstallmentDelete}
      />

      {/* Main Grid Layout */}
      <main className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8">
        {/* Left Column: Input Panel */}
        <InstallmentForm
          categories={categories}
          draggedCategoryId={draggedCategoryId}
          itemCategory={itemCategory}
          setItemCategory={setItemCategory}
          editingCategoryId={editingCategoryId}
          setEditingCategoryId={setEditingCategoryId}
          dragOverCategoryId={dragOverCategoryId}
          setDragOverCategoryId={setDragOverCategoryId}
          editedCategoryName={editedCategoryName}
          setEditedCategoryName={setEditedCategoryName}
          busyCategoryId={busyCategoryId}
          startEditingCategory={startEditingCategory}
          updateCategory={updateCategory}
          deleteCategory={deleteCategory}
          reorderCategories={reorderCategories}
          categoryLoading={categoryLoading}
          categoryToAdd={categoryToAdd}
          setCategoryToAdd={setCategoryToAdd}
          addCategory={addCategory}
          categoryError={categoryError}
          categoryMessage={categoryMessage}
          itemDescription={itemDescription}
          setItemDescription={setItemDescription}
          fullPrice={fullPrice}
          setFullPrice={setFullPrice}
          downPayment={downPayment}
          setDownPayment={setDownPayment}
          paymentStartDate={paymentStartDate}
          setPaymentStartDate={setPaymentStartDate}
          invoiceIssueDate={invoiceIssueDate}
          setInvoiceIssueDate={setInvoiceIssueDate}
          payerName={payerName}
          setPayerName={setPayerName}
          payerIdCardNumber={payerIdCardNumber}
          setPayerIdCardNumber={setPayerIdCardNumber}
          monthlyInterestRate={monthlyInterestRate}
          setMonthlyInterestRate={setMonthlyInterestRate}
          totalMonths={totalMonths}
          setTotalMonths={setTotalMonths}
          customMonthlyPayment={customMonthlyPayment}
          setCustomMonthlyPayment={setCustomMonthlyPayment}
          calculation={calculation}
          handleInputClick={handleInputClick}
          handleInputBlur={handleInputBlur}
          isSaving={isSaving}
          isLoadingSelectedInstallment={isLoadingSelectedInstallment}
          hasRecordedPayments={hasRecordedPayments}
          selectedInstallmentId={selectedInstallmentId}
          hasInstallmentChanges={hasInstallmentChanges}
          saveMessage={saveMessage}
          saveError={saveError}
          saveInstallment={saveInstallment}
          exportPaymentStatuses={exportPaymentStatuses}
        />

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
              <SelectedInstallmentSchedule
                selectedInstallment={selectedInstallment}
                outstandingPrincipal={outstandingPrincipal}
                paymentMessage={paymentMessage}
                paymentError={paymentError}
                paymentDate={paymentDate}
                setPaymentDate={setPaymentDate}
                confirmPayoff={confirmPayoff}
                isRecordingPayment={isRecordingPayment}
                isLoadingSelectedInstallment={isLoadingSelectedInstallment}
                savedSchedule={savedSchedule}
                scheduleDateValue={scheduleDateValue}
                confirmSchedulePaymentDate={confirmSchedulePaymentDate}
                savingScheduleDateEntryId={savingScheduleDateEntryId}
                paymentStatus={paymentStatus}
                recordPayment={recordPayment}
                scheduledTotals={scheduledTotals}
              />
            </>
          ) : (
            <SchedulePreview
              calculation={calculation}
              monthlyInterestRate={monthlyInterestRate}
            />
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
