import { useCallback, useRef, useState } from "react";
import { errorMessage, isAppError, type AppError } from "@/lib/ipc";

/** Runs an async action with loading/error state; ignores stale results. */
export function useAsync<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  const [data, setData] = useState<R | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<AppError["kind"] | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);

  const run = useCallback(
    async (...args: A) => {
      const id = ++seq.current;
      setLoading(true);
      setError(null);
      setErrorKind(null);
      try {
        const r = await fn(...args);
        if (id === seq.current) setData(r);
        return r;
      } catch (e) {
        if (id === seq.current) {
          setError(errorMessage(e));
          setErrorKind(isAppError(e) ? e.kind : "other");
        }
        return null;
      } finally {
        if (id === seq.current) setLoading(false);
      }
    },
    [fn],
  );

  return { data, error, errorKind, loading, run, setData, setError };
}
