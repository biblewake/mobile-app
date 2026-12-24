/** The Scripture tree and the list of branches (`memorize.branches`). */
import React, { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

import { ExploreView } from "@/features/memorize/ExploreView";
import { useMemorize } from "@/features/memorize/useMemorize";
import { useMemorizeNav } from "@/features/memorize/useMemorizeNav";

export default function BranchesScreen() {
  const { source, known, plan } = useMemorize();
  const nav = useMemorizeNav();
  const [screenReader, setScreenReader] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isScreenReaderEnabled().then((on) => active && setScreenReader(on)).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return (
    <ExploreView
      loading={source === "loading"}
      known={known}
      plan={plan}
      listFirst={screenReader}
      onBack={nav.back}
      onBranch={(slug) => {
        const found = plan.branches.find((b) => b.branch.slug === slug);
        if (found) nav.branch(found.branch);
      }}
    />
  );
}
