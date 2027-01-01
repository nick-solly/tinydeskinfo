/** The text of a button: short where there is little space. Screen readers always get the full text. */
export function ButtonLabel({ full, short }: { full: string; short: string }) {
  return (
    <>
      <span className="sr-only xl:not-sr-only">{full}</span>
      <span aria-hidden className="xl:hidden">
        {short}
      </span>
    </>
  );
}
