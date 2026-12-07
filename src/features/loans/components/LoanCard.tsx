import type { ISODate } from '@/types/domain';
import { formatDate, formatINR, relativeDue } from '@/utils/format';
import { to } from '@/config/routes';
import type { LoanState } from '../services/loanService';
import { Amount, Badge, CardLink, EmiStrip, Row, Stack, Text } from '@/components/ui';

const CATEGORY: Record<string, string> = {
  personal: 'Personal loan',
  credit_card: 'Credit card',
  consumer: 'Consumer loan',
  other: 'Loan',
};

export function categoryLabel(category: string): string {
  return CATEGORY[category] ?? 'Loan';
}

/** "Personal loan from HDFC Bank", or just the kind when the loan is named after its lender. */
export function loanKind(loan: { name: string; lender: string; category: string }): string {
  const kind = categoryLabel(loan.category);
  return loan.lender.trim() && loan.lender.trim() !== loan.name.trim() ? `${kind} from ${loan.lender}` : kind;
}

export function repaidShare(state: LoanState): number {
  const { principalRepaid } = state.snapshot.totals;
  const total = principalRepaid + state.snapshot.outstanding;
  return total > 0 ? principalRepaid / total : 0;
}

export function LoanCard({ state, asOf }: { state: LoanState; asOf: ISODate }) {
  const { loan, snapshot } = state;
  const next = snapshot.schedule.find((r) => r.status !== 'paid');
  const paid = snapshot.priorEmis + snapshot.schedule.filter((r) => r.status === 'paid').length;
  return (
    <CardLink href={to.loan(loan.id)} ariaLabel={`${loan.name}, ${formatINR(snapshot.outstanding)} outstanding`}>
      <Stack gap={14}>
        <Row justify="space-between" align="flex-start" gap={12}>
          <Stack gap={0} style={{ flex: 1 }}>
            <Text variant="heading" numberOfLines={1}>
              {loan.name}
            </Text>
            <Text variant="caption" color="textMuted" numberOfLines={1}>
              {loanKind(loan)}
            </Text>
          </Stack>
          {loan.status === 'closed' ? (
            <Badge label="Closed" fg="success" stamp />
          ) : loan.status === 'archived' ? (
            <Badge label="Archived" icon="archive" />
          ) : next?.pastDue ? (
            <Badge label="Overdue" fg="danger" bg="dangerSoft" icon="alert-circle" />
          ) : null}
        </Row>
        <Row justify="space-between" align="flex-end" gap={12}>
          <Stack gap={0}>
            <Amount paise={snapshot.outstanding} variant="title" />
            <Text variant="caption" color="textMuted">
              left to pay
            </Text>
          </Stack>
          <Stack gap={0} style={{ alignItems: 'flex-end' }}>
            <Text variant="bodyStrong" numeric>
              {formatINR(snapshot.currentEmi || loan.emi)}
            </Text>
            <Text variant="caption" color="textMuted">
              a month
            </Text>
          </Stack>
        </Row>
        <EmiStrip schedule={snapshot.schedule} prior={snapshot.priorEmis} />
        <Row justify="space-between" gap={12}>
          <Text variant="caption" color="textMuted" numeric>
            {paid} of {snapshot.priorEmis + snapshot.schedule.length} EMIs paid
          </Text>
          {next && loan.status === 'active' ? (
            <Text variant="caption" color={next.pastDue ? 'danger' : 'textMuted'}>
              {next.pastDue ? relativeDue(next.dueDate, asOf) : `Next on ${formatDate(next.dueDate, 'd MMM')}`}
            </Text>
          ) : null}
        </Row>
      </Stack>
    </CardLink>
  );
}
