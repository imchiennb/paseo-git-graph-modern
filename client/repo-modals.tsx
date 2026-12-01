import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Switch, Text, View } from "react-native";
import { type GitAction, tagDetailsRpc } from "../shared/contracts";
import { formatDate, relativeTime, shortHash } from "./format";
import { Avatar, Button, Chip, MONO } from "./ui";

export function RemotesModal({
  theme,
  open,
  remoteUrls,
  busy,
  onClose,
  onRun,
  onConfirm,
}: {
  theme: PluginTheme;
  open: boolean;
  remoteUrls: Readonly<Record<string, string>>;
  busy: boolean;
  onClose(): void;
  onRun(action: GitAction): void;
  /** Asks before a destructive action. */
  onConfirm(title: string, description: string, action: GitAction): void;
}) {
  const c = theme.colors;
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [fetchAfter, setFetchAfter] = useState(true);
  const entries = Object.entries(remoteUrls);
  const input = {
    color: c.foreground,
    backgroundColor: c.surface2,
    borderColor: c.border,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
  };
  const canAdd = name.trim() !== "" && url.trim() !== "" && !busy;
  return (
    <Modal
      title="Remotes"
      icon={<Icon name="Server" size={18} color={c.foreground} />}
      open={open}
      onOpenChange={(o) => !o && onClose()}
    >
      <Modal.Content>
        {entries.length === 0 ? (
          <Text style={{ color: c.foregroundMuted, fontSize: 13 }}>This repository has no remotes.</Text>
        ) : (
          <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: 8 }}>
            {entries.map(([remote, remoteUrl], i) => (
              <View
                key={remote}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  padding: 10,
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderColor: c.border,
                }}
              >
                <Icon name="Cloud" size={16} color={c.foregroundMuted} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: c.foreground, fontSize: 13, fontWeight: "600" }}>{remote}</Text>
                  <Text selectable numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: 11, fontFamily: MONO }}>
                    {remoteUrl}
                  </Text>
                </View>
                <Button theme={theme} icon="CloudDownload" accessibilityLabel={`Fetch ${remote}`} disabled={busy} onPress={() => onRun({ type: "fetch", remote, prune: true })} />
                <Button theme={theme} icon="Scissors" accessibilityLabel={`Prune ${remote}`} disabled={busy} onPress={() => onRun({ type: "pruneRemote", name: remote })} />
                <Button
                  theme={theme}
                  icon="Trash2"
                  accessibilityLabel={`Remove ${remote}`}
                  disabled={busy}
                  onPress={() =>
                    onConfirm(
                      `Remove remote ${remote}`,
                      `Remove ${remote} and its remote-tracking branches from this repository. The repository on the server is not changed.`,
                      { type: "removeRemote", name: remote },
                    )
                  }
                />
              </View>
            ))}
          </View>
        )}
        <Text style={{ color: c.foregroundMuted, fontSize: 11, fontWeight: "600", letterSpacing: 0.5 }}>ADD REMOTE</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Name, e.g. upstream" placeholderTextColor={c.foregroundMuted} autoCapitalize="none" autoCorrect={false} style={input} />
        <TextInput value={url} onChangeText={setUrl} placeholder="URL, e.g. git@github.com:owner/repo.git" placeholderTextColor={c.foregroundMuted} autoCapitalize="none" autoCorrect={false} style={input} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Switch value={fetchAfter} onValueChange={setFetchAfter} accessibilityLabel="Fetch after adding" />
          <Text style={{ color: c.foreground, fontSize: 13, flex: 1 }}>Fetch after adding</Text>
          <Button
            theme={theme}
            variant="accent"
            icon="Plus"
            label="Add remote"
            disabled={!canAdd}
            onPress={() => {
              onRun({ type: "addRemote", name: name.trim(), url: url.trim(), fetch: fetchAfter });
              setName("");
              setUrl("");
            }}
          />
        </View>
      </Modal.Content>
    </Modal>
  );
}

export function TagDetailsModal({
  theme,
  cwd,
  name,
  onClose,
  onSelectCommit,
}: {
  theme: PluginTheme;
  cwd: string;
  name: string | null;
  onClose(): void;
  onSelectCommit(hash: string): void;
}) {
  const c = theme.colors;
  const load = useRpc(tagDetailsRpc);
  const query = useQuery({
    enabled: name !== null,
    queryKey: ["git-graph", "tag", cwd, name],
    queryFn: () => load({ cwd, name: name! }),
  });
  const tag = query.data;
  return (
    <Modal title={name ? `Tag ${name}` : ""} icon={<Icon name="Tag" size={18} color={c.foreground} />} open={name !== null} onOpenChange={(o) => !o && onClose()}>
      <Modal.Content>
        {query.isPending ? (
          <ActivityIndicator color={c.foregroundMuted} />
        ) : query.isError || !tag ? (
          <Text selectable style={{ color: c.statusDanger, fontSize: 12 }}>
            {query.error instanceof Error ? query.error.message : String(query.error)}
          </Text>
        ) : (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Chip theme={theme} label={tag.annotated ? "Annotated tag" : "Lightweight tag"} />
              <Chip
                theme={theme}
                mono
                label={shortHash(tag.hash)}
                icon="ArrowUpRight"
                onPress={() => {
                  onClose();
                  onSelectCommit(tag.hash);
                }}
              />
            </View>
            {tag.annotated ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Avatar name={tag.tagger} size={24} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.foreground, fontSize: 13, fontWeight: "500" }}>
                      {tag.tagger}
                      <Text style={{ color: c.foregroundMuted, fontWeight: "400" }}>{` tagged ${relativeTime(tag.date)}`}</Text>
                    </Text>
                    <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>{`${formatDate(tag.date)} · ${tag.email}`}</Text>
                  </View>
                </View>
                <Text selectable style={{ color: c.foreground, fontSize: 13, lineHeight: 19 }}>
                  {tag.message || "No message"}
                </Text>
              </>
            ) : (
              <Text style={{ color: c.foregroundMuted, fontSize: 13 }}>A lightweight tag has no tagger or message.</Text>
            )}
          </>
        )}
      </Modal.Content>
    </Modal>
  );
}
