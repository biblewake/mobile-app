/**
 * `adventure.return` (navigation contract 1.3.0, `/adventure`): the flight return,
 * a full-screen modal with no route param. The screen lives in features/companion;
 * the companion's name comes from its record (get_companion, cached).
 */
import React from "react";

import { FlightReturnScreen, useCompanionName } from "@/features/companion";

export default function AdventureReturnRoute() {
  const name = useCompanionName();
  return <FlightReturnScreen name={name} />;
}
