import type { Metadata } from 'next';
import AuthShell from '@/components/AuthShell';
import { ForgotForm } from '@/components/forms';

export const metadata: Metadata = { title: 'Forgot password' };

export default function ForgotPage() {
  return <AuthShell><ForgotForm /></AuthShell>;
}
