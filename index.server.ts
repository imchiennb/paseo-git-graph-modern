import type { PluginServerContext } from "@getpaseo/plugin/server";
import { aiSettings } from "./shared/settings";
import { loadAiContext, loadDetails, loadDiff, loadFileAt, loadLog, loadMergeBase, loadPatch, loadStatus, loadTagDetails, runAction } from "./server/git";
import { actionRpc, aiContextRpc, detailsRpc, diffRpc, fileAtRpc, logRpc, mergeBaseRpc, patchRpc, statusRpc, tagDetailsRpc } from "./shared/contracts";

export default function contribute(server: PluginServerContext) {
  server.registerSettings(aiSettings);
  server.handle(logRpc, loadLog);
  server.handle(detailsRpc, loadDetails);
  server.handle(diffRpc, loadDiff);
  server.handle(actionRpc, runAction);
  server.handle(tagDetailsRpc, loadTagDetails);
  server.handle(fileAtRpc, loadFileAt);
  server.handle(statusRpc, loadStatus);
  server.handle(patchRpc, loadPatch);
  server.handle(mergeBaseRpc, loadMergeBase);
  server.handle(aiContextRpc, loadAiContext);
  return () => {};
}
