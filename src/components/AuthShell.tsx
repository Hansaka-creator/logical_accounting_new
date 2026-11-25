import type { ReactNode } from 'react';
import Wordmark from './Wordmark';

export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="auth">
      <section className="auth-brand">
        <Wordmark big />
        <div className="auth-quote">
          <p style={{ margin: 0 }}>සාර්ථකත්වය ගැටලුවයි,<br />නමුත් අසාර්ථකත්වය සූත්‍රයයි.</p>
          <small>සූත්‍රය නොදැන ඔබට ගැටලුව විසඳිය නොහැක.</small>
        </div>
        <div className="pills desktop-only">
          <span className="pill">A/L Accounting</span>
          <span className="pill">3rd District</span>
          <span className="pill">33rd Island</span>
        </div>
      </section>
      <section className="glass auth-card">
        {children}
        <div className="foot">&copy; {new Date().getFullYear()} Logical Accounting</div>
      </section>
    </main>
  );
}
