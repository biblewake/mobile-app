/** Where the Memorize screens lead. */
import { useRouter, type Href } from "expo-router";
import { useMemo } from "react";

import { hrefForScreen } from "@/features/shell/deepLinks";
import type { Branch, BranchPassage } from "@/lib/learn/branches";

export function useMemorizeNav() {
  const router = useRouter();
  return useMemo(() => {
    const push = (href: string) => router.push(href as Href);
    return {
      back: () => {
        if (router.canGoBack()) router.back();
        else router.replace(hrefForScreen("tabs.memorize", {}) as Href);
      },
      review: () => push(hrefForScreen("activity.review", {})),
      learn: ({ bundle, passage }: BranchPassage) =>
        push(hrefForScreen("activity.lesson", { pathway: bundle.pathway.slug, unit: bundle.unit.slug, passage: passage.slug })),
      confess: ({ passage }: BranchPassage) => push(hrefForScreen("activity.confession", { confession: passage.slug })),
      branch: (branch: Branch) => push(hrefForScreen("memorize.unit", { pathway: branch.slug, unit: branch.unit })),
      explore: () => push(hrefForScreen("memorize.branches", {})),
    };
  }, [router]);
}
