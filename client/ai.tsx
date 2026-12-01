import type { PluginTheme } from "@getpaseo/plugin";
import { type PluginPaseoApi, useRpc, useSettings } from "@getpaseo/plugin/client";
import { copyText, Icon, Markdown, Modal, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { aiContextRpc } from "../shared/contracts";
import { cleanCommitMessage } from "../shared/message";
import { aiSettings } from "../shared/settings";
import { type ModelField, ModelChip } from "./model-picker";
import { withAlpha } from "./format";
import { Button } from "./ui";

export type AiContext =
  | { kind: "commit"; hash: string }
  | { kind: "changes" }
  | { kind: "branch"; ref: string };

export interface AiTask {
  id: number;
  title: string;
  status: "running" | "done" | "error" | "permission";
  startedAt: number;
  /** `provider/model` the agent ran on. */
  model?: string;
  text?: string;
  agentId?: string;
}

type AgentHandle = Awaited<ReturnType<PluginPaseoApi["agents"]["create"]>>;

const WAIT_MS = 10 * 60 * 1000;
const NO_TOOLS =
  "Answer only from the Git output below. Do not run commands, read files or change anything. Format with ### headings at most and short bullet lists.";

/** Provider and model of the most recently active agent, preferring this workspace's agents. */
async function pickProvider(paseo: PluginPaseoApi, workspaceId: string | undefined, cwd: string): Promise<string> {
  const page = await paseo.agents.list();
  const agents = page.entries
    .map((e) => e.agent)
    .filter((a) => !a.background && a.provider)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const model = agents.find((a) => a.workspaceId === workspaceId || a.cwd === cwd) ?? agents[0];
  if (!model) throw new Error("Start an agent in Paseo once, so Git Graph knows which provider to use");
  return model.model ? `${model.provider}/${model.model}` : model.provider;
}

/**
 * Runs prompts on hidden background agents in this workspace and keeps their answers here, so
 * nothing opens a chat tab. Agents are archived when their answer is dismissed.
 */
export function useAi({
  paseo,
  cwd,
  workspaceId,
  openAgent,
}: {
  paseo: PluginPaseoApi;
  cwd: string;
  workspaceId?: string;
  openAgent?: (agentId: string) => void;
}) {
  const loadContext = useRpc(aiContextRpc);
  const settings = useSettings(aiSettings);
  const chosen = settings.status === "ready" ? settings.values : { model: null, commitModel: null };
  const chosenRef = useRef(chosen);
  chosenRef.current = chosen;
  const [tasks, setTasks] = useState<AiTask[]>([]);
  const handles = useRef(new Map<number, AgentHandle>());
  const nextId = useRef(1);

  const spawn = useCallback(
    async (title: string, prompt: string, model: string | null, onModel?: (model: string) => void) => {
      const provider = model ?? (await pickProvider(paseo, workspaceId, cwd));
      onModel?.(provider);
      const workspace = workspaceId ? paseo.workspaces.ref(workspaceId) : await paseo.workspaces.open(cwd);
      return workspace.agents.create({
        config: { provider },
        title,
        prompt,
        background: true,
        labels: { source: "git-graph-modern" },
      });
    },
    [paseo, workspaceId, cwd],
  );

  const context = useCallback(
    async (ctx: AiContext) => {
      const result = await loadContext({ cwd, ...ctx });
      return result;
    },
    [loadContext, cwd],
  );

  /** Starts a task whose answer shows in the AI panel. */
  const ask = useCallback(
    (title: string, instruction: string, ctx: AiContext) => {
      const id = nextId.current++;
      const update = (patch: Partial<AiTask>) => setTasks((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t)));
      setTasks((all) => [{ id, title, status: "running", startedAt: Date.now() }, ...all]);
      void (async () => {
        try {
          const git = await context(ctx);
          const agent = await spawn(title, `${instruction}\n\n${NO_TOOLS}\n\n${git.text}`, chosenRef.current.model, (model) =>
            update({ model }),
          );
          handles.current.set(id, agent);
          update({ agentId: agent.id });
          const result = await agent.waitForFinish(WAIT_MS);
          if (!handles.current.has(id)) return;
          if (result.status === "idle") update({ status: "done", text: result.lastMessage ?? "" });
          else if (result.status === "permission") update({ status: "permission" });
          else update({ status: "error", text: result.error ?? (result.status === "timeout" ? "The agent took too long." : "The agent stopped.") });
        } catch (error) {
          update({ status: "error", text: error instanceof Error ? error.message : String(error) });
        }
      })();
    },
    [context, spawn],
  );

  /** Archives the task's agent unless the user kept it as a chat. */
  const dismiss = useCallback((id: number) => {
    const handle = handles.current.get(id);
    handles.current.delete(id);
    handle?.archive().catch(() => {});
    setTasks((all) => all.filter((t) => t.id !== id));
  }, []);

  const keepAsChat = useCallback(
    (id: number) => {
      const task = tasks.find((t) => t.id === id);
      handles.current.delete(id);
      setTasks((all) => all.filter((t) => t.id !== id));
      if (task?.agentId) openAgent?.(task.agentId);
    },
    [tasks, openAgent],
  );

  /**
   * Suggests a commit message for the staged changes (or all changes when nothing is staged).
   * Returns a cancel function; `done` receives null when cancelled or on failure.
   */
  const suggestCommitMessage = useCallback(
    (done: (message: string | null, error?: string) => void): (() => void) => {
      let cancelled = false;
      let handle: AgentHandle | null = null;
      void (async () => {
        try {
          const git = await context({ kind: "changes" });
          if (git.empty) throw new Error("There are no changes to describe");
          // Plain text, not outputSchema: not every provider supports structured output.
          handle = await spawn(
            "Suggest commit message",
            [
              `Write a git commit message for the ${git.staged ? "staged" : "uncommitted"} changes below.`,
              "Match the style of the recent commit subjects (for example Conventional Commits when they use it).",
              "The subject is imperative, at most 72 characters, with no trailing period. After a blank line, a body explains what changed and why in a few short lines; omit the body for a trivial change.",
              "Reply with the commit message only: no code fences, no labels, no commentary.",
              "Do not run commands, read files or change anything.",
              git.text,
            ].join("\n\n"),
            chosenRef.current.commitModel ?? chosenRef.current.model,
          );
          if (cancelled) return;
          const result = await handle.waitForFinish(WAIT_MS);
          if (cancelled) return;
          if (result.status !== "idle" || !result.lastMessage) throw new Error(result.error ?? "The agent returned no message");
          const message = cleanCommitMessage(result.lastMessage);
          if (!message) throw new Error("The agent returned an empty message");
          done(message);
        } catch (error) {
          if (!cancelled) done(null, error instanceof Error ? error.message : String(error));
        } finally {
          handle?.archive().catch(() => {});
        }
      })();
      return () => {
        cancelled = true;
        handle?.archive().catch(() => {});
        done(null);
      };
    },
    [context, spawn],
  );

  // Archive whatever is still around when the view goes away.
  useEffect(
    () => () => {
      for (const handle of handles.current.values()) handle.archive().catch(() => {});
      handles.current.clear();
    },
    [],
  );

  return { tasks, ask, dismiss, keepAsChat, suggestCommitMessage };
}

function Elapsed({ since, color }: { since: number; color: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <Text style={{ color, fontSize: 11 }}>{`${Math.max(0, Math.round((now - since) / 1000))}s`}</Text>;
}

function TaskCard({
  theme,
  task,
  onDismiss,
  onKeep,
}: {
  theme: PluginTheme;
  task: AiTask;
  onDismiss(): void;
  onKeep(): void;
}) {
  const c = theme.colors;
  const toast = useToast();
  const statusColor = task.status === "done" ? c.statusSuccess : task.status === "running" ? c.accent : c.statusWarning;
  return (
    <View style={{ borderRadius: 10, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface0, overflow: "hidden" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: c.surface1 }}>
        <Icon name="Sparkles" size={14} color={statusColor} />
        <Text numberOfLines={1} style={{ flex: 1, color: c.foreground, fontSize: 13, fontWeight: "600" }}>
          {task.title}
        </Text>
        {task.status === "running" ? (
          <>
            <ActivityIndicator size="small" color={c.foregroundMuted} />
            <Elapsed since={task.startedAt} color={c.foregroundMuted} />
          </>
        ) : null}
        <Button theme={theme} icon="X" accessibilityLabel="Dismiss" onPress={onDismiss} />
      </View>
      <View style={{ padding: 12, gap: 10 }}>
        {task.status === "running" ? (
          <View style={{ gap: 6 }}>
            {[92, 78, 85, 40].map((w, i) => (
              <View key={i} style={{ height: 9, width: `${w}%`, borderRadius: 5, backgroundColor: c.surface2, opacity: 1 - i * 0.15 }} />
            ))}
          </View>
        ) : task.status === "permission" ? (
          <Text style={{ color: c.foreground, fontSize: 13 }}>The agent is waiting for a permission. Open it as a chat to answer.</Text>
        ) : task.status === "error" ? (
          <Text selectable style={{ color: c.statusDanger, fontSize: 12 }}>
            {task.text}
          </Text>
        ) : (
          <Markdown>{task.text || "_No answer._"}</Markdown>
        )}
        {task.status !== "running" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
            {task.model ? (
              <Text numberOfLines={1} style={{ flex: 1, color: c.foregroundMuted, fontSize: 11 }}>
                {task.model.split("/").slice(1).join("/") || task.model}
              </Text>
            ) : null}
            {task.status === "done" && task.text ? (
              <Button
                theme={theme}
                variant="outline"
                icon="Copy"
                label="Copy"
                onPress={() =>
                  copyText(task.text ?? "").then(
                    () => toast.show("Copied", { variant: "success" }),
                    () => toast.error("Could not copy"),
                  )
                }
              />
            ) : null}
            {task.agentId ? <Button theme={theme} variant="outline" icon="MessageSquare" label="Continue in chat" onPress={onKeep} /> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Answers from background agents, docked on the right on wide layouts and in a sheet on phones. */
export function AiPanel({
  theme,
  compact,
  tasks,
  open,
  onClose,
  onDismiss,
  onKeep,
  onPickModel,
}: {
  theme: PluginTheme;
  compact: boolean;
  onPickModel(field: ModelField): void;
  tasks: readonly AiTask[];
  open: boolean;
  onClose(): void;
  onDismiss(id: number): void;
  onKeep(id: number): void;
}) {
  const c = theme.colors;
  const cards = tasks.map((t) => (
    <TaskCard key={t.id} theme={theme} task={t} onDismiss={() => onDismiss(t.id)} onKeep={() => onKeep(t.id)} />
  ));
  if (compact) {
    return (
      <Modal title="AI" icon={<Icon name="Sparkles" size={18} color={c.foreground} />} open={open && tasks.length > 0} onOpenChange={(o) => !o && onClose()}>
        <Modal.Content>
          <View style={{ flexDirection: "row" }}>
            <ModelChip theme={theme} field="model" onPress={() => onPickModel("model")} />
          </View>
          {cards}
        </Modal.Content>
      </Modal>
    );
  }
  if (!open || tasks.length === 0) return null;
  return (
    <View
      style={{
        position: "absolute",
        top: 8,
        right: 8,
        bottom: 8,
        width: 440,
        maxWidth: "60%",
        zIndex: 40,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.surface1,
        shadowColor: "#000000",
        shadowOpacity: 0.18,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 6 },
        elevation: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, height: 44, borderBottomWidth: 1, borderColor: c.border }}>
        <View style={{ width: 24, height: 24, borderRadius: 7, alignItems: "center", justifyContent: "center", backgroundColor: withAlpha(c.accent, 0.15) }}>
          <Icon name="Sparkles" size={13} color={c.accent} />
        </View>
        <Text style={{ flex: 1, color: c.foreground, fontSize: 14, fontWeight: "700" }}>AI</Text>
        <ModelChip theme={theme} field="model" onPress={() => onPickModel("model")} />
        <Button theme={theme} icon="PanelRightClose" accessibilityLabel="Hide AI panel" onPress={onClose} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 10 }}>
        {cards}
      </ScrollView>
    </View>
  );
}

/** Toolbar button that shows the AI panel and how many answers are pending. */
export function AiButton({ theme, tasks, onPress }: { theme: PluginTheme; tasks: readonly AiTask[]; onPress(): void }) {
  const c = theme.colors;
  if (tasks.length === 0) return null;
  const running = tasks.filter((t) => t.status === "running").length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`AI answers, ${running} running`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 28,
        paddingHorizontal: 10,
        borderRadius: 14,
        backgroundColor: withAlpha(c.accent, pressed ? 0.25 : 0.14),
      })}
    >
      {running > 0 ? <ActivityIndicator size="small" color={c.accent} /> : <Icon name="Sparkles" size={13} color={c.accent} />}
      <Text style={{ color: c.foreground, fontSize: 12, fontWeight: "600" }}>{running > 0 ? `${running} thinking` : `${tasks.length} answer${tasks.length === 1 ? "" : "s"}`}</Text>
    </Pressable>
  );
}
