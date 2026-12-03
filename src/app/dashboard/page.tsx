'use client'

import Image from 'next/image'
import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
} from 'react'
import { signOut, useSession } from 'next-auth/react'
import ConfirmDialog from '@/components/ConfirmDialog'
import { calculateInstallments, CalculationResult } from '@/lib/calculator'
import { formatDecimal } from '@/lib/format-number'
import {
  exportCustomerScheduleToPDF,
  exportCustomerInvoiceToPDF,
  exportInternalAccountingToPDF,
  exportToExcel,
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
  Calculator,
  Plus,
  Save,
  Pencil,
  Trash2,
} from 'lucide-react'

type ItemCategory = { id: string; name: string; planCount: number }
type PendingConfirmation = {
  title: string
  message: string
  confirmLabel: string
  variant: 'primary' | 'danger'
  cancelMessage: string
  onConfirm: () => void
}

const categoryIcons = {
  Phone: Smartphone,
  Computer: Monitor,
  Vehicle: CarFront,
  Motorcycle: Bike,
  Bike,
  Other: ShoppingBag,
}

export default function DashboardPage() {
  const { data: session } = useSession()
  const lastClickedInput = useRef<HTMLInputElement | null>(null)
  const selectionIsActive = useRef(false)
  const [categories, setCategories] = useState<ItemCategory[]>([])
  const [categoryToAdd, setCategoryToAdd] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [categoryMessage, setCategoryMessage] = useState('')
  const [categoryLoading, setCategoryLoading] = useState(true)
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null
  )
  const [editedCategoryName, setEditedCategoryName] = useState('')
  const [busyCategoryId, setBusyCategoryId] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(
    null
  )
  const [saveMessage, setSaveMessage] = useState('')
  const [isSaving, setIsSaving] = useState(false)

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
  const [itemDescription, setItemDescription] = useState<string>(
    'iPhone 17 Pro Max 512GB (LL/A)'
  )
  const [fullPrice, setFullPrice] = useState<number>(1500)
  const [downPayment, setDownPayment] = useState<number>(500)
  const [monthlyInterestRate, setMonthlyInterestRate] = useState<number>(3) // 3%
  const [totalMonths, setTotalMonths] = useState<number>(8)
  const [customMonthlyPayment, setCustomMonthlyPayment] = useState<string>('')
  const [paymentStartDate, setPaymentStartDate] = useState<string>('')
  const [invoiceIssueDate, setInvoiceIssueDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  )
  const [payerName, setPayerName] = useState<string>('')
  const [payerIdCardNumber, setPayerIdCardNumber] = useState<string>('')

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const response = await fetch('/api/item-categories')
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.error || 'Unable to load categories')
        }
        setCategories(data)
        setItemCategory((current) =>
          data.some((category: { name: string }) => category.name === current)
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
  }, [])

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
      setCategories((current) =>
        [...current, data].sort((a, b) => a.name.localeCompare(b.name))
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
      cancelMessage: 'Category update canceled.',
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
          cancelMessage: 'Category deletion canceled.',
          onConfirm: () => {
            void performCategoryDelete(category, true)
          },
        })
        return
      }

      if (!response.ok) {
        throw new Error(data.error || 'Unable to delete category')
      }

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
      cancelMessage: 'Category deletion canceled.',
      onConfirm: () => {
        void performCategoryDelete(category, category.planCount > 0)
      },
    })
  }

  const saveInstallment = async () => {
    setIsSaving(true)
    setSaveMessage('')
    try {
      const response = await fetch('/api/installments', {
        method: 'POST',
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
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Unable to save installment')
      }
      setSaveMessage('Installment saved to the database.')
    } catch (error) {
      setSaveMessage(
        error instanceof Error ? error.message : 'Unable to save installment'
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-4 md:p-8">
      {/* Header Bar */}
      <header className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 pb-8 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Calculator className="text-blue-500 w-7 h-7" />
            Installment Payment System
          </h1>
          <p className="text-slate-400 text-sm">
            Calculate, track, and export phone & electronic device financing
            schedules.
          </p>
        </div>

        <div className="flex items-center space-x-4 bg-slate-800 p-2 px-4 rounded-xl border border-slate-700">
          <Image
            src={
              session?.user?.image ||
              'https://api.dicebear.com/7.x/bottts/svg?seed=user'
            }
            alt="Profile"
            width={36}
            height={36}
            unoptimized
            className="w-9 h-9 rounded-full border border-blue-500"
          />
          <div className="text-xs">
            <p className="font-semibold text-white">
              {session?.user?.name || 'Store Admin'}
            </p>
            <p className="text-slate-400">{session?.user?.email}</p>
          </div>
          <button
            onClick={() => signOut({ callbackUrl: '/login' })}
            className="text-slate-400 hover:text-red-400 p-2 transition"
            title="Sign Out"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Grid Layout */}
      <main className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8">
        {/* Left Column: Input Panel */}
        <div
          className="lg:col-span-4 bg-slate-800 border border-slate-700 rounded-2xl p-6 space-y-5 h-fit shadow-xl"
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
            <div className="grid grid-cols-3 gap-2">
              {categories.map((category) => {
                const Icon =
                  categoryIcons[category.name as keyof typeof categoryIcons] ??
                  ShoppingBag
                return (
                  <div
                    key={category.id}
                    className={`min-w-0 overflow-hidden rounded-xl border ${
                      itemCategory === category.name
                        ? 'border-blue-500 bg-blue-600/10'
                        : 'border-slate-700 bg-slate-900/50'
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
                onChange={(e) => setFullPrice(parseFloat(e.target.value) || 0)}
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
                onChange={(e) => setTotalMonths(parseInt(e.target.value) || 1)}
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
              disabled={isSaving || !itemCategory}
              className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium p-3 rounded-xl transition shadow-lg text-sm"
            >
              <Save className="w-4 h-4" />
              <span>
                {isSaving ? 'Saving...' : 'Save Installment to Database'}
              </span>
            </button>
            {saveMessage && (
              <p
                role="status"
                className={`text-xs ${saveMessage.includes('saved') ? 'text-emerald-400' : 'text-red-400'}`}
              >
                {saveMessage}
              </p>
            )}
            <button
              onClick={() =>
                exportToExcel(calculation, activeCategory, itemDescription)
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
                  itemDescription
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
                  }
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
                  itemDescription
                )
              }
              className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-medium p-3 rounded-xl transition shadow-lg text-sm"
            >
              <FileText className="w-4 h-4" />
              <span>Export Customer Schedule PDF</span>
            </button>
          </div>
        </div>

        {/* Right Column: Calculations & Tables */}
        <div className="lg:col-span-8 space-y-8">
          {/* Table 1: Internal Store Accounting Table */}
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-xl space-y-4">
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
              <span className="text-xs font-semibold px-2.5 py-1 bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded-full">
                Internal
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-900 text-slate-200 border-b border-slate-700 font-semibold">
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
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/50">
                  {calculation.mainSchedule.map((row, idx) => (
                    <tr
                      key={idx}
                      className={idx % 2 === 1 ? 'bg-slate-900/30' : ''}
                    >
                      <td className="p-3 font-semibold text-white">
                        {row.month}
                      </td>
                      <td className="p-3">{row.paymentDate}</td>
                      <td className="p-3">
                        ${formatDecimal(row.startingBalance)}
                      </td>
                      <td className="p-3 text-amber-400 font-bold">
                        ${formatDecimal(row.totalPayment)}
                      </td>
                      <td className="p-3">
                        ${formatDecimal(row.principalPaid)}
                      </td>
                      <td className="p-3 text-emerald-400">
                        ${formatDecimal(row.interestPaid)}
                      </td>
                      <td className="p-3 text-white font-medium">
                        ${formatDecimal(row.endingBalance)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-900 font-bold text-white border-t-2 border-slate-700">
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
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Table 2: Simplified Customer Schedule Table (Requested explicitly below main) */}
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-700 pb-3">
              <div>
                <h2 className="text-base font-bold text-white">
                  2. Customer Payment Schedule (Simplified for Customer)
                </h2>
                <p className="text-xs text-slate-400">
                  Shows ONLY Month, Starting Balance, and Total Monthly Payment
                  for customer receipts/quotes.
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-full">
                Customer View
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-900 text-slate-200 border-b border-slate-700 font-semibold">
                  <tr>
                    <th className="p-3">Month</th>
                    <th className="p-3">Payment Date</th>
                    <th className="p-3">Starting Balance</th>
                    <th className="p-3">Total Monthly Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/50">
                  {calculation.customerSchedule.map((row, idx) => (
                    <tr
                      key={idx}
                      className={idx % 2 === 1 ? 'bg-slate-900/30' : ''}
                    >
                      <td className="p-3 font-semibold text-white">
                        {row.month}
                      </td>
                      <td className="p-3">{row.paymentDate}</td>
                      <td className="p-3 text-slate-300">
                        ${formatDecimal(row.startingBalance)}
                      </td>
                      <td className="p-3 text-emerald-400 font-bold text-sm">
                        ${formatDecimal(row.totalMonthlyPayment)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-900 font-bold text-white border-t-2 border-slate-700">
                    <td className="p-3">Total Paid by Customer</td>
                    <td className="p-3">-</td>
                    <td className="p-3">-</td>
                    <td className="p-3 text-emerald-400 text-base">
                      ${formatDecimal(calculation.grandTotalPaid)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </main>
      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          message={confirmation.message}
          confirmLabel={confirmation.confirmLabel}
          variant={confirmation.variant}
          onCancel={() => {
            setConfirmation(null)
            setCategoryMessage(confirmation.cancelMessage)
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
