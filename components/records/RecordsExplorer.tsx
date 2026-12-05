'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { trackSftdEvent } from '@/lib/analytics';
import {
  escapePostgresLikeLiteral,
  matchesLiteralSubstring,
  type RecordSortField,
} from '@/lib/recordsSearch';
import {
  AtmosphericBadge,
  DataTable,
  GlassCard,
  PrimaryButton,
  type ColumnDef,
} from '@/components/canopy/primitives';

export interface UnifiedRecordRow extends Record<string, unknown> {
  id: string;
  pull_quote: string;
  verification_tier: string;
  created_at: string;
  agency_codes: string[];
}

interface RecordsExplorerProps {
  initialRows: UnifiedRecordRow[];
  initialTotal: number;
  totalFallenCount: number;
  totalSparedCount: number;
}

const AGENCIES = ['ALL', 'OSHA', 'EPA', 'FDA', 'USDA', 'CPSC', 'DOT', 'SEC'] as const;
const PAGE_SIZE = 50;

const SORT_LABELS: Record<RecordSortField, string> = {
  created_at: 'Logged Date',
  pull_quote: 'Summary',
  verification_tier: 'Source Tier',
};

export default function RecordsExplorer({
  initialRows,
  initialTotal,
  totalFallenCount,
  totalSparedCount,
}: RecordsExplorerProps) {
  const router = useRouter();
  const [rows, setRows] = useState<UnifiedRecordRow[]>(initialRows);
  const [totalCount, setTotalCount] = useState<number>(initialTotal);
  const [activeAgencies, setActiveAgencies] = useState<string[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [sortField, setSortField] = useState<RecordSortField>('created_at');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [page, setPage] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);
  const tableContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scrollEl = tableContainerRef.current?.querySelector<HTMLElement>(
      '[data-testid="canopy-data-table-scroll-container"]',
    );
    if (scrollEl) {
      scrollEl.setAttribute('tabindex', '0');
      scrollEl.setAttribute('role', 'region');
      scrollEl.setAttribute('aria-label', 'Regulatory records table');
    }
  }, [rows, isLoading]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const fetchRecords = useCallback(
    async (
      agencies: string[],
      queryText: string,
      field: RecordSortField,
      ascending: boolean,
      pageIndex: number,
    ) => {
      const reqId = ++requestIdRef.current;
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const supabase = await createClient();
        const trimmedQuery = queryText.trim();
        const from = pageIndex * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;

        if (trimmedQuery) {
          const rpcRes = await supabase
            .rpc(
              'search_unified_stories_pool',
              {
                p_agencies: agencies.length > 0 ? agencies : null,
                p_query: trimmedQuery,
              },
              { count: 'exact' },
            )
            .order(field, { ascending })
            .order('id', { ascending: true })
            .range(from, to);

          if (reqId !== requestIdRef.current) return;

          if (!rpcRes.error) {
            setRows((rpcRes.data ?? []) as UnifiedRecordRow[]);
            setTotalCount(rpcRes.count ?? 0);
            return;
          }

          // Fallback only if the DB RPC migration is not yet applied (PGRST202 / 42883).
          const isMissingRpc =
            rpcRes.error.code === 'PGRST202' || rpcRes.error.code === '42883';
          if (!isMissingRpc) {
            console.error('[RecordsExplorer] Search RPC failed:', rpcRes.error.message);
            setErrorMsg('Unable to load records right now. Please try again.');
            return;
          }

          let fallbackQuery = supabase
            .from('unified_stories_pool')
            .select('id, pull_quote, verification_tier, created_at, agency_codes', {
              count: 'exact',
            });

          if (agencies.length > 0) {
            fallbackQuery = fallbackQuery.overlaps('agency_codes', agencies);
          }

          // PostgREST rewrites '*' inside ilike patterns, so pass only wildcard-safe
          // escaped text when '*' is absent; otherwise filter literally client-side.
          if (!trimmedQuery.includes('*')) {
            fallbackQuery = fallbackQuery.ilike(
              'pull_quote',
              `%${escapePostgresLikeLiteral(trimmedQuery)}%`,
            );
          }

          const fbRes = await fallbackQuery
            .order(field, { ascending })
            .order('id', { ascending: true })
            .range(from, to);

          if (reqId !== requestIdRef.current) return;

          if (fbRes.error) {
            console.error('[RecordsExplorer] Fallback query failed:', fbRes.error.message);
            setErrorMsg('Unable to load records right now. Please try again.');
            return;
          }

          const rawRows = (fbRes.data ?? []) as UnifiedRecordRow[];
          const filteredRows = trimmedQuery.includes('*')
            ? rawRows.filter((r) => matchesLiteralSubstring(r.pull_quote, trimmedQuery))
            : rawRows;
          setRows(filteredRows);
          setTotalCount(
            trimmedQuery.includes('*') ? filteredRows.length : (fbRes.count ?? filteredRows.length),
          );
          return;
        }

        let query = supabase
          .from('unified_stories_pool')
          .select('id, pull_quote, verification_tier, created_at, agency_codes', {
            count: 'exact',
          });

        if (agencies.length > 0) {
          query = query.overlaps('agency_codes', agencies);
        }

        const { data, count, error } = await query
          .order(field, { ascending })
          .order('id', { ascending: true })
          .range(from, to);

        if (reqId !== requestIdRef.current) return;

        if (error) {
          console.error('[RecordsExplorer] Failed to load records:', error.message);
          setErrorMsg('Unable to load records right now. Please try again.');
          return;
        }

        setRows((data ?? []) as UnifiedRecordRow[]);
        setTotalCount(count ?? 0);
      } catch (err) {
        if (reqId !== requestIdRef.current) return;
        console.error('[RecordsExplorer] Unexpected error:', err);
        setErrorMsg('Unable to load records right now. Please try again.');
      } finally {
        if (reqId === requestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [],
  );

  const handleToggleAgency = (agency: string) => {
    const next =
      agency === 'ALL'
        ? []
        : activeAgencies.includes(agency)
          ? activeAgencies.filter((a) => a !== agency)
          : [...activeAgencies, agency];

    setActiveAgencies(next);
    setPage(0);
    trackSftdEvent('agency_filter_change', { agencies: next, filter_count: next.length });
    void fetchRecords(next, searchInput, sortField, sortAsc, 0);
  };

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      setPage(0);
      void fetchRecords(activeAgencies, value, sortField, sortAsc, 0);
    }, 300);
  };

  const handleSortFieldChange = (nextField: RecordSortField) => {
    const nextAsc = nextField === 'pull_quote';
    setSortField(nextField);
    setSortAsc(nextAsc);
    setPage(0);
    void fetchRecords(activeAgencies, searchInput, nextField, nextAsc, 0);
  };

  const handleToggleSortDirection = () => {
    const nextAsc = !sortAsc;
    setSortAsc(nextAsc);
    setPage(0);
    void fetchRecords(activeAgencies, searchInput, sortField, nextAsc, 0);
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    void fetchRecords(activeAgencies, searchInput, sortField, sortAsc, nextPage);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const sortDirectionLabel =
    sortField === 'pull_quote'
      ? sortAsc
        ? 'A → Z'
        : 'Z → A'
      : sortAsc
        ? 'Oldest / Lowest'
        : 'Newest / Highest';

  // Keep sorting server-side via controlled controls above instead of DataTable's
  // pointer-only per-page headers so sort order spans all pages and works via keyboard.
  const columns = useMemo<ColumnDef<UnifiedRecordRow>[]>(
    () => [
      {
        key: 'pull_quote',
        header: 'Summary',
        minWidth: 260,
        render: (val, row) => {
          const text = typeof val === 'string' && val.trim() ? val : 'Regulatory record';
          return (
            <Link
              href={`/story/${row.id}`}
              onClick={(e) => e.stopPropagation()}
              style={{
                color: '#F0EEE9',
                textDecoration: 'none',
                display: 'inline-block',
                maxWidth: '460px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
              title={text}
            >
              {text}
            </Link>
          );
        },
      },
      {
        key: 'agency_codes',
        header: 'Agency',
        minWidth: 110,
        render: (_val, row) => {
          const codes = Array.isArray(row.agency_codes) ? row.agency_codes : [];
          return (
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              {codes.map((code) => (
                <AtmosphericBadge key={code} variant="neutral" size="sm" label={code} />
              ))}
            </div>
          );
        },
      },
      {
        key: 'verification_tier',
        header: 'Source',
        minWidth: 130,
        render: (val) => {
          const isAnchor = val === 'ANCHOR';
          return (
            <AtmosphericBadge
              variant={isAnchor ? 'telemetry' : 'core'}
              size="sm"
              label={isAnchor ? 'Verified / Federal' : 'Community'}
            />
          );
        },
      },
      {
        key: 'created_at',
        header: 'Logged',
        minWidth: 120,
        render: (val) => {
          if (typeof val !== 'string') return '—';
          return new Date(val).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          });
        },
      },
    ],
    [],
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Summary, Search & Keyboard Sort Card */}
      <GlassCard
        variant="default"
        padding="md"
        style={{
          borderRadius: 16,
          backgroundColor: 'rgba(19, 19, 26, 0.82)',
          borderColor: 'rgba(255, 255, 255, 0.1)',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            marginBottom: '16px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <AtmosphericBadge
              variant="core"
              statusDot
              label={`${totalFallenCount.toLocaleString()} Fallen`}
            />
            <AtmosphericBadge
              variant="telemetry"
              statusDot
              label={`${totalSparedCount.toLocaleString()} Spared`}
            />
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '10px',
              flex: '1 1 320px',
              justifyContent: 'flex-end',
            }}
          >
            <input
              id="records-search"
              type="search"
              value={searchInput}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search incidents & stories…"
              aria-label="Search records by summary text"
              style={{
                flex: '1 1 200px',
                minWidth: '180px',
                minHeight: '40px',
                padding: '8px 14px',
                borderRadius: '10px',
                background: 'rgba(10, 10, 15, 0.8)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                color: '#F0EEE9',
                fontSize: '0.875rem',
              }}
            />

            <select
              id="records-sort-by"
              value={sortField}
              onChange={(e) => handleSortFieldChange(e.target.value as RecordSortField)}
              aria-label="Sort records by"
              style={{
                minHeight: '40px',
                padding: '8px 12px',
                borderRadius: '10px',
                background: 'rgba(10, 10, 15, 0.8)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                color: '#F0EEE9',
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
            >
              {(Object.keys(SORT_LABELS) as RecordSortField[]).map((key) => (
                <option key={key} value={key}>
                  Sort: {SORT_LABELS[key]}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleToggleSortDirection}
              aria-label={`Sort direction: ${sortDirectionLabel}. Activate to reverse order.`}
              aria-pressed={sortAsc}
              style={{
                minHeight: '40px',
                padding: '8px 12px',
                borderRadius: '10px',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                color: '#F0EEE9',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {sortAsc ? '↑' : '↓'} {sortDirectionLabel}
            </button>
          </div>
        </div>

        {/* Additive Multi-Select Agency Filters */}
        <div
          role="group"
          aria-label="Filter records by agency"
          style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}
        >
          {AGENCIES.map((agency) => {
            const isActive =
              agency === 'ALL'
                ? activeAgencies.length === 0
                : activeAgencies.includes(agency);
            return (
              <button
                key={agency}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleToggleAgency(agency)}
                style={{
                  minHeight: '34px',
                  padding: '6px 14px',
                  borderRadius: '9999px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  cursor: 'pointer',
                  border: isActive
                    ? '1px solid #FF6B35'
                    : '1px solid rgba(255, 255, 255, 0.14)',
                  background: isActive
                    ? 'rgba(255, 107, 53, 0.22)'
                    : 'rgba(255, 255, 255, 0.04)',
                  color: isActive ? '#FF8C5A' : '#D6D3D1',
                }}
              >
                {agency}
              </button>
            );
          })}
        </div>
      </GlassCard>

      {/* Live Status Line */}
      <div
        aria-live="polite"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          color: 'rgba(255, 255, 255, 0.72)',
          fontSize: '0.85rem',
        }}
      >
        <span>
          {isLoading
            ? 'Updating records…'
            : `Showing ${rows.length.toLocaleString()} of ${totalCount.toLocaleString()} matching records`}
          {!isLoading && activeAgencies.length > 0 ? ` (${activeAgencies.join(' + ')})` : ''}
        </span>
        <span>
          Page {page + 1} of {totalPages.toLocaleString()}
        </span>
      </div>

      {errorMsg && (
        <div
          role="alert"
          style={{
            padding: '12px 16px',
            borderRadius: '12px',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            background: 'rgba(239, 68, 68, 0.12)',
            color: '#FCA5A5',
            fontSize: '0.875rem',
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Accessible DataTable (kept mounted across page/sort transitions) */}
      <div
        ref={tableContainerRef}
        aria-busy={isLoading}
        style={{ opacity: isLoading ? 0.6 : 1, transition: 'opacity 150ms ease' }}
      >
        <DataTable<UnifiedRecordRow>
          columns={columns}
          data={rows}
          getRowId={(row) => row.id}
          onRowClick={(row) => {
            trackSftdEvent('record_preview_open', { record_id: row.id });
            router.push(`/story/${row.id}`);
          }}
          rowActions={(row) => (
            <Link
              href={`/story/${row.id}`}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Read record ${row.id}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '32px',
                padding: '4px 8px',
                color: '#FF8C5A',
                fontSize: '0.8rem',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              Read →
            </Link>
          )}
          maxHeight={560}
          rowHeight={52}
          emptyState="No matching records found for the current filters."
        />
      </div>

      {/* Pagination Controls */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
        }}
      >
        <PrimaryButton
          variant="glass"
          size="sm"
          disabled={page === 0 || isLoading}
          onPress={() => handlePageChange(Math.max(0, page - 1))}
          style={{ minHeight: 36 }}
        >
          ← Previous
        </PrimaryButton>
        <PrimaryButton
          variant="glass"
          size="sm"
          disabled={page + 1 >= totalPages || isLoading}
          onPress={() => handlePageChange(Math.min(totalPages - 1, page + 1))}
          style={{ minHeight: 36 }}
        >
          Next →
        </PrimaryButton>
      </div>
    </div>
  );
}
