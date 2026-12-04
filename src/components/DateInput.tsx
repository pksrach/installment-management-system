'use client'

import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useCallback, useEffect, useId, useRef, useState } from 'react'

type DateInputProps = {
  value: string
  onChange: (value: string) => void
  ariaLabel: string
  className: string
  disabled?: boolean
}

type PopoverPosition = {
  top: number
  left: number
  width: number
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const POPOVER_WIDTH = 288
const POPOVER_HEIGHT = 360

function parseDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (year < 100) date.setFullYear(year)

  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : null
}

function formatDateOnly(date: Date) {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatDisplayDate(value: string) {
  const date = parseDate(value)
  if (!date) return ''

  return `${String(date.getDate()).padStart(2, '0')}/${String(
    date.getMonth() + 1
  ).padStart(2, '0')}/${String(date.getFullYear()).padStart(4, '0')}`
}

function getCalendarDays(month: Date) {
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1)
  const mondayOffset = (firstDay.getDay() + 6) % 7
  const firstCalendarDay = new Date(
    month.getFullYear(),
    month.getMonth(),
    1 - mondayOffset
  )

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(firstCalendarDay)
    date.setDate(firstCalendarDay.getDate() + index)
    return date
  })
}

function formatLongDate(date: Date) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

export default function DateInput({
  value,
  onChange,
  ariaLabel,
  className,
  disabled = false,
}: DateInputProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [visibleMonth, setVisibleMonth] = useState(
    () => parseDate(value) ?? new Date()
  )
  const [popoverPosition, setPopoverPosition] = useState<PopoverPosition>({
    top: 16,
    left: 16,
    width: POPOVER_WIDTH,
  })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const popoverId = useId()
  const selectedDate = parseDate(value)
  const calendarDays = getCalendarDays(visibleMonth)
  const formattedDate = formatDisplayDate(value)

  const updatePopoverPosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return

    const rect = trigger.getBoundingClientRect()
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - 32)
    const left = Math.min(
      Math.max(16, rect.left),
      window.innerWidth - width - 16
    )
    const popoverHeight =
      popoverRef.current?.getBoundingClientRect().height ?? POPOVER_HEIGHT
    const belowTop = rect.bottom + 8
    const top =
      belowTop + popoverHeight <= window.innerHeight - 16
        ? belowTop
        : Math.max(16, rect.top - popoverHeight - 8)

    setPopoverPosition({ top, left, width })
  }, [])

  const openPicker = () => {
    if (disabled) return
    setVisibleMonth(selectedDate ?? new Date())
    updatePopoverPosition()
    setIsOpen(true)
  }

  const closePicker = useCallback((restoreFocus = false) => {
    setIsOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  const selectDate = (date: Date | null) => {
    onChange(date ? formatDateOnly(date) : '')
    closePicker(true)
  }

  useEffect(() => {
    if (!isOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (
        target instanceof Node &&
        !triggerRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        closePicker()
      }
    }

    const handleViewportChange = () => updatePopoverPosition()
    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('resize', handleViewportChange)
    window.addEventListener('scroll', handleViewportChange, true)
    const positionFrame = window.requestAnimationFrame(handleViewportChange)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('resize', handleViewportChange)
      window.removeEventListener('scroll', handleViewportChange, true)
      window.cancelAnimationFrame(positionFrame)
    }
  }, [closePicker, isOpen, updatePopoverPosition])

  const popover =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-label={`${ariaLabel} date picker`}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                closePicker(true)
              }
            }}
            style={{
              position: 'fixed',
              top: popoverPosition.top,
              left: popoverPosition.left,
              width: popoverPosition.width,
            }}
            className="z-[100] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border border-slate-700 bg-slate-800 p-3 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() =>
                  setVisibleMonth(
                    (month) =>
                      new Date(month.getFullYear(), month.getMonth() - 1, 1)
                  )
                }
                className="rounded-lg p-2 text-slate-300 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h3 className="text-sm font-semibold text-white">
                {new Intl.DateTimeFormat('en-GB', {
                  month: 'long',
                  year: 'numeric',
                }).format(visibleMonth)}
              </h3>
              <button
                type="button"
                aria-label="Next month"
                onClick={() =>
                  setVisibleMonth(
                    (month) =>
                      new Date(month.getFullYear(), month.getMonth() + 1, 1)
                  )
                }
                className="rounded-lg p-2 text-slate-300 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((weekday) => (
                <span
                  key={weekday}
                  aria-hidden="true"
                  className="py-1 text-center text-xs font-medium text-slate-400"
                >
                  {weekday}
                </span>
              ))}
              {calendarDays.map((date) => {
                const dateValue = formatDateOnly(date)
                const isSelected = dateValue === value
                const isCurrentMonth =
                  date.getMonth() === visibleMonth.getMonth()
                const isToday = dateValue === formatDateOnly(new Date())

                return (
                  <button
                    key={dateValue}
                    type="button"
                    aria-label={formatLongDate(date)}
                    aria-pressed={isSelected}
                    onClick={() => selectDate(date)}
                    className={`h-9 rounded-lg text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                      isSelected
                        ? 'bg-blue-600 font-semibold text-white'
                        : isCurrentMonth
                          ? 'text-slate-200 hover:bg-slate-700'
                          : 'text-slate-500 hover:bg-slate-700'
                    } ${isToday && !isSelected ? 'ring-1 ring-blue-400' : ''}`}
                  >
                    {date.getDate()}
                  </button>
                )
              })}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-slate-700 pt-3">
              <button
                type="button"
                onClick={() => selectDate(new Date())}
                className="text-xs font-medium text-blue-300 hover:text-blue-200 focus-visible:outline-none focus-visible:underline"
              >
                Today
              </button>
              {value && (
                <button
                  type="button"
                  onClick={() => selectDate(null)}
                  className="text-xs font-medium text-rose-300 hover:text-rose-200 focus-visible:outline-none focus-visible:underline"
                >
                  Clear
                </button>
              )}
            </div>
          </div>,
          document.body
        )
      : null

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`${ariaLabel}: ${formattedDate || 'no date selected'}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={popoverId}
        disabled={disabled}
        onClick={() => (isOpen ? closePicker() : openPicker())}
        className={`inline-flex min-w-0 items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      >
        <CalendarDays className="h-4 w-4 shrink-0 text-slate-400" />
        <span className={formattedDate ? 'text-white' : 'text-slate-500'}>
          {formattedDate || 'dd/mm/yyyy'}
        </span>
      </button>
      {popover}
    </>
  )
}
