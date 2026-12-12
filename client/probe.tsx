import type { PluginIconProps } from "@getpaseo/plugin/client/ui";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef } from "react";
import { Dimensions, Platform, View } from "react-native";
import { MORE_TITLE } from "./pills.ts";
import type { Fit, Probe } from "./pills.ts";
import { watchTrack } from "./web.ts";

// shortcut: on phones the right edge of the row is guessed: the window width against the probed pill's icon plus an
// estimate of its label (about 7 px a character, the app cuts a pill at 160 px) and the menu's chevron; measure the
// row itself if a phone still shows it cut off.
const CHAR = 7;
const LABEL_MAX = 130;
const PADDING = 20;
const CHEVRON = 24;
const EDGE = 12;

/** The last pill's icon: draws `icon` and measures whether the pill row fits. */
export const probe: Probe = (report: (fit: Fit) => void, icon: string, label: string) => {
  const tail = Math.min(LABEL_MAX, CHAR * label.length) + PADDING + (label === MORE_TITLE ? CHEVRON : 0);
  return function FitProbe({ size, color }: PluginIconProps) {
    const ref = useRef<View>(null);
    const measureNative = () =>
      ref.current?.measureInWindow((x, _y, width) => {
        const window = Dimensions.get("window").width;
        report({ overflow: x + width + tail > window - EDGE, width: window });
      });
    useEffect(() => {
      if (Platform.OS === "web") return watchTrack(ref.current, report);
      const subscription = Dimensions.addEventListener("change", measureNative);
      return () => subscription.remove();
    }, []);
    return (
      <View ref={ref} onLayout={Platform.OS === "web" ? undefined : measureNative}>
        <Icon name={icon} size={size} color={color} />
      </View>
    );
  };
};
