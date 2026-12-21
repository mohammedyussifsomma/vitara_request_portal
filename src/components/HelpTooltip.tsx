'use client';

import { useId, useState } from 'react';
import { HelpCircle } from 'lucide-react';

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';
export type TooltipAlign = 'center' | 'start' | 'end';

interface HelpTooltipProps {
  title?: string;
  content: string;
  placement?: TooltipPlacement;
  align?: TooltipAlign;
  children: React.ReactNode;
  className?: string;
}

function getPositionClasses(
  placement: TooltipPlacement,
  align: TooltipAlign
): string {
  if (placement === 'left') {
    return 'right-full top-1/2 -translate-y-1/2 mr-2';
  }
  if (placement === 'right') {
    return 'left-full top-1/2 -translate-y-1/2 ml-2';
  }

  const vertical =
    placement === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2';
  const horizontal =
    align === 'start'
      ? 'left-0'
      : align === 'end'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return `${vertical} ${horizontal}`;
}

/**
 * Accessible, jitter-free hover/focus tooltip for badges, headers, and controls.
 * Keeps pointer-events-none on the floating card so mouse entry never flickers.
 */
export function HelpTooltip({
  title,
  content,
  placement = 'top',
  align = 'center',
  children,
  className = 'inline-flex items-center',
}: HelpTooltipProps) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const tooltipId = useId();
  const open = hovered || pinned;
  const isFullWidth =
    className.includes('w-full') ||
    className.includes('flex-1') ||
    className.includes('block');

  return (
    <span
      className={`relative ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        setPinned(false);
      }}
      onFocus={() => setHovered(true)}
      onBlur={() => {
        setHovered(false);
        setPinned(false);
      }}
      onTouchStart={() => setPinned((v) => !v)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setHovered(false);
          setPinned(false);
        }
      }}
    >
      <span
        aria-describedby={open ? tooltipId : undefined}
        className={
          isFullWidth
            ? 'flex w-full min-w-0 items-center'
            : 'inline-flex min-w-0 max-w-full items-center'
        }
      >
        {children}
      </span>

      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`pointer-events-none absolute z-50 w-60 max-w-[min(260px,80vw)] rounded-2xl border px-3 py-2.5 text-left shadow-xl animate-tooltip-pop ${getPositionClasses(
            placement,
            align
          )}`}
          style={{
            backgroundColor: 'var(--header-bg)',
            borderColor: 'var(--header-border)',
            color: 'var(--header-text)',
          }}
        >
          {title && (
            <span
              className="block text-[11px] font-semibold leading-snug"
              style={{ color: 'var(--header-accent)' }}
            >
              {title}
            </span>
          )}
          <span
            className={`block text-[11px] leading-relaxed ${
              title ? 'mt-0.5' : ''
            }`}
            style={{ color: 'var(--header-text)' }}
          >
            {content}
          </span>
        </span>
      )}
    </span>
  );
}

interface InfoHintProps {
  title?: string;
  content: string;
  label?: string;
  placement?: TooltipPlacement;
  align?: TooltipAlign;
  className?: string;
}

/**
 * Compact hover/focus/tap "?" trigger for explaining KPIs, filters, and settings.
 */
export function InfoHint({
  title,
  content,
  label = 'Explain this',
  placement = 'top',
  align = 'center',
  className = '',
}: InfoHintProps) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const tooltipId = useId();
  const open = pinned || hovered;

  return (
    <span
      className={`relative inline-flex items-center ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        setPinned(false);
      }}
      onBlur={() => {
        setHovered(false);
        setPinned(false);
      }}
    >
      <button
        type="button"
        aria-label={title ? `${label}: ${title}` : label}
        aria-describedby={open ? tooltipId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((v) => !v);
        }}
        onFocus={() => setHovered(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setHovered(false);
            setPinned(false);
          }
        }}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] cursor-pointer"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`pointer-events-none absolute z-50 w-60 max-w-[min(260px,80vw)] rounded-2xl border px-3 py-2.5 text-left shadow-xl animate-tooltip-pop ${getPositionClasses(
            placement,
            align
          )}`}
          style={{
            backgroundColor: 'var(--header-bg)',
            borderColor: 'var(--header-border)',
            color: 'var(--header-text)',
          }}
        >
          {title && (
            <span
              className="block text-[11px] font-semibold leading-snug"
              style={{ color: 'var(--header-accent)' }}
            >
              {title}
            </span>
          )}
          <span
            className={`block text-[11px] leading-relaxed ${
              title ? 'mt-0.5' : ''
            }`}
            style={{ color: 'var(--header-text)' }}
          >
            {content}
          </span>
        </span>
      )}
    </span>
  );
}
