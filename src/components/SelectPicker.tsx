import { View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { Adapt, Select, Sheet } from 'tamagui';

type Option = { value: string; label: string; disabled?: boolean };
type Props = {
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  testID?: string;
};

export default function SelectPicker({ value, onChange, options, testID }: Props) {
  return (
    <View style={{ marginBottom: 24 }}>
      <Select value={value} onValueChange={onChange}>
        <Select.Trigger
          testID={testID}
          style={{ borderColor: '#eee', borderRadius: 12, paddingHorizontal: 16, height: 52, backgroundColor: 'white' }}
        >
          <Select.Value />
          <Select.Icon>
            <ChevronDown size={16} color="#999" />
          </Select.Icon>
        </Select.Trigger>

        <Adapt when="sm" platform="touch">
          <Sheet modal dismissOnSnapToBottom snapPointsMode="percent" snapPoints={[50]}>
            <Sheet.Container>
              <Sheet.ScrollView>
                <Adapt.Contents />
              </Sheet.ScrollView>
            </Sheet.Container>
            <Sheet.Overlay />
          </Sheet>
        </Adapt>

        <Select.Content>
          <Select.ScrollUpButton />
          <Select.Viewport>
            <Select.Group>
              {options.map((opt) => (
                <Select.Item
                  key={opt.value}
                  value={opt.value}
                  disabled={opt.disabled}
                  opacity={opt.disabled ? 0.35 : 1}
                  hoverStyle={opt.disabled ? { backgroundColor: 'transparent' } : undefined}
                  pressStyle={opt.disabled ? { backgroundColor: 'transparent' } : undefined}
                >
                  <Select.ItemText>{opt.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.Group>
          </Select.Viewport>
          <Select.ScrollDownButton />
        </Select.Content>
      </Select>
    </View>
  );
}
