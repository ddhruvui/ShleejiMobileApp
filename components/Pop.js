import React, { useEffect, useRef } from "react";
import { Animated } from "react-native";

/** Pops its content in when it mounts: a bead lighting up, a new streak. */
export default function Pop({ style, children, ...rest }) {
  const scale = useRef(new Animated.Value(0.3)).current;
  useEffect(() => {
    const pop = Animated.spring(scale, {
      toValue: 1,
      friction: 5,
      tension: 160,
      useNativeDriver: true,
    });
    pop.start();
    return () => pop.stop();
  }, [scale]);
  return (
    <Animated.View style={[style, { transform: [{ scale }] }]} {...rest}>
      {children}
    </Animated.View>
  );
}
