import { formatCurrency } from '@/lib/format';

function Stat({ label, value, tone = 'text-foreground' }) {
  return (
    <div className="k-card px-4 py-3.5 lg:px-5 lg:py-4">
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <p className={`text-[1.4rem] lg:text-2xl font-medium tracking-tight mt-1 ${tone}`}>{value}</p>
    </div>
  );
}

export default function SummaryCard({ income, expense, balance, debt = 0 }) {
  // כמה מההכנסות כבר הוצא החודש
  const used = income > 0 ? Math.min(100, Math.round((expense / income) * 100)) : expense > 0 ? 100 : 0;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 lg:gap-3">
      {/* הכרטיס המרכזי - היחיד בצבע */}
      <div className={`rounded-[1.1rem] px-4 py-3.5 lg:px-5 lg:py-4 col-span-2 lg:col-span-1 ${balance >= 0 ? 'bg-accent' : 'bg-destructive/10'}`}>
        <p className={`text-[13px] ${balance >= 0 ? 'text-primary' : 'text-destructive'}`}>נשאר החודש</p>
        <p className={`text-[1.4rem] lg:text-2xl font-medium tracking-tight mt-1 ${balance >= 0 ? 'text-accent-foreground' : 'text-destructive'}`}>
          {formatCurrency(balance)}
        </p>
        <div className="mt-2.5 h-1 rounded-full bg-white/70 overflow-hidden">
          <div className={`h-full rounded-full ${balance >= 0 ? 'bg-primary' : 'bg-destructive'}`} style={{ width: `${used}%` }} />
        </div>
        <p className="text-[11px] text-muted-foreground mt-1">{used}% מההכנסות כבר הוצאו</p>
      </div>

      <Stat label="הוצאות" value={formatCurrency(expense)} />
      <Stat label="הכנסות" value={formatCurrency(income)} />
      <Stat label="חובות פתוחים" value={formatCurrency(debt)} tone={debt > 0 ? 'text-destructive' : 'text-foreground'} />
    </div>
  );
}
