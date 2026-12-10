/**
 * `adventure.return` (navigation contract 1.3.0, `/adventure`): the flight return,
 * a full-screen modal with no route param. The screen lives in features/companion.
 */
import React from "react";

import { FlightReturnScreen } from "@/features/companion";

export default function AdventureReturnRoute() {
  return <FlightReturnScreen />;
}
