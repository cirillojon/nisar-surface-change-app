import { useContext } from "react";
import { createPortal } from "react-dom";
import { PanelContext } from "./useDesk.js";

// Keep the details next to the study that owns the selection and the data.
export default function StudyPanel({ children, title, identity = title, bare = false }) {
  const { host, sheet } = useContext(PanelContext);
  if (!host) return null;
  return createPortal(
    bare ? (
      children
    ) : (
      <div
        key={identity}
        className="sidebar-scroll mk-content md-content fs-details"
        aria-label={title}
        tabIndex={-1}
      >
        {!sheet && <h2>{title}</h2>}
        {children}
      </div>
    ),
    host,
  );
}
