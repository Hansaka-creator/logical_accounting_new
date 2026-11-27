import Link from 'next/link';
import { logoutAction } from '@/app/actions';
import Wordmark from './Wordmark';

const links = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/quiz', label: 'Daily Quiz' },
  { href: '/granted', label: 'Granted' },
  { href: '/missed', label: 'Missed' },
  { href: '/history', label: 'History' },
];

export default function AppHeader({ active }: { active?: string }) {
  return (
    <header className="glass topbar">
      <Link href="/dashboard" aria-label="Dashboard"><Wordmark /></Link>
      <nav className="topnav" aria-label="Main">
        {links.map((l) => <Link key={l.href} href={l.href} className={active === l.href ? 'on' : ''}>{l.label}</Link>)}
      </nav>
      <form action={logoutAction}><button className="btn ghost" type="submit">Log out</button></form>
    </header>
  );
}
