/** Memorize (`tabs.memorize`, was Learn): the current unit as a path of passages (BW-G2-07, D-029). */
import React from "react";

import { useCurrentBundle } from "@/features/learn/content";
import { UnitPath } from "@/features/learn/UnitPath";

export default function MemorizeScreen() {
  return <UnitPath bundle={useCurrentBundle()} />;
}
