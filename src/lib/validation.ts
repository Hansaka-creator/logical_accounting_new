export function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

// 12 digits, or 9 digits followed by V or X (same rule as the old website)
export function validNic(nic: string): boolean {
  return /^(?:[0-9]{12}|[0-9]{9}[VX])$/.test(nic);
}

// 0771234567, +94771234567, 0094771234567, "+94 77 123 4567"  ->  0771234567
export function normalizePhone(phone: string): string {
  const p = phone.trim().replace(/[\s()\-]+/g, '');
  const m = p.match(/^(?:\+94|0094)(7[0-9]{8})$/);
  return m ? '0' + m[1] : p;
}

export function validSlPhone(phone: string): boolean {
  return /^07[0-9]{8}$/.test(phone);
}

export const AL_BATCHES = [2027, 2028, 2029];
