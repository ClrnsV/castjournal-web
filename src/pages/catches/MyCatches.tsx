import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { catchesApi } from '../../api/catches';
import type { Catch, PagedResult } from '../../types/catch';
import { PageHeader } from '../../components/PageHeader';
import { CatchRowSkeleton } from '../../components/CatchRowSkeleton';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type SortOption = 'newest' | 'heaviest' | 'longest';

const SORT_OPTIONS: { value: SortOption; label: string; sortBy: 'catchdate' | 'weight' | 'length' }[] = [
  { value: 'newest', label: 'Newest', sortBy: 'catchdate' },
  { value: 'heaviest', label: 'Heaviest', sortBy: 'weight' },
  { value: 'longest', label: 'Longest', sortBy: 'length' },
];

export function MyCatches() {
  const [result, setResult] = useState<PagedResult<Catch> | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sort, setSort] = useState<SortOption>('newest');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadCatches() {
      setIsLoading(true);
      setError(null);
      try {
        const sortBy = SORT_OPTIONS.find((o) => o.value === sort)!.sortBy;
        const res = await catchesApi.search({
          searchTerm: searchTerm || undefined,
          sortBy,
          sortDescending: true,
          page,
          pageSize: 10,
        });
        if (!cancelled) setResult(res);
      } catch {
        if (!cancelled) setError('Could not load your catches.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    loadCatches();
    return () => { cancelled = true; };
  }, [searchTerm, sort, page]);

  return (
    <div>
      <PageHeader
        title="My Catches"
        action={<Link to="/catches/new"><Button>+ Log a catch</Button></Link>}
      >
        <div className="mt-4 flex items-center gap-3">
          <Input
            type="search"
            placeholder="Search notes, gear, species..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
            className="flex-1"
          />
          <Select
            items={SORT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            value={sort}
            onValueChange={(v) => {
              if (!v) return;
              setSort(v as SortOption);
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="Sort catches" className="w-32 shrink-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </PageHeader>

      <div className="pt-6">
        {isLoading && (
          <div className="flex flex-col gap-3">
            <CatchRowSkeleton />
            <CatchRowSkeleton />
            <CatchRowSkeleton />
            <CatchRowSkeleton />
          </div>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}

        {!isLoading && result && result.items.length === 0 && (
          <Card>
            <CardContent className="text-center text-muted-foreground">
              {searchTerm.trim() ? (
                <p>No catches match your search.</p>
              ) : (
                <>
                  <p>You haven't logged a catch yet.</p>
                  <Link to="/catches/new"><Button>Log your first catch</Button></Link>
                </>
              )}
            </CardContent>
          </Card>
        )}

        <div className="flex flex-col gap-3">
          {result?.items.map((c) => (
            <Link key={c.id} to={`/catches/${c.id}`} className="text-inherit no-underline">
              <Card interactive>
                <CardContent className="flex flex-row items-center justify-between">
                  <div>
                    <strong>{c.speciesName ?? 'Unknown species'}</strong>
                    <div className="font-mono text-sm text-muted-foreground">
                      {c.weight != null ? `${c.weight} kg · ` : ''}
                      {c.locationName ?? 'Private spot'} · {new Date(c.catchDate).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="text-brass">♡ {c.likeCount}</div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>

        {result && result.totalPages > 1 && (
          <div className="mt-6 flex items-center justify-center gap-2">
            <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <span className="text-sm text-muted-foreground">Page {result.page} of {result.totalPages}</span>
            <Button variant="outline" disabled={page >= result.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        )}
      </div>
    </div>
  );
}