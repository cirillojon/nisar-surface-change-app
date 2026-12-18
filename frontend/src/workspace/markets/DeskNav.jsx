import { ChartNoAxesCombined, Check, ChevronDown, PanelsTopLeft, Plus } from "lucide-react";
import { desks } from "./deskModel.js";
import "./desk.css";

function FollowMarket({ view, watch }) {
  const target =
    (view.lens === "ports" && view.node) || view.model?.catalog[view.focus]?.source === "ports"
      ? "port exports"
      : watch.current.name;
  const action = watch.saved ? "Unfollow " : "Follow ";

  return (
    <button
      type="button"
      aria-pressed={watch.saved}
      title={action + target}
      aria-label={action + target}
      onClick={() => watch.toggle()}
    >
      {watch.saved ? <Check size={14} /> : <Plus size={14} />}
      <span>{watch.saved ? "Following" : "Follow"}</span>
    </button>
  );
}

export default function DeskNav({ view, watch, selected, choose }) {
  const map = view.space === "map";
  const modes = { details: map ? "Map details" : "Page details", ...desks };
  const linked = selected === "details";
  const quick = linked ? "markets" : "details";
  return (
    <div className={linked && map ? "mp-switch md-nav fs-map-title" : "mp-switch"}>
      <label className="md-switch">
        <span>{modes[selected]}</span>
        <ChevronDown size={14} strokeWidth={1.7} aria-hidden="true" />
        <select aria-label="Sidebar view" value={selected} onChange={(e) => choose(e.target.value)}>
          {Object.entries(modes).map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
      </label>
      {linked && map ? (
        <FollowMarket {...{ view, watch }} />
      ) : (
        <button
          onClick={() => choose(quick)}
          aria-label={
            linked ? "Browse markets in sidebar" : map ? "Return to map details" : "Return to page details"
          }
        >
          {linked ? <ChartNoAxesCombined size={14} /> : <PanelsTopLeft size={14} />}{" "}
          {linked ? "Markets" : "Details"}
        </button>
      )}
    </div>
  );
}
