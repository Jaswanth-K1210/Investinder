import {
  sectorLabel,
  stageLabel,
  type InvestorProfile,
  type VerificationStatus,
} from '@investinder/contracts';
import { StyleSheet, View } from 'react-native';
import { space } from '@investinder/tokens';
import { T } from './ui';

const verificationText: Record<VerificationStatus, string> = {
  verified: 'Verified investor',
  pending: 'Verification in review',
  unverified: 'Not verified yet',
  rejected: 'Not verified',
};

export function InvestorDetails({ investor }: { investor: InvestorProfile }) {
  return (
    <View style={styles.details}>
      <T variant="heading">{investor.name}</T>
      <T variant="label">{verificationText[investor.verification]}</T>
      <T>{investor.bio}</T>
      <T>
        <T style={styles.strong}>Thesis: </T>
        {investor.thesis}
      </T>
      <T tone="secondary">
        {[
          ...investor.sectors.map((item) => sectorLabel[item]),
          ...investor.stages.map((item) => stageLabel[item]),
        ].join(' · ')}
      </T>
      {investor.pastInvestments.map((item) => (
        <T key={item.id} variant="label" tone="secondary">
          {item.company}, {item.year}
          {item.checked ? ' · checked' : ''}
        </T>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ details: { gap: space.xs }, strong: { fontWeight: '600' } });
