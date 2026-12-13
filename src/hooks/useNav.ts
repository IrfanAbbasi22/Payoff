'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo } from 'react';

import { to } from '@/config/routes';

/** One query parameter of the current URL. */
export function useParam(name: string): string | undefined {
  return useSearchParams().get(name) ?? undefined;
}

/*
 * In-app history, so "back" never leaves the app. Opening a deep link (or the
 * installed app restoring a page) starts with nothing to go back to; then the
 * back button goes to a sensible parent page instead.
 */
const stack: string[] = [];
let replacing = false;

/** Mount once: records each navigation. */
export function useNavTracker(): void {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    const url = search ? `${pathname}?${search}` : pathname;
    if (stack[stack.length - 1] === url) return;
    if (replacing) {
      replacing = false;
      stack[stack.length ? stack.length - 1 : 0] = url;
    } else if (stack.length > 1 && stack[stack.length - 2] === url) {
      stack.pop();
    } else {
      stack.push(url);
    }
  }, [pathname, search]);
}

export function useNav() {
  const router = useRouter();
  const back = useCallback(
    (fallback: string = to.dashboard) => {
      if (stack.length > 1) router.back();
      else {
        replacing = true;
        router.replace(fallback);
      }
    },
    [router],
  );
  const replace = useCallback(
    (href: string) => {
      replacing = true;
      router.replace(href);
    },
    [router],
  );
  // The same object while the router is the same, so it is safe in effect and callback deps.
  return useMemo(() => ({ push: router.push, replace, back }), [router, replace, back]);
}
