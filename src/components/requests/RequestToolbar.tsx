'use client';

import { useId } from 'react';
import {
  ChartColumn,
  ChevronDown,
  LayoutGrid,
  Search,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  getSignalExplanation,
  getStatusExplanation,
} from '@/domain/explanations';
import { translateStatus, translateTeam } from '@/domain/i18n';
import {
  REQUEST_STATUSES,
  TEAMS,
  type RequestStatus,
} from '@/domain/types';
import { InfoHint } from '../HelpTooltip';
import { useLanguage } from '../LanguageProvider';
import { StatusDot } from './RequestLabels';

export type OpSignal =
  | 'needs_update'
  | 'unit_check'
  | 'compliance'
  | 'watching'
  | 'mine';

export type SortMode = 'updated' | 'ai_score' | 'newest' | 'needs_update';
export type ViewMode = 'cards' | 'table';
export type TimingFilter =
  | 'ALL'
  | 'committed'
  | 'provisional'
  | 'not_estimated';

export interface RequestCounts {
  byStatus: Record<string, number>;
  needsUpdate: number;
  compliance: number;
  watching: number;
  unitCheck: number;
  mine: number;
}

interface RequestToolbarProps {
  counts: RequestCounts;
  totalCount: number;
  resultCount: number;
  search: string;
  onSearchChange: (value: string) => void;
  teamFilter: string;
  onTeamFilterChange: (team: string) => void;
  activeStatuses: RequestStatus[];
  onToggleStatus: (status: RequestStatus) => void;
  timingFilter: TimingFilter;
  onTimingFilterChange: (timing: TimingFilter) => void;
  minAiScore: number;
  onMinAiScoreChange: (score: number) => void;
  signals: OpSignal[];
  onToggleSignal: (signal: OpSignal) => void;
  onMineOnlyChange: (mineOnly: boolean) => void;
  canClear: boolean;
  onClear: () => void;
  sortBy: SortMode;
  onSortChange: (sort: SortMode) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  showCharts: boolean;
  onToggleCharts: () => void;
}

export function RequestToolbar({
  counts,
  totalCount,
  resultCount,
  search,
  onSearchChange,
  teamFilter,
  onTeamFilterChange,
  activeStatuses,
  onToggleStatus,
  timingFilter,
  onTimingFilterChange,
  minAiScore,
  onMinAiScoreChange,
  signals,
  onToggleSignal,
  onMineOnlyChange,
  canClear,
  onClear,
  sortBy,
  onSortChange,
  viewMode,
  onViewModeChange,
  showCharts,
  onToggleCharts,
}: RequestToolbarProps) {
  const { lang, t } = useLanguage();
  const id = useId();
  const mineOnly = signals.includes('mine');

  const signalOptions: Array<{ key: OpSignal; label: string; count: number }> =
    [
      {
        key: 'needs_update',
        label: t('sigNeedsUpdate'),
        count: counts.needsUpdate,
      },
      { key: 'unit_check', label: t('sigUnitCheck'), count: counts.unitCheck },
      {
        key: 'compliance',
        label: t('sigCompliance'),
        count: counts.compliance,
      },
      { key: 'watching', label: t('sigWatching'), count: counts.watching },
    ];

  const moreFilterCount =
    signals.filter((s) => s !== 'mine').length +
    (timingFilter !== 'ALL' ? 1 : 0) +
    (minAiScore > 0 ? 1 : 0);

  const statusLabel =
    activeStatuses.length === 0
      ? t('allStatuses')
      : activeStatuses.length === 1
        ? translateStatus(activeStatuses[0], lang)
        : lang === 'fr'
          ? `${activeStatuses.length} statuts`
          : `${activeStatuses.length} statuses`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={mineOnly ? 'mine' : 'all'}
          onValueChange={(value) => {
            if (value) onMineOnlyChange(value === 'mine');
          }}
          aria-label={lang === 'fr' ? 'Demandes affichées' : 'Requests shown'}
        >
          <ToggleGroupItem value="mine">
            {t('sigMine')}
            <span className="text-muted-foreground tabular-nums">
              {counts.mine}
            </span>
          </ToggleGroupItem>
          <ToggleGroupItem value="all">
            {t('allRequests')}
            <span className="text-muted-foreground tabular-nums">
              {totalCount}
            </span>
          </ToggleGroupItem>
        </ToggleGroup>

        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect
            size="sm"
            aria-label={lang === 'fr' ? 'Trier les demandes' : 'Sort requests'}
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as SortMode)}
          >
            <option value="updated">{t('sortUpdated')}</option>
            <option value="newest">{t('sortNewest')}</option>
            <option value="needs_update">{t('sortNeedsUpdate')}</option>
            <option value="ai_score">{t('sortAiScore')}</option>
          </NativeSelect>

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={showCharts}
            aria-label={t('chartsToggle')}
            onClick={onToggleCharts}
            className="aria-pressed:bg-accent"
          >
            <ChartColumn />
            <span className="hidden sm:inline">{t('chartsToggle')}</span>
          </Button>

          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            className="hidden md:flex"
            value={viewMode}
            onValueChange={(value) => {
              if (value) onViewModeChange(value as ViewMode);
            }}
            aria-label={lang === 'fr' ? 'Affichage' : 'View'}
          >
            <ToggleGroupItem
              value="table"
              aria-label={t('tableView')}
              title={t('tableView')}
            >
              <Table2 />
            </ToggleGroupItem>
            <ToggleGroupItem
              value="cards"
              aria-label={t('cardsView')}
              title={t('cardsView')}
            >
              <LayoutGrid />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full md:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="text"
            aria-label={t('searchPlaceholder')}
            placeholder={t('searchPlaceholder')}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pr-9 pl-9"
          />
          {search && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={
                lang === 'fr' ? 'Effacer la recherche' : 'Clear search'
              }
              onClick={() => onSearchChange('')}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground"
            >
              <X />
            </Button>
          )}
        </div>

        <NativeSelect
          aria-label={lang === 'fr' ? 'Filtrer par équipe' : 'Filter by team'}
          wrapperClassName="min-w-24 flex-1 md:flex-none"
          value={teamFilter}
          onChange={(e) => onTeamFilterChange(e.target.value)}
        >
          <option value="ALL">{t('allTeams')}</option>
          {TEAMS.map((team) => (
            <option key={team} value={team}>
              {translateTeam(team, lang)}
            </option>
          ))}
        </NativeSelect>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="border-input bg-transparent font-normal"
            >
              {statusLabel}
              <ChevronDown className="text-muted-foreground opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            {REQUEST_STATUSES.map((status) => (
              <DropdownMenuCheckboxItem
                key={status}
                checked={activeStatuses.includes(status)}
                onCheckedChange={() => onToggleStatus(status)}
                onSelect={(e) => e.preventDefault()}
                title={getStatusExplanation(status, lang).body}
              >
                <StatusDot status={status} />
                <span className="flex-1">{translateStatus(status, lang)}</span>
                <span className="text-muted-foreground tabular-nums">
                  {counts.byStatus[status] ?? 0}
                </span>
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="border-input bg-transparent font-normal"
            >
              <SlidersHorizontal className="text-muted-foreground" />
              {t('filters')}
              {moreFilterCount > 0 && (
                <span className="font-medium text-primary tabular-nums">
                  {moreFilterCount}
                </span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            aria-label={t('filters')}
            className="w-80 space-y-4"
          >
            <div className="space-y-2.5">
              {signalOptions.map((option) => {
                const explanation = getSignalExplanation(option.key, lang);
                const inputId = `${id}-${option.key}`;
                return (
                  <div key={option.key} className="flex items-center gap-2.5">
                    <Checkbox
                      id={inputId}
                      checked={signals.includes(option.key)}
                      onCheckedChange={() => onToggleSignal(option.key)}
                    />
                    <Label htmlFor={inputId} className="flex-1 font-normal">
                      {option.label}
                    </Label>
                    <InfoHint
                      title={explanation.title}
                      content={explanation.body}
                      placement="bottom"
                      align="end"
                    />
                    <span className="w-5 text-right text-sm text-muted-foreground tabular-nums">
                      {option.count}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5 border-t pt-4">
              <Label htmlFor={`${id}-timing`}>
                {lang === 'fr' ? 'Délai prévu' : 'When to expect it'}
              </Label>
              <NativeSelect
                id={`${id}-timing`}
                wrapperClassName="w-full"
                value={timingFilter}
                onChange={(e) =>
                  onTimingFilterChange(e.target.value as TimingFilter)
                }
              >
                <option value="ALL">{t('allTiming')}</option>
                <option value="committed">{t('committedDate')}</option>
                <option value="provisional">{t('estimateProvisional')}</option>
                <option value="not_estimated">{t('notEstimated')}</option>
              </NativeSelect>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor={`${id}-score`}>{t('minAiScore')}</Label>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {minAiScore}
                </span>
              </div>
              <input
                id={`${id}-score`}
                type="range"
                min={0}
                max={90}
                step={5}
                value={minAiScore}
                onChange={(e) => onMinAiScoreChange(Number(e.target.value))}
                className="w-full cursor-pointer accent-primary"
              />
            </div>
          </PopoverContent>
        </Popover>

        {canClear && (
          <Button type="button" variant="ghost" onClick={onClear}>
            {t('reset')}
          </Button>
        )}

        <span
          role="status"
          className="ml-auto text-sm text-muted-foreground tabular-nums max-md:sr-only"
        >
          {lang === 'fr'
            ? `${resultCount} demande${resultCount > 1 ? 's' : ''}`
            : `${resultCount} request${resultCount === 1 ? '' : 's'}`}
        </span>
      </div>
    </div>
  );
}
