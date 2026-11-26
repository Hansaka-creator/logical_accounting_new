'use client';

import Link from 'next/link';
import { useActionState, useState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { forgotAction, loginAction, registerAction, resetPasswordAction, verifyOtpAction } from '@/app/actions';
import type { FormState } from '@/lib/types';

function Submit({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn" type="submit" disabled={pending}>
      {pending ? <><span className="spin" aria-hidden /> Please wait…</> : children}
    </button>
  );
}

function Notice({ state, notice }: { state: FormState; notice?: string }) {
  return (
    <>
      {notice && <div className="msg ok" role="status">{notice}</div>}
      {state?.success && <div className="msg ok" role="status">{state.success}</div>}
      {state?.error && <div className="msg error" role="alert">{state.error}</div>}
    </>
  );
}

function Password({ id, name, label, placeholder, autoComplete, value, onChange }: { id: string; name: string; label: string; placeholder: string; autoComplete: string; value?: string; onChange?: (v: string) => void }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="pw">
        <input id={id} name={name} type={show ? 'text' : 'password'} required placeholder={placeholder} autoComplete={autoComplete} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} onChange={onChange ? (e) => onChange(e.target.value) : undefined} />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button>
      </div>
    </div>
  );
}


function PasswordPair({ a, b, labelA, labelB }: { a: { id: string; name: string }; b: { id: string; name: string }; labelA: string; labelB: string }) {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const showHint = p2.length > 0;
  const same = p1 === p2;
  return (
    <>
      <div className="row2">
        <Password id={a.id} name={a.name} label={labelA} placeholder="Min 6 characters" autoComplete="new-password" value={p1} onChange={setP1} />
        <Password id={b.id} name={b.name} label={labelB} placeholder="Confirm password" autoComplete="new-password" value={p2} onChange={setP2} />
      </div>
      {showHint && (
        <div className={'msg ' + (same ? 'ok' : 'error')} role="status" style={{ padding: '8px 12px', fontSize: '.85rem' }}>
          {same ? 'Passwords match ✓' : 'Passwords do not match yet'}
        </div>
      )}
    </>
  );
}

export function LoginForm({ notice }: { notice?: string }) {
  const [state, action] = useActionState(loginAction, null);
  return (
    <>
      <h1>Log in</h1>
      <p className="sub">Welcome back. Continue your A/L Accounting practice.</p>
      <form className="stack" action={action}>
        <Notice state={state} notice={state ? undefined : notice} />
        <div>
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required placeholder="your@email.com" autoComplete="email" defaultValue={state?.values?.email ?? ''} />
        </div>
        <Password id="password" name="password" label="Password" placeholder="Password" autoComplete="current-password" />
        <Submit>Log in</Submit>
      </form>
      <div className="hint">
        Don&apos;t have an account? <Link href="/register">Create Account</Link><br />
        <Link href="/forgot-password">Forgot password?</Link>
      </div>
      <div className="help"><strong>Need Help?</strong><span>Phone: 078 737 4966</span></div>
    </>
  );
}

export function RegisterForm() {
  const [state, action] = useActionState(registerAction, null);
  const v = state?.values ?? {};
  return (
    <>
      <h1>Create Account</h1>
      <p className="sub">2024 A/L EXAMINATION</p>
      <form className="stack" action={action}>
        <Notice state={state} />
        <div>
          <label htmlFor="name">Full name</label>
          <input id="name" name="name" required placeholder="Your name" autoComplete="name" defaultValue={v.name ?? ''} />
        </div>
        <div className="row2">
          <div>
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required placeholder="your@email.com" autoComplete="email" defaultValue={v.email ?? ''} />
          </div>
          <div>
            <label htmlFor="phone">Phone</label>
            <input id="phone" name="phone" type="tel" required placeholder="07XXXXXXXX" autoComplete="tel" defaultValue={v.phone ?? ''} />
          </div>
        </div>
        <div>
          <label htmlFor="school">School</label>
          <input id="school" name="school" required placeholder="Your school" defaultValue={v.school ?? ''} />
        </div>
        <div className="row2">
          <div>
            <label htmlFor="nic">NIC number</label>
            <input id="nic" name="nic" required placeholder="e.g. 912345678V" maxLength={12} autoComplete="off" defaultValue={v.nic ?? ''} />
          </div>
          <div>
            <label htmlFor="al_batch">A/L batch</label>
            <select key={v.al_batch ?? 'none'} id="al_batch" name="al_batch" required defaultValue={v.al_batch ?? ''}>
              <option value="">Choose your batch</option>
              {[2027, 2028, 2029].map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>
        <PasswordPair a={{ id: "password", name: "password" }} b={{ id: "password_confirmation", name: "password_confirmation" }} labelA="Password" labelB="Confirm password" />
        <Submit>Create Account</Submit>
      </form>
      <div className="hint">Already have an account? <Link href="/login">Log in</Link></div>
    </>
  );
}

export function ForgotForm() {
  const [state, action] = useActionState(forgotAction, null);
  return (
    <>
      <h1>Forgot password?</h1>
      <p className="sub">Enter your email and we&apos;ll send you a 6-digit code.</p>
      <form className="stack" action={action}>
        <Notice state={state} />
        <div>
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required placeholder="your@email.com" autoComplete="email" defaultValue={state?.values?.email ?? ''} />
        </div>
        <Submit>Send code</Submit>
      </form>
      <div className="hint"><Link href="/login">Back to log in</Link></div>
    </>
  );
}

export function OtpForm({ email }: { email: string }) {
  const [state, action] = useActionState(verifyOtpAction, null);
  return (
    <>
      <h1>Check your email</h1>
      <p className="sub">We sent a 6-digit code to <strong>{email}</strong>. It is valid for 10 minutes.</p>
      <form className="stack" action={action}>
        <Notice state={state} />
        <div>
          <label htmlFor="otp">Verification code</label>
          <input id="otp" name="otp" className="otp" required inputMode="numeric" pattern="\d{6}" maxLength={6} placeholder="••••••" autoComplete="one-time-code" />
        </div>
        <Submit>Verify code</Submit>
      </form>
      <div className="hint">Didn&apos;t get it? <Link href="/forgot-password">Send a new code</Link></div>
    </>
  );
}

export function ResetForm() {
  const [state, action] = useActionState(resetPasswordAction, null);
  return (
    <>
      <h1>Set a new password</h1>
      <p className="sub">Choose a password you&apos;ll remember (at least 6 characters).</p>
      <form className="stack" action={action}>
        <Notice state={state} />
        <PasswordPair a={{ id: "password", name: "password" }} b={{ id: "confirm_password", name: "confirm_password" }} labelA="New password" labelB="Confirm new password" />
        <Submit>Update password</Submit>
      </form>
    </>
  );
}
