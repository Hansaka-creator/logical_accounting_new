'use client';

import { useEffect, useRef, useState } from 'react';

export default function QuizTimer({ seconds, formId }: { seconds: number; formId: string }) {
  const deadline = useRef<number>(0);
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    deadline.current = Date.now() + seconds * 1000;
    const form = document.getElementById(formId) as HTMLFormElement | null;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) {
        clearInterval(id);
        form?.submit(); // time is up: send whatever has been answered
      }
    };
    const id = setInterval(tick, 250);
    form?.addEventListener('submit', () => clearInterval(id));
    tick();
    return () => clearInterval(id);
  }, [seconds, formId]);

  const m = Math.floor(left / 60);
  const s = String(left % 60).padStart(2, '0');
  return <strong className={'timer' + (left <= 60 ? ' low' : '')} aria-live="off">{m}:{s}</strong>;
}
