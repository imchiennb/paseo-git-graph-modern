import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { FlatList, Icon } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { diffRpc, type FileChange } from "../shared/contracts";
import { parseDiff, type Segment, type SplitSide, toSplitRows, unifiedWords } from "../shared/diff";
import { withAlpha } from "./format";
import { MONO } from "./ui";

export interface DiffTarget {
  from: string | null;
  to: string;
  file: FileChange;
}

export type DiffMode = "split" | "unified";

const LINE_HEIGHT = 19;

export function DiffView({
  theme,
  cwd,
  target,
  mode,
  ignoreWhitespace,
  fullFile,
}: {
  theme: PluginTheme;
  cwd: string;
  target: DiffTarget;
  mode: DiffMode;
  ignoreWhitespace: boolean;
  fullFile: boolean;
}) {
  const c = theme.colors;
  const loadDiff = useRpc(diffRpc);
  const query = useQuery({
    queryKey: [
      "git-graph",
      "diff",
      cwd,
      target.from,
      target.to,
      target.file.path,
      target.file.oldPath ?? null,
      ignoreWhitespace,
      fullFile,
    ],
    queryFn: () =>
      loadDiff({
        cwd,
        from: target.from,
        to: target.to,
        path: target.file.path,
        oldPath: target.file.oldPath,
        untracked: target.file.status === "U",
        ignoreWhitespace,
        context: fullFile ? null : 3,
      }),
  });
  const lines = useMemo(() => parseDiff(query.data?.diff ?? ""), [query.data]);
  const rows = useMemo(() => toSplitRows(lines), [lines]);
  const words = useMemo(() => unifiedWords(rows), [rows]);
  const gutter = useMemo(() => {
    let max = 0;
    for (const l of lines) max = Math.max(max, l.oldNo ?? 0, l.newNo ?? 0);
    return Math.max(2, String(max).length) * 7.5 + 12;
  }, [lines]);

  const tint = {
    add: withAlpha(c.statusSuccess, 0.13),
    del: withAlpha(c.statusDanger, 0.13),
    addWord: withAlpha(c.statusSuccess, 0.38),
    delWord: withAlpha(c.statusDanger, 0.38),
    gutterAdd: withAlpha(c.statusSuccess, 0.2),
    gutterDel: withAlpha(c.statusDanger, 0.2),
  };

  if (query.isPending) return <ActivityIndicator style={{ margin: 24 }} color={c.foregroundMuted} />;
  if (query.isError) {
    return (
      <Text selectable style={{ color: c.statusDanger, padding: 16, fontSize: 12 }}>
        {query.error instanceof Error ? query.error.message : String(query.error)}
      </Text>
    );
  }
  if (lines.length === 0) {
    return (
      <View style={{ alignItems: "center", gap: 8, padding: 32 }}>
        <Icon name="FileCheck" size={22} color={c.foregroundMuted} />
        <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>
          {target.file.oldPath ? "Renamed without content changes" : ignoreWhitespace ? "Only whitespace changed" : "No textual changes"}
        </Text>
      </View>
    );
  }

  const content = (text: string, kind: "add" | "del" | "ctx" | "note", parts: Segment[] | undefined) => (
    <Text
      selectable
      style={{
        flex: 1,
        color: kind === "note" ? c.foregroundMuted : c.foreground,
        fontStyle: kind === "note" ? "italic" : "normal",
        fontFamily: MONO,
        fontSize: 12,
        lineHeight: LINE_HEIGHT,
        paddingLeft: 6,
        paddingRight: 10,
      }}
    >
      {parts
        ? parts.map((p, i) => (
            <Text
              key={i}
              style={{
                fontFamily: MONO,
                fontSize: 12,
                lineHeight: LINE_HEIGHT,
                color: c.foreground,
                ...(p.changed ? { backgroundColor: kind === "add" ? tint.addWord : tint.delWord, borderRadius: 2 } : null),
              }}
            >
              {p.text}
            </Text>
          ))
        : text || " "}
    </Text>
  );

  const number = (n: number | undefined) => (
    <Text
      style={{
        flex: 1,
        textAlign: "right",
        paddingRight: 6,
        color: c.foregroundMuted,
        fontFamily: MONO,
        fontSize: 11,
        lineHeight: LINE_HEIGHT,
        opacity: 0.75,
      }}
    >
      {n ?? ""}
    </Text>
  );

  // Gutter with a colored edge bar on changed lines, as in GitHub and Mintlify split views.
  const gutterCell = (n: number | undefined, kind: "add" | "del" | "ctx", bar: boolean) => (
    <View
      style={{
        width: gutter,
        flexDirection: "row",
        backgroundColor: kind === "add" ? tint.gutterAdd : kind === "del" ? tint.gutterDel : "transparent",
      }}
    >
      <View style={{ width: 3, backgroundColor: bar && kind === "add" ? c.statusSuccess : bar && kind === "del" ? c.statusDanger : "transparent" }} />
      {number(n)}
    </View>
  );

  const hunkRow = (key: number, text: string) => {
    const m = /^@@ [^@]+ @@ ?(.*)$/.exec(text);
    return (
      <View
        key={key}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          height: 26,
          paddingLeft: 10,
          marginVertical: 2,
          backgroundColor: withAlpha(c.accent, 0.08),
          borderTopWidth: 1,
          borderBottomWidth: 1,
          borderColor: withAlpha(c.accent, 0.15),
        }}
      >
        <Icon name="ChevronsUpDown" size={12} color={c.foregroundMuted} />
        <Text numberOfLines={1} style={{ flex: 1, color: c.foregroundMuted, fontFamily: MONO, fontSize: 11 }}>
          {text.replace(/ @@ .*$/, " @@")}
          {m?.[1] ? <Text style={{ color: c.foreground }}>{`  ${m[1]}`}</Text> : null}
        </Text>
      </View>
    );
  };

  const side = (s: SplitSide | undefined, isLeft: boolean) => {
    const divider = { borderLeftWidth: isLeft ? 0 : 1, borderColor: c.border };
    if (!s) return <View style={[{ flex: 1, backgroundColor: withAlpha(c.foregroundMuted, 0.08) }, divider]} />;
    const bg = s.kind === "add" ? tint.add : s.kind === "del" ? tint.del : "transparent";
    return (
      <View style={[{ flex: 1, minWidth: 0, flexDirection: "row", backgroundColor: bg }, divider]}>
        {gutterCell(s.no, s.kind, true)}
        {content(s.text, s.kind, s.parts)}
      </View>
    );
  };

  const footer = query.data?.truncated ? (
    <Text style={{ color: c.statusWarning, padding: 12, fontSize: 12 }}>Diff truncated at 2 MB.</Text>
  ) : null;

  if (mode === "split") {
    return (
      <FlatList
        style={{ flex: 1, minHeight: 0 }}
        data={rows}
        keyExtractor={(r) => String(r.key)}
        initialNumToRender={80}
        ListFooterComponent={footer}
        renderItem={({ item }) => {
          if (item.kind !== "pair") {
            if (item.kind !== "note") return hunkRow(item.key, item.text);
            return (
              <Text style={{ color: c.foregroundMuted, fontSize: 11, fontStyle: "italic", paddingLeft: gutter + 6, lineHeight: LINE_HEIGHT }}>
                {item.text}
              </Text>
            );
          }
          return (
            <View style={{ flexDirection: "row" }}>
              {side(item.left, true)}
              {side(item.right, false)}
            </View>
          );
        }}
      />
    );
  }

  return (
    <FlatList
      style={{ flex: 1, minHeight: 0 }}
      data={lines}
      keyExtractor={(l) => String(l.key)}
      initialNumToRender={80}
      ListFooterComponent={footer}
      renderItem={({ item }) => {
        if (item.kind === "hunk" || item.kind === "binary") return hunkRow(item.key, item.text);
        const kind = item.kind === "add" || item.kind === "del" ? item.kind : "ctx";
        const bg = kind === "add" ? tint.add : kind === "del" ? tint.del : "transparent";
        return (
          <View style={{ flexDirection: "row", backgroundColor: bg }}>
            {gutterCell(item.oldNo, kind, true)}
            <View style={{ width: gutter - 3, backgroundColor: kind === "add" ? tint.gutterAdd : kind === "del" ? tint.gutterDel : "transparent" }}>
              {number(item.newNo)}
            </View>
            {content(item.text, item.kind === "note" ? "note" : kind, words.get(item.key))}
          </View>
        );
      }}
    />
  );
}
