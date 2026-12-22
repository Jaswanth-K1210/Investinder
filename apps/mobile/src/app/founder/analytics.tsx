import { plural } from '@investinder/core';
import { space } from '@investinder/tokens';
import { useQuery } from '@tanstack/react-query';
import { ScrollView, StyleSheet, View } from 'react-native';
import { PostRow } from '@/components/post';
import { ProgressBar, QueryView, Row, Screen, T } from '@/components/ui';
import { useApi } from '@/lib/session';

const percent = (share: number) => `${Math.round(share * 100)}%`;

export default function Analytics() {
  const api = useApi();
  const query = useQuery({
    queryKey: ['startup', 'analytics'],
    queryFn: () => api.analytics.startup(),
    refetchOnMount: 'always',
  });
  return (
    <Screen title="Analytics">
      <QueryView
        query={query}
        isEmpty={(data) => data.views === 0}
        empty={{
          title: 'No views yet',
          detail: 'Numbers appear here after investors watch your updates.',
        }}
      >
        {(data) => {
          const steps = [
            ['People who watched', data.funnel.viewers],
            ['Opened your profile', data.funnel.profileVisits],
            ['Expressed interest', data.funnel.interests],
            ['Matched', data.funnel.matches],
          ] as const;
          return (
            <ScrollView>
              <T variant="label" tone="secondary" style={styles.section}>
                Last {data.days} days
              </T>
              {(
                [
                  ['Views', data.views.toLocaleString('en-IN')],
                  ['Watched to the end', percent(data.completionRate)],
                  ['New followers', data.newFollowers.toLocaleString('en-IN')],
                  [
                    'Passed for now',
                    data.passes === 'fewer_than_5'
                      ? 'Fewer than 5'
                      : data.passes.toLocaleString('en-IN'),
                  ],
                ] as const
              ).map(([label, value]) => (
                <Row key={label}>
                  <View style={styles.line}>
                    <T style={styles.grow}>{label}</T>
                    <T variant="heading" accessibilityRole="text">
                      {value}
                    </T>
                  </View>
                </Row>
              ))}
              <T variant="heading" style={styles.section}>
                From view to match
              </T>
              {steps.map(([label, value]) => (
                <Row key={label}>
                  <View style={styles.line}>
                    <T style={styles.grow}>{label}</T>
                    <T>{value}</T>
                  </View>
                  <ProgressBar
                    label={`${label}: ${value}`}
                    value={data.funnel.viewers ? value / data.funnel.viewers : 0}
                  />
                </Row>
              ))}
              <T variant="heading" style={styles.section}>
                Top updates
              </T>
              {data.topReels.map(({ post, views, completionRate }) => (
                <Row key={post.id}>
                  <PostRow post={post} />
                  <T variant="label">
                    {plural(views, 'view')} · {percent(completionRate)} watched to the end
                  </T>
                </Row>
              ))}
            </ScrollView>
          );
        }}
      </QueryView>
    </Screen>
  );
}
const styles = StyleSheet.create({
  section: { paddingHorizontal: space.md, paddingTop: space.lg, paddingBottom: space.xs },
  line: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
});
