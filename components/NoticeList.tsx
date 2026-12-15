import clsx from "clsx";
import type { Notice } from "~/lib/build-notices";

interface NoticeListProps {
  notices: Notice[];
}

export function NoticeList({ notices }: NoticeListProps) {
  if (notices.length === 0) return null;
  return (
    <ul className="notices">
      {notices.map((notice) => (
        <li
          key={notice.id}
          className={clsx("notice", `notice--${notice.tone}`)}
          role={notice.tone === "danger" ? "alert" : "status"}
        >
          {notice.message}
        </li>
      ))}
    </ul>
  );
}
