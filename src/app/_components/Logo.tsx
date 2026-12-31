export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 30 90"
      className={className}
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="30" height="30" y="0" fill="#D62021" />
      <rect width="30" height="30" y="30" fill="#000000" />
      <rect width="30" height="30" y="60" fill="#237BBD" />
    </svg>
  );
}
