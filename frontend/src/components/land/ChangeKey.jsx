import { CHANGE_LIMIT_DB, CHANGED_DB } from "../../services/landchange.js";

const cutoff = 50 * (1 - CHANGED_DB / CHANGE_LIMIT_DB);

/** Show the counting thresholds on the same continuous ramp as the imagery. */
export default function ChangeKey() {
  return (
    <span className="ir-change-key">
      <span className="ramp ramp-change" aria-hidden="true">
        <span>−{CHANGE_LIMIT_DB}</span>
        <span style={{ left: cutoff + "%" }}>−{CHANGED_DB}</span>
        <span style={{ left: "50%" }}>0 dB</span>
        <span style={{ left: 100 - cutoff + "%" }}>+{CHANGED_DB}</span>
        <span>+{CHANGE_LIMIT_DB}</span>
      </span>
      Blue is darker, red is brighter. Only changes beyond ±{CHANGED_DB} dB count.
      Likely water on both dates is excluded. Wind and wet ground can affect brightness.
    </span>
  );
}
