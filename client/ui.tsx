import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { initials, personColor, withAlpha } from "./format";

export const MONO = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" });

export interface ButtonProps {
  theme: PluginTheme;
  label?: string;
  icon?: string;
  trailingIcon?: string;
  onPress(): void;
  variant?: "ghost" | "outline" | "accent" | "danger";
  active?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}

export function Button({
  theme,
  label,
  icon,
  trailingIcon,
  onPress,
  variant = "ghost",
  active,
  disabled,
  accessibilityLabel,
}: ButtonProps) {
  const c = theme.colors;
  const [hover, setHover] = useState(false);
  const filled = variant === "accent" || variant === "danger";
  const fill = variant === "accent" ? c.accent : variant === "danger" ? c.statusDanger : undefined;
  const color = filled ? c.accentForeground : active ? c.foreground : c.foregroundMuted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, selected: !!active }}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        height: 28,
        minWidth: 28,
        paddingHorizontal: label ? 10 : 0,
        borderRadius: 6,
        borderWidth: variant === "outline" ? 1 : 0,
        borderColor: c.border,
        backgroundColor: fill ?? (active || hover || pressed ? c.surface2 : "transparent"),
        opacity: disabled ? 0.45 : pressed && filled ? 0.85 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={15} color={color} /> : null}
      {label ? (
        <Text numberOfLines={1} style={{ color: filled ? c.accentForeground : active ? c.foreground : c.foreground, fontSize: 12, fontWeight: filled ? "600" : "500" }}>
          {label}
        </Text>
      ) : null}
      {trailingIcon ? <Icon name={trailingIcon} size={13} color={c.foregroundMuted} /> : null}
    </Pressable>
  );
}

export interface RefPillProps {
  theme: PluginTheme;
  label: string;
  color: string;
  icon: string;
  strong?: boolean;
  remotes?: readonly string[];
  onPress?(): void;
  /** Extra props, such as a right-click target. */
  target?: object;
}

/** A tinted pill for a branch, remote branch or tag. */
export function RefPill({ theme, label, color, icon, strong, remotes, onPress, target }: RefPillProps) {
  const c = theme.colors;
  return (
    <Pressable
      {...target}
      accessibilityRole="button"
      accessibilityLabel={`${label} actions`}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        height: 18,
        paddingHorizontal: 6,
        marginRight: 4,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: withAlpha(color, strong ? 0.7 : 0.35),
        backgroundColor: withAlpha(color, pressed ? 0.28 : strong ? 0.2 : 0.12),
        flexShrink: 0,
      })}
    >
      <Icon name={icon} size={10} color={color} />
      <Text numberOfLines={1} style={{ color: c.foreground, fontSize: 11, fontWeight: strong ? "700" : "500", maxWidth: 180 }}>
        {label}
      </Text>
      {remotes && remotes.length > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2, marginLeft: 2 }}>
          <Icon name="Cloud" size={10} color={c.foregroundMuted} />
          <Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: 10 }}>
            {remotes.map((r) => r.split("/")[0]).join(", ")}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function Avatar({ name, size = 18 }: { name: string; size?: number }) {
  const color = personColor(name);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: withAlpha(color, 0.22),
        borderWidth: 1,
        borderColor: withAlpha(color, 0.5),
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <Text style={{ color, fontSize: size * 0.42, fontWeight: "700" }}>{initials(name)}</Text>
    </View>
  );
}

export function Chip({ theme, label, icon, onPress, mono }: { theme: PluginTheme; label: string; icon?: string; onPress?(): void; mono?: boolean }) {
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        height: 22,
        paddingHorizontal: 7,
        borderRadius: 5,
        backgroundColor: pressed ? c.surface0 : c.surface2,
        borderWidth: 1,
        borderColor: c.border,
      })}
    >
      <Text style={{ color: c.foreground, fontSize: 11, fontFamily: mono ? MONO : undefined }}>{label}</Text>
      {icon ? <Icon name={icon} size={11} color={c.foregroundMuted} /> : null}
    </Pressable>
  );
}

/** GitHub-style five-block diffstat. */
export function DiffStatBar({ theme, additions, deletions }: { theme: PluginTheme; additions: number; deletions: number }) {
  const c = theme.colors;
  const total = additions + deletions;
  // Small changes fill fewer blocks, as on GitHub.
  const filled = Math.min(5, total);
  const green = total === 0 ? 0 : Math.round((additions / total) * filled);
  const red = filled - green;
  return (
    <View style={{ flexDirection: "row", gap: 1.5 }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View
          key={i}
          style={{
            width: 6,
            height: 6,
            borderRadius: 1,
            backgroundColor: i < green ? c.statusSuccess : i < green + red ? c.statusDanger : c.surface2,
          }}
        />
      ))}
    </View>
  );
}
