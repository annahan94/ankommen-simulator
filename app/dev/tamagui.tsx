import { useState } from 'react';
import { Button, Sheet, YStack, Text } from 'tamagui';
import { View } from 'react-native';

export default function TamaguiTestScreen() {
  const [open, setOpen] = useState(false);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f7f7f7' }}>
      <YStack gap="$4" alignItems="center">
        <Text fontSize="$5">Tamagui test</Text>
        <Button onPress={() => setOpen(true)}>Open sheet</Button>
      </YStack>

      <Sheet
        open={open}
        onOpenChange={setOpen}
        snapPoints={[50]}
        dismissOnSnapToBottom
        animation="medium"
      >
        <Sheet.Overlay animation="medium" enterStyle={{ opacity: 0 }} exitStyle={{ opacity: 0 }} />
        <Sheet.Handle />
        <Sheet.Container>
          <Sheet.ScrollView padding="$4">
            <YStack gap="$3" alignItems="center">
              <Text>Sheet is open</Text>
              <Button onPress={() => setOpen(false)}>Close</Button>
            </YStack>
          </Sheet.ScrollView>
        </Sheet.Container>
      </Sheet>
    </View>
  );
}
