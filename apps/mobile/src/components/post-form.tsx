import { CAPTION_MAX, TAGS, type Tag } from '@investinder/contracts';
import { color, layout, space, type as typeScale } from '@investinder/tokens';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { T } from './ui';

export function CaptionInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <>
      <TextInput
        accessibilityLabel="Caption"
        placeholder={placeholder}
        placeholderTextColor={color.textSecondary}
        multiline
        maxLength={CAPTION_MAX}
        value={value}
        onChangeText={onChange}
        style={styles.input}
      />
      <T variant="caption" tone="secondary">
        {value.length} of {CAPTION_MAX}
      </T>
    </>
  );
}

export function TagPicker({ value, onChange }: { value: Tag[]; onChange: (value: Tag[]) => void }) {
  return (
    <>
      <T variant="label">Choose 1 to 3 tags</T>
      <View style={styles.wrap}>
        {TAGS.map((tag) => {
          const on = value.includes(tag);
          return (
            <Pressable
              key={tag}
              accessibilityRole="checkbox"
              accessibilityLabel={tag}
              accessibilityState={{ checked: on }}
              aria-checked={on}
              onPress={() =>
                onChange(on ? value.filter((item) => item !== tag) : [...value, tag].slice(0, 3))
              }
              style={styles.tag}
            >
              <T style={on ? styles.tagOn : null} tone={on ? 'text' : 'secondary'}>
                #{tag}
              </T>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  input: {
    minHeight: 96,
    fontSize: typeScale.body.size,
    lineHeight: typeScale.body.line,
    color: color.text,
    borderBottomWidth: 1,
    borderBottomColor: color.hairline,
    textAlignVertical: 'top',
  },
  tag: {
    minHeight: layout.minTouchTarget,
    minWidth: layout.minTouchTarget,
    justifyContent: 'center',
    paddingRight: space.sm,
  },
  tagOn: { fontWeight: '700', textDecorationLine: 'underline', textDecorationColor: color.accent },
});
