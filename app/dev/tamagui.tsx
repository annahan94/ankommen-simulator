import { useState } from 'react';
import { View } from 'react-native';
import { Button, Sheet, Text } from 'tamagui';

export default function TamaguiTestScreen() {
  const [open, setOpen] = useState(false);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f7f7f7' }}>
      <View style={{ gap: 16, alignItems: 'center' }}>
        <Text fontSize={18}>Tamagui test</Text>
        <Button onPress={() => setOpen(true)}>Open sheet</Button>
      </View>

      <Sheet
        open={open}
        onOpenChange={setOpen}
        snapPoints={[50]}
        dismissOnSnapToBottom
      >
        <Sheet.Overlay />
        <Sheet.Handle />
        <Sheet.Container>
          <Sheet.ScrollView>
            <View style={{ gap: 12, alignItems: 'center', padding: 16 }}>
              <Text>Sheet is open</Text>
              <Button onPress={() => setOpen(false)}>Close</Button>
            </View>
          </Sheet.ScrollView>
        </Sheet.Container>
      </Sheet>
    </View>
  );
}
