import type { ReactNode } from "react";

export default function HistoryRow({
  className,
  children,
  onOpen,
}: {
  className: string;
  children: ReactNode;
  onOpen: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      className={className}
      data-selectable
      onClick={(event) => {
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.containsNode(event.currentTarget, true)) return;
        onOpen();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (!event.repeat) onOpen();
      }}
    >
      {children}
    </div>
  );
}
