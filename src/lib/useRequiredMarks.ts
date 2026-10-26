import { useCallback, useState } from 'react';

/**
 * Red "Required" marks for a form. Nothing is marked until a save is attempted; after that, `invalid(isMissing)` gives a
 * field its ` invalid` class while it is still empty, so the mark clears as soon as the field is filled in.
 */
export function useRequiredMarks() {
  const [show, setShow] = useState(false);

  /** Turns the marks on and scrolls the first visible marked field into view. */
  const flag = useCallback(() => {
    setShow(true);
    requestAnimationFrame(() => {
      const first = Array.from(document.querySelectorAll<HTMLElement>('.invalid')).find((el) => el.offsetParent !== null);
      first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, []);
  const reset = useCallback(() => setShow(false), []);

  return {
    show,
    invalid: (isMissing: boolean) => (show && isMissing ? ' invalid' : ''),
    flag,
    reset,
  };
}
