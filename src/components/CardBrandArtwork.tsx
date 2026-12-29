import React from 'react';
import { StyleSheet } from 'react-native';
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Stop,
  Rect,
  Path,
  Circle,
  Line,
  Polygon,
  G,
  Text as SvgText,
} from 'react-native-svg';
import { CardSkinConfig } from '../constants/cardSkins';
import { FontFamily } from '../theme/tokens';

interface CardBrandArtworkProps {
  skin: CardSkinConfig;
  width: number;
  height: number;
  svgId: string;
  portrait?: boolean;
}

const VB_W = 320;
const VB_H = 202;

function renderConcentricTapArcs(cx: number, cy: number, color: string, opacity = 0.28) {
  return (
    <G opacity={opacity}>
      {[18, 30, 42, 56].map((r) => (
        <Circle
          key={r}
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeDasharray="18,10"
        />
      ))}
    </G>
  );
}

function renderKromArtwork(svgId: string) {
  return (
    <G>
      {/* Oversized signature curved italic lowercase "k" traced 1:1 from Krom Visa card */}
      <Path
        d="M 174 -4 L 222 -4 L 196 68 C 226 50, 256 26, 276 -4 L 324 14 C 296 54, 272 78, 248 92 C 292 110, 304 154, 286 206 L 236 206 C 254 162, 242 122, 178 108 L 132 200 L 94 172 L 174 -4 Z"
        fill={`url(#${svgId}_krom_k)`}
      />
    </G>
  );
}

function renderSeaBankArtwork(svgId: string, portrait = false) {
  if (portrait) {
    return (
      <G>
        <Rect x={0} y={0} width={VB_W} height={VB_H} fill={`url(#${svgId}_sea_bg)`} />
        {/* Subtle SeaBank ambient wave rings & floating smile accent (brand mark sits in footer slot) */}
        <Circle cx={208} cy={128} r={44} fill="none" stroke="#FFFFFF" strokeOpacity={0.14} strokeWidth={1.6} />
        <Circle cx={208} cy={128} r={24} fill="none" stroke="#FFFFFF" strokeOpacity={0.12} strokeWidth={1.2} />
        <Path
          d="M 102 146 Q 160 128 220 144"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity={0.22}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <Path
          d="M 118 156 Q 168 142 214 154"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity={0.14}
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      </G>
    );
  }

  return (
    <G>
      <Rect x={0} y={0} width={VB_W} height={VB_H} fill={`url(#${svgId}_sea_bg)`} />

      {/* Subtle SeaBank circular wave crest watermark on far left */}
      <Circle cx={34} cy={132} r={14} fill="none" stroke="#FFFFFF" strokeOpacity={0.22} strokeWidth={1.6} />
      <Path
        d="M 24 134 Q 34 128 44 134"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity={0.25}
        strokeWidth={1.6}
        strokeLinecap="round"
      />

      {/* Signature white hand-drawn smile + tilted mini heart above "Ban" */}
      <Path
        d="M 192 92 C 188 86, 194 82, 197 86 C 200 82, 206 86, 201 92 L 197 96 Z"
        fill="#FFFFFF"
        fillOpacity={0.92}
      />
      <Rect
        x={216}
        y={83}
        width={3.5}
        height={8.5}
        rx={1.75}
        transform="rotate(8 218 87)"
        fill="#FFFFFF"
        fillOpacity={0.95}
      />
      <Rect
        x={229}
        y={85}
        width={3.5}
        height={8}
        rx={1.75}
        transform="rotate(10 231 89)"
        fill="#FFFFFF"
        fillOpacity={0.95}
      />
      <Path
        d="M 200 95 Q 219 111 240 97"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity={0.95}
        strokeWidth={3.4}
        strokeLinecap="round"
      />

      {/* Bold unmistakable SeaBank lower-body wordmark */}
      <SvgText
        x={198}
        y={146}
        textAnchor="middle"
        fontFamily={FontFamily.sans}
        fontWeight="800"
        fontSize={42}
        letterSpacing={-1.6}
        fill="#FFFFFF"
        fillOpacity={0.96}
      >
        SeaBank
      </SvgText>

      {/* Playful hand-drawn underline strokes below SeaBank */}
      <Path
        d="M 104 155 Q 198 148 294 154"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity={0.45}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      <Path
        d="M 128 162 Q 214 157 278 161"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity={0.28}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
    </G>
  );
}

function renderBluArtwork(svgId: string, portrait = false) {
  const waveContent = (
    <>
      {/* Wave 1: Back-left breaking surf curl arching up and hooking inward (lowered ~22pt) */}
      <Path
        d="M -4 143 C 34 125, 84 113, 118 116 C 136 118, 138 130, 124 143 L 124 190 L -4 190 Z"
        fill={`url(#${svgId}_blu_w1)`}
      />

      {/* Wave 2: Back-right taller surf curl carving the iconic dark charcoal bay on the right */}
      <Path
        d="M 118 152 C 152 130, 194 110, 224 114 C 238 116, 236 128, 223 139 C 211 148, 221 160, 248 157 C 276 154, 300 144, 324 135 L 324 206 L 118 206 Z"
        fill={`url(#${svgId}_blu_w2)`}
      />

      {/* Soft 3D cast shadows where foreground Wave 3 overlaps Waves 1 & 2 */}
      <Path
        d="M -4 164 C 42 142, 116 126, 159 130 C 175 132, 172 148, 155 159 C 145 166, 150 174, 174 175 C 222 176, 276 162, 324 146 L 324 153 C 274 169, 220 182, 168 180 C 142 179, 138 167, 148 157 C 162 146, 164 135, 152 134 C 114 132, 42 149, -4 171 Z"
        fill="#0D6E7B"
        fillOpacity={0.26}
      />
      <Path
        d="M 148 132 C 174 130, 174 150, 156 161 C 147 167, 152 175, 176 175 L 176 183 C 144 182, 134 168, 146 156 C 160 143, 160 135, 148 132 Z"
        fill="#0A5965"
        fillOpacity={0.20}
      />

      {/* Wave 3: Foreground breaking crest + smooth pastel-turquoise lower deck */}
      <Path
        d="M -4 161 C 42 138, 118 122, 158 127 C 172 129, 169 144, 152 155 C 142 162, 147 170, 170 171 C 218 173, 274 159, 324 143 L 324 206 L -4 206 Z"
        fill={`url(#${svgId}_blu_w3)`}
      />
      {/* Subtle bright specular rim along Wave 3's upper surf crest */}
      <Path
        d="M -2 161 C 42 138, 118 122, 158 127"
        fill="none"
        stroke="#9AF2F8"
        strokeOpacity={0.55}
        strokeWidth={1.3}
      />
    </>
  );

  return (
    <G>
      {/* Matte charcoal base */}
      <Rect x={0} y={0} width={VB_W} height={VB_H} fill={`url(#${svgId}_blu_matte)`} />
      {portrait ? (
        <G transform="translate(160, 206) scale(0.58, 0.62) translate(-160, -206)">
          {waveContent}
        </G>
      ) : (
        waveContent
      )}
    </G>
  );
}

function renderJagoArtwork(skin: CardSkinConfig) {
  const isYellow = skin.id === 'jago_visa_yellow';
  const softWash = isYellow ? '#FDE68A' : '#A855F7';

  return (
    <G>
      {/* Subtle geometric circle accent on far right (official logo PNG renders in WalletCardVisual) */}
      <Circle cx={288} cy={142} r={92} fill={softWash} fillOpacity={0.14} />
    </G>
  );
}

function renderBniBatikArtwork(svgId: string) {
  return (
    <G>
      <Rect x={0} y={0} width={VB_W} height={VB_H} fill={`url(#${svgId}_bni_bg)`} />

      {/* Subtle golden Indonesian Batik Parang / Kawung swirls across upper field */}
      <G opacity={0.22} fill="none" stroke="#FDE68A" strokeWidth={1.1}>
        {[40, 88, 136, 184, 232, 280].map((cx, i) => (
          <G key={cx}>
            <Circle cx={cx} cy={72 + (i % 2) * 14} r={16} />
            <Circle cx={cx} cy={72 + (i % 2) * 14} r={6} />
            <Path d={`M ${cx - 18} ${102} Q ${cx} ${88} ${cx + 18} ${102}`} />
          </G>
        ))}
      </G>

      {/* Rich Teal/Cobalt/Amber Indonesian Batik Floral & Leaf Border along bottom */}
      <G transform="translate(0, 2)">
        {/* Secondary teal-blue vine swooshes */}
        <Path
          d="M 48 198 C 82 152, 128 164, 152 198 Z"
          fill="#0E7490"
          fillOpacity={0.86}
          stroke="#FDE047"
          strokeWidth={1.1}
        />
        <Path
          d="M 104 198 C 122 146, 166 138, 188 188 C 198 158, 234 156, 252 198 Z"
          fill="#1D4ED8"
          fillOpacity={0.82}
          stroke="#FED7AA"
          strokeWidth={1.2}
        />
        {/* Batik lotus blossom focal cluster */}
        <G transform="translate(182, 164)">
          <Path d="M 0 -24 C 12 -14, 12 0, 0 8 C -12 0, -12 -14, 0 -24 Z" fill="#0284C7" stroke="#FDE68A" strokeWidth={1} />
          <Path d="M -22 -10 C -8 -14, 0 -4, -4 8 C -16 8, -24 0, -22 -10 Z" fill="#0F766E" stroke="#FDE68A" strokeWidth={1} />
          <Path d="M 22 -10 C 8 -14, 0 -4, 4 8 C 16 8, 24 0, 22 -10 Z" fill="#0F766E" stroke="#FDE68A" strokeWidth={1} />
          <Circle cx={0} cy={-4} r={6} fill="#F59E0B" stroke="#FFFBEB" strokeWidth={1} />
        </G>
        {/* Batik cecek white/gold dot accents */}
        {[92, 118, 146, 164, 206, 228].map((dx, idx) => (
          <Circle
            key={dx}
            cx={dx}
            cy={176 - (idx % 3) * 8}
            r={1.7}
            fill="#FFFBEB"
            fillOpacity={0.85}
          />
        ))}
      </G>
    </G>
  );
}

function renderBcaPasporTheme(skin: CardSkinConfig) {
  const stroke = skin.accentColor;
  return (
    <G>
      {/* Concentric globe arcs + BCA meridian grid on right */}
      <G transform="translate(238, 120)" opacity={0.28} stroke={stroke} fill="none">
        <Circle cx={0} cy={0} r={54} strokeWidth={1.6} />
        <Circle cx={0} cy={0} r={38} strokeWidth={1.2} />
        <Path d="M -54 0 L 54 0 M 0 -54 L 0 54" strokeWidth={1} />
        <Path d="M -46 -22 Q 0 -8 46 -22 M -46 22 Q 0 8 46 22" strokeWidth={1.1} />
        <Path d="M -18 -51 Q 0 0 -18 51 M 18 -51 Q 0 0 18 51" strokeWidth={1.1} />
      </G>
      {/* Brushed diagonal card stripe */}
      <Polygon
        points="0,126 320,92 320,116 0,150"
        fill={skin.accentColor}
        fillOpacity={0.12}
      />
      {/* Subtle 4-petal BCA crest diamond accent */}
      <G transform="translate(274, 128)" opacity={0.22} fill={skin.primaryText}>
        <Circle cx={0} cy={-8} r={4.5} />
        <Circle cx={8} cy={0} r={4.5} />
        <Circle cx={0} cy={8} r={4.5} />
        <Circle cx={-8} cy={0} r={4.5} />
      </G>
    </G>
  );
}

function renderMandiriTheme(skin: CardSkinConfig, isEmoney: boolean) {
  return (
    <G>
      {/* Signature Mandiri twin golden & sky ribbons */}
      <Path
        d="M -8 154 C 74 118, 152 162, 232 108 C 272 82, 304 90, 328 74 L 328 96 C 298 112, 266 106, 224 134 C 148 184, 72 142, -8 176 Z"
        fill={skin.accentColor}
        fillOpacity={0.34}
      />
      <Path
        d="M -8 170 C 86 138, 168 176, 250 124 C 282 104, 308 106, 328 96 L 328 114 C 304 126, 278 124, 242 146 C 164 196, 86 158, -8 190 Z"
        fill={skin.accentSecondary || '#38BDF8'}
        fillOpacity={0.24}
      />
      {isEmoney ? renderConcentricTapArcs(254, 118, '#FDE68A', 0.28) : null}
    </G>
  );
}

function renderBriTheme(skin: CardSkinConfig, isBrizzi: boolean) {
  return (
    <G>
      {/* Architectural interlocking BRI wedge chevrons */}
      <Polygon
        points="158,202 252,66 320,66 244,202"
        fill={skin.accentSecondary || '#38BDF8'}
        fillOpacity={0.18}
      />
      <Polygon
        points="212,202 296,84 320,84 320,162 276,202"
        fill={skin.accentColor}
        fillOpacity={0.30}
      />
      {isBrizzi ? renderConcentricTapArcs(246, 118, '#FFFFFF', 0.28) : null}
    </G>
  );
}

function renderFlazzTheme(skin: CardSkinConfig) {
  return (
    <G>
      {/* Dynamic Flazz Gen 2 electric geometric crystal shards */}
      <Polygon points="150,70 250,58 214,132" fill="#38BDF8" fillOpacity={0.26} />
      <Polygon points="250,58 320,68 276,144 214,132" fill={skin.accentColor} fillOpacity={0.28} />
      <Polygon points="214,132 276,144 242,202 162,202" fill={skin.accentSecondary || '#EF4444'} fillOpacity={0.24} />
      {renderConcentricTapArcs(248, 116, '#FFFFFF', 0.30)}
    </G>
  );
}

function renderTapCashTile(
  kind: 'stripesR' | 'stripesY' | 'checkY' | 'checkB' | 'circleB' | 'circleR' | 'leafRY' | 'leafBW' | 'leafYR' | 'arcRB',
  x: number,
  y: number,
  size = 22
) {
  const h = size / 2;
  switch (kind) {
    case 'stripesR':
      return (
        <G key={`sr_${x}_${y}`} transform={`translate(${x}, ${y})`}>
          <Rect x={0} y={0} width={size} height={size} fill="#F7FAFC" />
          <Polygon points={`0,${h} ${h},0 ${h + 5},0 0,${h + 5}`} fill="#D94136" />
          <Polygon points={`0,${size} ${size},0 ${size},5 5,${size}`} fill="#D94136" />
          <Polygon points={`${h},${size} ${size},${h} ${size},${h + 5} ${h + 5},${size}`} fill="#D94136" />
        </G>
      );
    case 'stripesY':
      return (
        <G key={`sy_${x}_${y}`} transform={`translate(${x}, ${y})`}>
          <Rect x={0} y={0} width={size} height={size} fill="#F7FAFC" />
          <Rect x={2} y={0} width={3.5} height={size} fill="#EAB308" />
          <Rect x={9} y={0} width={3.5} height={size} fill="#EAB308" />
          <Rect x={16} y={0} width={3.5} height={size} fill="#EAB308" />
        </G>
      );
    case 'checkY':
      return (
        <G key={`cy_${x}_${y}`} transform={`translate(${x}, ${y})`}>
          <Rect x={0} y={0} width={size} height={size} fill="#F7FAFC" />
          <Polygon points={`${h / 2},0 ${h},${h / 2} ${h / 2},${h} 0,${h / 2}`} fill="#F2C924" />
          <Polygon points={`${h + h / 2},0 ${size},${h / 2} ${h + h / 2},${h} ${h},${h / 2}`} fill="#F2C924" />
          <Polygon points={`${h / 2},${h} ${h},${h + h / 2} ${h / 2},${size} 0,${h + h / 2}`} fill="#F2C924" />
          <Polygon points={`${h + h / 2},${h} ${size},${h + h / 2} ${h + h / 2},${size} ${h},${h + h / 2}`} fill="#F2C924" />
        </G>
      );
    case 'checkB':
      return (
        <G key={`cb_${x}_${y}`} transform={`translate(${x}, ${y})`}>
          <Rect x={0} y={0} width={size} height={size} fill="#F7FAFC" />
          <Polygon points={`${h / 2},0 ${h},${h / 2} ${h / 2},${h} 0,${h / 2}`} fill="#0EA5E9" />
          <Polygon points={`${h + h / 2},0 ${size},${h / 2} ${h + h / 2},${h} ${h},${h / 2}`} fill="#0EA5E9" />
          <Polygon points={`${h / 2},${h} ${h},${h + h / 2} ${h / 2},${size} 0,${h + h / 2}`} fill="#0EA5E9" />
          <Polygon points={`${h + h / 2},${h} ${size},${h + h / 2} ${h + h / 2},${size} ${h},${h + h / 2}`} fill="#0EA5E9" />
        </G>
      );
    case 'circleB':
      return (
        <G key={`cib_${x}_${y}`} transform={`translate(${x}, ${y})`}>
          <Rect x={0} y={0} width={size} height={size} fill="#008FD5" />
          <Circle cx={h} cy={h} r={6.5} fill="none" stroke="#F7FAFC" strokeWidth={1.2} />
        </G>
      );
    case 'circleR':
      return (
        <G key={`cir_${x}_${y}`} transform={`translate(${x}, ${y})`}>
          <Rect x={0} y={0} width={size} height={size} fill="#D94136" />
          <Circle cx={h} cy={h} r={6.5} fill="none" stroke="#F7FAFC" strokeWidth={1.2} />
        </G>
      );
    case 'leafRY':
      return (
        <G key={`lry_${x}_${y}`} transform={`translate(${x}, ${y})`}>
          <Rect x={0} y={0} width={size} height={size} fill="#F2C924" />
          <Path d={`M 0 ${size} Q 0 0 ${size} 0 Q ${size} ${size} 0 ${size} Z`} fill="#D94136" />
          <Circle cx={h - 3} cy={h + 3} r={1} fill="#F7FAFC" />
          <Circle cx={h} cy={h} r={1} fill="#F7FAFC" />
          <Circle cx={h + 3} cy={h - 3} r={1} fill="#F7FAFC" />
        </G>
      );
    case 'leafBW':
      return (
        <G key={`lbw_${x}_${y}`} transform={`translate(${x}, ${y})`}>
          <Rect x={0} y={0} width={size} height={size} fill="#F7FAFC" />
          <Path d={`M 0 0 Q ${size} 0 ${size} ${size} Q 0 ${size} 0 0 Z`} fill="#19A5E0" />
          <Circle cx={h - 3} cy={h - 3} r={1} fill="#F7FAFC" />
          <Circle cx={h} cy={h} r={1} fill="#F7FAFC" />
          <Circle cx={h + 3} cy={h + 3} r={1} fill="#F7FAFC" />
        </G>
      );
    case 'leafYR':
      return (
        <G key={`lyr_${x}_${y}`} transform={`translate(${x}, ${y})`}>
          <Rect x={0} y={0} width={size} height={size} fill="#D94136" />
          <Path d={`M 0 0 Q ${size} 0 ${size} ${size} Q 0 ${size} 0 0 Z`} fill="#F2C924" />
          <Circle cx={h - 3} cy={h - 3} r={1} fill="#F7FAFC" />
          <Circle cx={h} cy={h} r={1} fill="#F7FAFC" />
          <Circle cx={h + 3} cy={h + 3} r={1} fill="#F7FAFC" />
        </G>
      );
    case 'arcRB':
      return (
        <G key={`arb_${x}_${y}`} transform={`translate(${x}, ${y})`}>
          <Rect x={0} y={0} width={size} height={size} fill="#D94136" />
          <Path d={`M 0 ${size} A ${size} ${size} 0 0 1 ${size} 0 L ${size} ${size} Z`} fill="#F7FAFC" />
          <Path d={`M 6 ${size} A ${size - 6} ${size - 6} 0 0 1 ${size} 6 L ${size} ${size} Z`} fill="#0095D9" />
        </G>
      );
  }
}

function renderTapCashTheme(svgId: string, portrait = false) {
  const logoPaths = (
    <>
      {/* 3 crisp tapered horizontal speed wings to the left of T */}
      <Polygon points="0,7 66,2 64,8.5 48,8.5" fill="#F5FBFF" />
      <Polygon points="6,16.5 46,13.5 44.5,19 6,16.5" fill="#F5FBFF" />
      <Polygon points="14,25.5 42,23 40.5,28.5 14,25.5" fill="#F5FBFF" />

      {/* T stem */}
      <Polygon points="56,7.5 62.5,7.5 55.5,33 49,33" fill="#F5FBFF" />

      {/* a (techno geometric italic) */}
      <Path
        d="M 70 11 L 88 11 C 91.5 11, 93 13, 92 16.5 L 87.5 33 L 66 33 C 62.5 33, 61 31, 62 27.5 L 63.5 22.5 C 64.5 19.5, 67 18.5, 70.5 18.5 L 85.5 18.5 L 86.2 16.2 L 68.5 16.2 Z M 70 23.2 L 68.6 28.2 L 83 28.2 L 84.4 23.2 Z"
        fill="#F5FBFF"
        fillRule="evenodd"
      />

      {/* p (techno geometric italic with crisp descender) */}
      <Path
        d="M 97 11 L 116 11 C 119.5 11, 121 13.2, 120 16.8 L 116.5 28.8 C 115.6 31.8, 113 33, 109.5 33 L 96.5 33 L 93.2 44 L 87 44 Z M 101.8 16.2 L 98.4 27.8 L 110.5 27.8 L 113.9 16.2 Z"
        fill="#F5FBFF"
        fillRule="evenodd"
      />

      {/* C (bold wide slanted techno C) */}
      <Path
        d="M 134 2 L 154 2 L 152.2 8 L 136 8 L 130.5 27 L 146.5 27 L 144.8 33 L 125.5 33 C 122 33, 120.5 30.8, 121.6 27 L 127.6 7 C 128.6 3.5, 131 2, 134 2 Z"
        fill="#F5FBFF"
      />

      {/* a */}
      <Path
        d="M 157 11 L 175 11 C 178.5 11, 180 13, 179 16.5 L 174.5 33 L 153 33 C 149.5 33, 148 31, 149 27.5 L 150.5 22.5 C 151.5 19.5, 154 18.5, 157.5 18.5 L 172.5 18.5 L 173.2 16.2 L 155.5 16.2 Z M 157 23.2 L 155.6 28.2 L 170 28.2 L 171.4 23.2 Z"
        fill="#F5FBFF"
        fillRule="evenodd"
      />

      {/* s */}
      <Path
        d="M 186 11 L 204 11 L 202.5 16.2 L 188 16.2 L 187.1 19.3 L 198.5 19.3 C 202 19.3, 203.2 21.2, 202.2 24.5 L 200.6 29.5 C 199.7 32, 197.4 33, 194 33 L 177.5 33 L 179 27.8 L 194.2 27.8 L 195.2 24.4 L 183.5 24.4 C 180 24.4, 178.8 22.5, 179.8 19.2 L 181.2 14.5 C 182 12, 184 11, 186 11 Z"
        fill="#F5FBFF"
      />

      {/* h */}
      <Path
        d="M 210 2 L 216.2 2 L 213.4 11 L 225.5 11 C 229 11, 230.2 13, 229.2 16.5 L 224.4 33 L 218.2 33 L 222.8 16.5 L 211.8 16.5 L 207 33 L 200.8 33 Z"
        fill="#F5FBFF"
      />
    </>
  );

  if (portrait) {
    return (
      <G>
        <Rect x={0} y={0} width={VB_W} height={VB_H} fill={`url(#${svgId}_tapcash_bg)`} />

        {/* Subtle dot matrix speckles + TapCash colorful bottom mosaic strip (logo sits in footer brand slot) */}
        <G fill="#BAE6FD" fillOpacity={0.32}>
          {[112, 128, 144, 160, 176, 192, 208].map((dx) => (
            <G key={dx}>
              <Circle cx={dx} cy={98} r={1.1} />
              <Circle cx={dx} cy={122} r={1.1} />
            </G>
          ))}
        </G>

        <G opacity={0.36} transform="translate(160, 176) scale(0.54) translate(-160, -180)">
          <G transform="translate(128, 158)">
            <Rect x={0} y={0} width={22} height={22} fill="#F2C924" />
            <Polygon points="0,22 11,10 22,22" fill="#F7FAFC" />
          </G>
          {renderTapCashTile('stripesR', 150, 158)}
          {renderTapCashTile('checkB', 172, 158)}
          {renderTapCashTile('circleR', 194, 158)}
          {renderTapCashTile('checkY', 106, 158)}
          {renderTapCashTile('arcRB', 84, 158)}
          {renderTapCashTile('leafYR', 216, 158)}
        </G>
      </G>
    );
  }

  return (
    <G>
      {/* Signature vibrant TapCash cyan-blue canvas (keeps top header WCAG-legible) */}
      <Rect x={0} y={0} width={VB_W} height={VB_H} fill={`url(#${svgId}_tapcash_bg)`} />

      {/* Upper mosaic clusters (softened slightly under header so account name & balance stay crisp) */}
      <G opacity={0.44}>
        {/* Top-left mosaic + yellow commuter train */}
        {renderTapCashTile('leafRY', 0, 0)}
        {renderTapCashTile('leafBW', 22, 0)}
        {renderTapCashTile('leafBW', 0, 22)}
        {renderTapCashTile('leafYR', 22, 22)}
        {renderTapCashTile('arcRB', 0, 44)}
        {renderTapCashTile('circleB', 22, 44)}
        {/* Cute yellow front-facing commuter train */}
        <G transform="translate(50, 5)">
          <Line x1={2} y1={32} x2={28} y2={32} stroke="#D94136" strokeWidth={2} />
          <Line x1={4} y1={28} x2={26} y2={28} stroke="#D94136" strokeWidth={1.6} />
          <Rect x={6} y={2} width={18} height={24} rx={4} fill="#F2C924" />
          <Rect x={9} y={5} width={12} height={7} rx={1.5} fill="#F7FAFC" />
          <Circle cx={10} cy={19} r={1.8} fill="#F7FAFC" />
          <Circle cx={20} cy={19} r={1.8} fill="#F7FAFC" />
        </G>

        {/* Top-right mosaic + toll gate car */}
        {renderTapCashTile('stripesR', 176, 0)}
        {renderTapCashTile('leafYR', 176, 22)}
        {renderTapCashTile('leafBW', 198, 22)}
        {renderTapCashTile('circleB', 220, 22)}
        {renderTapCashTile('stripesY', 242, 22)}
        {renderTapCashTile('stripesR', 264, 0)}
        {renderTapCashTile('leafRY', 298, 0)}
        {renderTapCashTile('stripesR', 298, 22)}
        {renderTapCashTile('arcRB', 298, 44)}
        {/* Orange car + red-white toll gate */}
        <G transform="translate(262, 26)">
          <Rect x={2} y={8} width={4} height={16} fill="#D94136" />
          <Rect x={6} y={10} width={18} height={3} fill="#F7FAFC" />
          <Rect x={11} y={10} width={17} height={11} rx={3} fill="#E8652B" />
          <Rect x={13} y={7} width={13} height={5} rx={2} fill="#F7FAFC" />
          <Rect x={12} y={20} width={3.5} height={3.5} rx={1} fill="#1E293B" />
          <Rect x={23.5} y={20} width={3.5} height={3.5} rx={1} fill="#1E293B" />
        </G>
      </G>

      {/* Subtle light-cyan dot matrix speckles above & below TapCash logo */}
      <G fill="#7DD3FC" fillOpacity={0.42}>
        {[62, 76, 90, 104, 212, 226, 240].map((dx) => (
          <G key={dx}>
            <Circle cx={dx} cy={68} r={1.2} />
            <Circle cx={dx} cy={132} r={1.2} />
            <Circle cx={dx} cy={142} r={1.2} />
          </G>
        ))}
      </G>

      {/* Centerpiece: 1:1 "==TapCash" geometric speed-wing vector wordmark */}
      <G transform="translate(50, 82)">
        {logoPaths}
      </G>

      {/* Bottom-left vibrant mosaic + shopping cart + minimarket storefront */}
      {renderTapCashTile('leafYR', 0, 136)}
      {renderTapCashTile('leafRY', 0, 158)}
      {renderTapCashTile('leafBW', 22, 158)}
      {renderTapCashTile('checkB', 0, 180)}
      {renderTapCashTile('checkY', 44, 180)}
      {renderTapCashTile('circleR', 66, 180)}

      {/* Shopping cart illustration */}
      <G transform="translate(18, 128)" fill="none" stroke="#F2C924" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M 0 2 L 6 2 L 11 17 L 28 17 L 32 6 L 8 6" />
        <Line x1={13} y1={6} x2={15} y2={17} stroke="#2563EB" strokeWidth={1.2} />
        <Line x1={20} y1={6} x2={21} y2={17} stroke="#2563EB" strokeWidth={1.2} />
        <Line x1={26} y1={6} x2={25} y2={17} stroke="#2563EB" strokeWidth={1.2} />
        <Circle cx={13} cy={21} r={2} fill="#D94136" stroke="none" />
        <Circle cx={26} cy={21} r={2} fill="#D94136" stroke="none" />
      </G>

      {/* Cute minimarket storefront with red-yellow striped awning */}
      <G transform="translate(46, 150)">
        <Rect x={4} y={10} width={34} height={20} fill="#F7FAFC" />
        <Rect x={8} y={13} width={15} height={10} rx={1} fill="#BAE6FD" stroke="#64748B" strokeWidth={0.8} />
        <Rect x={26} y={14} width={9} height={15} fill="#E59A38" />
        <Rect x={2} y={28} width={38} height={2.5} fill="#92400E" />
        {/* Striped awning */}
        <Polygon points="2,2 40,2 43,10 -1,10" fill="#D94136" />
        {[4, 14, 24, 34].map((ax) => (
          <Rect key={ax} x={ax} y={4} width={4.5} height={6} fill="#F2C924" />
        ))}
      </G>

      {/* Bottom-center mosaic trio */}
      <G transform="translate(128, 180)">
        <Rect x={0} y={0} width={22} height={22} fill="#F2C924" />
        <Polygon points="0,22 11,10 22,22" fill="#F7FAFC" />
      </G>
      {renderTapCashTile('stripesR', 150, 180)}
      {renderTapCashTile('checkB', 172, 180)}

      {/* Bottom-right red city bus with yellow NFC waves + mosaic */}
      <G transform="translate(212, 158)">
        {/* NFC signal arcs above bus right */}
        <Path d="M 27 -5 A 8 8 0 0 1 36 2" fill="none" stroke="#F2C924" strokeWidth={1.8} strokeLinecap="round" />
        <Path d="M 27 -9 A 12 12 0 0 1 40 2" fill="none" stroke="#F2C924" strokeWidth={1.6} strokeLinecap="round" />
        {/* Side mirrors */}
        <Rect x={0} y={10} width={3.5} height={9} rx={1.2} fill="#F2C924" />
        <Rect x={34.5} y={10} width={3.5} height={9} rx={1.2} fill="#F2C924" />
        {/* Bus chassis */}
        <Rect x={4} y={4} width={30} height={33} rx={3} fill="#D94136" />
        <Rect x={8} y={8} width={22} height={13} rx={1.5} fill="#0EA5E9" />
        <Circle cx={9} cy={28} r={1.8} fill="#F2C924" />
        <Circle cx={29} cy={28} r={1.8} fill="#F2C924" />
        <Rect x={14} y={29} width={10} height={3} rx={1} fill="#F59E0B" />
        {/* Tires */}
        <Rect x={6} y={36} width={6} height={5} rx={1.5} fill="#1E3A8A" />
        <Rect x={26} y={36} width={6} height={5} rx={1.5} fill="#1E3A8A" />
      </G>
      {renderTapCashTile('stripesR', 256, 136)}
      {renderTapCashTile('checkY', 278, 136)}
      {renderTapCashTile('checkY', 300, 136)}
      {renderTapCashTile('circleB', 256, 158)}
      {renderTapCashTile('arcRB', 278, 158)}
      {renderTapCashTile('arcRB', 300, 158)}
      {renderTapCashTile('circleB', 256, 180)}
      {renderTapCashTile('arcRB', 278, 180)}
      {renderTapCashTile('arcRB', 300, 180)}
    </G>
  );
}

function renderTransitPassTheme(skin: CardSkinConfig) {
  if (skin.id === 'dki_jakcard') {
    return (
      <G>
        {/* Minimalist Monas obelisk spire silhouette + Jakarta city stripes */}
        <Polygon points="246,72 251,72 255,146 242,146" fill={skin.accentSecondary || '#FBBF24'} fillOpacity={0.35} />
        <Polygon points="234,146 263,146 270,158 227,158" fill={skin.accentColor} fillOpacity={0.34} />
        <Circle cx={248.5} cy={67} r={4} fill={skin.accentSecondary || '#FBBF24'} fillOpacity={0.65} />
        {renderConcentricTapArcs(248.5, 116, '#FFFFFF', 0.18)}
      </G>
    );
  }
  if (skin.id === 'jaklingko_card') {
    return (
      <G>
        {/* Interconnected Metro Transit Map Circuit & Station Nodes */}
        <Path d="M 120 180 L 185 112 L 260 112 L 302 74" fill="none" stroke={skin.accentColor} strokeWidth={4} strokeOpacity={0.45} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M 150 76 L 204 148 L 285 148" fill="none" stroke={skin.accentSecondary || '#F97316'} strokeWidth={3.5} strokeOpacity={0.45} strokeLinecap="round" strokeLinejoin="round" />
        {[
          [185, 112],
          [260, 112],
          [204, 148],
        ].map(([cx, cy], i) => (
          <Circle key={i} cx={cx} cy={cy} r={5.5} fill="#FFFFFF" fillOpacity={0.75} />
        ))}
      </G>
    );
  }
  // KMT Commuter Line: parallel commuter rails + crimson speed chevrons
  return (
    <G>
      <Line x1={0} y1={132} x2={320} y2={92} stroke={skin.accentColor} strokeWidth={3} strokeOpacity={0.42} />
      <Line x1={0} y1={146} x2={320} y2={106} stroke={skin.accentSecondary || '#F59E0B'} strokeWidth={2} strokeOpacity={0.34} />
      {[188, 224, 260].map((x) => (
        <Polygon
          key={x}
          points={`${x},96 ${x + 22},120 ${x},144 ${x + 14},144 ${x + 36},120 ${x + 14},96`}
          fill={skin.accentColor}
          fillOpacity={0.32}
        />
      ))}
    </G>
  );
}

function renderSyariahTheme(skin: CardSkinConfig) {
  return (
    <G>
      {/* Subtle 8-point Islamic geometric star lattice & graceful crescent */}
      <G transform="translate(248, 122)" opacity={0.22} fill="none" stroke={skin.accentColor} strokeWidth={1.6}>
        <Rect x={-32} y={-32} width={64} height={64} />
        <Rect x={-32} y={-32} width={64} height={64} transform="rotate(45 0 0)" />
        <Circle cx={0} cy={0} r={46} />
        <Circle cx={0} cy={0} r={20} stroke={skin.accentSecondary || '#FDE68A'} />
      </G>
      <Path
        d="M 190 66 A 64 64 0 0 1 132 198"
        fill="none"
        stroke={skin.accentSecondary || '#FDE68A'}
        strokeOpacity={0.18}
        strokeWidth={2}
      />
    </G>
  );
}

function renderInvestmentTheme(skin: CardSkinConfig) {
  if (skin.id === 'pegadaian_emas') {
    return (
      <G>
        {/* Luxury gold bullion ingot facet grid + fine guilloche vault rings */}
        <Circle cx={256} cy={126} r={68} fill="none" stroke={skin.accentColor} strokeOpacity={0.24} strokeWidth={1.2} />
        <Circle cx={256} cy={126} r={52} fill="none" stroke={skin.accentColor} strokeOpacity={0.18} strokeWidth={1} strokeDasharray="4,4" />
        {/* Stylized tilted Gold Bullion Bar */}
        <Polygon
          points="204,138 258,108 286,122 232,152"
          fill={skin.accentSecondary || '#FDE68A'}
          fillOpacity={0.26}
          stroke={skin.accentColor}
          strokeOpacity={0.55}
          strokeWidth={1.2}
        />
        <Polygon
          points="204,138 232,152 232,162 204,148"
          fill={skin.accentColor}
          fillOpacity={0.34}
        />
      </G>
    );
  }
  // Generic Investment: ascending market chart curve + subtle reference lines
  return (
    <G>
      <Line x1={120} y1={148} x2={304} y2={148} stroke={skin.accentColor} strokeOpacity={0.16} strokeDasharray="4,4" />
      <Line x1={120} y1={116} x2={304} y2={116} stroke={skin.accentColor} strokeOpacity={0.16} strokeDasharray="4,4" />
      <Path
        d="M 120 166 L 164 146 L 204 152 L 248 106 L 304 82 L 304 184 L 120 184 Z"
        fill={skin.accentSecondary || '#34D399'}
        fillOpacity={0.16}
      />
      <Path
        d="M 120 166 L 164 146 L 204 152 L 248 106 L 304 82"
        fill="none"
        stroke={skin.accentColor}
        strokeWidth={2.4}
        strokeOpacity={0.55}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={304} cy={82} r={4.5} fill={skin.accentColor} fillOpacity={0.8} />
    </G>
  );
}

function renderEwalletPassTheme(skin: CardSkinConfig) {
  return (
    <G>
      {/* Digital Pass Radial Halo */}
      <Circle cx={274} cy={136} r={74} fill={skin.accentColor} fillOpacity={0.14} />
      <Circle cx={274} cy={136} r={48} fill="none" stroke={skin.accentColor} strokeOpacity={0.28} strokeWidth={2} />
      <Circle cx={274} cy={136} r={26} fill={skin.accentSecondary || skin.accentColor} fillOpacity={0.18} />
      {/* Subtle QR-like digital pass finder matrix in center-left */}
      <G transform="translate(20, 114)" opacity={0.24} fill="#FFFFFF">
        <Rect x={0} y={0} width={10} height={10} rx={2} />
        <Rect x={14} y={0} width={10} height={10} rx={2} />
        <Rect x={0} y={14} width={10} height={10} rx={2} />
        <Rect x={14} y={14} width={4} height={4} rx={1} />
        <Rect x={20} y={20} width={4} height={4} rx={1} />
      </G>
      <Path
        d="M 105 186 Q 190 120 320 96"
        fill="none"
        stroke={skin.accentColor}
        strokeOpacity={0.25}
        strokeWidth={2}
      />
    </G>
  );
}

function renderBespokeBankOrDigitalTheme(skin: CardSkinConfig, svgId: string) {
  switch (skin.id) {
    case 'cimb_niaga':
      return (
        <G>
          {/* CIMB Octo bold diagonal crimson octagon blades */}
          <Polygon points="196,-4 324,-4 252,206 134,206" fill={skin.accentColor} fillOpacity={0.22} />
          <Polygon points="244,-4 324,-4 324,132 232,132" fill={skin.accentSecondary || '#F87171'} fillOpacity={0.14} />
        </G>
      );
    case 'ocbc_nyala':
      return (
        <G>
          {/* OCBC Nyala concentric wave ripples */}
          <Circle cx={268} cy={138} r={78} fill="none" stroke={skin.accentColor} strokeOpacity={0.34} strokeWidth={2.5} />
          <Circle cx={268} cy={138} r={54} fill="none" stroke={skin.accentSecondary || '#FDA4AF'} strokeOpacity={0.28} strokeWidth={2} />
          <Circle cx={268} cy={138} r={30} fill={skin.accentColor} fillOpacity={0.22} />
        </G>
      );
    case 'permata_bank':
      return (
        <G>
          {/* Multi-faceted emerald diamond crystal motif */}
          <Polygon points="214,118 254,76 296,118 254,164" fill={skin.accentColor} fillOpacity={0.22} stroke={skin.accentSecondary || '#38BDF8'} strokeOpacity={0.35} strokeWidth={1.2} />
          <Polygon points="234,118 254,94 274,118 254,142" fill={skin.accentSecondary || '#38BDF8'} fillOpacity={0.18} />
        </G>
      );
    case 'maybank_id':
      return (
        <G>
          {/* Brushed carbon diagonal tiger-claw beams */}
          {[184, 214, 244].map((x) => (
            <Polygon
              key={x}
              points={`${x},0 ${x + 18},0 ${x - 42},202 ${x - 60},202`}
              fill={skin.accentColor}
              fillOpacity={0.24}
            />
          ))}
        </G>
      );
    case 'uob_tmrw':
      return (
        <G>
          {/* UOB signature 5 vertical pillar stripe emblem + diagonal ribbon */}
          <G transform="translate(238, 92)" opacity={0.32} fill={skin.accentColor}>
            {[0, 12, 24, 36, 48].map((dx) => (
              <Rect key={dx} x={dx} y={0} width={6} height={58} rx={3} />
            ))}
          </G>
        </G>
      );
    case 'dbs_digibank':
      return (
        <G>
          {/* DBS sharp red star-spark geometric beams */}
          <Polygon points="256,64 268,112 316,124 268,136 256,184 244,136 196,124 244,112" fill={skin.accentColor} fillOpacity={0.24} />
        </G>
      );
    case 'btn_bank':
      return (
        <G>
          {/* BTN architectural housing skyline chevrons */}
          <Path d="M 164 162 L 204 124 L 244 162 L 278 130 L 312 162" fill="none" stroke={skin.accentSecondary || '#38BDF8'} strokeWidth={3} strokeOpacity={0.32} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M 184 180 L 224 142 L 264 180" fill="none" stroke={skin.accentColor} strokeWidth={2.5} strokeOpacity={0.34} strokeLinecap="round" strokeLinejoin="round" />
        </G>
      );
    case 'neobank_bnc':
      return (
        <G>
          {/* Playful bold BNC dark/orange rounded badge accents */}
          <Circle cx={268} cy={126} r={54} fill={skin.accentColor} fillOpacity={0.22} />
          <Circle cx={232} cy={146} r={24} fill={skin.accentSecondary || '#0F172A'} fillOpacity={0.14} />
          <Rect x={196} y={96} width={96} height={14} rx={7} transform="rotate(-14 196 96)" fill={skin.accentColor} fillOpacity={0.26} />
        </G>
      );
    case 'jenius_smbc':
      return (
        <G>
          {/* Clean Jenius dual cyan + warm orange ribbon wave loop */}
          <Path d="M -8 168 C 86 128, 178 188, 326 98 L 326 130 C 178 212, 86 154, -8 190 Z" fill={skin.accentColor} fillOpacity={0.24} />
          <Path d="M 90 198 C 174 134, 246 156, 326 126" fill="none" stroke={skin.accentSecondary || '#F97316'} strokeWidth={4} strokeOpacity={0.34} strokeLinecap="round" />
        </G>
      );
    default:
      return (
        <G>
          <Rect x={0} y={0} width={VB_W} height={VB_H} fill={`url(#${svgId}_orb)`} />
          <Path
            d="M 108 202 C 154 134, 232 108, 320 96 L 320 202 Z"
            fill={skin.accentColor}
            fillOpacity={0.14}
          />
          <Circle
            cx={264}
            cy={138}
            r={44}
            fill="none"
            stroke={skin.accentSecondary || skin.accentColor}
            strokeOpacity={0.22}
            strokeWidth={1.6}
          />
        </G>
      );
  }
}

export const CardBrandArtwork: React.FC<CardBrandArtworkProps> = ({
  skin,
  width,
  height,
  svgId,
  portrait = false,
}) => {
  const renderThemeLayer = () => {
    switch (skin.id) {
      case 'krom_visa':
        return renderKromArtwork(svgId);
      case 'seabank_id':
        return renderSeaBankArtwork(svgId, portrait);
      case 'blu_debit':
        return renderBluArtwork(svgId, portrait);
      case 'jago_visa_yellow':
      case 'jago_visa_purple':
        return renderJagoArtwork(skin);
      case 'bni_bank':
        return renderBniBatikArtwork(svgId);
      case 'bca_paspor_blue':
      case 'bca_paspor_gold':
      case 'bca_paspor_platinum':
        return renderBcaPasporTheme(skin);
      case 'mandiri_bank':
        return renderMandiriTheme(skin, false);
      case 'mandiri_emoney':
        return renderMandiriTheme(skin, true);
      case 'bri_bank':
        return renderBriTheme(skin, false);
      case 'bri_brizzi':
        return renderBriTheme(skin, true);
      case 'bca_flazz_gen2':
        return renderFlazzTheme(skin);
      case 'bni_tapcash':
        return renderTapCashTheme(svgId, portrait);
      case 'dki_jakcard':
      case 'jaklingko_card':
      case 'kmt_commuter':
        return renderTransitPassTheme(skin);
      case 'bsi_bank':
      case 'aladin_syariah':
        return renderSyariahTheme(skin);
      case 'pegadaian_emas':
      case 'generic_investment':
        return renderInvestmentTheme(skin);
      default:
        if (skin.group === 'ewallet' || skin.id === 'generic_ewallet') {
          return renderEwalletPassTheme(skin);
        }
        return renderBespokeBankOrDigitalTheme(skin, svgId);
    }
  };

  const renderThemeDefs = () => {
    switch (skin.id) {
      case 'krom_visa':
        return (
          <LinearGradient id={`${svgId}_krom_k`} x1="0.1" y1="0" x2="0.9" y2="1">
            <Stop offset="0" stopColor="#4907C2" stopOpacity="0.92" />
            <Stop offset="0.5" stopColor="#580FE0" stopOpacity="0.86" />
            <Stop offset="1" stopColor="#320291" stopOpacity="0.98" />
          </LinearGradient>
        );
      case 'seabank_id':
        return (
          <LinearGradient id={`${svgId}_sea_bg`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#C8320A" stopOpacity="0" />
            <Stop offset="0.32" stopColor="#EA3E0E" stopOpacity="0.65" />
            <Stop offset="0.65" stopColor="#FA4811" stopOpacity="0.95" />
            <Stop offset="1" stopColor="#F5410C" stopOpacity="1" />
          </LinearGradient>
        );
      case 'blu_debit':
        return (
          <>
            <LinearGradient id={`${svgId}_blu_matte`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#222326" />
              <Stop offset="1" stopColor="#1B1C1F" />
            </LinearGradient>
            <LinearGradient id={`${svgId}_blu_w1`} x1="0" y1="0" x2="0.6" y2="1">
              <Stop offset="0" stopColor="#72E5EF" />
              <Stop offset="0.55" stopColor="#3BCAD7" />
              <Stop offset="1" stopColor="#26B3C2" />
            </LinearGradient>
            <LinearGradient id={`${svgId}_blu_w2`} x1="0.2" y1="0" x2="0.8" y2="1">
              <Stop offset="0" stopColor="#93EDF4" />
              <Stop offset="0.45" stopColor="#5CD8E4" />
              <Stop offset="1" stopColor="#39C5D4" />
            </LinearGradient>
            <LinearGradient id={`${svgId}_blu_w3`} x1="0" y1="0" x2="0.3" y2="1">
              <Stop offset="0" stopColor="#4BD2DF" />
              <Stop offset="0.35" stopColor="#36C5D3" />
              <Stop offset="1" stopColor="#2ABAC9" />
            </LinearGradient>
          </>
        );
      case 'bni_tapcash':
        return (
          <LinearGradient id={`${svgId}_tapcash_bg`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0066A4" stopOpacity="0" />
            <Stop offset="0.30" stopColor="#008FD5" stopOpacity="0.88" />
            <Stop offset="0.65" stopColor="#009EE2" stopOpacity="1" />
            <Stop offset="1" stopColor="#0090D4" stopOpacity="1" />
          </LinearGradient>
        );
      case 'bni_bank':
        return (
          <LinearGradient id={`${svgId}_bni_bg`} x1="0" y1="0" x2="0.85" y2="1">
            <Stop offset="0" stopColor="#C8320A" stopOpacity="0" />
            <Stop offset="0.48" stopColor="#E45318" stopOpacity="0.65" />
            <Stop offset="0.82" stopColor="#D64412" stopOpacity="0.85" />
            <Stop offset="1" stopColor="#B8320B" stopOpacity="0.92" />
          </LinearGradient>
        );
      default:
        return (
          <RadialGradient id={`${svgId}_orb`} cx="0.82" cy="0.72" r="0.58">
            <Stop offset="0" stopColor={skin.accentColor} stopOpacity="0.34" />
            <Stop offset="1" stopColor={skin.accentColor} stopOpacity="0" />
          </RadialGradient>
        );
    }
  };

  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      preserveAspectRatio={portrait ? 'xMidYMid slice' : 'none'}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      <Defs>
        <LinearGradient id={`${svgId}_bg`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={skin.gradient[0]} />
          <Stop offset="0.55" stopColor={skin.gradient[1]} />
          <Stop offset="1" stopColor={skin.gradient[2]} />
        </LinearGradient>
        <LinearGradient id={`${svgId}_sheen`} x1="0" y1="0" x2="0.8" y2="1">
          <Stop
            offset="0"
            stopColor="#FFFFFF"
            stopOpacity={skin.isDarkBackground ? '0.08' : '0.18'}
          />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.02" />
          <Stop
            offset="1"
            stopColor="#000000"
            stopOpacity={skin.isDarkBackground ? '0.14' : '0'}
          />
        </LinearGradient>
        {renderThemeDefs()}
      </Defs>

      {/* Base WCAG-checked gradient */}
      <Rect x={0} y={0} width={VB_W} height={VB_H} fill={`url(#${svgId}_bg)`} />

      {/* Brand/issuer-specific 1:1 vector artwork */}
      {renderThemeLayer()}

      {/* Top optical finish sheen (skip heavy bottom darkening on matte blu & bright TapCash) */}
      {skin.id !== 'blu_debit' && skin.id !== 'bni_tapcash' ? (
        <Rect x={0} y={0} width={VB_W} height={VB_H} fill={`url(#${svgId}_sheen)`} />
      ) : null}
    </Svg>
  );
};
