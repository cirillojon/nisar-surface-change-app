import { createContext, useContext } from "react";
export const PanelContext = createContext(null);
export const DeskContext = createContext(null);
export function useDesk() {
  return useContext(DeskContext);
}
