import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, Switch, Text, View } from "react-native";
import { type GitAction, type StatusFile, statusRpc } from "../shared/contracts";
import { splitPath, withAlpha } from "./format";
import { type ModelField, ModelChip } from "./model-picker";
import { Button, MONO } from "./ui";

const LABEL: Record<string, string> = {
  M: "Modified",
  A: "Added",
  D: "Deleted",
  R: "Renamed",
  C: "Copied",
  T: "Type changed",
  U: "Conflict",
  "?": "Untracked",
};

function letterColor(theme: PluginTheme, letter: string): string {
  if (letter === "A" || letter === "?") return theme.colors.statusSuccess;
  if (letter === "D") return theme.colors.statusDanger;
  if (letter === "U") return theme.colors.statusWarning;
  return theme.colors.accent;
}

/**
 * Staging area and commit form for the uncommitted changes, as in GitHub Desktop: each file is in
 * Staged, in Changes, or in both when only part of it is staged.
 */
export function ChangesPanel({
  theme,
  cwd,
  currentBranch,
  selectedPath,
  busy,
  onSelect,
  onRun,
  onConfirm,
  onSuggest,
  onPickModel,
}: {
  theme: PluginTheme;
  cwd: string;
  currentBranch: string | null;
  selectedPath: string | null;
  busy: boolean;
  onSelect(path: string): void;
  /** Runs a Git action; quiet actions show no success toast. Resolves true on success. */
  onRun(action: GitAction, quiet?: boolean): Promise<boolean>;
  onConfirm(title: string, description: string, action: GitAction): void;
  /** Asks AI for a message; returns a cancel function. */
  onSuggest(done: (message: string | null, error?: string) => void): () => void;
  onPickModel(field: ModelField): void;
}) {
  const c = theme.colors;
  const load = useRpc(statusRpc);
  const status = useQuery({ queryKey: ["git-graph", "status", cwd], queryFn: () => load({ cwd }) });
  const [message, setMessage] = useState("");
  const [amend, setAmend] = useState(false);
  const [suggesting, setSuggesting] = useState<null | (() => void)>(null);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  const suggest = () => {
    setSuggestError(null);
    const cancel = onSuggest((text, error) => {
      setSuggesting(null);
      if (text) setMessage(text);
      else if (error) setSuggestError(error);
    });
    setSuggesting(() => cancel);
  };
  const files = status.data?.files ?? [];
  const staged = files.filter((f) => f.staged !== " " && f.staged !== "?");
  const changes = files.filter((f) => f.unstaged !== " ");
  const canCommit = !busy && message.trim() !== "" && (staged.length > 0 || amend);

  const commit = async () => {
    if (!canCommit) return;
    if (await onRun({ type: "commit", message: message.trim(), amend })) {
      setMessage("");
      setAmend(false);
    }
  };

  const discard = (list: StatusFile[]) => {
    const tracked = list.filter((f) => f.unstaged !== "?").map((f) => f.path);
    const untracked = list.filter((f) => f.unstaged === "?").map((f) => f.path);
    const what = list.length === 1 ? list[0]!.path : `${list.length} files`;
    onConfirm(
      `Discard changes to ${what}`,
      untracked.length > 0
        ? "Restore tracked files to HEAD and delete the untracked ones. This cannot be undone."
        : "Restore these files to HEAD, staged and unstaged changes alike. This cannot be undone.",
      { type: "discardFiles", paths: tracked, untracked },
    );
  };

  const row = (f: StatusFile, side: "staged" | "changes") => {
    const letter = side === "staged" ? f.staged : f.unstaged;
    const { dir, name } = splitPath(f.path);
    const active = f.path === selectedPath;
    const isStaged = side === "staged";
    return (
      <Pressable
        key={`${side}:${f.path}`}
        accessibilityRole="button"
        accessibilityLabel={`${LABEL[letter] ?? letter} ${f.path}`}
        onPress={() => onSelect(f.path)}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: 30,
          paddingHorizontal: 6,
          borderRadius: 6,
          backgroundColor: active ? c.surface2 : pressed || hovered ? c.surface1 : "transparent",
        })}
      >
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isStaged }}
          accessibilityLabel={isStaged ? `Unstage ${name}` : `Stage ${name}`}
          hitSlop={6}
          disabled={busy}
          onPress={() => void onRun({ type: isStaged ? "unstageFiles" : "stageFiles", paths: [f.path] }, true)}
        >
          <Icon name={isStaged ? "SquareCheck" : "Square"} size={15} color={isStaged ? c.accent : c.foregroundMuted} />
        </Pressable>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 12 }}>
          <Text style={{ color: c.foreground, fontWeight: "500" }}>{name}</Text>
          {dir ? <Text style={{ color: c.foregroundMuted }}>{`  ${dir}`}</Text> : null}
        </Text>
        {isStaged ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel={`Discard changes to ${name}`} hitSlop={6} disabled={busy} onPress={() => discard([f])}>
            <Icon name="Undo2" size={13} color={c.foregroundMuted} />
          </Pressable>
        )}
        <Text accessibilityLabel={LABEL[letter] ?? letter} style={{ width: 12, textAlign: "center", fontFamily: MONO, fontSize: 11, color: letterColor(theme, letter) }}>
          {letter === "?" ? "U" : letter}
        </Text>
      </Pressable>
    );
  };

  const section = (title: string, list: StatusFile[], side: "staged" | "changes") => (
    <View style={{ gap: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, height: 28 }}>
        <Text style={{ flex: 1, color: c.foregroundMuted, fontSize: 11, fontWeight: "600", letterSpacing: 0.5 }}>
          {`${title.toUpperCase()} · ${list.length}`}
        </Text>
        {list.length > 0 && side === "changes" ? (
          <Button theme={theme} icon="Undo2" accessibilityLabel="Discard all changes" disabled={busy} onPress={() => discard(list)} />
        ) : null}
        {list.length > 0 ? (
          <Button
            theme={theme}
            label={side === "staged" ? "Unstage all" : "Stage all"}
            disabled={busy}
            onPress={() => void onRun({ type: side === "staged" ? "unstageFiles" : "stageFiles", paths: list.map((f) => f.path) }, true)}
          />
        ) : null}
      </View>
      {list.length === 0 ? (
        <Text style={{ color: c.foregroundMuted, fontSize: 12, paddingHorizontal: 6, paddingVertical: 4 }}>
          {side === "staged" ? "Check files below to stage them" : "No unstaged changes"}
        </Text>
      ) : (
        list.map((f) => row(f, side))
      )}
    </View>
  );

  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface1 }}>
        {suggesting ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 10,
              height: 32,
              borderRadius: 7,
              backgroundColor: withAlpha(c.accent, 0.1),
            }}
          >
            <ActivityIndicator size="small" color={c.accent} />
            <Text style={{ flex: 1, color: c.foreground, fontSize: 12 }}>
              {`Writing a message from the ${staged.length > 0 ? "staged" : "uncommitted"} changes…`}
            </Text>
            <Button theme={theme} label="Cancel" onPress={() => suggesting()} />
          </View>
        ) : null}
        {suggestError ? (
          <Text selectable style={{ color: c.statusDanger, fontSize: 12 }}>
            {suggestError}
          </Text>
        ) : null}
        <TextInput
          value={message}
          onChangeText={setMessage}
          editable={!suggesting}
          placeholder={amend ? "Amended commit message" : "Commit message"}
          placeholderTextColor={c.foregroundMuted}
          multiline
          accessibilityLabel="Commit message"
          style={{
            minHeight: 64,
            color: c.foreground,
            backgroundColor: c.surface0,
            borderColor: c.border,
            borderWidth: 1,
            borderRadius: 7,
            paddingHorizontal: 10,
            paddingVertical: 8,
            fontSize: 13,
            textAlignVertical: "top",
          }}
        />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Switch
            value={amend}
            accessibilityLabel="Amend the last commit"
            onValueChange={(on) => {
              setAmend(on);
              if (on && !message.trim()) setMessage(status.data?.headMessage ?? "");
            }}
          />
          <Text style={{ color: c.foreground, fontSize: 12, flex: 1 }}>Amend last commit</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ModelChip theme={theme} field="commitModel" onPress={() => onPickModel("commitModel")} />
          <View style={{ flex: 1 }} />
          {suggesting ? null : (
            <Button
              theme={theme}
              variant="outline"
              icon="Sparkles"
              label={message.trim() ? "Rewrite with AI" : "Suggest with AI"}
              accessibilityLabel="Suggest a commit message with AI"
              disabled={files.length === 0}
              onPress={suggest}
            />
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={!canCommit}
          onPress={() => void commit()}
          style={({ pressed }) => ({
            height: 34,
            borderRadius: 8,
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "row",
            gap: 6,
            backgroundColor: canCommit ? c.accent : withAlpha(c.foregroundMuted, 0.15),
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Icon name="GitCommitHorizontal" size={15} color={canCommit ? c.accentForeground : c.foregroundMuted} />
          <Text style={{ color: canCommit ? c.accentForeground : c.foregroundMuted, fontSize: 13, fontWeight: "600" }}>
            {amend
              ? "Amend last commit"
              : `Commit ${staged.length} file${staged.length === 1 ? "" : "s"}${currentBranch ? ` to ${currentBranch}` : ""}`}
          </Text>
        </Pressable>
      </View>
      {status.isPending ? (
        <ActivityIndicator color={c.foregroundMuted} />
      ) : status.isError ? (
        <Text selectable style={{ color: c.statusDanger, fontSize: 12 }}>
          {status.error instanceof Error ? status.error.message : String(status.error)}
        </Text>
      ) : (
        <View style={{ marginHorizontal: -6, gap: 10 }}>
          {section("Staged", staged, "staged")}
          {section("Changes", changes, "changes")}
        </View>
      )}
    </View>
  );
}
