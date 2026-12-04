'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'

type ScrollAreaProps = {
  id?: string
  ariaLabel: string
  className: string
  children: ReactNode
  onClick?: React.MouseEventHandler<HTMLDivElement>
  onBlur?: React.FocusEventHandler<HTMLDivElement>
}

export default function ScrollArea({
  id,
  ariaLabel,
  className,
  children,
  onClick,
  onBlur,
}: ScrollAreaProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [scrollState, setScrollState] = useState({
    hasOverflow: false,
    isAtTop: true,
    isAtBottom: true,
  })

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return

    const updateScrollState = () => {
      const maxScrollTop = element.scrollHeight - element.clientHeight
      const nextState = {
        hasOverflow: maxScrollTop > 1,
        isAtTop: element.scrollTop <= 1,
        isAtBottom: element.scrollTop >= maxScrollTop - 1,
      }

      setScrollState((current) =>
        current.hasOverflow === nextState.hasOverflow &&
        current.isAtTop === nextState.isAtTop &&
        current.isAtBottom === nextState.isAtBottom
          ? current
          : nextState
      )
    }

    updateScrollState()
    element.addEventListener('scroll', updateScrollState, { passive: true })
    window.addEventListener('resize', updateScrollState)

    return () => {
      element.removeEventListener('scroll', updateScrollState)
      window.removeEventListener('resize', updateScrollState)
    }
  }, [children])

  const scrollToTop = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const scrollToBottom = () => {
    const element = scrollRef.current
    element?.scrollTo({ top: element.scrollHeight, behavior: 'smooth' })
  }

  return (
    <div className="min-w-0">
      <div
        ref={scrollRef}
        id={id}
        role="region"
        aria-label={ariaLabel}
        tabIndex={0}
        onClick={onClick}
        onBlur={onBlur}
        className={className}
      >
        {children}
      </div>
      {scrollState.hasOverflow && (
        <div
          role="group"
          aria-label={`Scroll controls for ${ariaLabel}`}
          className="mt-2 flex justify-end gap-2"
        >
          <button
            type="button"
            onClick={scrollToTop}
            disabled={scrollState.isAtTop}
            aria-label={`Scroll ${ariaLabel} to top`}
            title="Scroll to top"
            className="rounded-lg border border-slate-600 bg-slate-800 p-2 text-slate-300 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={scrollToBottom}
            disabled={scrollState.isAtBottom}
            aria-label={`Scroll ${ariaLabel} to bottom`}
            title="Scroll to bottom"
            className="rounded-lg border border-slate-600 bg-slate-800 p-2 text-slate-300 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  )
}
