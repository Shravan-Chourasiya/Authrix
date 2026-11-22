import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock } from 'lucide-react';
import {
  formatPostDate,
  getPostBySlug,
  getSortedPosts,
} from '@/content/blog';
import { ContentBlocks } from '@/components/content/ContentBlocks';
import { FadeIn } from '@/components/motion/FadeIn';
import { MarketingCTA } from '@/components/marketing/MarketingCTA';

export default function BlogPost() {
  const { slug } = useParams<{ slug: string }>();
  const post = slug ? getPostBySlug(slug) : undefined;

  if (!post) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6 py-8">
        <div className="text-center">
          <h1 className="text-h1 font-bold text-primary">404</h1>
          <p className="mt-2 text-h4 text-on-surface">Article not found</p>
          <p className="mt-2 text-secondary">
            That article does not exist or has been removed.
          </p>
          <Link
            to="/blog"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-on-primary transition-colors hover:brightness-110"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to the blog
          </Link>
        </div>
      </div>
    );
  }

  const posts = getSortedPosts();
  const index = posts.findIndex((item) => item.slug === post.slug);
  // Newest-first list: "newer" is earlier in the array.
  const newer = index > 0 ? posts[index - 1] : undefined;
  const older = index < posts.length - 1 ? posts[index + 1] : undefined;

  return (
    <div className="min-h-screen px-6 pb-24 pt-8 md:pt-10">
      <div className="mx-auto max-w-3xl">
        <FadeIn>
          <Link
            to="/blog"
            className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            All articles
          </Link>
        </FadeIn>

        <article className="mt-8">
          {/* Only the header animates: the body is often taller than the
              viewport, and a reveal that can never complete reads as blank. */}
          <FadeIn delay={0.05}>
            <header>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 font-medium uppercase tracking-[0.14em] text-primary">
                  {post.category}
                </span>
                <time
                  dateTime={post.publishedAt}
                  className="text-muted-foreground"
                >
                  {formatPostDate(post.publishedAt)}
                </time>
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {post.readingMinutes} min read
                </span>
              </div>

              <h1 className="mt-6 font-display text-3xl font-bold leading-tight tracking-tight text-on-surface md:text-4xl">
                {post.title}
              </h1>

              <p className="mt-5 text-lg leading-relaxed text-secondary">
                {post.excerpt}
              </p>

              <div className="mt-8 flex flex-wrap gap-2 border-t border-outline-variant pt-6">
                {post.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-lg border border-border bg-surface-elevated/60 px-3 py-1 font-mono text-xs text-muted-foreground"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </header>
          </FadeIn>

          <div className="mt-12">
            <ContentBlocks blocks={post.body} />
          </div>
        </article>

        {(newer || older) && (
          <nav
            aria-label="More articles"
            className="mt-16 grid gap-4 border-t border-outline-variant pt-8 sm:grid-cols-2"
          >
            {newer ? (
              <Link
                to={`/blog/${newer.slug}`}
                className="group rounded-2xl border border-border bg-surface-elevated/50 p-5 transition-colors hover:border-primary/40"
              >
                <span className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Newer
                </span>
                <span className="mt-2 flex items-start gap-2 font-medium text-on-surface">
                  <ArrowLeft
                    className="mt-1 h-4 w-4 shrink-0 transition-transform group-hover:-translate-x-0.5"
                    aria-hidden="true"
                  />
                  {newer.title}
                </span>
              </Link>
            ) : (
              <span aria-hidden="true" className="hidden sm:block" />
            )}

            {older ? (
              <Link
                to={`/blog/${older.slug}`}
                className="group rounded-2xl border border-border bg-surface-elevated/50 p-5 transition-colors hover:border-primary/40 sm:text-right"
              >
                <span className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Older
                </span>
                <span className="mt-2 flex items-start gap-2 font-medium text-on-surface sm:justify-end">
                  {older.title}
                  <ArrowRight
                    className="mt-1 h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            ) : null}
          </nav>
        )}
      </div>

      <div className="mt-24">
        <MarketingCTA />
      </div>
    </div>
  );
}
