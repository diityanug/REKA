import React, { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Path, Polygon, Rect } from 'react-native-svg';
import { normalizeFxCode } from '../constants/currencies';

interface CurrencyFlagIconProps {
  code: string | undefined | null;
  size?: number;
}

/**
 * Crisp geometric circular country flags rendered in pure SVG so FX rows
 * look identical and sharp across Android and iOS (Wise / Revolut style).
 */
export const CurrencyFlagIcon = React.memo<CurrencyFlagIconProps>(({
  code,
  size = 36,
}) => {
  const norm = normalizeFxCode(code);
  const rawId = useId();
  const clipId = `flag_${norm}_${rawId}`.replace(/[^a-zA-Z0-9_]/g, '_');

  const renderFlagGraphic = () => {
    switch (norm) {
      case 'USD':
        return (
          <G>
            <Rect x={0} y={0} width={36} height={36} fill="#FFFFFF" />
            {[0, 5.5, 11, 16.5, 22, 27.5, 33].map((y) => (
              <Rect key={y} x={0} y={y} width={36} height={2.8} fill="#B22234" />
            ))}
            <Rect x={0} y={0} width={18} height={19.3} fill="#3C3B6E" />
            {[4, 9, 14].map((cx) =>
              [4.2, 9.6, 15].map((cy) => (
                <Circle key={`${cx}_${cy}`} cx={cx} cy={cy} r={1.05} fill="#FFFFFF" />
              ))
            )}
          </G>
        );

      case 'SGD':
        return (
          <G>
            <Rect x={0} y={0} width={36} height={18} fill="#EF3340" />
            <Rect x={0} y={18} width={36} height={18} fill="#FFFFFF" />
            <Circle cx={12.5} cy={9.5} r={5.4} fill="#FFFFFF" />
            <Circle cx={14.3} cy={9.5} r={4.5} fill="#EF3340" />
            {[
              [15.8, 6.8],
              [18.2, 8.6],
              [17.3, 11.4],
              [14.3, 11.4],
              [13.4, 8.6],
            ].map(([cx, cy], i) => (
              <Circle key={i} cx={cx} cy={cy} r={0.9} fill="#FFFFFF" />
            ))}
          </G>
        );

      case 'EUR':
        return (
          <G>
            <Rect x={0} y={0} width={36} height={36} fill="#003399" />
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const cx = 18 + Math.cos(rad) * 10.5;
              const cy = 18 + Math.sin(rad) * 10.5;
              return <Circle key={deg} cx={cx} cy={cy} r={1.35} fill="#FFCC00" />;
            })}
          </G>
        );

      case 'JPY':
        return (
          <G>
            <Rect x={0} y={0} width={36} height={36} fill="#FFFFFF" />
            <Circle cx={18} cy={18} r={8.2} fill="#BC002D" />
          </G>
        );

      case 'AUD':
        return (
          <G>
            <Rect x={0} y={0} width={36} height={36} fill="#012169" />
            {/* Simplified Union Jack canton */}
            <Path d="M 0 0 L 18 18 M 18 0 L 0 18" stroke="#FFFFFF" strokeWidth={2.6} />
            <Path d="M 0 0 L 18 18 M 18 0 L 0 18" stroke="#C8102E" strokeWidth={1.2} />
            <Rect x={7.5} y={0} width={3} height={18} fill="#FFFFFF" />
            <Rect x={0} y={7.5} width={18} height={3} fill="#FFFFFF" />
            <Rect x={8.2} y={0} width={1.6} height={18} fill="#C8102E" />
            <Rect x={0} y={8.2} width={18} height={1.6} fill="#C8102E" />
            {/* Southern Cross stars */}
            <Circle cx={10} cy={26} r={2.2} fill="#FFFFFF" />
            <Circle cx={26} cy={10} r={1.5} fill="#FFFFFF" />
            <Circle cx={29.5} cy={16} r={1.4} fill="#FFFFFF" />
            <Circle cx={25.5} cy={22} r={1.5} fill="#FFFFFF" />
            <Circle cx={23} cy={16} r={1.1} fill="#FFFFFF" />
          </G>
        );

      case 'GBP':
        return (
          <G>
            <Rect x={0} y={0} width={36} height={36} fill="#012169" />
            <Path d="M 0 0 L 36 36 M 36 0 L 0 36" stroke="#FFFFFF" strokeWidth={6} />
            <Path d="M 0 0 L 36 36 M 36 0 L 0 36" stroke="#C8102E" strokeWidth={2.6} />
            <Rect x={14} y={0} width={8} height={36} fill="#FFFFFF" />
            <Rect x={0} y={14} width={36} height={8} fill="#FFFFFF" />
            <Rect x={15.6} y={0} width={4.8} height={36} fill="#C8102E" />
            <Rect x={0} y={15.6} width={36} height={4.8} fill="#C8102E" />
          </G>
        );

      case 'MYR':
        return (
          <G>
            <Rect x={0} y={0} width={36} height={36} fill="#FFFFFF" />
            {[0, 5.2, 10.4, 15.6, 20.8, 26, 31.2].map((y) => (
              <Rect key={y} x={0} y={y} width={36} height={2.6} fill="#CC0001" />
            ))}
            <Rect x={0} y={0} width={19} height={19} fill="#010066" />
            <Circle cx={8.5} cy={9.8} r={4.8} fill="#FFCC00" />
            <Circle cx={10.2} cy={9.8} r={4} fill="#010066" />
            <Circle cx={13.5} cy={9.8} r={2.2} fill="#FFCC00" />
          </G>
        );

      case 'CHF':
        return (
          <G>
            <Rect x={0} y={0} width={36} height={36} fill="#D52B1E" />
            <Rect x={14.5} y={8} width={7} height={20} rx={0.8} fill="#FFFFFF" />
            <Rect x={8} y={14.5} width={20} height={7} rx={0.8} fill="#FFFFFF" />
          </G>
        );

      case 'CNY':
        return (
          <G>
            <Rect x={0} y={0} width={36} height={36} fill="#DE2910" />
            <Polygon
              points="10,6.5 11.4,10.5 15.6,10.5 12.2,13 13.5,17 10,14.5 6.5,17 7.8,13 4.4,10.5 8.6,10.5"
              fill="#FFDE00"
            />
            {[
              [18.5, 6.2],
              [21, 9.2],
              [21, 13],
              [18.5, 16],
            ].map(([cx, cy], i) => (
              <Circle key={i} cx={cx} cy={cy} r={1.3} fill="#FFDE00" />
            ))}
          </G>
        );

      case 'HKD':
        return (
          <G>
            <Rect x={0} y={0} width={36} height={36} fill="#DE2910" />
            {[0, 72, 144, 216, 288].map((deg) => {
              const rad = ((deg - 90) * Math.PI) / 180;
              const cx = 18 + Math.cos(rad) * 5.8;
              const cy = 18 + Math.sin(rad) * 5.8;
              return <Circle key={deg} cx={cx} cy={cy} r={3.2} fill="#FFFFFF" />;
            })}
            <Circle cx={18} cy={18} r={2.2} fill="#DE2910" />
          </G>
        );

      case 'KRW':
        return (
          <G>
            <Rect x={0} y={0} width={36} height={36} fill="#FFFFFF" />
            {/* Taegeuk emblem */}
            <Path d="M 18 10 A 8 8 0 0 1 18 26 A 4 4 0 0 1 18 18 A 4 4 0 0 0 18 10 Z" fill="#CD2E3A" />
            <Path d="M 18 26 A 8 8 0 0 1 18 10 A 4 4 0 0 1 18 18 A 4 4 0 0 0 18 26 Z" fill="#0047A0" />
            {/* Subtle corner trigram bars */}
            <Path d="M 6.5 11 L 10.5 7 M 25.5 7 L 29.5 11 M 6.5 25 L 10.5 29 M 25.5 29 L 29.5 25" stroke="#111827" strokeWidth={1.6} strokeLinecap="round" />
          </G>
        );

      default:
        return (
          <G>
            <Rect x={0} y={0} width={36} height={36} fill="#0F766E" />
            <Circle cx={18} cy={18} r={10} fill="none" stroke="#FFFFFF" strokeWidth={1.8} />
          </G>
        );
    }
  };

  return (
    <View style={[styles.wrap, { width: size, height: size, borderRadius: size / 2 }]}>
      <Svg width={size} height={size} viewBox="0 0 36 36">
        <Defs>
          <ClipPath id={clipId}>
            <Circle cx={18} cy={18} r={17.5} />
          </ClipPath>
        </Defs>
        <G clipPath={`url(#${clipId})`}>{renderFlagGraphic()}</G>
        <Circle
          cx={18}
          cy={18}
          r={17.2}
          fill="none"
          stroke="rgba(20,20,19,0.10)"
          strokeWidth={1}
        />
      </Svg>
    </View>
  );
});

CurrencyFlagIcon.displayName = 'CurrencyFlagIcon';

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    flexShrink: 0,
  },
});
