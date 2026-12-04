'use client'

import type {
  Dispatch,
  FocusEventHandler,
  MutableRefObject,
  MouseEventHandler,
  SetStateAction,
} from 'react'
import DateInput from '@/components/DateInput'
import ScrollArea from '@/components/ScrollArea'
import type { CalculationResult } from '@/lib/calculator'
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
  Plus,
  Save,
  Pencil,
  Trash2,
} from 'lucide-react'
import type { ItemCategory } from '../types'

type InstallmentFormProps = {
  categories: ItemCategory[]
  draggedCategoryId: MutableRefObject<string | null>
  itemCategory: string
  setItemCategory: Dispatch<SetStateAction<string>>
  editingCategoryId: string | null
  setEditingCategoryId: Dispatch<SetStateAction<string | null>>
  dragOverCategoryId: string | null
  setDragOverCategoryId: Dispatch<SetStateAction<string | null>>
  editedCategoryName: string
  setEditedCategoryName: Dispatch<SetStateAction<string>>
  busyCategoryId: string | null
  startEditingCategory: (category: ItemCategory) => void
  updateCategory: (category: ItemCategory) => void
  deleteCategory: (category: ItemCategory) => void
  reorderCategories: (targetId: string) => Promise<void>
  categoryLoading: boolean
  categoryToAdd: string
  setCategoryToAdd: Dispatch<SetStateAction<string>>
  addCategory: () => Promise<void>
  categoryError: string
  categoryMessage: string
  itemDescription: string
  setItemDescription: Dispatch<SetStateAction<string>>
  fullPrice: number
  setFullPrice: Dispatch<SetStateAction<number>>
  downPayment: number
  setDownPayment: Dispatch<SetStateAction<number>>
  paymentStartDate: string
  setPaymentStartDate: Dispatch<SetStateAction<string>>
  invoiceIssueDate: string
  setInvoiceIssueDate: Dispatch<SetStateAction<string>>
  payerName: string
  setPayerName: Dispatch<SetStateAction<string>>
  payerIdCardNumber: string
  setPayerIdCardNumber: Dispatch<SetStateAction<string>>
  monthlyInterestRate: number
  setMonthlyInterestRate: Dispatch<SetStateAction<number>>
  totalMonths: number
  setTotalMonths: Dispatch<SetStateAction<number>>
  customMonthlyPayment: string
  setCustomMonthlyPayment: Dispatch<SetStateAction<string>>
  calculation: CalculationResult
  handleInputClick: MouseEventHandler<HTMLDivElement>
  handleInputBlur: FocusEventHandler<HTMLDivElement>
  isSaving: boolean
  isLoadingSelectedInstallment: boolean
  hasRecordedPayments: boolean
  selectedInstallmentId: string | null
  hasInstallmentChanges: boolean
  saveMessage: string
  saveError: boolean
  saveInstallment: () => Promise<void>
  exportPaymentStatuses: ExportPaymentStatus[]
}

const categoryIcons = {
  Phone: Smartphone,
  Computer: Monitor,
  Vehicle: CarFront,
  Motorcycle: Bike,
  Bike,
  Other: ShoppingBag,
}

export default function InstallmentForm({
  categories,
  draggedCategoryId,
  itemCategory,
  setItemCategory,
  editingCategoryId,
  setEditingCategoryId,
  dragOverCategoryId,
  setDragOverCategoryId,
  editedCategoryName,
  setEditedCategoryName,
  busyCategoryId,
  startEditingCategory,
  updateCategory,
  deleteCategory,
  reorderCategories,
  categoryLoading,
  categoryToAdd,
  setCategoryToAdd,
  addCategory,
  categoryError,
  categoryMessage,
  itemDescription,
  setItemDescription,
  fullPrice,
  setFullPrice,
  downPayment,
  setDownPayment,
  paymentStartDate,
  setPaymentStartDate,
  invoiceIssueDate,
  setInvoiceIssueDate,
  payerName,
  setPayerName,
  payerIdCardNumber,
  setPayerIdCardNumber,
  monthlyInterestRate,
  setMonthlyInterestRate,
  totalMonths,
  setTotalMonths,
  customMonthlyPayment,
  setCustomMonthlyPayment,
  calculation,
  handleInputClick,
  handleInputBlur,
  isSaving,
  isLoadingSelectedInstallment,
  hasRecordedPayments,
  selectedInstallmentId,
  hasInstallmentChanges,
  saveMessage,
  saveError,
  saveInstallment,
  exportPaymentStatuses,
}: InstallmentFormProps) {
  const activeCategory = itemCategory

  return (
    <div className="min-w-0 lg:col-span-4 h-fit rounded-2xl border border-slate-700 bg-slate-800 px-3 py-6 shadow-xl sm:p-6">
      <ScrollArea
        id="installment-form"
        ariaLabel="installment parameters"
        className="max-h-[70vh] space-y-5 overflow-x-hidden overflow-y-auto overscroll-contain lg:max-h-none lg:overflow-visible"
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
                categoryIcons[category.name as keyof typeof categoryIcons] ??
                ShoppingBag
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
                          className="flex-1 rounded bg-yellow-400 px-2 py-1 text-[10px] font-medium text-slate-950 hover:bg-yellow-300 disabled:opacity-50"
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
                            className="rounded p-1 text-yellow-300 hover:bg-yellow-400/10 hover:text-yellow-200 disabled:opacity-50"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title={`Delete ${category.name}`}
                            aria-label={`Delete ${category.name}`}
                            onClick={() => deleteCategory(category)}
                            disabled={busyCategoryId === category.id}
                            className="rounded p-1 text-red-400 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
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
              onChange={(e) => setDownPayment(parseFloat(e.target.value) || 0)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-300">
            First Payment Date (Optional)
          </label>
          <DateInput
            ariaLabel="First Payment Date (Optional)"
            value={paymentStartDate}
            onChange={setPaymentStartDate}
            className="block min-w-0 max-w-full w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        {/* Invoice Details */}
        <div className="space-y-3 border-t border-slate-700 pt-4">
          <h3 className="text-sm font-bold text-white">Invoice Details</h3>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">
              Invoice Issue Date
            </label>
            <DateInput
              ariaLabel="Invoice Issue Date"
              value={invoiceIssueDate}
              onChange={setInvoiceIssueDate}
              className="block min-w-0 max-w-full w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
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
            className={`w-full flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50 font-medium p-3 rounded-xl transition shadow-lg text-sm ${
              selectedInstallmentId
                ? 'bg-yellow-400 text-slate-950 hover:bg-yellow-300'
                : 'bg-blue-600 text-white hover:bg-blue-500'
            }`}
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
  )
}
