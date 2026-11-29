import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import BunkerLauncher from './BunkerLauncher';
import ThemeToggle from './ThemeToggle';

interface Props {
  title: ReactNode;
  backTo?: string;
  actions?: ReactNode;
}

export default function AppHeader({ title, backTo, actions }: Props) {
  return (
    <header className="app-header">
      {backTo ? (
        <Link to={backTo} className="icon-btn" aria-label="Volver">
          {'←'}
        </Link>
      ) : (
        <span className="icon-btn icon-btn--spacer" />
      )}
      <div className="app-header__title">{title}</div>
      {actions}
      <ThemeToggle />
      <BunkerLauncher />
    </header>
  );
}
