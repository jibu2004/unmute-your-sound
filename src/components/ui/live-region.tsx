/** Single polite announcement region. Change `message` to announce it. */
export function LiveRegion({ message }: { message: string }) {
  return <div className="sr-only-a11y" role="status" aria-live="polite" aria-atomic="true">{message}</div>;
}
