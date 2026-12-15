import type { PluginComposerPillItemProps } from "@getpaseo/plugin/client";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dimensions, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { MORE_TITLE } from "./pills.ts";
import type { PillBoard } from "./pills.ts";
import { watchTrack } from "./web.ts";

type Theme = PluginComposerPillItemProps["theme"];

// shortcut: on phones the row's visible edge is taken as the window's right edge; measure the track if a phone still
// shows the row cut off.
const EDGE = 12;

/**
 * The agent's replies above its composer. Paseo's own pills always keep room for an icon, so this draws them itself,
 * with Paseo's pill measures.
 */
export function createRow(board: PillBoard) {
  return function QuickReplies({ agentId, theme, openPopover }: PluginComposerPillItemProps) {
    const pills = useSyncExternalStore(board.subscribe, () => board.pills(agentId));
    const ref = useRef<View>(null);
    const empty = !pills || (!pills.shown.length && !pills.hidden.length);
    const measureNative = () =>
      ref.current?.measureInWindow((x, _y, width) => {
        const window = Dimensions.get("window").width;
        pills?.measure({ overflow: x + width > window - EDGE, width: window });
      });
    // Every new row measures itself anew.
    useLayoutEffect(() => {
      if (empty) return;
      if (Platform.OS === "web") return watchTrack(ref.current, pills.measure);
      const subscription = Dimensions.addEventListener("change", measureNative);
      return () => subscription.remove();
    }, [pills]);
    if (empty) return null;

    const { shown, hidden, send } = pills;
    const more = () =>
      openPopover(({ close, theme }) => (
        <View style={styles.menu}>
          {hidden.map((text, index) => (
            <Choice
              key={index}
              label={text}
              theme={theme}
              onPress={() => {
                close();
                send(text);
              }}
            />
          ))}
        </View>
      ));
    return (
      <View ref={ref} style={styles.row} onLayout={Platform.OS === "web" ? undefined : measureNative}>
        {shown.map((text, index) => (
          <Choice key={index} pill label={text} theme={theme} onPress={() => send(text)} />
        ))}
        {hidden.length > 0 && <Choice pill label={MORE_TITLE} theme={theme} onPress={more} />}
      </View>
    );
  };
}

function Choice({ label, theme, pill = false, onPress }: { label: string; theme: Theme; pill?: boolean; onPress(): void }) {
  const [hovered, setHovered] = useState(false);
  const { colors } = theme;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        pill ? [styles.pill, { borderColor: colors.border, backgroundColor: colors.surface1 }] : styles.item,
        (hovered || pressed) && { backgroundColor: colors.surface2 },
      ]}
    >
      <Text
        numberOfLines={1}
        style={{ fontSize: theme.fontSize?.sm ?? 12, color: pill ? colors.foregroundMuted : colors.foreground }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// Paseo's pill: 32 high, 12 and 4 padding, radius 16, at most 160 wide; its pill row keeps 4 between pills.
const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 4 },
  pill: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: 160,
    minHeight: 32,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 16,
    borderWidth: 1,
  },
  menu: { paddingVertical: 4 },
  item: { paddingHorizontal: 12, paddingVertical: 8 },
});
