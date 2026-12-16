import { useEffect } from "react";
import { ChartNoAxesCombined } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { MODES as studies } from "../navigation.js";

// Markets has a separate date cursor. Keep the study URL intact on return.
const MODES = [...studies, { id: "markets", label: "Markets", hint: "Production, events and commodity prices" }];

/**
 * The workspace tabs stay in the header across modes. Arrow keys, Home
 * and End move between them and switch to the tab reached (roving tabindex).
 */
export default function ModeTabs({ mode, onSwitch: switchStudy, onReselect, findingsCount }) {
  const navigate = useNavigate();
  const location = useLocation();
  const focus = location.state?.focusTab;
  useEffect(() => {
    if (focus === mode) document.getElementById("mode-" + mode)?.focus({ preventScroll: true });
  }, [focus, mode]);
  const onSwitch = (id) => {
    if (id === mode) return;
    if (id === "markets") {
      navigate("?mode=markets", {
        state: { study: location.search + location.hash, studyMode: mode, focusTab: id },
      });
    } else if (mode === "markets") {
      const previous = location.state;
      navigate(previous?.studyMode === id && previous.study?.startsWith("?") ? previous.study : "?mode=" + id, {
        state: { focusTab: id },
      });
    } else switchStudy(id);
  };
  const onKeyDown = (event, index) => {
    const count = MODES.length;
    const destinations = {
      ArrowLeft: (index + count - 1) % count,
      ArrowRight: (index + 1) % count,
      Home: 0,
      End: count - 1,
    };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    const nextIndex = destinations[event.key];
    event.currentTarget.parentElement.children[nextIndex]?.focus({ preventScroll: true });
    onSwitch(MODES[nextIndex].id);
  };

  return (
    <div className="workspace-modes" role="tablist" aria-label="Workspace mode">
      {MODES.map((m, index) => (
        <button
          key={m.id}
          type="button"
          role="tab"
          id={`mode-${m.id}`}
          className="mode-tab"
          tabIndex={mode === m.id ? 0 : -1}
          aria-selected={mode === m.id}
          aria-controls="workspace-panel"
          title={m.hint}
          onClick={() => (m.id === mode ? onReselect?.() : onSwitch(m.id))}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          {m.id === "markets" && <ChartNoAxesCombined size={15} aria-hidden="true" />}
          {m.label}
          {m.id === "mine" && findingsCount > 0 && (
            <span className="mode-count">{findingsCount > 99 ? "99+" : findingsCount}</span>
          )}
        </button>
      ))}
    </div>
  );
}
