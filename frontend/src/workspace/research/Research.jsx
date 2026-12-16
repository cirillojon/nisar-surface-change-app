import { Analysis, Compare } from "./Analysis.jsx";
import WatchList from "./WatchList.jsx";
import Offline from "./Offline.jsx";

export default function Research(props) {
  switch (props.tab) {
    case "analysis": return <Analysis {...props} />;
    case "compare": return <Compare {...props} />;
    case "watch": return <WatchList {...props} />;
    case "offline": return <Offline {...props} />;
  }
}
