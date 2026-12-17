import type { VocabItem } from '../data/types';
import BottomDrawer from './BottomDrawer';
import VocabList from './VocabList';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vocab: VocabItem[];
};

const SHEET_HEIGHT = 360;

export default function VocabSheet({ open, onOpenChange, vocab }: Props) {
  return (
    <BottomDrawer open={open} onOpenChange={onOpenChange} height={SHEET_HEIGHT} overlayTestId="vocab-sheet-overlay">
      <VocabList vocab={vocab} header="Vocabulary and phrases for this mission" />
    </BottomDrawer>
  );
}
