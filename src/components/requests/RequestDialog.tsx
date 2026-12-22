'use client';

import { useId, useLayoutEffect, useRef } from 'react';
import { cn } from 'cn';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useLanguage } from '../LanguageProvider';

/**
 * These dialogs open from state rather than a Radix trigger, so Radix has
 * nothing to hand focus back to. Remember what was focused and restore it.
 */
export function useReturnFocus() {
  const previous = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!previous.current && document.activeElement instanceof HTMLElement) {
      previous.current = document.activeElement;
    }
  }, []);
  return (event: Event) => {
    event.preventDefault();
    if (previous.current?.isConnected) previous.current.focus();
  };
}

export function DialogCloseButton({ label }: { label: string }) {
  return (
    <DialogClose asChild>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        className="absolute top-3 right-3 text-muted-foreground"
      >
        <X />
      </Button>
    </DialogClose>
  );
}

interface RequestDialogProps {
  onClose: () => void;
  title: string;
  description?: React.ReactNode;
  closeLabel: string;
  className?: string;
  children: React.ReactNode;
}

/** Mount to open, unmount to close. */
export function RequestDialog({
  onClose,
  title,
  description,
  closeLabel,
  className,
  children,
}: RequestDialogProps) {
  const returnFocus = useReturnFocus();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={returnFocus}
        className={cn(
          'max-h-[90dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto rounded-3xl border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)] sm:p-6',
          className
        )}
        {...(description ? {} : { 'aria-describedby': undefined })}
      >
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
        <DialogCloseButton label={closeLabel} />
      </DialogContent>
    </Dialog>
  );
}

export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ChoiceButton({
  selected,
  className,
  ...props
}: React.ComponentProps<typeof Button> & { selected: boolean }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={selected}
      className={cn(
        'font-normal shadow-none',
        selected &&
          'border-primary bg-primary/10 font-medium text-primary hover:bg-primary/15 hover:text-primary dark:border-primary dark:bg-primary/15',
        className
      )}
      {...props}
    />
  );
}

export function UnitPicker<T extends string>({
  label,
  options,
  selected,
  max,
  onToggle,
}: {
  label: string;
  options: Array<{ value: T; label: string }>;
  selected: T[];
  max: number;
  onToggle: (value: T) => void;
}) {
  const { lang } = useLanguage();
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span id={id} className="font-medium">
          {label}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {lang === 'fr'
            ? `${selected.length} sur ${max} max.`
            : `${selected.length} of ${max} max`}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const isSelected = selected.includes(option.value);
          return (
            <ChoiceButton
              key={option.value}
              selected={isSelected}
              disabled={!isSelected && selected.length >= max}
              onClick={() => onToggle(option.value)}
            >
              {option.label}
            </ChoiceButton>
          );
        })}
      </div>
    </div>
  );
}
