import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { GitGraphPanel, GitGraphScreen } from "./client/panel";

function GitGraphItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon="GitGraph"
      active={currentScreen?.screenId === "git-graph-modern"}
      onPress={() => openScreen({ screenId: "git-graph-modern" })}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: "git-graph-modern", title: "Git Graph", Component: GitGraphScreen });
  client.addSidebarHeaderItem({ id: "git-graph-modern", title: "Git Graph", Component: GitGraphItem });
  client.addWorkspacePanel({
    id: "git-graph-modern",
    title: "Git Graph",
    icon: "GitGraph",
    Component: GitGraphPanel,
  });
  client.addCommandCenterItem({
    id: "view-git-graph",
    title: "Git Graph: View Git Graph (git log)",
    icon: "GitGraph",
    keywords: ["git", "log", "graph", "history", "commits", "branches"],
    context: "workspace",
    onSelect({ openPanel }) {
      openPanel("git-graph-modern");
    },
  });
  client.addCommandCenterItem({
    id: "open-git-graph",
    title: "Git Graph: Open for any repository",
    icon: "GitGraph",
    keywords: ["git", "log", "graph", "history"],
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: "git-graph-modern" });
    },
  });
  return () => {};
}
