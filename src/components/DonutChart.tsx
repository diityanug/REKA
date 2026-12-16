import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Svg, { G, Circle, Line } from 'react-native-svg';
import { Palette, Typography } from '../theme/tokens';

export interface DonutSlice {
  label: string;
  value: number;
  percentage: number;
  color: string;
}

export interface DonutChartProps {
  data: DonutSlice[];
  size?: number;
  strokeWidth?: number;
  selectedLabel?: string | null;
  onPressCenter?: () => void;
  centerTitle?: string;
  centerValue?: string;
  centerSubtitle?: string;
  privacyMode?: boolean;
}

export const DonutChart = React.memo<DonutChartProps>(({
  data,
  size = 190,
  strokeWidth = 22,
  selectedLabel = null,
  onPressCenter,
  centerTitle,
  centerValue,
  centerSubtitle,
  privacyMode = false,
}) => {
  const focusBump = 4;
  const center = size / 2;
  const radius = (size - (strokeWidth + focusBump)) / 2;
  const circumference = 2 * Math.PI * radius;

  // Filter out any zero or invalid percentage items
  const validData = data.filter((d) => d.percentage > 0);
  const totalPct = validData.reduce((sum, d) => sum + d.percentage, 0) || 100;
  const hasSelection = Boolean(
    !privacyMode && selectedLabel && validData.some((d) => d.label === selectedLabel)
  );

  // Normalize tiny slices (<0.4%) proportionally so displayed arc lengths sum to `circumference`
  // with crisp visibility even when displaying 10-25+ categories in the ring.
  const minVisualArc = validData.length > 1 ? Math.min(4.0, circumference / (validData.length * 2.2)) : 0;
  const rawDisplayArcs = validData.map((s) =>
    Math.max((s.percentage / totalPct) * circumference, minVisualArc)
  );
  const rawArcSum = rawDisplayArcs.reduce((sum, a) => sum + a, 0) || circumference;
  const normalizedArcs = rawDisplayArcs.map((a) => (a / rawArcSum) * circumference);

  // Compute exact flush arcs + crisp radial divider angles from normalized arcs
  const { slices, dividerSpecs } = validData.reduce<{
    slices: (DonutSlice & { dashArray: string; dashOffset: number; arcLength: number })[];
    dividerSpecs: { angle: number; prevArc: number; nextArc: number }[];
    accumulatedArc: number;
  }>(
    (acc, slice, idx) => {
      const arcLength = normalizedArcs[idx];
      const offset = -acc.accumulatedArc;
      const prevArc = normalizedArcs[(idx - 1 + normalizedArcs.length) % normalizedArcs.length];

      // Record radial boundary angle (0 rad = 12 o'clock because outer G is rotated -90deg)
      acc.dividerSpecs.push({
        angle: (acc.accumulatedArc / circumference) * 2 * Math.PI,
        prevArc,
        nextArc: arcLength,
      });
      acc.slices.push({
        ...slice,
        arcLength,
        dashArray: `${arcLength} ${circumference}`,
        dashOffset: offset,
      });
      acc.accumulatedArc += arcLength;
      return acc;
    },
    { slices: [], dividerSpecs: [], accumulatedArc: 0 }
  );

  // Inner and outer radii slightly overdraw the ring edges so white radial cuts are razor sharp
  const maxRingWidth = strokeWidth + focusBump;
  const innerR = radius - maxRingWidth / 2 - 1;
  const outerR = radius + maxRingWidth / 2 + 1;

  // Render dimmed slices first, active slice last so the focused slice sits crisply on top
  const orderedSlices = hasSelection
    ? [
        ...slices.filter((s) => s.label !== selectedLabel),
        ...slices.filter((s) => s.label === selectedLabel),
      ]
    : slices;

  const centerInnerWidth = Math.max(92, size - maxRingWidth * 2 - 2);

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {/* Background Base Ring */}
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={privacyMode ? Palette.surfaceCreamStrong : Palette.surfaceSoft}
          strokeWidth={strokeWidth}
          fill="none"
        />

        {/* Data Segments starting at 12 o'clock (-90 deg); suppressed under privacyMode */}
        {!privacyMode ? (
          <G rotation="-90" origin={`${center}, ${center}`}>
            {orderedSlices.map((slice, idx) => {
              const isSelected = hasSelection && slice.label === selectedLabel;
              const isDimmed = hasSelection && !isSelected;
              return (
                <Circle
                  key={`${slice.label}-${idx}`}
                  cx={center}
                  cy={center}
                  r={radius}
                  stroke={slice.color}
                  strokeWidth={isSelected ? strokeWidth + focusBump : strokeWidth}
                  strokeDasharray={slice.dashArray}
                  strokeDashoffset={slice.dashOffset}
                  strokeLinecap="butt"
                  strokeOpacity={isDimmed ? 0.14 : 1}
                  fill="none"
                />
              );
            })}

            {/* Crisp Radial Separators (scaled smoothly next to tiny slices so <1% arcs stay visible) */}
            {validData.length > 1
              ? dividerSpecs.map((spec, idx) => {
                  const cos = Math.cos(spec.angle);
                  const sin = Math.sin(spec.angle);
                  const minAdjArc = Math.min(spec.prevArc, spec.nextArc);
                  const dividerWidth = Math.min(2.2, Math.max(0.75, minAdjArc * 0.26));
                  return (
                    <Line
                      key={`div-${idx}`}
                      x1={center + innerR * cos}
                      y1={center + innerR * sin}
                      x2={center + outerR * cos}
                      y2={center + outerR * sin}
                      stroke={Palette.white}
                      strokeWidth={dividerWidth}
                      strokeLinecap="butt"
                    />
                  );
                })
              : null}
          </G>
        ) : null}
      </Svg>

      {/* Center Information (tap to reset when focused) */}
      <TouchableOpacity
        disabled={!onPressCenter}
        onPress={onPressCenter}
        activeOpacity={0.75}
        accessibilityRole={onPressCenter ? 'button' : undefined}
        accessibilityLabel={
          onPressCenter
            ? centerTitle
              ? `Reset selection: ${centerTitle}`
              : 'Reset selected category'
            : undefined
        }
        style={[
          styles.centerOverlay,
          { width: centerInnerWidth, height: centerInnerWidth },
        ]}
      >
        {centerTitle ? (
          <Text
            style={styles.centerTitleText}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            {centerTitle}
          </Text>
        ) : null}

        {centerValue ? (
          <Text
            style={styles.centerValueText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.55}
          >
            {centerValue}
          </Text>
        ) : null}

        {centerSubtitle ? (
          <Text
            style={styles.centerSubtitleText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            {centerSubtitle}
          </Text>
        ) : null}
      </TouchableOpacity>
    </View>
  );
});
DonutChart.displayName = 'DonutChart';

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  centerOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  centerTitleText: {
    ...Typography.caption,
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 2,
    textAlign: 'center',
  },
  centerValueText: {
    ...Typography.mono,
    fontSize: 15.5,
    fontWeight: '700',
    color: Palette.ink,
    textAlign: 'center',
  },
  centerSubtitleText: {
    ...Typography.caption,
    fontSize: 10,
    color: Palette.muted,
    fontWeight: '500',
    marginTop: 2,
  },
});
