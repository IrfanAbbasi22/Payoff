'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { EmptyState } from '@/components/ui';

export default function NotFound() {
  return (
    <Page title="Not found" back={to.dashboard}>
      <EmptyState
        icon="alert-circle"
        title="This page doesn't exist"
        action={
          <Link href={to.dashboard} className="btn btn-primary">
            Go to dashboard
          </Link>
        }
      />
    </Page>
  );
}
