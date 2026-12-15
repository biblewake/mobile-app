import { useFocusEffect } from "expo-router";
import { useCallback, useReducer } from "react";
import { AppState } from "react-native";

import { subscribeSettlement } from "@/features/settlement";
import { visitChange } from "./me";

/** A stable focus subscription, separate from any cursor or calendar state. */
export function useFreshVisit() {
  const [visit, dispatch] = useReducer(visitChange, { active: false, version: 0 });
  useFocusEffect(useCallback(() => {
    dispatch(AppState.currentState === "background" ? "leave" : "enter");
    const app = AppState.addEventListener("change", state => {
      dispatch(state === "active" ? "enter" : "leave");
    });
    const off = subscribeSettlement(event => {
      if (event.type === "settled") dispatch("settled");
    });
    return () => {
      app.remove();
      off();
      dispatch("leave");
    };
  }, []));
  return visit.active ? visit.version : null;
}
