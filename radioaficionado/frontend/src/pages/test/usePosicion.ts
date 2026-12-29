import { useEffect, useRef, useState } from 'react';

/** Current question. On change it goes to the top and gives focus to the statement, so it is read aloud. */
export function usePosicion(inicial: number) {
  const [i, setI] = useState(inicial);
  const enunciadoRef = useRef<HTMLHeadingElement>(null);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    window.scrollTo?.({ top: 0 });
    enunciadoRef.current?.focus({ preventScroll: true });
  }, [i]);
  return { i, setI, enunciadoRef };
}
