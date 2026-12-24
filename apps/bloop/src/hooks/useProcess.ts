import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, processApi, type ProcessSpec } from "@/lib/ipc";
import { useProcesses } from "@/stores/processes";

export interface OutputLine {
  kind: "out" | "err" | "sys";
  text: string;
}

export interface ProcessState {
  lines: OutputLine[];
  running: boolean;
  exitCode: number | null;
  durationMs: number | null;
  cancelled: boolean;
  command: string | null;
  envLabel: string | null;
  error: string | null;
}

const EMPTY: ProcessState = {
  lines: [],
  running: false,
  exitCode: null,
  durationMs: null,
  cancelled: false,
  command: null,
  envLabel: null,
  error: null,
};
const MAX_LINES = 20000;

/** Spawns a process with live streamed output and cancellation support. */
export function useProcess(opts?: { onLine?: (l: OutputLine) => void; label?: string }) {
  const [state, setState] = useState<ProcessState>(EMPTY);
  const idRef = useRef<number | null>(null);
  const buffer = useRef<OutputLine[]>([]);
  const flushTimer = useRef<number | null>(null);
  const onLine = useRef(opts?.onLine);
  onLine.current = opts?.onLine;
  const track = useProcesses();

  const flush = useCallback(() => {
    flushTimer.current = null;
    const pending = buffer.current;
    if (!pending.length) return;
    buffer.current = [];
    setState((s) => {
      const lines = s.lines.concat(pending);
      return { ...s, lines: lines.length > MAX_LINES ? lines.slice(-MAX_LINES) : lines };
    });
  }, []);

  const push = useCallback(
    (l: OutputLine) => {
      buffer.current.push(l);
      onLine.current?.(l);
      if (flushTimer.current === null) flushTimer.current = window.setTimeout(flush, 50);
    },
    [flush],
  );

  const start = useCallback(
    async (spec: ProcessSpec) => {
      if (idRef.current !== null) await processApi.kill(idRef.current);
      buffer.current = [];
      setState({ ...EMPTY, running: true });
      try {
        const id = await processApi.spawn(spec, (ev) => {
          switch (ev.event) {
            case "started":
              setState((s) => ({ ...s, command: ev.command, envLabel: ev.envLabel }));
              break;
            case "stdout":
              push({ kind: "out", text: ev.line });
              break;
            case "stderr":
              push({ kind: "err", text: ev.line });
              break;
            case "exit":
              flush();
              idRef.current = null;
              useProcesses.getState().remove(id);
              setState((s) => ({
                ...s,
                running: false,
                exitCode: ev.code,
                durationMs: ev.durationMs,
                cancelled: ev.cancelled,
              }));
              break;
          }
        });
        idRef.current = id;
        track.add(
          id,
          opts?.label ?? (spec.type === "shell" ? spec.command : spec.program),
          spec.env.kind,
        );
      } catch (e) {
        setState((s) => ({ ...s, running: false, error: errorMessage(e) }));
      }
    },
    [flush, push, track, opts?.label],
  );

  const cancel = useCallback(async () => {
    if (idRef.current !== null) await processApi.kill(idRef.current);
  }, []);

  const clear = useCallback(
    () =>
      setState((s) => ({ ...EMPTY, running: s.running, command: s.command, envLabel: s.envLabel })),
    [],
  );

  useEffect(
    () => () => {
      if (idRef.current !== null) processApi.kill(idRef.current);
    },
    [],
  );

  return { ...state, start, cancel, clear };
}
