import React from 'react';
import { View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '../../constants/tokens';

interface GreenHeaderProps {
  children?: React.ReactNode;
  style?: ViewStyle;
}

export function GreenHeader({ children, style }: GreenHeaderProps) {
  return (
    <View style={{ backgroundColor: colors.green }}>
      <SafeAreaView edges={['top']}>
        <View style={[{ paddingHorizontal: spacing[4], paddingTop: spacing[2], paddingBottom: spacing[3] }, style]}>
          {children}
        </View>
      </SafeAreaView>
    </View>
  );
}
