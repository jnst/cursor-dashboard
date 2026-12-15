import { useEffect, useState } from "react";

export const useNow = ({ intervalMs }: { intervalMs: number }): Date => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timerId = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timerId);
  }, [intervalMs]);

  return now;
};
