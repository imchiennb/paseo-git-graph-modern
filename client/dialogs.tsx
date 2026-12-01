import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import type { GitAction } from "../shared/contracts";
import { Button } from "./ui";

export type Field =
  | { kind: "text"; key: string; label: string; initial?: string; placeholder?: string; optional?: boolean }
  | { kind: "check"; key: string; label: string; initial?: boolean }
  | { kind: "select"; key: string; label: string; options: { value: string; label: string }[]; initial: string };

export type Values = Record<string, string | boolean>;

export interface ActionDialogSpec {
  title: string;
  description?: string;
  fields?: Field[];
  confirmLabel: string;
  danger?: boolean;
  build(values: Values): GitAction;
}

function initialValues(spec: ActionDialogSpec | null): Values {
  const values: Values = {};
  for (const field of spec?.fields ?? []) {
    values[field.key] = field.kind === "check" ? (field.initial ?? false) : (field.initial ?? "");
  }
  return values;
}

export function ActionDialog({
  theme,
  spec,
  busy,
  onClose,
  onRun,
}: {
  theme: PluginTheme;
  spec: ActionDialogSpec | null;
  busy: boolean;
  onClose(): void;
  onRun(action: GitAction): void;
}) {
  const c = theme.colors;
  const [values, setValues] = useState<Values>(() => initialValues(spec));
  useEffect(() => setValues(initialValues(spec)), [spec]);
  const set = (key: string, value: string | boolean) => setValues((old) => ({ ...old, [key]: value }));
  const missing = (spec?.fields ?? []).some(
    (f) => f.kind === "text" && !f.optional && !String(values[f.key] ?? "").trim(),
  );
  const submit = () => {
    if (!spec || missing || busy) return;
    onRun(spec.build(values));
  };

  return (
    <Modal title={spec?.title ?? ""} open={spec !== null} onOpenChange={(open) => !open && onClose()}>
      <Modal.Content>
        {spec?.description ? (
          <Text selectable style={{ color: c.foreground, fontSize: 13, lineHeight: 19 }}>
            {spec.description}
          </Text>
        ) : null}
        {spec?.fields?.map((field) => {
          if (field.kind === "text") {
            return (
              <View key={field.key} style={{ gap: 4 }}>
                <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>{field.label}</Text>
                <TextInput
                  value={String(values[field.key] ?? "")}
                  onChangeText={(text) => set(field.key, text)}
                  placeholder={field.placeholder}
                  placeholderTextColor={c.foregroundMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  onSubmitEditing={submit}
                  style={{
                    color: c.foreground,
                    backgroundColor: c.surface2,
                    borderColor: c.border,
                    borderWidth: 1,
                    borderRadius: 6,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    fontSize: 13,
                  }}
                />
              </View>
            );
          }
          if (field.kind === "check") {
            return (
              <View key={field.key} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Switch
                  value={values[field.key] === true}
                  onValueChange={(value) => set(field.key, value)}
                  accessibilityLabel={field.label}
                />
                <Text style={{ color: c.foreground, fontSize: 13, flexShrink: 1 }}>{field.label}</Text>
              </View>
            );
          }
          return (
            <View key={field.key} style={{ gap: 4 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>{field.label}</Text>
              {field.options.map((option) => {
                const selected = values[field.key] === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => set(field.key, option.value)}
                    style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}
                  >
                    <Icon name={selected ? "CircleDot" : "Circle"} size={16} color={selected ? c.accent : c.foregroundMuted} />
                    <Text style={{ color: c.foreground, fontSize: 13, flexShrink: 1 }}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          );
        })}
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Button theme={theme} label="Cancel" onPress={onClose} />
          <Button
            theme={theme}
            label={busy ? "Running…" : spec?.confirmLabel ?? "OK"}
            variant={spec?.danger ? "danger" : "accent"}
            disabled={missing || busy}
            onPress={submit}
          />
        </View>
      </Modal.Content>
    </Modal>
  );
}
