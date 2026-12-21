// The blog inside the app: the same film and guides as kasarx.co.uk/blog, without leaving your tracker.
import { useState } from "react"
import { ArrowLeft } from "lucide-react"
import { BlogIndex, PostArticle } from "@/app/site/Site"
import { POSTS } from "@/app/site/posts"

export function BlogTab() {
  const [slug, setSlug] = useState<string | null>(null)
  const post = POSTS.find((p) => p.slug === slug)
  const open = (s: string | null) => { setSlug(s); window.scrollTo({ top: 0 }) }
  if (post) return (
    <div className="mx-auto grid max-w-3xl gap-8 pb-4">
      <PostArticle post={post} back={
        <button type="button" onClick={() => open(null)} className="tap flex items-center gap-1.5 justify-self-start rounded text-[14px] font-semibold text-brand-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ArrowLeft className="size-4" aria-hidden /> All guides
        </button>} />
    </div>
  )
  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <h1 className="font-display text-[22px] font-medium">Blog</h1>
        <p className="text-[13.5px] text-muted-foreground">Films and plain-English guides for pharmacists. The same as the blog on kasarx.co.uk.</p>
      </div>
      <BlogIndex heading={false} link={(p, className, children) => (
        <button type="button" onClick={() => open(p.slug)} className={className + " w-full text-left"}>{children}</button>
      )} />
    </div>
  )
}
