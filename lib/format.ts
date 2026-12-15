import { format, formatDistanceStrict, isSameDay, subDays } from "date-fns";
import { ja } from "date-fns/locale";

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

export const formatRelativeTime = ({
  date,
  now,
}: {
  date: Date;
  now: Date;
}): string => {
  if (Math.abs(now.getTime() - date.getTime()) < MINUTE_MS) return "たった今";
  return formatDistanceStrict(date, now, { locale: ja, addSuffix: true });
};

export const formatDuration = ({ ms }: { ms: number }): string => {
  if (ms < MINUTE_MS) return `${Math.max(0, Math.floor(ms / SECOND_MS))}秒`;
  if (ms < HOUR_MS) return `${Math.floor(ms / MINUTE_MS)}分`;
  const hours = Math.floor(ms / HOUR_MS);
  const minutes = Math.floor((ms % HOUR_MS) / MINUTE_MS);
  return minutes === 0 ? `${hours}時間` : `${hours}時間${minutes}分`;
};

export const formatClock = (date: Date): string => format(date, "HH:mm");

export const formatDateTime = (date: Date): string => format(date, "M/d HH:mm");

export const formatDayLabel = ({
  day,
  now,
}: {
  day: Date;
  now: Date;
}): string => {
  if (isSameDay(day, now)) return "今日";
  if (isSameDay(day, subDays(now, 1))) return "昨日";
  return format(day, "M/d(E)", { locale: ja });
};
