import { Outlet, NavLink } from 'react-router-dom';
import {
  LayoutGrid, BarChart3, Target, Sparkles, Landmark, Repeat, PiggyBank, Inbox,
  Keyboard, ShieldCheck, GraduationCap, CalendarClock,
} from 'lucide-react';
import AccountMenu from '@/components/AccountMenu';
import ToolsMenu from '@/components/ToolsMenu';
import MailingButton from '@/components/MailingButton';
import HebrewDate from '@/components/HebrewDate';
import DuplicateWatcher from '@/components/DuplicateWatcher';
import useAppUser from '@/lib/useAppUser';
import useFamilySettings from '@/lib/useFamilySettings';
import { FEATURES, featureOn } from '@shared/planning.js';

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
    <div className="leading-none">
      <p className={`font-medium ${small ? 'text-xl' : 'text-2xl'} tracking-tight text-foreground`}>
        כספית<span className="text-primary">.</span>
      </p>
      <p className="text-[11px] text-muted-foreground mt-1">המאמן הכלכלי שלך</p>
    </div>
  );
}

function SideLink({ item }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        `flex items-center gap-3 px-3.5 py-2.5 rounded-full text-[14.5px] transition-colors ${
          isActive
            ? 'bg-primary text-primary-foreground'
            : 'text-sidebar-foreground hover:bg-muted hover:text-foreground'
        }`
      }
    >
      <item.icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
      <span className="truncate">{item.label}</span>
    </NavLink>
  );
}

function Sidebar() {
  const user = useAppUser();
  const extra = [];
  if (user?.is_coach) extra.push({ to: '/coach', label: 'אזור מאמן', icon: GraduationCap });
  if (user?.role === 'admin') extra.push({ to: '/admin', label: 'ניהול מערכת', icon: ShieldCheck });
  const { settings } = useFamilySettings();
  // "מה עוד צפוי?" מופיע בתפריט רק כשהיכולת פעילה במשפחה
  const base = featureOn(settings, FEATURES.upcoming)
    ? sideGroups.map((g) => (g.title === 'ניהול הכסף' ? { ...g, items: [...g.items, { to: '/upcoming', label: 'מה עוד צפוי?', icon: CalendarClock }] } : g))
    : sideGroups;
  const groups = extra.length ? [...base, { title: 'ניהול', items: extra }] : base;

  return (
    <aside className="hidden lg:flex flex-col w-60 shrink-0 h-screen sticky top-0 bg-sidebar border-e border-sidebar-border">
      <div className="px-6 h-[76px] flex items-center">
        <BrandLogo />
      </div>
      <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 py-2 space-y-5">
        {groups.map((g, i) => (
          <div key={i} className="space-y-1">
            {g.title && (
              <p className="px-3.5 pb-1 text-[11px] text-muted-foreground/80">{g.title}</p>
            )}
            {g.items.map((item) => <SideLink key={item.to} item={item} />)}
          </div>
        ))}
      </nav>
      <div className="px-6 py-4 flex gap-3 text-[11px] text-muted-foreground">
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
        <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-sm">
          <div className="max-w-5xl mx-auto px-4 lg:px-8 h-16 lg:h-[76px] flex items-center justify-between gap-3">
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

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-card/95 backdrop-blur-sm border-t border-border">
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
                  <div className={`w-12 h-8 rounded-full flex items-center justify-center transition-colors ${isActive ? 'bg-primary text-primary-foreground' : ''}`}>
                    <item.icon className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <span className={`text-[11px] ${isActive ? 'font-medium text-foreground' : ''}`}>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
