import { Outlet, NavLink } from 'react-router-dom';
import {
  LayoutGrid, BarChart3, Target, Sparkles, Landmark, Repeat, PiggyBank, Inbox,
  Keyboard, ShieldCheck, GraduationCap, Coins,
} from 'lucide-react';
import AccountMenu from '@/components/AccountMenu';
import ToolsMenu from '@/components/ToolsMenu';
import MailingButton from '@/components/MailingButton';
import HebrewDate from '@/components/HebrewDate';
import DuplicateWatcher from '@/components/DuplicateWatcher';
import useAppUser from '@/lib/useAppUser';

// ניווט תחתון בנייד
const mobileNav = [
  { to: '/', label: 'ראשי', icon: LayoutGrid, end: true },
  { to: '/reports', label: 'דו"חות', icon: BarChart3 },
  { to: '/budget', label: 'תקציב', icon: Target },
  { to: '/assistant', label: 'אימון', icon: Sparkles },
];

// תפריט צד במחשב, מחולק לקבוצות
const sideGroups = [
  {
    title: null,
    items: [
      { to: '/', label: 'לוח ראשי', icon: LayoutGrid, end: true },
      { to: '/reports', label: 'דו"חות וגרפים', icon: BarChart3 },
      { to: '/budget', label: 'תקציב חודשי', icon: Target },
      { to: '/pending', label: 'ממתינים לאישור', icon: Inbox },
    ],
  },
  {
    title: 'ניהול הכסף',
    items: [
      { to: '/fixed', label: 'קבועות ושנתיות', icon: Repeat },
      { to: '/debts', label: 'חובות והלוואות', icon: Landmark },
      { to: '/savings', label: 'קופות חיסכון', icon: PiggyBank },
    ],
  },
  {
    title: 'ליווי וכלים',
    items: [
      { to: '/assistant', label: 'אימון וייעוץ', icon: Sparkles },
      { to: '/t9-guide', label: 'מדריך הקשות לטלפון', icon: Keyboard },
    ],
  },
];

function BrandLogo({ small = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className={`${small ? 'w-9 h-9' : 'w-11 h-11'} rounded-2xl bg-primary flex items-center justify-center shrink-0 relative overflow-hidden`}>
        <div className="absolute -bottom-3 -left-3 w-8 h-8 rounded-full bg-white/15" />
        <Coins className={`${small ? 'w-[18px] h-[18px]' : 'w-5 h-5'} text-primary-foreground relative`} />
      </div>
      <div>
        <p className={`font-extrabold ${small ? 'text-lg' : 'text-xl'} leading-none text-primary`}>כספית</p>
        <p className="text-[11px] text-muted-foreground leading-tight mt-1">המאמן הכלכלי שלך</p>
      </div>
    </div>
  );
}

function SideLink({ item }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        `group flex items-center gap-3 px-3 py-2.5 rounded-xl text-[15px] transition-colors ${
          isActive
            ? 'bg-accent text-accent-foreground font-bold'
            : 'text-sidebar-foreground hover:bg-muted font-medium'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span className={`w-1 h-5 rounded-full -ms-1 ${isActive ? 'bg-primary' : 'bg-transparent'}`} />
          <item.icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'}`} />
          <span className="truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

function Sidebar() {
  const user = useAppUser();
  const extra = [];
  if (user?.is_coach) extra.push({ to: '/coach', label: 'אזור מאמן', icon: GraduationCap });
  if (user?.role === 'admin') extra.push({ to: '/admin', label: 'ניהול מערכת', icon: ShieldCheck });
  const groups = extra.length ? [...sideGroups, { title: 'ניהול', items: extra }] : sideGroups;

  return (
    <aside className="hidden lg:flex flex-col w-64 shrink-0 h-screen sticky top-0 bg-sidebar border-e border-sidebar-border">
      <div className="px-5 h-[72px] flex items-center border-b border-sidebar-border">
        <BrandLogo />
      </div>
      <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 py-4 space-y-5">
        {groups.map((g, i) => (
          <div key={i} className="space-y-1">
            {g.title && (
              <p className="px-3 pb-1 text-[11px] font-bold tracking-wide text-muted-foreground/80">{g.title}</p>
            )}
            {g.items.map((item) => <SideLink key={item.to} item={item} />)}
          </div>
        ))}
      </nav>
      <div className="px-5 py-3 border-t border-sidebar-border flex gap-3 text-[11px] text-muted-foreground">
        <NavLink to="/privacy" className="hover:text-foreground">פרטיות</NavLink>
        <span>·</span>
        <NavLink to="/terms" className="hover:text-foreground">תנאי שימוש</NavLink>
      </div>
    </aside>
  );
}

export default function Layout() {
  return (
    <div className="min-h-screen bg-background flex">
      <Sidebar />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 glass border-b border-border">
          <div className="max-w-5xl mx-auto px-4 lg:px-8 h-16 lg:h-[72px] flex items-center justify-between gap-3">
            <div className="lg:hidden"><BrandLogo small /></div>
            <div className="hidden lg:block"><HebrewDate compact /></div>
            <div className="flex items-center gap-2">
              <AccountMenu />
              <MailingButton />
              <div className="lg:hidden"><ToolsMenu /></div>
            </div>
          </div>
        </header>

        <div className="lg:hidden"><HebrewDate /></div>

        <main className="flex-1 max-w-5xl mx-auto w-full px-4 lg:px-8 pb-24 lg:pb-10 pt-5 lg:pt-7">
          <Outlet />
        </main>
      </div>

      <DuplicateWatcher />

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 glass border-t border-border">
        <div className="max-w-4xl mx-auto px-2 flex items-center justify-around pt-1 pb-1">
          {mobileNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl transition-colors ${
                  isActive ? 'text-primary' : 'text-muted-foreground'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div className={`w-10 h-8 rounded-full flex items-center justify-center transition-colors ${isActive ? 'bg-accent' : ''}`}>
                    <item.icon className="w-5 h-5" />
                  </div>
                  <span className={`text-[11px] ${isActive ? 'font-bold' : 'font-medium'}`}>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
