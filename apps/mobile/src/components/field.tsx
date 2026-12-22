import { color, layout, space, type as typeScale } from '@investinder/tokens';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { T } from './ui';

export function Field({
  label,
  hint,
  style,
  ...props
}: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={styles.field}>
      <T variant="label">{label}</T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={color.textSecondary}
        {...props}
        style={[styles.input, style]}
      />
      {hint ? (
        <T variant="caption" tone="secondary">
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function Choices<Value extends string>({
  label,
  options,
  selected,
  onToggle,
  single = false,
}: {
  label: string;
  options: readonly { value: Value; label: string; detail?: string }[];
  selected: readonly Value[];
  onToggle: (value: Value) => void;
  single?: boolean;
}) {
  return (
    <View
      style={styles.field}
      accessibilityRole={single ? 'radiogroup' : undefined}
      accessibilityLabel={label}
    >
      <T variant="label">{label}</T>
      {options.map((option) => {
        const on = selected.includes(option.value);
        return (
          <Pressable
            key={option.value}
            accessibilityRole={single ? 'radio' : 'checkbox'}
            accessibilityLabel={option.label}
            accessibilityState={{ checked: on }}
            aria-checked={on}
            onPress={() => onToggle(option.value)}
            style={styles.choice}
          >
            <View style={[styles.mark, single && styles.round, on && styles.on]} />
            <View style={styles.grow}>
              <T>{option.label}</T>
              {option.detail ? (
                <T variant="caption" tone="secondary">
                  {option.detail}
                </T>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  input: {
    minHeight: layout.minTouchTarget,
    fontSize: typeScale.body.size,
    color: color.text,
    borderBottomWidth: 1,
    borderBottomColor: color.hairline,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: layout.minTouchTarget,
    paddingVertical: space.xs,
  },
  mark: { width: 22, height: 22, borderWidth: 2, borderColor: color.text, borderRadius: 4 },
  round: { borderRadius: 11 },
  on: { backgroundColor: color.text },
  grow: { flex: 1 },
});
