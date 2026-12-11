'use client';

/** CONTROLLER — follows a background AI task until it completes or fails (polls every 2 s). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { aiApi } from '@/lib/api';
import type { AiTask } from '@/models/ai';

const POLL_MS = 2000;
/** Stop after ~10 minutes; the task history page still shows the final state. */
const MAX_POLLS = 300;

export function useAiTask(onDone?: (task: AiTask) => void) {
  const [task, setTask] = useState<AiTask | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doneRef = useRef(onDone);
  useEffect(() => { doneRef.current = onDone; }, [onDone]);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const track = useCallback((first: AiTask) => {
    stop();
    setTask(first);
    let tries = 0;
    const tick = async () => {
      try {
        const t = (await aiApi.task(first.id)).data.data as AiTask;
        setTask(t);
        if (t.status === 'completed' || t.status === 'failed') {
          doneRef.current?.(t);
          return;
        }
      } catch {
        /* a failed poll is retried */
      }
      tries += 1;
      if (tries < MAX_POLLS) timer.current = setTimeout(() => void tick(), POLL_MS);
    };
    void tick();
  }, [stop]);

  useEffect(() => stop, [stop]);

  const running = !!task && (task.status === 'queued' || task.status === 'running');
  const reset = useCallback(() => { stop(); setTask(null); }, [stop]);
  return { task, running, track, reset };
}
