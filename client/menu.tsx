import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal } from "@getpaseo/plugin/client/ui";
import { Pressable, ScrollView, Text, View } from "react-native";

export interface MenuItem {
  id: string;
  label: string;
  icon: string;
  danger?: boolean;
  /** Draws the icon in the accent color, for a selected option. */
  checked?: boolean;
  onPress(): void;
}

export interface Menu {
  title: string;
  subtitle?: string;
  items: MenuItem[];
  /** Panel-local point the menu opens at; omitted opens a sheet. */
  anchor?: { x: number; y: number };
}

export const separator = (id: string): MenuItem => ({ id: `sep-${id}`, label: "", icon: "Minus", onPress() {} });

const MENU_WIDTH = 248;

function Items({ theme, menu, onClose, dense }: { theme: PluginTheme; menu: Menu; onClose(): void; dense: boolean }) {
  const c = theme.colors;
  return (
    <>
      {menu.items.map((item) =>
        item.id.startsWith("sep") ? (
          <View key={item.id} style={{ height: 1, backgroundColor: c.border, marginVertical: 4, marginHorizontal: dense ? 4 : 8 }} />
        ) : (
          <Pressable
            key={item.id}
            accessibilityRole="menuitem"
            accessibilityState={item.checked === undefined ? undefined : { checked: item.checked }}
            onPress={() => {
              onClose();
              item.onPress();
            }}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: dense ? 8 : 12,
              height: dense ? 30 : 44,
              borderRadius: 6,
              backgroundColor: pressed || hovered ? c.surface2 : "transparent",
            })}
          >
            <Icon name={item.icon} size={dense ? 14 : 18} color={item.danger ? c.statusDanger : item.checked ? c.accent : c.foregroundMuted} />
            <Text numberOfLines={1} style={{ color: item.danger ? c.statusDanger : c.foreground, fontSize: dense ? 13 : 15, flex: 1 }}>
              {item.label}
            </Text>
          </Pressable>
        ),
      )}
    </>
  );
}

export function ContextMenu({
  theme,
  menu,
  bounds,
  onClose,
}: {
  theme: PluginTheme;
  menu: Menu | null;
  bounds: { width: number; height: number };
  onClose(): void;
}) {
  const c = theme.colors;
  if (menu && menu.anchor) {
    const itemsHeight = menu.items.reduce((h, i) => h + (i.id.startsWith("sep") ? 9 : 30), 0) + (menu.subtitle ? 64 : 48);
    const height = Math.min(itemsHeight, bounds.height - 16);
    const left = Math.max(8, Math.min(menu.anchor.x, bounds.width - MENU_WIDTH - 8));
    const top = menu.anchor.y + height > bounds.height - 8 ? Math.max(8, menu.anchor.y - height) : menu.anchor.y;
    return (
      <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, zIndex: 50 }}>
        <Pressable accessibilityLabel="Close menu" onPress={onClose} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }} />
        <View
          accessibilityRole="menu"
          style={{
            position: "absolute",
            left,
            top,
            width: MENU_WIDTH,
            maxHeight: height,
            backgroundColor: c.surface1,
            borderColor: c.border,
            borderWidth: 1,
            borderRadius: 10,
            paddingVertical: 4,
            shadowColor: "#000000",
            shadowOpacity: 0.18,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
            elevation: 8,
          }}
        >
          <View style={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: 6 }}>
            <Text numberOfLines={1} style={{ color: c.foreground, fontSize: 12, fontWeight: "600" }}>
              {menu.title}
            </Text>
            {menu.subtitle ? (
              <Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: 11 }}>
                {menu.subtitle}
              </Text>
            ) : null}
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 4 }}>
            <Items theme={theme} menu={menu} onClose={onClose} dense />
          </ScrollView>
        </View>
      </View>
    );
  }
  return (
    <Modal title={menu?.title ?? ""} open={menu !== null} onOpenChange={(open) => !open && onClose()}>
      <Modal.Content contentContainerStyle={{ padding: 8, gap: 0 }}>
        {menu?.subtitle ? (
          <Text numberOfLines={2} style={{ color: c.foregroundMuted, fontSize: 13, paddingHorizontal: 12, paddingBottom: 6 }}>
            {menu.subtitle}
          </Text>
        ) : null}
        {menu ? <Items theme={theme} menu={menu} onClose={onClose} dense={false} /> : null}
      </Modal.Content>
    </Modal>
  );
}
