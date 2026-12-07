import { formatCurrency } from '@/lib/format';
import { TrendingUp, TrendingDown, Wallet, CreditCard } from 'lucide-react';

function Stat({ label, value, icon: Icon, tone, note }) {
  const tones = {
    income: 'bg-income/10 text-income',
    expense: 'bg-expense/10 text-expense',
    debt: 'bg-destructive/10 text-destructive',
  };
  return (
    <div className="k-card p-4 lg:p-5 flex flex-col">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-semibold text-muted-foreground">{label}</span>
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${tones[tone]}`}>
          <Icon className="w-[18px] h-[18px]" />
        </div>
      </div>
      <p className="text-2xl lg:text-[1.7rem] font-extrabold tracking-tight text-foreground leading-none">
        {value}
      </p>
      {note && <p className="text-xs text-muted-foreground mt-2">{note}</p>}
    </div>
  );
}

export default function SummaryCard({ income, expense, balance, debt = 0 }) {
  // כמה מההכנסות כבר הוצא החודש
  const used = income > 0 ? Math.min(100, Math.round((expense / income) * 100)) : expense > 0 ? 100 : 0;
  const barColor = used >= 100 ? 'bg-destructive' : used >= 85 ? 'bg-expense' : 'bg-primary';

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
      {/* יתרה - הכרטיס המרכזי */}
      <div className="k-card p-4 lg:p-5 col-span-2 lg:col-span-1 flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-semibold text-muted-foreground">נשאר החודש</span>
          <div className="w-9 h-9 rounded-xl bg-accent text-primary flex items-center justify-center">
            <Wallet className="w-[18px] h-[18px]" />
          </div>
        </div>
        <div className="flex items-baseline gap-2">
          <p className={`text-2xl lg:text-[1.7rem] font-extrabold tracking-tight leading-none ${balance >= 0 ? 'text-primary' : 'text-destructive'}`}>
            {formatCurrency(balance)}
          </p>
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${balance >= 0 ? 'bg-accent text-primary' : 'bg-destructive/10 text-destructive'}`}>
            {balance >= 0 ? 'עודף' : 'גירעון'}
          </span>
        </div>
        <div className="mt-auto pt-4">
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div className={`h-full rounded-full ${barColor} transition-all`} style={{ width: `${used}%` }} />
          </div>
          <p className="text-[11px] text-muted-foreground mt-1.5">{used}% מההכנסות כבר הוצאו</p>
        </div>
      </div>

      <Stat label="הוצאות" value={`-${formatCurrency(expense)}`} icon={TrendingDown} tone="expense" />
      <Stat label="הכנסות" value={formatCurrency(income)} icon={TrendingUp} tone="income" />
      <Stat label="חובות פתוחים" value={`${debt > 0 ? '-' : ''}${formatCurrency(debt)}`} icon={CreditCard} tone="debt" />
    </div>
  );
}
