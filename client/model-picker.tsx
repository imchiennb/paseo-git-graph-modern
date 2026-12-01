import type { PluginTheme } from "@getpaseo/plugin";
import { usePaseo, useSettings } from "@getpaseo/plugin/client";
import { Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { aiSettings } from "../shared/settings";
import { withAlpha } from "./format";

export type ModelField = "model" | "commitModel";

const FIELD_TITLE: Record<ModelField, string> = {
  model: "Model for explain, review and summarize",
  commitModel: "Model for commit messages",
};

export interface ModelOption {
  value: string;
  label: string;
  provider: string;
  isDefault: boolean;
}

/** Models of every ready provider on this host, as `provider/model` values. */
export function useModelOptions(enabled: boolean) {
  const paseo = usePaseo();
  return useQuery({
    enabled,
    queryKey: ["git-graph", "ai-models"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const snapshot = await paseo.providers.snapshot();
      const options: ModelOption[] = [];
      for (const entry of snapshot.entries) {
        if (entry.status !== "ready" || entry.enabled === false) continue;
        for (const model of entry.models ?? []) {
          if (model.isSelectable === false || model.legacy) continue;
          options.push({
            value: `${entry.provider}/${model.id}`,
            label: model.label,
            provider: entry.label ?? entry.provider,
            isDefault: !!model.isDefault,
          });
        }
      }
      return options;
    },
  });
}

/** Short label for a stored `provider/model` value, or "Auto". */
export function modelLabel(value: string | null, options: readonly ModelOption[] | undefined): string {
  if (!value) return "Auto";
  const found = options?.find((o) => o.value === value);
  return found ? found.label : (value.split("/").pop() ?? value);
}

/** Compact chip that shows the chosen model and opens the picker. */
export function ModelChip({ theme, field, onPress }: { theme: PluginTheme; field: ModelField; onPress(): void }) {
  const c = theme.colors;
  const settings = useSettings(aiSettings);
  const options = useModelOptions(true);
  const value = settings.status === "ready" ? (settings.values[field] ?? (field === "commitModel" ? settings.values.model : null)) : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${FIELD_TITLE[field]}: ${modelLabel(value, options.data)}. Change`}
      onPress={onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        height: 24,
        paddingHorizontal: 8,
        borderRadius: 12,
        maxWidth: 200,
        backgroundColor: pressed || hovered ? c.surface2 : withAlpha(c.foregroundMuted, 0.08),
      })}
    >
      <Icon name="Cpu" size={11} color={c.foregroundMuted} />
      <Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: 11, flexShrink: 1 }}>
        {modelLabel(value, options.data)}
      </Text>
      <Icon name="ChevronDown" size={11} color={c.foregroundMuted} />
    </Pressable>
  );
}

export function ModelPicker({ theme, field, onClose }: { theme: PluginTheme; field: ModelField | null; onClose(): void }) {
  const c = theme.colors;
  const settings = useSettings(aiSettings);
  const options = useModelOptions(field !== null);
  const [filter, setFilter] = useState("");
  const current = field && settings.status === "ready" ? settings.values[field] : null;
  const needle = filter.trim().toLowerCase();
  const groups = useMemo(() => {
    const map = new Map<string, ModelOption[]>();
    for (const o of options.data ?? []) {
      if (needle && !`${o.label} ${o.provider} ${o.value}`.toLowerCase().includes(needle)) continue;
      map.set(o.provider, [...(map.get(o.provider) ?? []), o]);
    }
    return [...map.entries()];
  }, [options.data, needle]);

  const choose = async (value: string | null) => {
    if (!field || settings.status !== "ready") return;
    if (await settings.save({ ...settings.values, [field]: value }, settings.revision)) onClose();
  };

  const row = (key: string, label: string, detail: string | null, value: string | null) => {
    const selected = current === value;
    return (
      <Pressable
        key={key}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        onPress={() => void choose(value)}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 10,
          paddingVertical: 7,
          borderRadius: 6,
          backgroundColor: selected ? withAlpha(c.accent, 0.12) : pressed || hovered ? c.surface2 : "transparent",
        })}
      >
        <Icon name={selected ? "CircleCheck" : "Circle"} size={15} color={selected ? c.accent : c.foregroundMuted} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: c.foreground, fontSize: 13, fontWeight: selected ? "600" : "400" }}>
            {label}
          </Text>
          {detail ? (
            <Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: 11 }}>
              {detail}
            </Text>
          ) : null}
        </View>
      </Pressable>
    );
  };

  return (
    <Modal
      title={field ? FIELD_TITLE[field] : ""}
      icon={<Icon name="Cpu" size={18} color={c.foreground} />}
      open={field !== null}
      onOpenChange={(o) => !o && onClose()}
    >
      <Modal.Content contentContainerStyle={{ padding: 12, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 34, paddingHorizontal: 10, borderRadius: 8, backgroundColor: c.surface2, marginBottom: 6 }}>
          <Icon name="Search" size={14} color={c.foregroundMuted} />
          <TextInput
            value={filter}
            onChangeText={setFilter}
            placeholder="Filter models"
            placeholderTextColor={c.foregroundMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={{ flex: 1, color: c.foreground, fontSize: 13, paddingVertical: 0 }}
          />
        </View>
        {row(
          "auto",
          field === "commitModel" ? "Same as explain and review" : "Auto",
          field === "commitModel" ? "Uses the explain and review model" : "The model of your most recently active agent",
          null,
        )}
        {settings.saveError ? <Text style={{ color: c.statusDanger, fontSize: 12 }}>{String(settings.saveError)}</Text> : null}
        {options.isPending ? (
          <ActivityIndicator style={{ margin: 16 }} color={c.foregroundMuted} />
        ) : options.isError ? (
          <Text selectable style={{ color: c.statusDanger, fontSize: 12 }}>
            {options.error instanceof Error ? options.error.message : String(options.error)}
          </Text>
        ) : (
          groups.map(([provider, models]) => (
            <View key={provider} style={{ gap: 1 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: 11, fontWeight: "600", letterSpacing: 0.5, paddingHorizontal: 10, paddingTop: 10, paddingBottom: 4 }}>
                {provider.toUpperCase()}
              </Text>
              {models.map((m) => row(m.value, m.label, m.isDefault ? `${m.value} · default` : m.value, m.value))}
            </View>
          ))
        )}
      </Modal.Content>
    </Modal>
  );
}
