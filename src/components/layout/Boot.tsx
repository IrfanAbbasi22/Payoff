import { LogoMark } from '@/components/ui/icons';

/** Loading screen: the prerendered HTML and what shows while the local database opens. */
export function Boot() {
  return (
    <div className="boot" aria-busy="true">
      <span style={{ color: 'var(--gold)' }}>
        <LogoMark size={64} title="Payoff" />
      </span>
      <div className="boot-name">Payoff</div>
      <div className="boot-line">Every EMI, stamped paid.</div>
      <span className="spinner" role="status" aria-label="Loading Payoff" style={{ width: 20, height: 20, marginTop: 8 }} />
    </div>
  );
}
