import { useCallback, useEffect, useState } from "react";

/** Explicit loading/error/data states; a retry re-runs the loader. Never spins forever. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    load().then((data) => { if (alive) setState({ data, error: null, loading: false }); })
      .catch((e: unknown) => { if (alive) setState({ data: null, loading: false, error: e instanceof Error && /[\u0600-\u06FF]/.test(e.message) ? e.message : "تعذّر تحميل البيانات. تحقق من الاتصال ثم أعد المحاولة." }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
