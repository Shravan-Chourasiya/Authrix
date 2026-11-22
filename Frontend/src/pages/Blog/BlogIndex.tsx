import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Search } from 'lucide-react';
import {
  BLOG_CATEGORIES,
  formatPostDate,
  getSortedPosts,
  type BlogCategory,
} from '@/content/blog';
import { FadeIn } from '@/components/motion/FadeIn';
import { Aurora } from '@/components/marketing/Aurora';
import { MarketingCTA } from '@/components/marketing/MarketingCTA';
import { cn } from '@/lib/utils';

const ALL = 'All' as const;
type Filter = typeof ALL | BlogCategory;

const FILTERS: Filter[] = [ALL, ...BLOG_CATEGORIES];

export default function BlogIndex() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>(ALL);

  const posts = useMemo(() => getSortedPosts(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    return posts.filter((post) => {
      const matchesFilter = filter === ALL || post.category === filter;
      if (!matchesFilter) return false;
      if (!q) return true;

      return (
        post.title.toLowerCase().includes(q) ||
        post.excerpt.toLowerCase().includes(q) ||
        post.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [posts, query, filter]);

  // Only feature the newest post when the list is unfiltered, so the featured
  // card never duplicates an entry in the grid below it.
  const isUnfiltered = filter === ALL && query.trim() === '';
  const [featured, ...rest] = filtered;
  const showFeatured = isUnfiltered && Boolean(featured);
  const gridPosts = showFeatured ? rest : filtered;

  return (
    <div className="relative min-h-screen overflow-hidden px-6 pb-24 pt-8 md:pt-10">
      <Aurora />

      <div className="relative mx-auto max-w-7xl">
        <FadeIn>
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface-elevated/60 px-3 py-1 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
              Blog
            </div>
            <h1 className="font-display text-4xl font-bold tracking-tight text-gradient md:text-5xl">
              Notes from building Authrix
            </h1>
            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
              How the authentication, API key and session layers actually work —
              written against the implementation in this codebase rather than in
              the abstract.
            </p>
          </div>
        </FadeIn>

        <FadeIn delay={0.08}>
          <div className="mx-auto mt-10 max-w-3xl space-y-4">
            <div className="relative" role="search">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <label htmlFor="blog-search" className="sr-only">
                Search articles
              </label>
              <input
                id="blog-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search articles, topics, or tags..."
                className="w-full rounded-xl border border-border bg-background/60 py-3.5 pl-11 pr-4 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div
              className="flex flex-wrap justify-center gap-2"
              role="group"
              aria-label="Filter articles by category"
            >
              {FILTERS.map((item) => {
                const active = filter === item;

                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setFilter(item)}
                    aria-pressed={active}
                    className={cn(
                      'rounded-full border px-4 py-2 text-sm font-medium transition-colors',
                      active
                        ? 'border-primary/50 bg-primary/10 text-primary'
                        : 'border-border bg-surface-elevated/60 text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>
        </FadeIn>

        {filtered.length === 0 ? (
          <div className="mx-auto mt-16 max-w-xl rounded-3xl border border-border glass-panel p-12 text-center">
            <h2 className="font-display text-2xl font-bold text-foreground">
              No articles found
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              No posts match your search. Try a different keyword such as API
              keys, sessions, CSRF or metrics.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFilter(ALL);
              }}
              className="mt-6 text-sm font-medium text-primary hover:underline"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <>
            {showFeatured ? (
              <FadeIn delay={0.12}>
                <article className="mt-16">
                  <Link
                    to={`/blog/${featured.slug}`}
                    className="gradient-ring group block rounded-3xl border border-border glass-panel p-8 shadow-ambient transition-all duration-300 hover:border-primary/40 hover:shadow-ambient-hover md:p-10"
                  >
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 font-medium uppercase tracking-[0.14em] text-primary">
                        Latest
                      </span>
                      <span className="font-medium uppercase tracking-[0.14em] text-muted-foreground">
                        {featured.category}
                      </span>
                      <span className="text-muted-foreground" aria-hidden="true">
                        ·
                      </span>
                      <time
                        dateTime={featured.publishedAt}
                        className="text-muted-foreground"
                      >
                        {formatPostDate(featured.publishedAt)}
                      </time>
                    </div>

                    <h2 className="mt-5 font-display text-2xl font-bold tracking-tight text-foreground md:text-3xl">
                      {featured.title}
                    </h2>
                    <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted-foreground">
                      {featured.excerpt}
                    </p>

                    <span className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-primary">
                      Read article
                      <ArrowRight
                        className="h-4 w-4 transition-transform group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </span>
                  </Link>
                </article>
              </FadeIn>
            ) : null}

            <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {gridPosts.map((post, index) => (
                <FadeIn key={post.slug} delay={Math.min(index * 0.05, 0.2)}>
                  <article className="h-full">
                    <Link
                      to={`/blog/${post.slug}`}
                      className="card-lift gradient-ring group flex h-full flex-col rounded-2xl border border-border glass-panel p-6 shadow-ambient transition-colors hover:border-primary/40"
                    >
                      <div className="flex items-center gap-3 text-xs">
                        <span className="font-medium uppercase tracking-[0.14em] text-primary">
                          {post.category}
                        </span>
                      </div>

                      <h2 className="mt-4 font-display text-lg font-bold leading-snug text-foreground">
                        {post.title}
                      </h2>

                      <p className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">
                        {post.excerpt}
                      </p>

                      <div className="mt-6 flex items-center gap-4 text-xs text-muted-foreground">
                        <time dateTime={post.publishedAt}>
                          {formatPostDate(post.publishedAt)}
                        </time>
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {post.readingMinutes} min read
                        </span>
                      </div>
                    </Link>
                  </article>
                </FadeIn>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="relative mt-24">
        <MarketingCTA />
      </div>
    </div>
  );
}
