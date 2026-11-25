export default function Wordmark({ big = false }: { big?: boolean }) {
  return (
    <span className={'wordmark' + (big ? ' big' : '')} aria-label="Logical Accounting">
      Logical <b>Accounting</b>
    </span>
  );
}
