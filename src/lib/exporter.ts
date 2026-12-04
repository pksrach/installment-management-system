import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import autoTable, { type Table } from 'jspdf-autotable'
import { CalculationResult } from './calculator'
import { formatDecimal } from './format-number'

export interface ReceiptDetails {
  issueDate: string
  payerName: string
  payerIdCardNumber: string
  sellerName: string
}

export interface ExportPaymentStatus {
  isPaid: boolean
  paymentDate?: string
}

async function deliverExportFile(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: blob.type })
  const isAppleMobile =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

  if (isAppleMobile && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename })
      return
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
      console.error('Unable to share exported file', error)
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function strikeThroughPaidCell(
  doc: jsPDF,
  paymentStatuses: ExportPaymentStatus[],
  data: {
    section: string
    row: { index: number }
    cell: { x: number; y: number; width: number; height: number }
  }
) {
  if (data.section !== 'body' || !paymentStatuses[data.row.index]?.isPaid) {
    return
  }

  const y = data.cell.y + data.cell.height / 2
  doc.saveGraphicsState()
  doc.setDrawColor(120, 120, 120)
  doc.setLineWidth(0.35)
  doc.line(data.cell.x + 1, y, data.cell.x + data.cell.width - 1, y)
  doc.restoreGraphicsState()
}

function formatExcelNumbers(sheet: XLSX.WorkSheet) {
  for (const address of Object.keys(sheet)) {
    if (address.startsWith('!')) continue

    const cell = sheet[address]
    if (cell && typeof cell.v === 'number') {
      cell.z = formatDecimal(cell.v).includes('.') ? '0.00' : '0'
    }
  }
}

async function loadLogoDataUrl() {
  const response = await fetch('/rt-phone-house-logo.svg')
  if (!response.ok) throw new Error('Unable to load seller logo')

  const svg = await response.text()
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await image.decode()

  const canvas = document.createElement('canvas')
  canvas.width = 220
  canvas.height = 220
  canvas.getContext('2d')?.drawImage(image, 0, 0)
  return canvas.toDataURL('image/png')
}

export async function exportToExcel(
  calc: CalculationResult,
  itemCategory: string,
  itemDescription: string,
  paymentStatuses: ExportPaymentStatus[] = []
) {
  const wb = XLSX.utils.book_new()

  // 1. Store Main Amortization Table
  const storeData = [
    ['Item Category', itemCategory],
    ['Item Description', itemDescription],
    ['Full Price', calc.fullPrice],
    ['Down Payment', calc.downPayment],
    ['Financed Principal', calc.financedPrincipal],
    ['Monthly Rate', `${formatDecimal(calc.monthlyInterestRate * 100)}%`],
    ['Total Months', calc.totalMonths],
    ['Rounded Payment', calc.roundedPmt],
    [],
    ['1. FULL STORE AMORTIZATION SCHEDULE (INTERNAL ACCOUNTING)'],
    [
      'Month',
      'Payment Date',
      'Starting Balance ($)',
      'Total Payment ($)',
      'Principal Paid ($)',
      'Interest Paid ($)',
      'Total Cost ($)',
      'Ending Balance ($)',
    ],
    ...calc.mainSchedule.map((row, index) => [
      row.month,
      paymentStatuses[index]?.paymentDate ?? row.paymentDate,
      row.startingBalance,
      row.totalPayment,
      row.principalPaid,
      row.interestPaid,
      row.totalMonthCost,
      row.endingBalance,
    ]),
    [],
    [
      'Total',
      '',
      '',
      calc.totalInstallmentsPaid,
      calc.financedPrincipal,
      calc.totalInterestAccrued,
      calc.grandTotalPaid,
      0,
    ],
  ]

  const wsStore = XLSX.utils.aoa_to_sheet(storeData)
  formatExcelNumbers(wsStore)
  XLSX.utils.book_append_sheet(wb, wsStore, 'Store Accounting')

  // 2. Customer Receipt Schedule Table (Month, Starting Balance, Total Monthly Payment)
  const customerData = [
    ['CUSTOMER INSTALLMENT RECEIPT / QUOTATION'],
    ['Item', `${itemCategory} - ${itemDescription}`],
    ['Full Price', `$${formatDecimal(calc.fullPrice)}`],
    ['Down Payment', `$${formatDecimal(calc.downPayment)}`],
    [],
    ['2. CUSTOMER PAYMENT SCHEDULE'],
    [
      'Month',
      'Payment Date',
      'Starting Balance ($)',
      'Total Monthly Payment ($)',
    ],
    ...calc.customerSchedule.map((row, index) => [
      row.month,
      paymentStatuses[index]?.paymentDate ?? row.paymentDate,
      row.startingBalance,
      row.totalMonthlyPayment,
    ]),
  ]

  const wsCustomer = XLSX.utils.aoa_to_sheet(customerData)
  formatExcelNumbers(wsCustomer)
  XLSX.utils.book_append_sheet(wb, wsCustomer, 'Customer Schedule')

  const workbook = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  await deliverExportFile(
    new Blob([workbook], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${itemCategory.replaceAll(' ', '_')}_Installment_Plan.xlsx`
  )
}

export async function exportInternalAccountingToPDF(
  calc: CalculationResult,
  itemCategory: string,
  itemDescription: string,
  paymentStatuses: ExportPaymentStatus[] = []
) {
  const filePrefix = itemCategory.replaceAll(' ', '_')
  const internalDoc = new jsPDF({ orientation: 'landscape' })

  internalDoc.setFontSize(16)
  internalDoc.text('INTERNAL ACCOUNTING SCHEDULE', 14, 16)

  internalDoc.setFontSize(10)
  internalDoc.text(`Item Category: ${itemCategory}`, 14, 24)
  internalDoc.text(`Description: ${itemDescription}`, 14, 30)
  internalDoc.text(`Full Price: $${formatDecimal(calc.fullPrice)}`, 14, 38)
  internalDoc.text(`Down Payment: $${formatDecimal(calc.downPayment)}`, 14, 44)
  internalDoc.text(
    `Interest Rate: ${formatDecimal(calc.monthlyInterestRate * 100)}% / month`,
    14,
    50
  )
  internalDoc.text(`Total Months: ${calc.totalMonths}`, 14, 56)
  internalDoc.text(
    `Financed Amount: $${formatDecimal(calc.financedPrincipal)}`,
    150,
    38
  )
  internalDoc.text(
    `Monthly Payment: $${formatDecimal(calc.roundedPmt)}`,
    150,
    44
  )
  internalDoc.text(
    `Total Interest Earned: $${formatDecimal(calc.totalInterestAccrued)}`,
    150,
    50
  )

  const internalTableData = calc.mainSchedule.map((row, index) => [
    row.month,
    paymentStatuses[index]?.paymentDate ?? row.paymentDate,
    `$${formatDecimal(row.startingBalance)}`,
    `$${formatDecimal(row.totalPayment)}`,
    `$${formatDecimal(row.principalPaid)}`,
    `$${formatDecimal(row.interestPaid)}`,
    `$${formatDecimal(row.totalMonthCost)}`,
    `$${formatDecimal(row.endingBalance)}`,
  ])
  internalTableData.push([
    'Total',
    '',
    '',
    `$${formatDecimal(calc.grandTotalPaid)}`,
    `$${formatDecimal(calc.fullPrice)}`,
    `$${formatDecimal(calc.totalInterestAccrued)}`,
    `$${formatDecimal(calc.grandTotalPaid)}`,
    '$0',
  ])

  autoTable(internalDoc, {
    startY: 64,
    margin: { top: 8, right: 14, bottom: 5, left: 14 },
    head: [
      [
        'Month',
        'Payment Date',
        'Starting Balance',
        'Total Payment',
        'Principal Paid',
        'Interest',
        'Total Cost',
        'Ending Balance',
      ],
    ],
    body: internalTableData,
    theme: 'grid',
    styles: { fontSize: 8, halign: 'center', valign: 'middle' },
    headStyles: {
      fillColor: [47, 85, 151],
      halign: 'center',
      valign: 'middle',
    },
    didParseCell: (data: {
      section: string
      row: { index: number }
      cell: { styles: { fontStyle: string } }
    }) => {
      if (
        data.section === 'body' &&
        data.row.index === internalTableData.length - 1
      ) {
        data.cell.styles.fontStyle = 'bold'
      }
    },
    didDrawCell: (data) =>
      strikeThroughPaidCell(internalDoc, paymentStatuses, data),
  })

  await deliverExportFile(
    internalDoc.output('blob'),
    `${filePrefix}_Internal_Accounting.pdf`
  )
}

export async function exportCustomerInvoiceToPDF(
  calc: CalculationResult,
  itemCategory: string,
  itemDescription: string,
  receiptDetails: ReceiptDetails,
  paymentStatuses: ExportPaymentStatus[] = []
) {
  const filePrefix = itemCategory.replaceAll(' ', '_')
  const customerDoc = new jsPDF({ orientation: 'portrait', format: 'a5' })
  const pageWidth = customerDoc.internal.pageSize.getWidth()
  const pageHeight = customerDoc.internal.pageSize.getHeight()

  let logoDataUrl: string | undefined
  try {
    logoDataUrl = await loadLogoDataUrl()
  } catch {
    // Keep the receipt export usable if the public asset cannot be loaded.
  }

  if (logoDataUrl) {
    customerDoc.addImage(logoDataUrl, 'PNG', (pageWidth - 22) / 2, 6, 22, 22)
  }
  customerDoc.setFont('helvetica', 'bold')
  customerDoc.setFontSize(13)
  customerDoc.setTextColor(120, 78, 18)
  customerDoc.text('RT PHONE HOUSE', pageWidth / 2, 32, { align: 'center' })
  customerDoc.setFont('helvetica', 'normal')
  customerDoc.setFontSize(7)
  customerDoc.setTextColor(70, 70, 70)
  customerDoc.text(
    `Address: Borey Piphup Thmey 1, St 15, Home No. 241, Chomkar Daung, Phnom Penh`,
    pageWidth / 2,
    37,
    { align: 'center' }
  )
  customerDoc.text(`Phone Number: 069 30 6267`, pageWidth / 2, 41, {
    align: 'center',
  })

  customerDoc.setTextColor(0, 0, 0)
  customerDoc.setFont('helvetica', 'bold')
  customerDoc.setFontSize(10)
  customerDoc.text('PAYMENT RECEIPT INSTALLMENT', pageWidth / 2, 49, {
    align: 'center',
  })

  customerDoc.setFont('helvetica', 'normal')
  customerDoc.setFontSize(8)
  const issueDateY = 55
  customerDoc.text(
    `Issue Date: ${receiptDetails.issueDate || '-'}`,
    14,
    issueDateY
  )
  const descriptionY = issueDateY + 7
  const descriptionLines = customerDoc.splitTextToSize(
    `Description: ${itemCategory} - ${itemDescription}`,
    pageWidth - 28
  )
  customerDoc.text(descriptionLines, 14, descriptionY)

  const descriptionBottomY = descriptionY + (descriptionLines.length - 1) * 4
  const dividerY = descriptionBottomY + 5
  customerDoc.setDrawColor(180, 180, 180)
  customerDoc.line(14, dividerY, pageWidth - 14, dividerY)
  const priceY = dividerY + 7
  const downPaymentY = priceY + 6
  customerDoc.text(`Full Price: $${formatDecimal(calc.fullPrice)}`, 14, priceY)
  customerDoc.text(`Total Months: ${calc.totalMonths}`, 80, priceY)
  customerDoc.text(
    `Down Payment: $${formatDecimal(calc.downPayment)}`,
    14,
    downPaymentY
  )
  customerDoc.text(
    `Remain Payment: $${formatDecimal(calc.financedPrincipal)}`,
    80,
    downPaymentY
  )

  const customerTableData = calc.customerSchedule.map((row, index) => [
    row.month,
    paymentStatuses[index]?.paymentDate ?? row.paymentDate,
    `$${formatDecimal(row.startingBalance)}`,
    `$${formatDecimal(row.totalMonthlyPayment)}`,
  ])

  const tableStartY = downPaymentY + 2
  const tableRowCount = customerTableData.length + 1
  const footerBottomMargin = 8
  const compactTable = tableRowCount > 12
  const tableFontSize = compactTable ? 6.5 : 8
  const tableCellPadding = compactTable ? 0.25 : 0.5

  autoTable(customerDoc, {
    startY: tableStartY,
    margin: { top: 8, right: 14, bottom: footerBottomMargin, left: 14 },
    head: [
      ['Month', 'Payment Date', 'Starting Balance', 'Total Monthly Payment'],
    ],
    body: customerTableData,
    theme: 'grid',
    styles: {
      fontSize: tableFontSize,
      cellPadding: tableCellPadding,
      halign: 'center',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [47, 85, 151],
      fontSize: tableFontSize,
      cellPadding: tableCellPadding,
      halign: 'center',
      valign: 'middle',
    },
    didDrawCell: (data) =>
      strikeThroughPaidCell(customerDoc, paymentStatuses, data),
  })

  const tableEndY = (customerDoc as jsPDF & { lastAutoTable: Table })
    .lastAutoTable.finalY
  const columnGap = 12
  const columnWidth = (pageWidth - 28 - columnGap) / 2
  const rightColumnX = 14 + columnWidth + columnGap

  customerDoc.setFontSize(8)
  customerDoc.setFont('helvetica', 'normal')
  const payerNameLines = customerDoc.splitTextToSize(
    `Payer Name: ${receiptDetails.payerName || '-'}`,
    columnWidth - 2
  )
  const payerIdLines = customerDoc.splitTextToSize(
    `ID/Passport Number: ${receiptDetails.payerIdCardNumber || '-'}`,
    columnWidth - 2
  )
  const payerDetailsLineCount = Math.max(
    payerNameLines.length,
    payerIdLines.length
  )
  const footerHeight = 38 + payerDetailsLineCount * 4
  const footerCandidateTop = tableEndY + 4
  const needsFooterPage =
    footerCandidateTop + footerHeight > pageHeight - footerBottomMargin
  if (needsFooterPage) customerDoc.addPage()
  const footerTop = needsFooterPage ? 12 : footerCandidateTop

  customerDoc.setFont('helvetica', 'bold')
  customerDoc.text('INSTALLMENT PAYER', 14, footerTop + 7)
  // customerDoc.text('SELLER', rightColumnX, footerTop)
  customerDoc.setFont('helvetica', 'normal')
  const payerDetailsY = footerTop + 14
  customerDoc.text(payerNameLines, 14, payerDetailsY)
  customerDoc.text(payerIdLines, rightColumnX, payerDetailsY)
  // customerDoc.text(
  //   `Name: ${receiptDetails.sellerName || 'RT Phone House'}`,
  //   rightColumnX,
  //   footerTop + 16
  // )

  customerDoc.setFont('helvetica', 'bold')
  customerDoc.setFontSize(7)
  const fingerprintLabelY = payerDetailsY + payerDetailsLineCount * 4 + 2
  customerDoc.text("Installment payer's fingerprint", 14, fingerprintLabelY)
  customerDoc.text("Seller's fingerprint", rightColumnX, fingerprintLabelY)
  customerDoc.setFont('helvetica', 'normal')
  const fingerprintBoxY = fingerprintLabelY + 4
  customerDoc.rect(14, fingerprintBoxY, columnWidth, 18)
  customerDoc.rect(rightColumnX, fingerprintBoxY, columnWidth, 18)

  await deliverExportFile(
    customerDoc.output('blob'),
    `${filePrefix}_Customer_Receipt.pdf`
  )
}

export async function exportCustomerScheduleToPDF(
  calc: CalculationResult,
  itemCategory: string,
  itemDescription: string,
  paymentStatuses: ExportPaymentStatus[] = []
) {
  const filePrefix = itemCategory.replaceAll(' ', '_')
  const customerDoc = new jsPDF({ orientation: 'portrait', format: 'a5' })
  const pageWidth = customerDoc.internal.pageSize.getWidth()

  customerDoc.setFontSize(13)
  customerDoc.text('CUSTOMER PAYMENT SCHEDULE', pageWidth / 2, 18, {
    align: 'center',
  })
  customerDoc.setFontSize(8)
  customerDoc.text(`Description: ${itemCategory} - ${itemDescription}`, 14, 28)

  const customerTableData = calc.customerSchedule.map((row, index) => [
    row.month,
    paymentStatuses[index]?.paymentDate ?? row.paymentDate,
    `$${formatDecimal(row.startingBalance)}`,
    `$${formatDecimal(row.totalMonthlyPayment)}`,
  ])
  const tableStartY = 32
  const pageHeight = customerDoc.internal.pageSize.getHeight()
  const bottomMargin = 5
  const availableTableHeight = pageHeight - tableStartY - bottomMargin
  const minCellHeight = Math.min(
    8,
    availableTableHeight / (customerTableData.length + 1)
  )

  autoTable(customerDoc, {
    startY: tableStartY,
    margin: { top: 8, right: 14, bottom: bottomMargin, left: 14 },
    head: [
      ['Month', 'Payment Date', 'Starting Balance', 'Total Monthly Payment'],
    ],
    body: customerTableData,
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: 1.5,
      minCellHeight,
      halign: 'center',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [47, 85, 151],
      minCellHeight,
      halign: 'center',
      valign: 'middle',
    },
    didDrawCell: (data) =>
      strikeThroughPaidCell(customerDoc, paymentStatuses, data),
  })

  await deliverExportFile(
    customerDoc.output('blob'),
    `${filePrefix}_Customer_Schedule.pdf`
  )
}
