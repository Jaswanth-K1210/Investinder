import type { StreakPanel, StreakSummary, WindowStatus } from '@investinder/contracts';
import {
  cadenceChangeText,
  cadenceLabel,
  plural,
  shieldText,
  streakSpoken,
  streakText,
} from '@investinder/core';
import { color, space, type } from '@investinder/tokens';
import { StyleSheet, View } from 'react-native';
import { T } from './ui';

export function StreakBadge({
  streak,
  tone = 'text',
}: {
  streak: StreakSummary;
  tone?: 'text' | 'onReel';
}) {
  return (
    <T variant="label" tone={tone} accessibilityLabel={streakSpoken(streak)}>
      {streakText(streak)}
      {streak.atRisk ? ' · at risk' : ''}
    </T>
  );
}

const statusText: Record<WindowStatus, string> = {
  kept: 'kept',
  shielded: 'shielded',
  missed: 'missed',
  at_risk: 'at risk',
  open: 'open',
};

function headline(panel: StreakPanel): string {
  if (panel.current === 0) {
    return panel.longest > 0
      ? `Longest: ${panel.longest}. Start again today.`
      : 'Your first post starts the streak.';
  }
  if (panel.atRisk) return 'The last window was missed. A shield can still save this streak.';
  return `Longest: ${panel.longest}`;
}

export function StreakPanelView({ panel }: { panel: StreakPanel }) {
  const shown = panel.windows.slice(-84);
  const kept = shown.filter((window) => window.status === 'kept').length;
  return (
    <View style={styles.panel}>
      <View accessible accessibilityLabel={streakSpoken(panel)} style={styles.number}>
        <T style={styles.big} maxFontSizeMultiplier={1.4}>
          {panel.current}
        </T>
        <T variant="heading" accessibilityRole="text">
          {cadenceLabel(panel.cadenceDays)}
        </T>
      </View>
      <T>{headline(panel)}</T>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${kept} of the last ${plural(shown.length, 'window')} kept`}
        style={styles.heatmap}
      >
        {shown.map((window) => (
          <View
            key={window.index}
            style={[styles.cell, styles[window.status]]}
            aria-label={`${window.firstDay}: ${statusText[window.status]}`}
          />
        ))}
      </View>
      <T variant="caption" tone="secondary">
        {shieldText(panel.shieldsUsed, panel.monthsActive)}
      </T>
      {panel.badges.map((badge) => (
        <T key={badge} variant="label">
          {badge === 'ironclad' ? 'Ironclad: 365 days without a gap' : 'Founding Startup'}
        </T>
      ))}
      {panel.cadenceChanges.map((change) => (
        <T key={change.day} variant="caption" tone="secondary">
          {cadenceChangeText(change, new Date().toISOString().slice(0, 10))}
        </T>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { paddingHorizontal: space.md, paddingVertical: space.lg, gap: space.sm },
  number: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  big: {
    fontSize: type.streak.size,
    lineHeight: type.streak.line,
    fontWeight: type.streak.weight,
    fontVariant: ['tabular-nums'],
  },
  heatmap: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, paddingVertical: space.sm },
  cell: { width: 14, height: 14, borderRadius: 3 },
  kept: { backgroundColor: color.accent },
  shielded: { borderWidth: 2, borderColor: color.accent },
  missed: { backgroundColor: color.hairline },
  at_risk: { borderWidth: 2, borderColor: color.textSecondary, borderStyle: 'dashed' },
  open: { borderWidth: 1, borderColor: color.textSecondary },
});
