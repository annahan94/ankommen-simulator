import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, TouchableOpacity, View } from 'react-native';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  height: number;
  children: React.ReactNode;
  overlayTestId?: string;
};

export default function BottomDrawer({ open, onOpenChange, height, children, overlayTestId }: Props) {
  const translateY = useRef(new Animated.Value(99999)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const [containerH, setContainerH] = useState(0);

  const currentY = useRef(99999);
  const startY = useRef(99999);
  const containerHRef = useRef(0);
  const openRef = useRef(open);
  const heightRef = useRef(height);

  useEffect(() => { openRef.current = open; });
  useEffect(() => { heightRef.current = height; });

  const panResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { startY.current = currentY.current; },
    onPanResponderMove: (_, { dy }) => {
      translateY.setValue(Math.max(0, startY.current + dy));
    },
    onPanResponderRelease: (_, { dy, vy }) => {
      const ch = containerHRef.current;
      const h = heightRef.current;
      const partialY = ch - h;
      const finalY = Math.max(0, startY.current + dy);
      let target: number;
      if (vy < -0.5 || finalY < partialY / 2) {
        target = 0;
      } else if (vy > 0.5 || finalY > partialY + h / 2) {
        target = ch;
      } else {
        target = partialY;
      }
      currentY.current = target;
      Animated.spring(translateY, { toValue: target, useNativeDriver: true, bounciness: 0 }).start();
      if (target === ch) onOpenChange(false);
    },
  })).current;

  // Snap to correct position when containerH changes (e.g. after first layout).
  // Also sets overlayOpacity — prevents the opacity staying 0 when open=true on first mount.
  useEffect(() => {
    if (containerH === 0) return;
    const target = openRef.current ? containerH - height : containerH;
    translateY.setValue(target);
    currentY.current = target;
    overlayOpacity.setValue(openRef.current ? 0.5 : 0);
  }, [containerH]);

  // Animate on open/close.
  useEffect(() => {
    if (containerH === 0) return;
    const target = open ? containerH - height : containerH;
    currentY.current = target;
    Animated.parallel([
      Animated.timing(translateY, { toValue: target, duration: 280, useNativeDriver: true }),
      Animated.timing(overlayOpacity, { toValue: open ? 0.5 : 0, duration: 280, useNativeDriver: true }),
    ]).start();
  }, [open]);

  return (
    <View
      style={[StyleSheet.absoluteFill, { zIndex: 10 }]}
      pointerEvents="box-none"
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        containerHRef.current = h;
        setContainerH(h);
      }}
    >
      {/* Dimming overlay — covers sibling content only; footer sits outside the parent */}
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[StyleSheet.absoluteFill, s.overlay, { opacity: overlayOpacity }]}
      >
        <TouchableOpacity
          style={s.overlayTouchable}
          onPress={() => onOpenChange(false)}
          testID={overlayTestId && open ? overlayTestId : undefined}
        />
      </Animated.View>

      {/* Sheet panel */}
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[s.sheet, { height: containerH, transform: [{ translateY }] }]}
      >
        <View style={s.handleBar} {...panResponder.panHandlers}>
          <View style={s.handle} />
        </View>
        {children}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  overlay: { backgroundColor: '#000' },
  overlayTouchable: { flex: 1 },
  sheet: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
    backgroundColor: '#fff',
    borderTopLeftRadius: 16, borderTopRightRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.12, shadowRadius: 8,
    elevation: 8,
  },
  handleBar: { alignItems: 'center', paddingTop: 8, paddingBottom: 4 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#ccc' },
});
