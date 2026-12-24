/**
 * Goals (`me.goals`; Settings B03, B04, B06): the weekly verse goal and which activities Home shows.
 * `?panel=weekly` and `?panel=routine` open one of them directly.
 *
 * The weekly goal lives on the server and counts first masteries (settlement 1.9.0). The routine is
 * a preference on this device. Neither changes the streak: one activity makes a day count.
 */
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useState } from "react";

import { GoalsList, RoutinePanel, WeeklyPanel, type GoalPanel } from "@/features/home/GoalPanels";
import { useChosenPillars } from "@/features/home/pillars";
import { useServerHomeState } from "@/features/home/useServerHome";
import { GOAL_PILLARS } from "@/lib/home/goals";
import { readWeeklyGoal } from "@/lib/home/weeklyGoal";

export default function GoalsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ panel?: string }>();
  // Opened directly (from Home's weekly card): back leaves. Opened from the list: back returns to it.
  const [direct] = useState(params.panel === "weekly" || params.panel === "routine");
  const [panel, setPanel] = useState<GoalPanel | null>(direct ? (params.panel as GoalPanel) : null);
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/" as Href));
  const back = () => (panel && !direct ? setPanel(null) : leave());
  const server = useServerHomeState();
  const weekly = readWeeklyGoal(server.home?.weeklyGoal);
  const chosen = useChosenPillars();
  const routine = GOAL_PILLARS.filter((p) => !chosen?.length || chosen.includes(p));

  if (panel === "weekly") return <WeeklyPanel server={server} weekly={weekly} back={back} />;
  if (panel === "routine") return <RoutinePanel key={routine.join()} routine={routine} back={back} />;
  return <GoalsList server={server} weekly={weekly} routine={routine} open={setPanel} back={back} />;
}
